/**
 * Move one upload row's hours to another worker (merge-engine reassign path).
 *
 * Staff use this when a monthly hours upload attached a row to the wrong
 * worker: the hours that row produced (employer, month, including the FMLA
 * split top-up) move from worker A to worker B — an existing worker or one
 * created in the same transaction. Neither worker is deleted.
 *
 * Same safety model as a whole-worker merge:
 *   - one plan routine feeds both the preview and the run, and the run
 *     refuses when the plan's fingerprint changed since the preview;
 *   - advisory locks on both workers (the same keys a merge takes) and on the
 *     upload's withholding (the key payments take before consuming it);
 *   - the ledger is never written: charge plugins are suppressed, rows move
 *     by raw SQL (no HOURS_SAVED), and a ledger guard compares balances and
 *     entry counts of the employer and both workers before and after;
 *   - worker-dependent charges (ECHP) and consumed withholding refuse.
 *
 * Locating the hours is deliberately strict: anything that makes "the hours
 * this row produced" uncertain (the same SSN twice in the file, another row
 * decided onto the same worker, a later upload or correction for the same
 * employer and month, hours edited since the upload) refuses instead of
 * guessing.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getClient, onAfterCommit, runInTransaction } from "../../storage/transaction-context";
import { withChargePluginsSuppressed, getRequestContext } from "../../middleware/request-context";
import { eventBus, EventType } from "../event-bus";
import { uploadLaunchArguments } from "@shared/s1-imported-upload";
import { readScan, readDecisions, decisionFor } from "../../plugins/wizards/engine/types/bao-verify-workers";
import {
  SchemaInfo,
  WorkerMergeError,
  actorLabel,
  captureLedgerFor,
  displayName,
  employerName,
  ledgerRowsWrittenHere,
  list,
  loadWorker,
  rows,
  workerNoteTypeId,
  type LedgerSnapshot,
  type WorkerRow,
} from "./merge";
import type {
  UploadHoursMoveCharge,
  UploadHoursMoveDestination,
  UploadHoursMovePreview,
  UploadHoursMoveRequest,
  UploadHoursMoveResult,
  UploadHoursMoveRow,
  UploadHoursMoveWithholding,
  WorkerMergeLedgerCheck,
  WorkerMergeMessage,
} from "@shared/worker-merge";

/** Upload types whose rows produce worker_hours this operation understands. */
export const MOVABLE_UPLOAD_TYPES = ["bao_monthly_hours", "bao_monthly_hours_correction"] as const;

/** Days a BAO upload row writes: the reported (Active) row and the FMLA top-up. */
const REPORTED_DAY = 1;
const FMLA_TOP_UP_DAY = 15;

const ECHP_PLUGIN_ID = "sitespecific-bao-echp";
const ECHP_STATUS_CODE = "ECHP";

export interface MoveUploadHoursOptions {
  actorUserId: string | null;
  note: string;
  /** Fingerprint the person approved; the run refuses when it changed. */
  expectedFingerprint?: string;
  /** Reads the upload's mapped rows (default: the upload type's own reader). */
  loadUploadRows?: (wizardId: string, type: string) => Promise<Record<string, any>[]>;
  /** Creates the destination worker (default: worker storage). */
  createWorker?: (name: { given: string | null; family: string | null; displayName: string }) => Promise<{ id: string }>;
  /** Test seam: runs inside the transaction after the rows moved. */
  hooks?: { afterMove?: () => Promise<void> };
}

export type MoveUploadHoursPreviewOptions = Pick<MoveUploadHoursOptions, "loadUploadRows">;

async function defaultLoadUploadRows(wizardId: string, type: string): Promise<Record<string, any>[]> {
  const mod = await import("../../plugins/wizards/engine/types/bao_monthly_hours");
  const wizard = type === "bao_monthly_hours_correction" ? mod.baoMonthlyHoursCorrection : mod.baoMonthlyHours;
  return (await wizard.loadMappedRows(wizardId)).mappedRows;
}

async function defaultCreateWorker(name: { given: string | null; family: string | null; displayName: string }): Promise<{ id: string }> {
  const { storage } = await import("../../storage");
  return storage.workers.createWorkerWithNameParts(name);
}

function ssnDigits(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits || digits.length > 9) return null;
  return digits.padStart(9, "0");
}

