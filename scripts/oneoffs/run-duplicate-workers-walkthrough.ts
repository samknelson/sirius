/**
 * Runs the duplicate-workers v2 walkthrough (spec section 8) end to end
 * against the running app, in one upload mode, and writes the evidence the
 * report pages are built from.
 *
 * For the chosen mode it:
 *   1. re-seeds the fixtures (seed-duplicate-workers-walkthrough.ts);
 *   2. sets workerMatch.uploadMode and waits out the 30s settings cache;
 *   3. as the fixture EMPLOYER user: creates the upload, uploads the file,
 *      maps it, validates it and runs Verify Workers (captures the employer view);
 *   4. as the fixture STAFF user: captures the staff view, makes the Scenario B
 *      decisions (SSN changed with / without a document) and, in Stop and
 *      resolve, resolves every stopped row so Process is allowed;
 *   5. runs Preview and Process, records the employer total;
 *   6. resolves every open Worker Identity Review item, records the total again;
 *   7. restores the upload mode to what it was (unset in development).
 *
 * Sessions are minted directly in the sessions table for the two fixture
 * users (the same thing a sign-in writes); nothing in the app is bypassed.
 *
 * Run (development, app running on port 5000):
 *   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/run-duplicate-workers-walkthrough.ts post_and_flag
 *   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/run-duplicate-workers-walkthrough.ts stop_and_resolve
 * Evidence is written to docs/duplicate-workers-walkthrough/evidence-<mode>.json.
 */
import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { storage } from "../../server/storage";
import { getClient } from "../../server/storage/transaction-context";
import { loadAuthConfig } from "../../server/auth/config";
import { getEnvironmentVariable, registerEnvironmentVariables } from "../../server/config/env-registry";
import { WORKER_MATCH_SETTING_VARIABLES } from "../../shared/worker-identity";
import {
  assertWalkthroughEnvironment, seedWalkthrough, uploadCsv, UPLOAD_ROWS, WALKTHROUGH,
} from "./seed-duplicate-workers-walkthrough";

registerEnvironmentVariables([
  { name: "WALKTHROUGH_BASE_URL", description: "Base URL of the running app the duplicate-workers walkthrough runner drives (default http://localhost:5000).", secret: false, category: "core" },
  { name: "WALKTHROUGH_STOP_AFTER", description: "Set to 'verify' to stop the duplicate-workers walkthrough runner after Verify Workers.", secret: false, category: "core" },
]);

type Mode = "post_and_flag" | "stop_and_resolve";
const MODE = process.argv[2] as Mode;
const BASE = getEnvironmentVariable("WALKTHROUGH_BASE_URL") ?? "http://localhost:5000";
const OUT_DIR = "docs/duplicate-workers-walkthrough";

async function q<T = any>(query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await getClient().execute(query)).rows ?? []) as T[];
}

/** express-session cookie signature (same as cookie-signature's sign). */
function signSid(value: string, secret: string): string {
  return `${value}.${createHmac("sha256", secret).update(value).digest("base64").replace(/=+$/, "")}`;
}

async function mintSession(userId: string): Promise<string> {
  const sid = randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + 4 * 3600_000);
  const dbUser = await storage.users.getUser(userId);
  if (!dbUser) throw new Error(`Fixture user ${userId} not found`);
  const sess = { cookie: { originalMaxAge: 4 * 3600_000, expires: expires.toISOString(), httpOnly: true, path: "/" },
    passport: { user: { claims: { sub: userId }, dbUser } } };
  await getClient().execute(sql`INSERT INTO sessions (sid, sess, expire) VALUES (${sid}, ${JSON.stringify(sess)}::jsonb, ${expires})`);
  return `connect.sid=${encodeURIComponent("s:" + signSid(sid, loadAuthConfig().sessionSecret))}`;
}

