/**
 * Builds the per-mode walkthrough pages from the evidence the runner wrote:
 *   docs/duplicate-workers-walkthrough/evidence-<mode>.json  ->  <mode>.md
 *
 * Run: npx tsx scripts/oneoffs/report-duplicate-workers-walkthrough.ts
 * (reads only the local evidence JSON).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { UPLOAD_ROWS, WALKTHROUGH } from "./seed-duplicate-workers-walkthrough";

const DIR = "docs/duplicate-workers-walkthrough";
const MODES = { post_and_flag: "Post and flag", stop_and_resolve: "Stop and resolve" } as const;
const ID_TYPE: Record<string, string> = {
  "system:ssn-reported-unconfirmed": "Reported SSN (unconfirmed)",
  "system:ssn-incorrectly-reported": "Incorrectly reported SSN",
  "system:ssn-previous": "Previous SSN",
  "system:alternate-tax-id": "Alternate tax ID",
};

const cell = (s: unknown) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const money = (s: string | number) => `$${Number(s).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const last4 = (v: string | null | undefined) => (v ? `ending ${String(v).slice(-4)}` : "none");

function summaryBar(s: any, blocker: string | null): string {
  const by = Object.entries(s.byScenario ?? {}).map(([k, v]) => `${k === "new_worker" ? "Possible existing worker" : `Scenario ${k}`}: ${v}`).join(" · ");
  return [
    `| Flagged rows | By scenario | Hours | Dollars | Worker-dependent rows | Rows blocking the upload |`,
    `|---|---|---|---|---|---|`,
    `| ${s.flaggedRows} | ${by} | ${s.hours} | ${money(s.dollars)} | ${s.workerDependentRows} | ${s.blockingRows} |`,
    blocker ? `\nBlocker message shown on Verify Workers: _${blocker}_` : "",
  ].join("\n");
}

function build(mode: keyof typeof MODES): string | null {
  const path = `${DIR}/evidence-${mode}.json`;
  if (!existsSync(path)) return null;
  const e = JSON.parse(readFileSync(path, "utf8"));
  const staffRows: any[] = e.staffVerifyInitial.rows;
  const finalRows: any[] = e.staffVerifyBeforeProcess?.rows ?? staffRows;
  const empRows: any[] = e.employerVerify.rows;
  const reviews: any[] = e.reviewItemsAfterProcess ?? [];
  const out: string[] = [];
  out.push(`# Duplicate workers walkthrough: ${MODES[mode]} (\`${mode}\`)`);
  out.push("");
  out.push(`Run ${e.ranAt.slice(0, 16).replace("T", " ")} UTC in development, generated from \`evidence-${mode}.json\`. Test employer **${WALKTHROUGH.employerName}**, upload month November ${WALKTHROUGH.workYear}, ${UPLOAD_ROWS.length} rows of 100 Active hours each at $6.00/hour. All names and numbers are fictional.`);
  out.push("");
  out.push("## Summary bar (Verify Workers, as first shown)");
  out.push("");
  out.push(summaryBar(e.staffVerifyInitial.summary, e.staffVerifyInitial.processBlocker));
  out.push("");
  if (e.blockedContinueAttempt) {
    out.push(`Employer tried to continue past Verify Workers while rows were stopped: HTTP ${e.blockedContinueAttempt.status}, "${e.blockedContinueAttempt.message}"; the upload stayed on the "${e.blockedContinueAttempt.currentStepAfter}" step.`);
    out.push("");
  }
  if (e.staffVerifyBeforeProcess) {
    out.push("After the staff decisions listed below, just before Process:");
    out.push("");
    out.push(summaryBar(e.staffVerifyBeforeProcess.summary, e.staffVerifyBeforeProcess.processBlocker));
    out.push("");
  }

  out.push("## Row panels");
  out.push("");
  out.push("Each panel is the impact panel staff saw when Verify Workers first ran, followed by what actually happened. Row 12 (Edna Exact) matched exactly and is not flagged.");
  out.push("");
  for (let i = 0; i < UPLOAD_ROWS.length; i++) {
    const up = UPLOAD_ROWS[i];
    const r = staffRows.find((x) => x.rowIndex === i);
    const fin = finalRows.find((x) => x.rowIndex === i);
    const emp = empRows.find((x) => x.rowIndex === i);
    out.push(`### Row ${i + 1}: ${up.case}`);
    out.push("");
    out.push(`File: ${up.first} ${up.last}, SSN ${last4(up.ssn.replace(/\D/g, ""))}, DOB ${up.dob}. ${up.expect}`);
    out.push("");
    if (!r) { out.push("Not flagged: posted as an exact match.\n"); continue; }
    const im = r.impact;
    out.push(`| | ${cell(r.scenarioLabel)}${r.level ? ` (${r.level} match)` : ""}${r.stopped ? " · **stopped**" : ""} |`);
    out.push(`|---|---|`);
    out.push(`| Reasons | ${cell((r.reasons ?? []).join("; "))} |`);
    out.push(`| Worker record | ${cell((im.workerRecord ?? []).join("; "))} |`);
    out.push(`| Hours | ${cell(im.hours)} |`);
    out.push(`| Benefits | ${cell(im.benefits)} |`);
    out.push(`| Employer balance | ${cell(im.employerBalance)} |`);
    out.push(`| Follow-up | ${cell(im.followUp ?? "None")} |`);
    if (im.stop) out.push(`| Why it stops | ${cell(im.stop.reason)} ${cell(im.stop.resolve)} |`);
    if (emp) out.push(`| Employer sees | ${cell(emp.scenarioLabel)}; note: ${cell(emp.employerNote ?? "none")}; workers offered: ${emp.workers?.length ? emp.workers.map((w: any) => cell(w.name)).join(", ") : "none"}; options: ${cell((emp.options ?? []).join(", ") || "none")} |`);
    if (fin?.decision) out.push(`| Decision before Process | ${cell(fin.decision.kind)} by ${fin.decision.byStaff ? "staff" : "the employer"}${fin.scenario !== r.scenario ? ` (now ${cell(fin.scenarioLabel)})` : ""}: ${cell((fin.impact?.workerRecord ?? []).join("; "))} |`);
    const act = [...(e.staffActions ?? []), ...(e.employerActions ?? [])].filter((a: any) => a.rowIndex === i);
    for (const a of act) out.push(`| Action | ${cell(a.label)}${a.decision ? ` → ${a.decision}` : ""}: HTTP ${a.status}${a.message ? ` (${cell(a.message)})` : ""} |`);
    const rev = reviews.find((x) => x.rowIndex === i);
    if (rev) out.push(`| Review item after Process | ${cell([rev.scenarioLabel, rev.decisionLabel].filter(Boolean).join(": "))} → staff: ${cell(rev.resolvedWith?.action)} (HTTP ${rev.resolvedWith?.status}) |`);
    out.push("");
  }

  const t = e.totals;
  const upMonth = (x: any) => x?.byMonth?.find((m: any) => m.month.startsWith("upload"))?.total ?? "0";
  out.push("## Employer total");
  out.push("");
  out.push("The employer's ledger balance on the test employer's Health Fund account (October 2026 is the prior month seeded with the workers; November 2026 is this upload).");
  out.push("");
  out.push(`| Moment | October 2026 | November 2026 (this upload) | Total |`);
  out.push(`|---|---|---|---|`);
  const oct = (x: any) => x?.byMonth?.find((m: any) => m.month.startsWith("prior"))?.total ?? "0";
  out.push(`| Before the upload | ${money(oct(t.beforeUpload))} | ${money(upMonth(t.beforeUpload))} | ${money(t.beforeUpload.total)} |`);
  if (mode === "stop_and_resolve") {
    const projected = Number(e.staffVerifyInitial.summary.dollars) + 600 * (UPLOAD_ROWS.length - e.staffVerifyInitial.summary.flaggedRows);
    out.push(`| Before staff resolve the review items (nothing can post; total the panels promise) | ${money(oct(t.beforeUpload))} | ${money(projected)} (projected) | ${money(Number(oct(t.beforeUpload)) + projected)} |`);
    out.push(`| After staff resolve the stopped rows and the upload is processed | ${money(oct(t.afterProcess))} | ${money(upMonth(t.afterProcess))} | ${money(t.afterProcess.total)} |`);
    out.push(`| After staff close the remaining review items | ${money(oct(t.afterReview))} | ${money(upMonth(t.afterReview))} | ${money(t.afterReview.total)} |`);
  } else {
    out.push(`| After Process, before staff resolve the review items | ${money(oct(t.afterProcess))} | ${money(upMonth(t.afterProcess))} | ${money(t.afterProcess.total)} |`);
    out.push(`| After staff resolve the review items | ${money(oct(t.afterReview))} | ${money(upMonth(t.afterReview))} | ${money(t.afterReview.total)} |`);
  }
  out.push("");
  const same = t.afterProcess.total === t.afterReview.total;
  out.push(same
    ? `**The totals match.** No worker-dependent charge applied: the summary bar counts ${e.staffVerifyInitial.summary.workerDependentRows} worker-dependent rows, and development has only the hourly charge enabled (no ECHP configuration), so every row bills hours × rate whichever worker it goes to.`
    : `**The totals differ** by ${money(Number(t.afterReview.total) - Number(t.afterProcess.total))}; see the ledger lines below.`);
  out.push("");
  out.push("November 2026 ledger lines after the review items were resolved (memos name the worker the hours were first posted to; a later move leaves the charge exactly as posted):");
  out.push("");
  for (const l of t.afterReview.uploadMonthEntries) out.push(`- ${money(l.amount)}: ${l.memo}`);
  out.push("");

  out.push("## Worker records after everything was resolved");
  out.push("");
  out.push("| Worker | DOB | Actual SSN | Alternate IDs | Aliases | Hours |");
  out.push("|---|---|---|---|---|---|");
  for (const w of e.workersAfterReview) {
    const ids = (w.ids ?? []).map((x: any) => `${ID_TYPE[x.type] ?? x.type} ${last4(x.value)}`).join("; ") || "none";
    const al = (w.aliases ?? []).map((a: any) => `${a.given} ${a.family}`).join("; ") || "none";
    const hrs = (w.hours ?? []).map((h: any) => `${h.month} ${h.hours}h (${h.employer === "test" ? "test employer" : "other employer"})`).join("; ");
    out.push(`| ${cell(`${w.given} ${w.family}`)} | ${w.dob ?? "none"} | ${last4(w.ssn)} | ${cell(ids)} | ${cell(al)} | ${cell(hrs)} |`);
  }
  out.push("");

  const other = empRows.find((x) => x.rowIndex === 10);
  out.push("## Employer-user view of the other-employer Strong match (row 11)");
  out.push("");
  out.push(`Signed in as the fixture employer user (${WALKTHROUGH.employerEmail}), who reports only for the test employer. Oscar Otherplace is on file only through ${WALKTHROUGH.otherEmployerName}.`);
  out.push("");
  out.push(`- Label and reason shown: "${other?.scenarioLabel}", "${(other?.reasons ?? []).join("; ")}".`);
  out.push(`- Panel: ${cell((other?.impact?.workerRecord ?? []).join("; "))}; ${cell(other?.impact?.hours)}; ${cell(other?.impact?.employerBalance)}`);
  if (other?.impact?.stop) out.push(`- Stop message: "${other.impact.stop.reason}"`);
  out.push(`- Workers offered: ${other?.workers?.length ? other.workers.map((w: any) => w.name).join(", ") : "none (the other employer's worker is not named, and no name, SSN digits, Sirius ID or DOB of the match is shown)"}.`);
  out.push(`- Options: ${(other?.options ?? []).join(", ") || "none (only the fund can change this row)"}.`);
  for (const a of e.employerActions ?? []) out.push(`- ${a.label}: HTTP ${a.status}${a.message ? `, "${a.message}"` : ""}.`);
  out.push(`- Opening the other employer's worker directly (\`GET /api/workers/:id\`): HTTP ${e.employerWorkerListProbe?.status}, "${e.employerWorkerListProbe?.json?.message ?? ""}".`);
  out.push("");
  out.push("## Run log");
  out.push("");
  for (const s of e.steps) out.push(`- ${s}`);
  out.push("");
  return out.join("\n");
}

for (const mode of Object.keys(MODES) as Array<keyof typeof MODES>) {
  const md = build(mode);
  if (md) { writeFileSync(`${DIR}/${mode}.md`, md); console.log(`Wrote ${DIR}/${mode}.md`); }
  else console.log(`No evidence for ${mode}; run the runner first.`);
}
setTimeout(() => process.exit(0), 200);