function reportedHours(value: unknown): number | null {
  if (value === undefined || value === null || String(value).trim() === "") return 0;
  const n = typeof value === "number" ? value : parseFloat(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function monthLabel(year: number, month: number): string {
  return `${month}/${year}`;
}

function ym(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function money(n: number): string {
  return `$${n.toFixed(2)}`;
}

function workerLock(id: string) {
  return sql`SELECT pg_advisory_xact_lock(hashtextextended(${`worker-merge:${id}`}, 0))`;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

interface HoursRow {
  id: string;
  employer_id: string;
  year: number;
  month: number;
  day: number;
  hours: number | null;
  employment_status_id: string | null;
  status_name: string | null;
  status_code: string | null;
  home: boolean | null;
  row: Record<string, unknown>;
}

interface AllocationRow {
  id: string;
  amount: string;
  worker_ea_id: string;
  consumed_by_payment_id: string | null;
  account_id: string | null;
  row: Record<string, unknown>;
}

interface Plan {
  wizardId: string;
  rowIndex: number;
  employerId: string;
  employerName: string;
  year: number;
  month: number;
  from: WorkerRow;
  to: WorkerRow | null;
  newWorker: { given: string | null; family: string | null; displayName: string } | null;
  hours: HoursRow[];
  charges: UploadHoursMoveCharge[];
  allocation: AllocationRow | null;
  blocks: WorkerMergeMessage[];
  warnings: WorkerMergeMessage[];
  notices: WorkerMergeMessage[];
  manual: WorkerMergeMessage[];
  noteTypeId: string | null;
  digests: Record<string, string>;
}

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function refuse(message: string, status = 409): never {
  throw new WorkerMergeError(message, status);
}

function newWorkerName(to: UploadHoursMoveDestination, uploadRow: Record<string, any>) {
  if (!("newWorker" in to)) return null;
  const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const given = clean(to.newWorker?.given) ?? clean(uploadRow.firstName);
  const family = clean(to.newWorker?.family) ?? clean(uploadRow.lastName);
  if (!given && !family) refuse("Enter a name for the new worker.", 400);
  return { given, family, displayName: [given, family].filter(Boolean).join(" ") };
}

async function buildPlan(
  req: UploadHoursMoveRequest,
  uploadRows: Record<string, any>[],
  wizard: { id: string; type: string; entity_id: string | null; data: any },
  lock: boolean,
): Promise<Plan> {
  const schema = new SchemaInfo();
  const blocks: WorkerMergeMessage[] = [];
  const warnings: WorkerMergeMessage[] = [];
  const notices: WorkerMergeMessage[] = [];
  const manual: WorkerMergeMessage[] = [];
  const data = wizard.data ?? {};
  const rowLabel = `row ${req.rowIndex + 1}`;

  // --- The upload and its row --------------------------------------------
  const employerId = wizard.entity_id;
  if (!employerId) refuse("The upload is not linked to an employer, so its hours cannot be located.");
  const launch = uploadLaunchArguments(data);
  const year = Number(launch.year);
  const month = Number(launch.month);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    refuse("The upload has no work month, so its hours cannot be located.");
  }
  const results = data.processResults;
  if (!results || !Array.isArray(results.rowResults)) {
    refuse("The upload has not been processed, so it has no hours to move.");
  }
  if (data.progress?.process?.status === "in_progress") {
    refuse("The upload is being processed right now. Try again when processing finishes.");
  }
  const rowResult = results.rowResults.find((r: any) => r?.rowIndex === req.rowIndex);
  if (!rowResult) refuse(`The upload has no result for ${rowLabel}.`, 404);
  if (rowResult.status !== "success") {
    refuse(`Upload ${rowLabel} was ${rowResult.status === "skipped" ? "left out of" : "not posted by"} the upload, so it has no hours to move.`);
  }
  if (typeof rowResult.message === "string" && /\bhours: /.test(rowResult.message)) {
    refuse(`Hours for upload ${rowLabel} were not recorded (${rowResult.message}). There is nothing to move.`);
  }
  const uploadRow = uploadRows[req.rowIndex];
  if (!uploadRow) refuse(`The uploaded file has no ${rowLabel}.`, 404);
  const ssn = ssnDigits(uploadRow.ssn);
  const reported = reportedHours(uploadRow.numberOfHours);
  if (reported === null) refuse(`Upload ${rowLabel} has unreadable hours (${uploadRow.numberOfHours}).`);

  // Other rows in the same upload that post to the same month for the same
  // worker would share these hours rows: the month then holds only the last
  // row's hours, so which hours "this row" produced is unknowable.
  if (ssn) {
    const others = uploadRows
      .map((r, i) => ({ i, d: ssnDigits(r?.ssn) }))
      .filter((r) => r.i !== req.rowIndex && r.d === ssn);
    if (others.length) {
      refuse(`The same SSN appears on ${others.map((o) => `row ${o.i + 1}`).join(", ")} of this upload, so the month's hours cannot be attributed to ${rowLabel} alone. Correct the hours by hand.`);
    }
  }
  const scan = readScan(data);
  const decisions = readDecisions(data);
  const decidedWorker = (rowIndex: number): string | null => {
    const scanned = scan?.rows.find((r) => r.rowIndex === rowIndex);
    const d = scanned ? decisionFor(scanned, decisions) : null;
    return d && (d.decision === "use_existing" || d.decision === "ssn_changed") && d.workerId ? d.workerId : null;
  };
  // A later upload or correction for the same employer and month rewrote
  // the month's hours: they are no longer this row's.
  const siblings = await rows<{ id: string; type: string; data: any }>(sql`
    SELECT id, type, data FROM wizards
    WHERE entity_id = ${employerId} AND id <> ${wizard.id} AND type IN (${list([...MOVABLE_UPLOAD_TYPES])})`);
  const ownCompleted = results.completedAt ? String(results.completedAt) : null;
  for (const s of siblings) {
    const l = uploadLaunchArguments(s.data);
    if (Number(l.year) !== year || Number(l.month) !== month) continue;
    if (s.data?.progress?.process?.status === "in_progress") {
      refuse(`Another upload for ${monthLabel(year, month)} at this employer is being processed right now. Try again when it finishes.`);
    }
    const other = s.data?.processResults;
    if (!other) continue;
    const otherCompleted = other.completedAt ? String(other.completedAt) : null;
    if (!ownCompleted || !otherCompleted || otherCompleted > ownCompleted) {
      refuse(`A later ${s.type === "bao_monthly_hours_correction" ? "correction" : "upload"} for ${monthLabel(year, month)} at this employer may have replaced these hours, so they can no longer be attributed to ${rowLabel}. Correct the hours by hand.`);
    }
  }

  // --- Workers ------------------------------------------------------------
  const toId = "workerId" in req.to ? req.to.workerId : null;
  if (toId && toId === req.fromWorkerId) refuse("Choose a different worker to move the hours to.", 400);
  const newWorker = newWorkerName(req.to, uploadRow);
  if (lock) {
    const ids = [req.fromWorkerId, ...(toId ? [toId] : [])];
    await getClient().execute(sql`
      SELECT c.id FROM contacts c JOIN workers w ON w.contact_id = c.id
      WHERE w.id IN (${list(ids)}) ORDER BY c.id FOR UPDATE OF c`);
  }
  const from = await loadWorker(req.fromWorkerId, lock);
  if (!from) refuse("The worker the row was attached to was not found.", 404);
  const to = toId ? await loadWorker(toId, lock) : null;
  if (toId && !to) refuse("The worker to move the hours to was not found.", 404);

  // Effective worker of every row that may have posted hours, using the
  // processing rules: a Verify "use existing" decision wins, otherwise the
  // row's SSN matched a worker's canonical SSN. (Other worker identifiers
  // are never SSN provenance.) The row must have resolved to `from`, and no
  // other row may have: they would share the same month's hours rows.
  const rowSsns = uploadRows.map((r) => ssnDigits(r?.ssn));
  const ssnOwners = new Map<string, string>();
  const lookup = [...new Set(rowSsns.filter((d): d is string => !!d))];
  if (lookup.length) {
    for (const w of await rows<{ id: string; ssn: string }>(sql`SELECT id, ssn FROM workers WHERE ssn IN (${list(lookup)})`)) {
      ssnOwners.set(w.ssn, w.id);
    }
  }
  const effectiveWorker = (rowIndex: number): string | null => {
    const decided = decidedWorker(rowIndex);
    if (decided) return decided;
    const d = rowSsns[rowIndex];
    return d ? ssnOwners.get(d) ?? null : null;
  };
  if (effectiveWorker(req.rowIndex) !== from.id) {
    refuse(`Upload ${rowLabel} was not posted to ${displayName(from)}: the row's SSN does not belong to that worker and no Verify Workers decision chose them.`);
  }
  const statusOf = new Map<number, string>(results.rowResults.map((r: any) => [r?.rowIndex, r?.status]));
  const sharing = uploadRows
    .map((_, i) => i)
    .filter((i) => i !== req.rowIndex && statusOf.get(i) !== "skipped" && effectiveWorker(i) === from.id);
  if (sharing.length) {
    refuse(`${sharing.map((i) => `Row ${i + 1}`).join(", ")} of this upload ${sharing.length === 1 ? "was" : "were"} also posted to ${displayName(from)}, so the month's hours cannot be attributed to ${rowLabel} alone. Correct the hours by hand.`);
  }

  // --- The hours rows -----------------------------------------------------
  const hasStatus = await schema.has("options_employment_status");
  const hours = await rows<HoursRow>(sql`
    SELECT h.id, h.employer_id, h.year, h.month, h.day, h.hours, h.employment_status_id, h.home,
           ${hasStatus ? sql`s.name` : sql`NULL::text`} AS status_name,
           ${hasStatus ? sql`s.code` : sql`NULL::text`} AS status_code,
           to_jsonb(h.*) AS row
    FROM worker_hours h
    ${hasStatus ? sql`LEFT JOIN options_employment_status s ON s.id = h.employment_status_id` : sql``}
    WHERE h.worker_id = ${from.id} AND h.employer_id = ${employerId} AND h.year = ${year} AND h.month = ${month}
    ORDER BY h.day, h.id
    ${lock ? sql`FOR UPDATE OF h` : sql``}`);
  if (!hours.length) {
    refuse(`${displayName(from)} has no hours for ${monthLabel(year, month)} at this employer, so there is nothing to move.`);
  }
  const unexpected = hours.filter((h) => h.day !== REPORTED_DAY && h.day !== FMLA_TOP_UP_DAY);
  if (unexpected.length) {
    refuse(`${displayName(from)} has hours for ${monthLabel(year, month)} dated on day ${unexpected.map((h) => h.day).join(", ")}, which an upload never writes. They cannot be attributed to ${rowLabel}; correct the hours by hand.`);
  }
  const reportedRow = hours.find((h) => h.day === REPORTED_DAY);
  if (!reportedRow) {
    refuse(`${displayName(from)}'s hours for ${monthLabel(year, month)} have no reported (day 1) row, so they were not written by this upload as-is.`);
  }
  if (Math.abs(Number(reportedRow.hours ?? 0) - reported) > 0.005) {
    refuse(`${displayName(from)} has ${Number(reportedRow.hours ?? 0)} reported hours for ${monthLabel(year, month)}, but ${rowLabel} reported ${reported}. The hours were changed after the upload; correct them by hand.`);
  }
  const employer = await employerName(employerId);

  // --- Collision on the destination --------------------------------------
  if (to) {
    const clash = await rows<{ day: number; hours: number | null; row: any }>(sql`
      SELECT day, hours, to_jsonb(h.*) AS row FROM worker_hours h
      WHERE worker_id = ${to.id} AND employer_id = ${employerId} AND year = ${year} AND month = ${month}
      ORDER BY day, id`);
    if (clash.length) {
      const total = clash.reduce((n, r) => n + Number(r.hours ?? 0), 0);
      blocks.push({ code: "collision", table: "worker_hours",
        message: `${displayName(to)} already has hours for ${monthLabel(year, month)} at ${employer} (${total} hours). Moving would combine two reports for the same month; correct ${displayName(to)}'s hours first.` });
    }
  }

  // --- Ledger entries recorded against the moving rows --------------------
  const ids = hours.map((h) => h.id);
  const charges: UploadHoursMoveCharge[] = [];
  if (await schema.has("ledger", "reference_id") && await schema.has("ledger_ea")) {
    const hasPlugin = await schema.has("ledger", "charge_plugin");
    const hasAccounts = await schema.has("ledger_accounts");
    const found = await rows<{ id: string; plugin: string | null; amount: string; entity_type: string; entity_id: string; account: string | null; reference_id: string }>(sql`
      SELECT l.id, ${hasPlugin ? sql`l.charge_plugin` : sql`NULL::text`} AS plugin, l.amount::text AS amount,
             ea.entity_type, ea.entity_id, l.reference_id,
             ${hasAccounts ? sql`(SELECT a.name FROM ledger_accounts a WHERE a.id = ea.account_id)` : sql`NULL::text`} AS account
      FROM ledger l JOIN ledger_ea ea ON ea.id = l.ea_id
      WHERE l.reference_id IN (${list(ids)})
      ORDER BY l.id`);
    for (const f of found) {
      const h = hours.find((x) => x.id === f.reference_id);
      const onWorker = f.entity_type === "worker" || f.entity_type === "contact";
      const owner = f.entity_id === from.id || f.entity_id === from.contact_id ? displayName(from)
        : f.entity_id === employerId ? employer : f.entity_id;
      const workerDependent = f.plugin === ECHP_PLUGIN_ID || onWorker;
      charges.push({
        ledgerId: f.id, chargePlugin: f.plugin ?? "unknown", amount: f.amount, accountName: f.account ?? "Account", owner,
        kind: workerDependent ? "worker-dependent" : "employer",
        message: workerDependent
          ? `${f.plugin === ECHP_PLUGIN_ID ? "ECHP charge" : "Charge"} of ${money(Number(f.amount))} on ${owner}'s ${f.account ?? "account"} for the day ${h?.day ?? "?"} hours. It depends on ${displayName(from)}'s election and buildup threshold, so moving the hours would leave it wrong. Correct it by hand first.`
          : `Employer charge of ${money(Number(f.amount))} on ${owner}'s ${f.account ?? "account"}. It stays exactly as posted.`,
      });
    }
    const dependent = charges.filter((c) => c.kind === "worker-dependent");
    if (dependent.length) {
      blocks.push({ code: "worker-dependent-charge", table: "ledger",
        message: `${dependent.length} worker-dependent charge${dependent.length === 1 ? "" : "s"} (${money(dependent.reduce((n, c) => n + Number(c.amount), 0))}) ${dependent.length === 1 ? "was" : "were"} posted for these hours. A move never changes the ledger; reverse or correct ${dependent.length === 1 ? "it" : "them"} by hand first.` });
    }
    const employerCharges = charges.filter((c) => c.kind === "employer");
    if (employerCharges.length) {
      notices.push({ code: "employer-charges",
        message: `${employerCharges.length} employer charge${employerCharges.length === 1 ? "" : "s"} (${money(employerCharges.reduce((n, c) => n + Number(c.amount), 0))}) for these hours stay${employerCharges.length === 1 ? "s" : ""} exactly as posted. The employer balance does not change.` });
    }
  }
  const echpRows = hours.filter((h) => h.status_code === ECHP_STATUS_CODE && !charges.some((c) => c.chargePlugin === ECHP_PLUGIN_ID));
  if (echpRows.length) {
    warnings.push({ code: "echp-hours",
      message: `These are ECHP hours. No ECHP charge was posted for them; the ECHP price depends on the worker's election and buildup threshold, and it is not recalculated by the move. Review ECHP for ${to ? displayName(to) : "the new worker"} afterwards.` });
    manual.push({ code: "echp-review", message: "Review ECHP charges for the destination worker." });
  }

  // --- Stored withholding -------------------------------------------------
  let allocation: AllocationRow | null = null;
  if (await schema.has("sitespecific_bao_withholding_allocations")) {
    const [a] = await rows<AllocationRow>(sql`
      SELECT a.id, a.amount::text AS amount, a.worker_ea_id, a.consumed_by_payment_id,
             (SELECT ea.account_id FROM ledger_ea ea WHERE ea.id = a.worker_ea_id) AS account_id,
             to_jsonb(a.*) AS row
      FROM sitespecific_bao_withholding_allocations a
      WHERE a.wizard_id = ${wizard.id} AND a.worker_id = ${from.id}
      ${lock ? sql`FOR UPDATE OF a` : sql``}`);
    allocation = a ?? null;
    if (allocation?.consumed_by_payment_id) {
      blocks.push({ code: "withholding-consumed", table: "sitespecific_bao_withholding_allocations",
        message: `This upload's withholding for ${displayName(from)} (${money(Number(allocation.amount))}) has already been consumed by a payment. Void that payment before moving these hours.` });
    } else if (allocation) {
      if (to) {
        const [dup] = await rows<{ n: number }>(sql`
          SELECT count(*)::int AS n FROM sitespecific_bao_withholding_allocations WHERE wizard_id = ${wizard.id} AND worker_id = ${to.id}`);
        if (Number(dup?.n ?? 0) > 0) {
          blocks.push({ code: "withholding-collision", table: "sitespecific_bao_withholding_allocations",
            message: `${displayName(to)} already has withholding stored for this upload. Correct the upload's withholding first.` });
        }
      }
      if (!allocation.account_id) {
        blocks.push({ code: "withholding-account", table: "sitespecific_bao_withholding_allocations",
          message: "The stored withholding's worker account was not found, so it cannot follow the hours." });
      } else {
        notices.push({ code: "withholding-moves",
          message: `The withholding stored for this row (${money(Number(allocation.amount))}, not yet paid) moves with the hours to ${to ? displayName(to) : "the new worker"}.` });
      }
    }
  }

  // --- Things the move does not change -----------------------------------
  if (await schema.has("worker_wsh", "date")) {
    const start = `${ym(year, month)}-01`;
    const [w] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM worker_wsh
      WHERE worker_id = ${from.id} AND date >= ${start}::date AND date < (${start}::date + interval '1 month')`);
    if (Number(w?.n ?? 0) > 0) {
      manual.push({ code: "work-status", message: `${displayName(from)} has a work status entry for ${monthLabel(year, month)} that uploads write from reported statuses. It is not moved; review it.` });
    }
  }
  if (reportedRow.home || hours.some((h) => h.home)) {
    notices.push({ code: "home-employer", message: "These hours are flagged as the home employer. Both workers' home employer is recalculated." });
  }
  notices.push({ code: "recalculate",
    message: `Employment summaries and benefit eligibility are recalculated for both workers from ${monthLabel(year, month)} onward.` });
  if (newWorker) {
    notices.push({ code: "new-worker", message: `A new worker "${newWorker.displayName}" is created without an SSN.` });
  }

  const noteTypeId = await workerNoteTypeId(schema);
  if (!noteTypeId) blocks.push({ code: "note-type", message: "No note type applies to worker records, so the move notes cannot be written. Add a worker note type first." });

  const digests: Record<string, string> = {
    hours: digest(hours.map((h) => h.row)),
    charges: digest(charges.map((c) => [c.ledgerId, c.amount, c.kind])),
    allocation: digest(allocation?.row ?? null),
    workers: digest([from, to, newWorker]),
    rowResult: digest([rowResult, uploadRow.ssn ?? null, uploadRow.numberOfHours ?? null]),
  };
  if (to) {
    const [c] = await rows<{ d: string }>(sql`
      SELECT md5(coalesce(string_agg(to_jsonb(t.*)::text, '|' ORDER BY to_jsonb(t.*)::text), '')) AS d
      FROM worker_hours t WHERE worker_id = ${to.id} AND employer_id = ${employerId} AND year = ${year} AND month = ${month}`);
    digests.destination = c?.d ?? "";
  }

  return {
    wizardId: wizard.id, rowIndex: req.rowIndex, employerId, employerName: employer, year, month,
    from, to, newWorker, hours, charges, allocation, blocks, warnings, notices, manual, noteTypeId, digests,
  };
}

function fingerprintOf(plan: Plan): string {
  return createHash("sha256").update(JSON.stringify({
    wizardId: plan.wizardId, rowIndex: plan.rowIndex,
    from: plan.from.id, to: plan.to?.id ?? null, newWorker: plan.newWorker,
    digests: Object.keys(plan.digests).sort().map((k) => [k, plan.digests[k]]),
    plan: { blocks: plan.blocks, warnings: plan.warnings, notices: plan.notices, manual: plan.manual },
  })).digest("hex");
}

async function ledgerFor(plan: Plan, schema: SchemaInfo, extraWorker?: { id: string; label: string }): Promise<LedgerSnapshot> {
  const ids = [plan.from.id, plan.from.contact_id, plan.employerId];
  if (plan.to) ids.push(plan.to.id, plan.to.contact_id);
  if (extraWorker) ids.push(extraWorker.id);
  return captureLedgerFor(ids, schema, (r) =>
    r.entity_id === plan.from.id ? displayName(plan.from)
      : plan.to && r.entity_id === plan.to.id ? displayName(plan.to)
      : extraWorker && r.entity_id === extraWorker.id ? extraWorker.label
      : r.entity_id === plan.from.contact_id || r.entity_id === plan.to?.contact_id ? "Worker contact"
      : r.employer_name ?? r.entity_id);
}

function rowsOf(plan: Plan): UploadHoursMoveRow[] {
  return plan.hours.map((h) => ({
    hoursId: h.id, employerId: h.employer_id, employerName: plan.employerName, year: h.year, month: h.month, day: h.day,
    hours: Number(h.hours ?? 0), employmentStatusId: h.employment_status_id, employmentStatusName: h.status_name,
    fmlaTopUp: h.day === FMLA_TOP_UP_DAY,
  }));
}

function withholdingOf(plan: Plan): UploadHoursMoveWithholding | null {
  if (!plan.allocation) return null;
  return {
    allocationId: plan.allocation.id, amount: plan.allocation.amount,
    consumedByPaymentId: plan.allocation.consumed_by_payment_id, moves: !plan.allocation.consumed_by_payment_id,
  };
}

async function loadWizard(wizardId: string, lock: boolean) {
  const [wizard] = await rows<{ id: string; type: string; entity_id: string | null; data: any }>(sql`
    SELECT id, type, entity_id, data FROM wizards WHERE id = ${wizardId} ${lock ? sql`FOR SHARE` : sql``}`);
  if (!wizard) refuse("The upload was not found.", 404);
  if (!(MOVABLE_UPLOAD_TYPES as readonly string[]).includes(wizard.type)) {
    refuse("Only rows from monthly hours uploads can be moved this way.", 422);
  }
  return wizard;
}

function validateRequest(req: UploadHoursMoveRequest): void {
  if (!req?.wizardId) refuse("Choose the upload.", 400);
  if (!Number.isInteger(req.rowIndex) || req.rowIndex < 0) refuse("Choose the upload row.", 400);
  if (!req.fromWorkerId) refuse("Choose the worker the row was attached to.", 400);
  if (!req.to || (!("workerId" in req.to) && !("newWorker" in req.to))) refuse("Choose where the hours go.", 400);
  if ("workerId" in req.to && !req.to.workerId) refuse("Choose the worker to move the hours to.", 400);
}

async function uploadRowsFor(req: UploadHoursMoveRequest, loader: MoveUploadHoursOptions["loadUploadRows"]) {
  const wizard = await runInTransaction(() => loadWizard(req.wizardId, false));
  try {
    return await (loader ?? defaultLoadUploadRows)(wizard.id, wizard.type);
  } catch (error) {
    refuse(`The uploaded file could not be read: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

/** Read-only preview: the same plan the run applies. */
export async function previewUploadHoursMove(
  req: UploadHoursMoveRequest,
  options: MoveUploadHoursPreviewOptions = {},
): Promise<UploadHoursMovePreview> {
  validateRequest(req);
  const uploadRows = await uploadRowsFor(req, options.loadUploadRows);
  return runInTransaction(async () => {
    const wizard = await loadWizard(req.wizardId, false);
    const plan = await buildPlan(req, uploadRows, wizard, false);
    const ledger = await ledgerFor(plan, new SchemaInfo());
    return {
      wizardId: plan.wizardId, rowIndex: plan.rowIndex, employerId: plan.employerId, employerName: plan.employerName,
      year: plan.year, month: plan.month,
      from: { id: plan.from.id, name: displayName(plan.from), siriusId: plan.from.sirius_id },
      to: plan.to
        ? { id: plan.to.id, name: displayName(plan.to), siriusId: plan.to.sirius_id, created: false }
        : { id: null, name: plan.newWorker?.displayName ?? "New worker", siriusId: null, created: true },
      rows: rowsOf(plan),
      totalHours: plan.hours.reduce((n, h) => n + Number(h.hours ?? 0), 0),
      months: [ym(plan.year, plan.month)],
      charges: plan.charges,
      withholding: withholdingOf(plan),
      blocks: plan.blocks, warnings: plan.warnings, notices: plan.notices, manual: plan.manual,
      // A move writes no ledger rows, so the projected balances are today's.
      balancesBefore: ledger.balances,
      balancesAfter: ledger.balances,
      balancesMatch: true,
      fingerprint: fingerprintOf(plan),
      canMove: plan.blocks.length === 0,
    };
  });
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function homeEmployerOf(workerId: string): Promise<string | null> {
  const found = await rows<{ employer_id: string; home: boolean | null }>(sql`
    SELECT DISTINCT ON (employer_id) employer_id, home FROM worker_hours
    WHERE worker_id = ${workerId} ORDER BY employer_id, year DESC, month DESC, day DESC`);
  return found.find((r) => r.home === true)?.employer_id ?? null;
}

export function moveNoteText(input: {
  direction: "from" | "to"; otherName: string; otherSiriusId: string | null; hours: number; monthLabel: string;
  employerName: string; rowNumber: number; movedBy: string; movedOn: string; reason: string;
}): string {
  const other = `${input.otherName} (Sirius ID ${input.otherSiriusId ?? "none"})`;
  return (input.direction === "from"
    ? `Moved ${input.hours} hours for ${input.monthLabel} at ${input.employerName} (upload row ${input.rowNumber}) from this worker to ${other}. `
    : `Received ${input.hours} hours for ${input.monthLabel} at ${input.employerName} (upload row ${input.rowNumber}) from ${other}. `) +
    `Moved by ${input.movedBy} on ${input.movedOn}. Reason: ${input.reason}`;
}

export async function runUploadHoursMove(
  req: UploadHoursMoveRequest,
  options: MoveUploadHoursOptions,
): Promise<UploadHoursMoveResult> {
  validateRequest(req);
  const note = (options.note ?? "").trim();
  if (!note) refuse("A reason is required.", 400);
  const uploadRows = await uploadRowsFor(req, options.loadUploadRows);

  return withChargePluginsSuppressed(() => runInTransaction(async () => {
    const client = getClient();
    const log: string[] = [];
    const schema = new SchemaInfo();
    await client.execute(sql`SET LOCAL lock_timeout = '10s'`);
    const toId = "workerId" in req.to ? req.to.workerId : null;
    for (const id of [req.fromWorkerId, ...(toId ? [toId] : [])].sort()) await client.execute(workerLock(id));
    // Payments take this key before consuming an upload's withholding.
    await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`bao_withholding:${req.wizardId}`}, 0))`);
    log.push("Locked workers and the upload's withholding");

    const wizard = await loadWizard(req.wizardId, true);
    const plan = await buildPlan(req, uploadRows, wizard, true);
    const fingerprint = fingerprintOf(plan);
    if (options.expectedFingerprint && options.expectedFingerprint !== fingerprint) {
      refuse("The records changed since the preview. Nothing was moved; review the new preview.");
    }
    if (plan.blocks.length) refuse(`Move refused: ${plan.blocks.map((b) => b.message).join(" ")}`);
    const before = await ledgerFor(plan, schema);
    log.push(`Ledger baseline: ${before.balances.length} accounts, ${before.rows} entries`);

    // Destination (created inside this transaction when asked).
    let to: WorkerRow;
    if (plan.to) {
      to = plan.to;
    } else {
      const created = await (options.createWorker ?? defaultCreateWorker)(plan.newWorker!);
      await client.execute(workerLock(created.id));
      const loaded = await loadWorker(created.id, true);
      if (!loaded) refuse("The new worker could not be created. Nothing was moved.");
      to = loaded;
      log.push(`Created worker ${to.id}`);
    }
    const from = plan.from;
    const fromName = displayName(from);
    const toName = displayName(to);
    const homeBefore = { from: await homeEmployerOf(from.id), to: await homeEmployerOf(to.id) };

    // 1. Move the hours rows (raw SQL: no HOURS_SAVED, no charges).
    const ids = plan.hours.map((h) => h.id);
    const moved: any = await client.execute(sql`
      UPDATE worker_hours SET worker_id = ${to.id} WHERE id IN (${list(ids)}) AND worker_id = ${from.id}`);
    if (Number(moved.rowCount ?? 0) !== ids.length) refuse("The hours changed during the move. Nothing was moved.");
    log.push(`Moved ${ids.length} worker_hours rows`);

    // 2. Unpaid stored withholding follows the hours.
    const allowedEaIds: string[] = [];
    let withholdingMoved = false;
    if (plan.allocation) {
      const accountId = plan.allocation.account_id!;
      let [ea] = await rows<{ id: string }>(sql`
        SELECT id FROM ledger_ea WHERE account_id = ${accountId} AND entity_id = ${to.id}`);
      if (!ea) {
        [ea] = await rows<{ id: string }>(sql`
          INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES (${accountId}, 'worker', ${to.id}) RETURNING id`);
        allowedEaIds.push(ea.id);
        log.push(`Opened an empty withholding account ${ea.id} for ${toName}`);
      }
      const a: any = await client.execute(sql`
        UPDATE sitespecific_bao_withholding_allocations SET worker_id = ${to.id}, worker_ea_id = ${ea.id}
        WHERE id = ${plan.allocation.id} AND worker_id = ${from.id} AND consumed_by_payment_id IS NULL`);
      if (Number(a.rowCount ?? 0) !== 1) refuse("The upload's withholding changed during the move. Nothing was moved.");
      withholdingMoved = true;
      log.push(`Moved withholding allocation ${plan.allocation.id}`);
    }

    if (options.hooks?.afterMove) await options.hooks.afterMove();

    // 3. Recompute derived data for both workers.
    if (await schema.has("denorm")) {
      const { enqueueDenormInvalidations } = await import("../../storage/system/denorm-invalidation");
      const configs = await rows<{ config_id: string }>(sql`SELECT DISTINCT config_id FROM denorm WHERE entity_type = 'worker'`);
      const seeds = configs.flatMap((c) => [from.id, to.id].map((entityId) => ({ entityId, entityType: "worker", configId: c.config_id })));
      await enqueueDenormInvalidations(seeds);
      log.push(`Queued ${seeds.length} computed summaries for recalculation`);
    }
    if (await schema.has("trust_wmb_scan_queue") && await schema.has("trust_wmb_scan_status")) {
      try {
        const { storage } = await import("../../storage");
        for (const id of [from.id, to.id]) await storage.wmbScanQueue.invalidateWorkerScans(id);
      } catch (error) {
        refuse(`Benefit scans could not be reset: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const homeAfter = { from: await homeEmployerOf(from.id), to: await homeEmployerOf(to.id) };

    // 4. Ledger guard.
    const after = await ledgerFor(plan, schema, { id: to.id, label: toName });
    const written = await ledgerRowsWrittenHere(schema, allowedEaIds);
    const comparable = (s: LedgerSnapshot) => JSON.stringify(s.balances
      .filter((b) => !(allowedEaIds.includes(b.eaId) && b.entryCount === 0))
      .map((b) => [b.eaId, b.balance, b.entryCount]));
    const unchanged = written === 0 && after.rows === before.rows && comparable(after) === comparable(before);
    if (!unchanged) refuse("The ledger changed during the move, so everything was rolled back. Nothing was moved.");
    const ledger: WorkerMergeLedgerCheck = {
      ledgerRowsBefore: before.rows, ledgerRowsAfter: after.rows,
      balancesBefore: before.balances, balancesAfter: after.balances, unchanged,
    };
    log.push("Ledger unchanged");

    // 5. Notes on both workers + audit entries.
    const context = getRequestContext();
    const movedBy = await actorLabel(options.actorUserId);
    const movedAt = new Date();
    const movedOn = movedAt.toISOString().slice(0, 10);
    const totalHours = plan.hours.reduce((n, h) => n + Number(h.hours ?? 0), 0);
    const common = { hours: totalHours, monthLabel: monthLabel(plan.year, plan.month), employerName: plan.employerName,
      rowNumber: plan.rowIndex + 1, movedBy, movedOn, reason: note };
    const meta = { uploadHoursMove: { wizardId: plan.wizardId, rowIndex: plan.rowIndex, fromWorkerId: from.id, toWorkerId: to.id, hoursIds: ids } };
    const writeNote = async (workerId: string, subject: string, body: string) => {
      const [row] = await rows<{ id: string }>(sql`
        INSERT INTO entity_notes (context_id, entity_id, type_id, subject, body, data, user_id)
        VALUES ('worker', ${workerId}, ${plan.noteTypeId}, ${subject}, ${body}, ${JSON.stringify(meta)}::jsonb, ${options.actorUserId})
        RETURNING id`);
      return row.id;
    };
    const fromNote = await writeNote(from.id, `Moved upload hours to ${toName}`,
      moveNoteText({ ...common, direction: "from", otherName: toName, otherSiriusId: to.sirius_id }));
    const toNote = await writeNote(to.id, `Received upload hours from ${fromName}`,
      moveNoteText({ ...common, direction: "to", otherName: fromName, otherSiriusId: from.sirius_id }));

    const result: UploadHoursMoveResult = {
      wizardId: plan.wizardId, rowIndex: plan.rowIndex, employerId: plan.employerId, year: plan.year, month: plan.month,
      fromWorkerId: from.id, toWorkerId: to.id, toWorkerCreated: !plan.to, fromName, toName,
      movedHoursIds: ids, totalHours, withholdingMoved, movedAt: movedAt.toISOString(), movedBy, note, ledger,
      noteIds: { from: fromNote, to: toNote }, warnings: plan.warnings, manual: plan.manual, log,
    };
    if (await schema.has("winston_logs")) {
      const auditMeta = JSON.stringify({
        report: { ...result, log: undefined },
        preview: { fingerprint, blocks: plan.blocks, warnings: plan.warnings, notices: plan.notices },
        snapshots: { hours: plan.hours.map((h) => h.row), withholding: plan.allocation?.row ?? null, charges: plan.charges },
        log,
      });
      for (const [workerId, message] of [
        [from.id, `Moved ${totalHours} upload hours for ${common.monthLabel} at ${plan.employerName} to ${toName}`],
        [to.id, `Received ${totalHours} upload hours for ${common.monthLabel} at ${plan.employerName} from ${fromName}`],
      ] as const) {
        await client.execute(sql`
          INSERT INTO winston_logs (level, source, module, operation, entity_id, host_entity_id, message, description, user_id, user_email, ip_address, meta)
          VALUES ('info', 'storage', 'worker', 'move-upload-hours', ${workerId}, ${workerId}, ${message},
                  ${`${message} (upload ${plan.wizardId}, row ${plan.rowIndex + 1}). Reason: ${note}`},
                  ${options.actorUserId ?? context?.userId ?? null}, ${context?.userEmail ?? null}, ${context?.ipAddress ?? null},
                  ${auditMeta}::jsonb)`);
      }
    }

    // 6. After commit: notes, benefit rescans for every affected month, and
    // home-employer changes (no HOURS_SAVED: that would run charges).
    const hoursMonth = { year: plan.year, month: plan.month };
    const effectiveYmd = `${ym(plan.year, plan.month)}-01`;
    onAfterCommit(() => {
      for (const noteId of [fromNote, toNote]) {
        void eventBus.emit(EventType.ENTITY_NOTE_SAVE_AFTER, { noteId }).catch(() => undefined);
      }
      for (const [workerId, prev, next] of [[from.id, homeBefore.from, homeAfter.from], [to.id, homeBefore.to, homeAfter.to]] as const) {
        if (prev === next) continue;
        void eventBus.emit(EventType.WORKER_EMPLOYMENT_SAVED, {
          workerId, previousHomeEmployerId: prev, newHomeEmployerId: next, effectiveYmd,
        }).catch(() => undefined);
      }
      void (async () => {
        const { affectedMonthsForHours, enqueueWorkerMonths } = await import("../wmb-auto-rescan");
        const months = await affectedMonthsForHours(hoursMonth);
        for (const workerId of [from.id, to.id]) {
          await enqueueWorkerMonths(workerId, months, "upload_hours_moved", "worker_update");
        }
      })().catch(() => undefined);
    });
    return result;
  }));
}