class Api {
  constructor(public who: string, private cookie: string) {}
  async call(method: string, path: string, body?: unknown, form?: FormData): Promise<{ status: number; json: any }> {
    const res = await fetch(BASE + path, {
      method,
      headers: { cookie: this.cookie, ...(form ? {} : body !== undefined ? { "content-type": "application/json" } : {}) },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const text = await res.text();
    let json: any = text;
    try { json = JSON.parse(text); } catch { /* text */ }
    return { status: res.status, json };
  }
  async ok(method: string, path: string, body?: unknown, form?: FormData): Promise<any> {
    const r = await this.call(method, path, body, form);
    if (r.status >= 300) throw new Error(`${this.who} ${method} ${path} -> ${r.status}: ${JSON.stringify(r.json).slice(0, 600)}`);
    return r.json;
  }
}

async function waitStep(api: Api, wizardId: string, step: string): Promise<any> {
  for (let i = 0; i < 240; i++) {
    const w = await api.ok("GET", `/api/wizards/${wizardId}`);
    const st = w.data?.progress?.[step]?.status;
    if (st === "completed") return w;
    if (st === "failed") throw new Error(`${step} failed: ${JSON.stringify(w.data?.progress?.[step]).slice(0, 600)}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${step} did not finish`);
}

async function navigateNext(api: Api, wizardId: string, expectedStep: string) {
  return api.ok("POST", `/api/wizards/${wizardId}/dispatch/navigate`, { direction: "next", expectedStep });
}

/** Employer balance: sum of the employer's ledger entries, split by work month. */
async function employerTotals(employerId: string) {
  const rows = await q<{ month: string | null; total: string; n: string }>(sql`
    SELECT CASE WHEN l.memo ILIKE '%November 2026%' THEN 'upload month (Nov 2026)'
                WHEN l.memo ILIKE '%October 2026%' THEN 'prior month (Oct 2026)' ELSE 'other' END AS month,
           SUM(l.amount)::text AS total, COUNT(*)::text AS n
    FROM ledger l JOIN ledger_ea ea ON ea.id = l.ea_id
    WHERE ea.entity_type = 'employer' AND ea.entity_id = ${employerId}
    GROUP BY 1 ORDER BY 1`);
  const all = rows.reduce((s, r) => s + Number(r.total), 0);
  const entries = await q(sql`
    SELECT l.amount::text AS amount, l.memo FROM ledger l JOIN ledger_ea ea ON ea.id = l.ea_id
    WHERE ea.entity_type = 'employer' AND ea.entity_id = ${employerId} AND l.memo ILIKE '%November 2026%'
    ORDER BY l.memo`);
  return { byMonth: rows, total: all.toFixed(2), uploadMonthEntries: entries };
}

/** Worker-side facts for every worker touched by the walkthrough. */
async function workerState(employerId: string, otherEmployerId: string) {
  return q(sql`
    SELECT w.id, c.given, c.family, c.birth_date::text AS dob, w.ssn,
      (SELECT json_agg(json_build_object('type', wi.type_id, 'value', wi.value) ORDER BY wi.type_id) FROM worker_ids wi WHERE wi.worker_id = w.id) AS ids,
      (SELECT json_agg(json_build_object('kind', cn.kind, 'given', cn.given, 'family', cn.family)) FROM contact_names cn WHERE cn.contact_id = c.id AND cn.kind <> 'legal') AS aliases,
      (SELECT json_agg(json_build_object('employer', CASE wh.employer_id WHEN ${employerId} THEN 'test' WHEN ${otherEmployerId} THEN 'other' ELSE wh.employer_id END,
          'month', wh.year || '-' || wh.month, 'hours', wh.hours) ORDER BY wh.year, wh.month) FROM worker_hours wh WHERE wh.worker_id = w.id) AS hours
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    WHERE w.id IN (SELECT worker_id FROM worker_hours WHERE employer_id IN (${employerId}, ${otherEmployerId}))
    ORDER BY c.family, c.given`);
}

async function setMode(mode: Mode | null) {
  const name = WORKER_MATCH_SETTING_VARIABLES.uploadMode;
  const existing = await storage.variables.getByName(name);
  if (mode === null) { if (existing) await storage.variables.delete(existing.id); return; }
  if (existing) await storage.variables.update(existing.id, { value: mode } as any);
  else await storage.variables.create({ name, value: mode } as any);
}

async function main() {
  if (MODE !== "post_and_flag" && MODE !== "stop_and_resolve") throw new Error("Usage: run-duplicate-workers-walkthrough.ts post_and_flag|stop_and_resolve");
  assertWalkthroughEnvironment();
  const log: string[] = [];
  const say = (s: string) => { console.log(`[walkthrough] ${s}`); log.push(s); };

  const previousMode = (await storage.variables.getByName(WORKER_MATCH_SETTING_VARIABLES.uploadMode))?.value ?? null;
  const seeded = await seedWalkthrough();
  say(`Seeded employer ${seeded.employerId}`);
  const evidence: any = { mode: MODE, ranAt: new Date().toISOString(), seeded, steps: log };
  try {
    await setMode(MODE);
    say(`Upload mode set to ${MODE}; waiting 32s for the settings cache`);
    await new Promise((r) => setTimeout(r, 32_000));

    const employer = new Api("employer", await mintSession(seeded.employerUserId));
    const staff = new Api("staff", await mintSession(seeded.staffUserId));
    evidence.totals = { beforeUpload: await employerTotals(seeded.employerId) };

    // ---- Employer: create, upload, map, validate, verify ----
    const wiz = await employer.ok("POST", "/api/wizards", { type: "bao_monthly_hours", entityId: seeded.employerId,
      data: { launchArguments: { year: WALKTHROUGH.workYear, month: WALKTHROUGH.workMonth } } });
    const wid = wiz.id;
    evidence.wizardId = wid;
    say(`Employer created upload ${wid}`);
    const form = new FormData();
    form.append("file", new Blob([uploadCsv()], { type: "text/csv" }), "duplicate-workers-walkthrough.csv");
    await employer.ok("POST", `/api/wizards/${wid}/dispatch/upload/upload`, undefined, form);
    await navigateNext(employer, wid, "upload");
    await employer.ok("POST", `/api/wizards/${wid}/dispatch/map/submit`, { input: {
      columnMapping: { ssn: "col_0", firstName: "col_1", lastName: "col_2", dateOfBirth: "col_3", numberOfHours: "col_4", employmentStatus: "col_5",
        addressLine1: "col_6", city: "col_7", state: "col_8", postalCode: "col_9", phoneNumber: "col_10" },
      mode: "create", hasHeaders: true } });
    await navigateNext(employer, wid, "map");
    await employer.ok("POST", `/api/wizards/${wid}/dispatch/validate/run`, { input: {} });
    const afterValidate = await waitStep(employer, wid, "validate");
    evidence.validationResults = afterValidate.data?.validationResults;
    say(`Validate: ${JSON.stringify({ valid: afterValidate.data?.validationResults?.validRows, invalid: afterValidate.data?.validationResults?.invalidRows })}`);
    await navigateNext(employer, wid, "validate");
    await employer.ok("POST", `/api/wizards/${wid}/dispatch/verify/run`, { input: {} });
    await waitStep(employer, wid, "verify");
    evidence.employerVerify = await employer.ok("GET", `/api/wizards/${wid}/dispatch/verify/data`);
    evidence.staffVerifyInitial = await staff.ok("GET", `/api/wizards/${wid}/dispatch/verify/data`);
    say("Verify Workers ran; employer and staff views captured");

    if (getEnvironmentVariable("WALKTHROUGH_STOP_AFTER") === "verify") return;

    // ---- Staff decisions on the upload ----
    const rows: any[] = evidence.staffVerifyInitial.rows ?? [];
    const rowFor = (ssnDigits: string, last: string) => {
      const i = UPLOAD_ROWS.findIndex((r) => r.ssn.replace(/\D/g, "") === ssnDigits && r.last === last);
      return rows.find((r) => r.rowIndex === i);
    };
    evidence.staffActions = [];
    const bDoc = rowFor("199144441", "Changed");
    const bNoDoc = rowFor("199166662", "Nodoc");
    for (const [label, row, withDoc, workerKey] of [["B with a document", bDoc, true, "B_DOC"], ["B without a document", bNoDoc, false, "B_NODOC"]] as const) {
      if (!row) { say(`${label}: row not flagged by Verify; no B decision possible`); evidence.staffActions.push({ label, result: "row not flagged" }); continue; }
      let r;
      if (withDoc) {
        const f = new FormData();
        f.append("rowIndex", String(row.rowIndex));
        f.append("workerId", seeded.workers[workerKey]);
        f.append("file", new Blob([Buffer.from("%PDF-1.4\n% walkthrough fictional SSA letter\n")], { type: "application/pdf" }), "ssa-letter.pdf");
        r = await staff.call("POST", `/api/wizards/${wid}/dispatch/verify/upload`, undefined, f);
      } else {
        r = await staff.call("POST", `/api/wizards/${wid}/dispatch/verify/submit`, { input: { rowIndex: row.rowIndex, action: "ssn_changed", workerId: seeded.workers[workerKey] } });
      }
      say(`Staff: ${label} -> ${r.status}${r.status >= 300 ? " " + JSON.stringify(r.json).slice(0, 300) : ""}`);
      evidence.staffActions.push({ label, rowIndex: row.rowIndex, status: r.status, message: r.status >= 300 ? r.json?.message : null });
    }

    if (MODE === "post_and_flag") {
      const probe = await employer.call("POST", `/api/wizards/${wid}/dispatch/verify/submit`, { input: { rowIndex: 10, action: "attach", workerId: seeded.workers.OTHER_EMPLOYER } });
      say(`Employer tried to attach the other employer's worker -> ${probe.status} ${JSON.stringify(probe.json?.message ?? "")}`);
      evidence.employerActions = [{ label: "Other-employer match: name the other employer's worker by id", status: probe.status, message: probe.json?.message ?? null }];
    }

    if (MODE === "stop_and_resolve") {
      // Employer-side resolution where the spec offers one: pick the reported worker.
      const emp = await employer.ok("GET", `/api/wizards/${wid}/dispatch/verify/data`);
      evidence.employerVerifyStopped = emp;
      evidence.employerActions = [];
      // Try to move past Verify Workers while rows are stopped (must be refused).
      const blocked = await employer.call("POST", `/api/wizards/${wid}/dispatch/navigate`, { direction: "next", expectedStep: "verify" });
      const stillOnVerify = (await employer.ok("GET", `/api/wizards/${wid}`)).currentStep;
      say(`Employer tried to continue past Verify with rows stopped -> ${blocked.status} ${JSON.stringify(blocked.json?.message ?? "")}; wizard is on "${stillOnVerify}"`);
      evidence.blockedContinueAttempt = { status: blocked.status, message: blocked.json?.message ?? null, currentStepAfter: stillOnVerify };
      // Scenario A: the employer picks the worker they report (item stays open for the fund).
      const aRow = emp.rows.find((r: any) => r.rowIndex === 0);
      if (aRow?.options?.includes("pick_worker")) {
        const r = await employer.call("POST", `/api/wizards/${wid}/dispatch/verify/submit`, { input: { rowIndex: 0, action: "attach", workerId: aRow.workers[0].workerId } });
        say(`Employer picked the reported worker for Scenario A row -> ${r.status}${r.status >= 300 ? " " + JSON.stringify(r.json) : ""}`);
        evidence.employerActions.push({ label: "Scenario A: pick the worker I report", status: r.status, message: r.status >= 300 ? r.json?.message : null });
      }
      // Other-employer Strong match: the employer tries to name that worker directly (must be refused).
      const otherRow = emp.rows.find((r: any) => r.rowIndex === 10);
      const probe = await employer.call("POST", `/api/wizards/${wid}/dispatch/verify/submit`, { input: { rowIndex: 10, action: "attach", workerId: seeded.workers.OTHER_EMPLOYER } });
      say(`Employer tried to attach the other employer's worker -> ${probe.status} ${JSON.stringify(probe.json?.message ?? "")}`);
      evidence.employerActions.push({ label: "Other-employer match: name the other employer's worker by id", status: probe.status, message: probe.json?.message ?? null, offered: otherRow?.options });
      // Staff resolve each remaining stopped row through the review queue.
      const list = await staff.ok("GET", "/api/worker-identity-review/items");
      for (const item of (list.items ?? []).filter((i: any) => i.upload?.wizardId === wid || i.wizardId === wid)) {
        const detail = await staff.ok("GET", `/api/worker-identity-review/items/${item.id}`);
        if (!detail.actions?.resolveUpload) continue;
        // The employer already chose for this row; leave it for the fund's review after Process.
        if (detail.rowIndex === 0 && evidence.employerActions[0]?.status === 200) continue;
        const up = UPLOAD_ROWS[detail.rowIndex];
        // Decision per case: create new for the different-person and no-match rows, use the match otherwise.
        const createNew = /different name and DOB|invalid, no match|ITIN|another employer/.test(up?.case ?? "");
        const workerId = detail.candidates?.[0]?.id;
        const body = createNew || !workerId ? { decision: "create_new", note: `Walkthrough: ${up?.case}` }
          : { decision: "use_existing", workerId, note: `Walkthrough: ${up?.case}` };
        const r = await staff.call("POST", `/api/worker-identity-review/items/${item.id}/resolve-upload`, body);
        say(`Staff resolved stopped row ${detail.rowIndex} (${up?.case}) as ${body.decision} -> ${r.status}${r.status >= 300 ? " " + JSON.stringify(r.json) : ""}`);
        evidence.staffActions.push({ label: `stopped: ${up?.case}`, rowIndex: detail.rowIndex, decision: body.decision, status: r.status, message: r.status >= 300 ? r.json?.message : null });
      }
    }

    evidence.staffVerifyBeforeProcess = await staff.ok("GET", `/api/wizards/${wid}/dispatch/verify/data`);
    await navigateNext(staff, wid, "verify");
    await staff.ok("POST", `/api/wizards/${wid}/dispatch/preview/run`, { input: {} });
    await waitStep(staff, wid, "preview");
    evidence.preview = await staff.ok("GET", `/api/wizards/${wid}/dispatch/preview/data`);
    await navigateNext(staff, wid, "preview");
    await employer.ok("POST", `/api/wizards/${wid}/dispatch/process/run`, { input: {} });
    await waitStep(employer, wid, "process");
    say("Processed");
    await new Promise((r) => setTimeout(r, 3000));
    evidence.totals.afterProcess = await employerTotals(seeded.employerId);
    evidence.workersAfterProcess = await workerState(seeded.employerId, seeded.otherEmployerId);

    // ---- Staff resolve every open review item for this upload ----
    const list = await staff.ok("GET", "/api/worker-identity-review/items");
    evidence.reviewItemsAfterProcess = [];
    for (const item of list.items ?? []) {
      const detail = await staff.ok("GET", `/api/worker-identity-review/items/${item.id}`);
      if (detail.upload?.wizardId !== wid) continue;
      const up = UPLOAD_ROWS[detail.rowIndex];
      evidence.reviewItemsAfterProcess.push({ case: up?.case, ...detail });
      let action = "confirm";
      let r;
      if (detail.actions?.confirmSsn && /reversed/.test(up?.case ?? "")) {
        action = "confirm-ssn use_reported";
        r = await staff.call("POST", `/api/worker-identity-review/items/${item.id}/confirm-ssn`, { reportedIdRowId: detail.reportedSsns[0].id, choice: "use_reported", note: "Walkthrough: the reported SSN is right" });
      } else if (detail.actions?.confirmSsn) {
        action = "confirm-ssn keep_actual";
        r = await staff.call("POST", `/api/worker-identity-review/items/${item.id}/confirm-ssn`, { reportedIdRowId: detail.reportedSsns[0].id, choice: "keep_actual", note: "Walkthrough: the SSN on file is right" });
      } else if (detail.actions?.notSamePerson && /different name and DOB/.test(up?.case ?? "")) {
        action = "not-same-person";
        const pv = await staff.ok("POST", `/api/worker-identity-review/items/${item.id}/move-hours/preview`, { to: { newWorker: true } });
        r = await staff.call("POST", `/api/worker-identity-review/items/${item.id}/not-same-person`, { note: "Walkthrough: different person", fingerprint: pv.fingerprint });
        evidence.reviewItemsAfterProcess[evidence.reviewItemsAfterProcess.length - 1].movePreview = pv;
      } else if (detail.actions?.confirm) {
        r = await staff.call("POST", `/api/worker-identity-review/items/${item.id}/confirm`, { note: "Walkthrough: confirmed" });
      } else {
        action = "none available"; r = { status: 0, json: null };
      }
      say(`Staff review row ${detail.rowIndex} (${up?.case}) ${action} -> ${r.status}${r.status >= 300 ? " " + JSON.stringify(r.json).slice(0, 300) : ""}`);
      evidence.reviewItemsAfterProcess[evidence.reviewItemsAfterProcess.length - 1].resolvedWith = { action, status: r.status, message: r.status >= 300 ? r.json?.message : null };
    }
    await new Promise((r) => setTimeout(r, 3000));
    evidence.totals.afterReview = await employerTotals(seeded.employerId);
    evidence.workersAfterReview = await workerState(seeded.employerId, seeded.otherEmployerId);
    evidence.employerWorkerListProbe = await employer.call("GET", `/api/workers/${seeded.workers.OTHER_EMPLOYER}`);
  } finally {
    await setMode(previousMode as Mode | null);
    say(`Upload mode restored to ${previousMode ?? "unset"}`);
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(`${OUT_DIR}/evidence-${MODE}.json`, JSON.stringify(evidence, null, 2));
    say(`Evidence written to ${OUT_DIR}/evidence-${MODE}.json`);
  }
}

main().then(() => setTimeout(() => process.exit(0), 1500)).catch((e) => { console.error(e); setTimeout(() => process.exit(1), 1500); });
