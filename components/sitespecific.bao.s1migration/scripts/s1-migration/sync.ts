import "./lib/script-bootstrap";
/**
 * One-command S1→S2 daily sync with FULL-FLEET gates — RUNBOOK §11.
 *
 *   npx tsx scripts/s1-migration/sync.ts --mode daily|final-freeze \
 *       [--profile production|dev] [--dry-run] [--force-reconcile] \
 *       [--skip-stage] [--keep-going]
 *
 * One run performs: advisory lock (727001, same key as bootstrap/seed — no
 * concurrent migration process of any kind) → stage.ts (mode-aware evidence
 * gate; daily permits bounded live drift, final-freeze requires exact counts)
 * → the whole fleet with dependency-ordered dev fake
 * re-seeds (dev profile only; each seed runs after the step it needs) → the whole
 * loader fleet in RUNBOOK order with the RULED per-loader allowances from
 * sync-config.ts → per-loader verify/reject/finding gates → balance parity +
 * month parity (rolling ruled month set) → ONE aggregate report persisted to
 * s1_staging.runs. Exit 0 only when EVERY gate passes.
 *
 * Result contract: every fleet step must emit the §10 standard envelope via
 * S1_RESULT_JSON_PATH. The orchestrator validates presence + schema + loader
 * name + LOGIC_VERSION against sync-config (a transform fix that bumps a
 * loader version without updating sync-config fails the run — the §10 bump
 * rule with teeth) and aggregates counters WITHOUT scraping log text.
 * Missing/malformed results fail the run even when the process exited 0.
 *
 * Gates (any failure ⇒ exit 1; parity PASS can never override them):
 *   stage      — staged identities must equal the completed source scan;
 *                daily node drift requires a verified identity fingerprint,
 *                while terms/raw stay strict and final-freeze requires exact
 *                stable-source equality under an operational source freeze.
 *   fleet      — per step: process exit 0, valid envelope, rejectGate pass
 *                (only RULED classes), verify pass, no blocking findings.
 *   findings   — mode policy on report-only deletion findings (§10 sweeps):
 *                daily: config-ruled kinds surface in the report for triage
 *                (rows stay untouched — sweeps are report-only by design);
 *                final-freeze: EVERY finding, ruled or not, is stop-the-line
 *                until resolved in S1 + restaged (or the mapping is ruled
 *                away). Unknown kinds are never forwarded, so loaders fail
 *                closed on them in both modes.
 *   balance    — 0¢ drift (verify-balance-parity).
 *   months     — verify-month-parity for {freeze, mid-history, current
 *                open-span month} — the open-span month advances per sync.
 *
 * Controls:
 *   --dry-run          Loaders run with --dry-run (no S2 writes, preview
 *                      counters). Stage + dev seeds still execute (staging is
 *                      migration scratch — an accurate preview needs a fresh
 *                      mirror); parity is skipped (it would judge the
 *                      UN-applied state); no runs row is recorded.
 *   --force-reconcile  Forwarded to every fingerprint-converted loader and
 *                      recorded PROMINENTLY in the aggregate report (§10:
 *                      emergency repair — S1 wins on migration-owned fields).
 *   --skip-stage       Re-run gates/loaders against staging AS-IS (retry
 *                      after a mid-fleet failure without a 25-min restage;
 *                      dev: implies seeded fakes are already in place).
 *   --keep-going       Do not abort the fleet on the first failed step —
 *                      collect every loader's result for triage. The run
 *                      still fails.
 *
 * Failed runs are safely re-runnable: loaders are idempotent reconcilers
 * (§7/§10) and fingerprints only advance after each loader's verify pass.
 * Output is AGGREGATES ONLY (HIPAA) — counts, classes, durations; never row
 * values or names.
 */
import { spawnSync } from "child_process";
import { getEnvironmentVariable, getRawProcessEnv } from "./lib/script-env";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { pool as pgPool } from "../../../../server/storage/db";
import { resolveDatabaseUrl, describeDatabaseTarget } from "../../../../shared/database-url";
import { acquireExclusiveAppWriteFence, type AppWriteFenceLease } from "../../../../server/services/app-write-fence";
import { ensureStagingSchema, recordRun, updateRunReport } from "./lib/staging";
import { finalizeWriteFenceReport } from "./lib/write-fence-report";
import {
  validateStageResultPayload,
  type StageResultLike,
} from "./lib/stage-result-contract";
import { assertMigrationTimeZone, MIGRATION_SYSTEM_TIME_ZONE } from "./lib/timezone-contract";
import { buildEmployerRateSnapshot, evaluateEmployerRateDurability, type EmployerRateSnapshot } from "./lib/employer-rate-sync";
import {
  FLEET,
  PROFILES,
  shouldSkipSeeder,
  fleetGateStatus,
  validateSyncConfig,
  resolveOpenEndThrough,
  parityMonths,
  currentLaMonth,
  type FleetStep,
  type SyncMode,
  type SyncProfileName,
} from "./sync-config";

const MIGRATION_LOCK_KEY = 727001; // same key as bootstrap-target/seed-trust-config
import { assertFleetVersions } from "./lib/fleet-version-check";
import { emptyWmbPhase, runWmbEventPhase } from "./lib/wmb-event-phase";
import { parseFinancialSyncApprovals, financialApprovalArgs, financialIdentitySummary } from "./lib/financial-sync-contract";
import { projectBalanceDiagnostics, projectPaymentRejects, projectVerificationDiagnostics, type VerificationDiagnostics } from "./lib/report-diagnostics";
import {
  evaluateLoaderMemoryWarning,
  formatChildProcessFailure,
  isOomKillExit,
  resolveEcsTaskMemoryMb,
} from "./lib/sync-memory";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? String(process.argv[i + 1] ?? "") : null;
}
const MODE = (argValue("--mode") ?? "") as SyncMode;
const PROFILE_NAME = (argValue("--profile") ?? "production") as SyncProfileName;
const DRY_RUN = process.argv.includes("--dry-run");
const FORCE_RECONCILE = process.argv.includes("--force-reconcile");
const SKIP_STAGE = process.argv.includes("--skip-stage");
const SKIP_SEEDERS = process.argv.includes("--skip-seeders");
const KEEP_GOING = process.argv.includes("--keep-going");
const STAGE_RESUME_GENERATION = argValue("--stage-resume-generation");

if (MODE !== "daily" && MODE !== "final-freeze") {
  console.error("Usage: sync.ts --mode daily|final-freeze [--profile production|dev] [--dry-run] [--force-reconcile] [--skip-stage] [--skip-seeders] [--keep-going]");
  process.exit(1);
}
if (!(PROFILE_NAME in PROFILES)) {
  console.error(`FAIL: unknown profile "${PROFILE_NAME}" (known: ${Object.keys(PROFILES).join(", ")})`);
  process.exit(1);
}
if (STAGE_RESUME_GENERATION && MODE !== "daily") {
  console.error("FAIL: --stage-resume-generation is daily-only; final-freeze must start a new exact stage");
  process.exit(1);
}
if (STAGE_RESUME_GENERATION && SKIP_STAGE) {
  console.error("FAIL: --stage-resume-generation cannot be combined with --skip-stage");
  process.exit(1);
}
if (SKIP_SEEDERS && MODE !== "daily") {
  console.error("FAIL: --skip-seeders is daily-only; final-freeze must run the trust configuration seeders");
  process.exit(1);
}

const BASE = path.dirname(new URL(import.meta.url).pathname);

// ---------------------------------------------------------------------------
// Child process plumbing — results come back via S1_RESULT_JSON_PATH files,
// never by scraping stdout (the console stays the operator's progress view).
// ---------------------------------------------------------------------------
interface ChildRun {
  exitCode: number;
  signal: NodeJS.Signals | null;
  durationSec: number;
  result: unknown | null; // parsed result file (null = missing/unparseable)
  resultError: string | null;
}

function runChild(script: string, args: string[], resultFile: string): ChildRun {
  const t0 = Date.now();
  try {
    fs.rmSync(resultFile, { force: true });
  } catch {
    /* ignore */
  }
  const res = spawnSync("npx", ["tsx", path.join(BASE, script), ...args], {
    stdio: "inherit",
    env: { ...getRawProcessEnv(), S1_RESULT_JSON_PATH: resultFile, S1_SYNC_LOCK_HELD: "1" },
  });
  const durationSec = Math.round((Date.now() - t0) / 100) / 10;
  const signal = res.signal ?? null;
  const exitCode = res.status ?? (signal === "SIGKILL" ? 137 : 1);
  let result: unknown | null = null;
  let resultError: string | null = null;
  try {
    result = JSON.parse(fs.readFileSync(resultFile, "utf8"));
  } catch (e) {
    resultError = fs.existsSync(resultFile) ? "result file unparseable" : "result file missing";
  }
  return { exitCode, signal, durationSec, result, resultError };
}

function validateStageResult(run: ChildRun): { result: StageResultLike | null; errors: string[] } {
  if (run.result == null) {
    return { result: null, errors: [run.resultError ?? "stage result missing"] };
  }
  return validateStageResultPayload(MODE, run.result);
}

// ---------------------------------------------------------------------------
// Envelope validation (the machine-readable loader result contract, §10)
// ---------------------------------------------------------------------------
const SUMMARY_FIELDS = ["created", "updated", "unchanged", "deleted", "deactivated", "reportOnly", "rejected"] as const;

interface EnvelopeLike {
  loader: string;
  logicVersion: number;
  dryRun: boolean;
  forceReconcile: boolean;
  summary: Record<(typeof SUMMARY_FIELDS)[number], number>;
  rejectGate: { status: "pass" | "fail"; counts: Record<string, number>; allowed: string[]; disallowed: Array<{ reason: string; count: number }> };
  verify: { status: "pass" | "fail"; failures: number; diagnostics?: VerificationDiagnostics };
  findings: Array<{ kind: string }>;
  blockingFindings: Array<{ kind: string }>;
  runtime: {
    timeZone: { runtimeTimeZone: string; dbSessionTimeZone: string | null; expected: string } | null;
    memory?: { peakRssMb?: number; maxRssKb?: number; memoryUsage?: Record<string, number> };
  };
  detail: Record<string, unknown>;
}

function validateEnvelope(step: FleetStep, run: ChildRun, forcedThisRun: boolean): { env: EnvelopeLike | null; contractErrors: string[] } {
  const errs: string[] = [];
  if (run.result == null) {
    errs.push(run.resultError ?? "result file missing");
    return { env: null, contractErrors: errs };
  }
  const e = run.result as Partial<EnvelopeLike>;
  if (e.loader !== step.loader) errs.push(`loader name "${String(e.loader)}" != expected "${step.loader}"`);
  if (e.logicVersion !== step.logicVersion) {
    errs.push(
      `logicVersion ${String(e.logicVersion)} != sync-config expectation ${step.logicVersion} — ` +
        `a transform change must bump the loader LOGIC_VERSION and sync-config.ts in the same commit (§10)`,
    );
  }
  if (typeof e.dryRun !== "boolean" || e.dryRun !== DRY_RUN) errs.push(`envelope dryRun=${String(e.dryRun)} != run dryRun=${DRY_RUN}`);
  if (typeof e.forceReconcile !== "boolean") errs.push("envelope forceReconcile missing");
  else if (forcedThisRun && !e.forceReconcile) errs.push("orchestrator passed --force-reconcile but the loader did not report it");
  const s = e.summary as Record<string, unknown> | undefined;
  if (!s || typeof s !== "object") errs.push("summary missing");
  else {
    for (const f of SUMMARY_FIELDS) {
      if (typeof s[f] !== "number" || !Number.isFinite(s[f] as number)) errs.push(`summary.${f} missing/non-numeric`);
    }
  }
  const rg = e.rejectGate;
  if (!rg || (rg.status !== "pass" && rg.status !== "fail") || typeof rg.counts !== "object" || !Array.isArray(rg.disallowed)) {
    errs.push("rejectGate missing/malformed");
  }
  const v = e.verify;
  if (!v || (v.status !== "pass" && v.status !== "fail") || typeof v.failures !== "number") errs.push("verify missing/malformed");
  if (!Array.isArray(e.findings) || !Array.isArray(e.blockingFindings)) errs.push("findings/blockingFindings missing");
  if (!e.detail || typeof e.detail !== "object") errs.push("detail missing/malformed");
  // Time zone evidence (lib/timezone-contract.ts). A fleet child is spawned
  // with this process's environment, so it SHOULD have passed the same gate;
  // the envelope is the proof. A missing block means the loader never ran the
  // gate (bypassed ensureStagingSchema) — a contract violation, not a warning.
  const tz = e.runtime?.timeZone;
  if (!tz || typeof tz.runtimeTimeZone !== "string") errs.push("runtime.timeZone evidence missing — loader skipped the time zone gate");
  else if (tz.runtimeTimeZone !== MIGRATION_SYSTEM_TIME_ZONE || (tz.dbSessionTimeZone != null && tz.dbSessionTimeZone !== MIGRATION_SYSTEM_TIME_ZONE)) {
    errs.push(`loader ran in zone ${tz.runtimeTimeZone} / session ${String(tz.dbSessionTimeZone)} — pinned zone is ${MIGRATION_SYSTEM_TIME_ZONE}`);
  }
  return { env: errs.length === 0 ? (e as EnvelopeLike) : null, contractErrors: errs };
}

function countByKind(findings: Array<{ kind: string }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of findings) out[f.kind] = (out[f.kind] ?? 0) + 1;
  return out;
}

function conciseError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n")[0].slice(0, 240) || "unknown error";
}

function noteCleanupFailure(failures: string[], operation: string, error: unknown): void {
  const reason = conciseError(error);
  failures.push(`${operation} failed: ${reason}`);
  console.error(`[sync] ${operation} failed: ${reason}`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const financialApprovals = parseFinancialSyncApprovals(process.argv.slice(2));
  validateSyncConfig();
  // Check the entire shipped fleet, even optional seeders, before staging or
  // acquiring the app write fence. Runtime envelope validation still applies.
  assertFleetVersions(FLEET, BASE);
  console.log("[sync] fleet version preflight: PASS");
  const profile = PROFILES[PROFILE_NAME];
  const startedAt = new Date();
  const failures: string[] = [];
  const warnings: string[] = [];
  const taskMemoryMb = await resolveEcsTaskMemoryMb();
  const horizon = resolveOpenEndThrough(profile, startedAt);
  const months = parityMonths(profile, startedAt);

  console.log(`[sync] target: ${describeDatabaseTarget(resolveDatabaseUrl())}`);
  console.log(`[sync] mode=${MODE} profile=${PROFILE_NAME} dryRun=${DRY_RUN} skipStage=${SKIP_STAGE} skipSeeders=${SKIP_SEEDERS} keepGoing=${KEEP_GOING}`);
  if (taskMemoryMb != null) {
    console.log(`[sync] task memory limit: ${taskMemoryMb} MB (ECS task metadata)`);
  }
  console.log(`[sync] open-end horizon: ${horizon}${profile.openEndThrough === "current-la-month" ? " (current LA month — advances per sync)" : " (pinned)"}`);
  console.log(`[sync] parity months: ${months.join(", ")} (open-span month = ${currentLaMonth(startedAt)})`);
  if (FORCE_RECONCILE) {
    console.log("");
    console.log("⚠⚠⚠  FORCE-RECONCILE RUN — fingerprints ignored; S1 overwrites migration-owned fields on EVERY mapped row (§10 emergency repair). Recorded in the run report.  ⚠⚠⚠");
    console.log("");
  }

  // --- Time zone gate (before ANY write, before staging): the process, the
  // target's stored TZ override and the DB session must all be the pinned S2
  // system zone. Throws MigrationTimeZoneError — a failed run with nothing
  // written. Children inherit this process's (now applied) TZ and re-prove it
  // in their own envelopes (validateEnvelope).
  const timeZone = await assertMigrationTimeZone();
  console.log(`[sync] time zone: ${timeZone.runtimeTimeZone} (source=${timeZone.source}, session=${timeZone.dbSessionTimeZone}, offsets std/dst=${timeZone.runtimeOffsets.standard}/${timeZone.runtimeOffsets.daylight}, tzdata=${timeZone.tz})`);

  // --- Advisory lock: one migration process per target, ever. -------------
  await ensureStagingSchema();
  const lockClient = await pgPool.connect();
  const [{ got }] = (await lockClient.query(`SELECT pg_try_advisory_lock(${MIGRATION_LOCK_KEY}) AS got`)).rows as Array<{ got: boolean }>;
  if (!got) {
    console.error("FAIL: another migration process (sync/bootstrap/seed) holds the advisory lock on this target — concurrent sync runs are refused.");
    const lockFailures: string[] = [];
    try {
      lockClient.release();
    } catch (e) {
      noteCleanupFailure(lockFailures, "advisory lock release", e);
    }
    try {
      await pgPool.end();
    } catch (e) {
      noteCleanupFailure(lockFailures, "database pool shutdown", e);
    }
    process.exitCode = 1;
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "s1-sync-"));
  const report: Record<string, unknown> = {
    command: "sync",
    mode: MODE,
    profile: PROFILE_NAME,
    dryRun: DRY_RUN,
    forceReconcile: FORCE_RECONCILE, // prominent: top-level, plus per-step below
    skipStage: SKIP_STAGE,
    skipSeeders: SKIP_SEEDERS,
    keepGoing: KEEP_GOING,
    stageResumeGeneration: STAGE_RESUME_GENERATION,
    financialLinkApprovals: { payment: !!financialApprovals.payment, ar: !!financialApprovals.ar },
    openEndThrough: horizon,
    parityMonths: months,
    timeZone, // aggregate runtime evidence — diagnose a mismatched run from s1_staging.runs alone
    taskMemoryMb,
    warnings,
    target: describeDatabaseTarget(resolveDatabaseUrl()),
    wmbEvents: { ...emptyWmbPhase(DRY_RUN),
      ...(profile.historicalWmbEvents ? {} : { status: "disabled", reason: "awaiting-tested-image-activation" }) },
  };
  let writeFence: AppWriteFenceLease | undefined;
  let aggregateRunId: number | undefined;

  try {
    if (DRY_RUN) {
      report.writeFence = { status: "skipped", reason: "dry-run" };
      console.log("[sync] app write fence: SKIPPED (dry-run leaves the app fully writable)");
    } else {
      console.log("[sync] app write fence: waiting for in-flight app mutations to finish …");
      const fenceStartedAt = Date.now();
      // Use this process's normal pool: unlike the live app, the migration
      // process has no concurrent handlers whose pool capacity must be
      // reserved. The dedicated lock client remains held for the whole run.
      writeFence = await acquireExclusiveAppWriteFence(pgPool);
      const waitSec = Math.round((Date.now() - fenceStartedAt) / 100) / 10;
      report.writeFence = { status: "acquired", waitSec, heldThroughAggregateRecord: true };
      console.log(`[sync] app write fence: ACQUIRED after ${waitSec}s — reads stay online; writes and background work defer until release`);
    }
    // --- 1. Stage (mode-aware evidence gate over live S1) -----------------
    if (SKIP_STAGE) {
      report.stage = { status: "skipped", note: "operator ran with --skip-stage; staging used as-is" };
      console.log("[sync] stage: SKIPPED (--skip-stage)");
    } else {
      console.log("[sync] stage: re-staging from S1 …");
      const stageArgs = ["--mode", MODE, ...profile.stageArgs];
      if (STAGE_RESUME_GENERATION) stageArgs.push("--resume-generation", STAGE_RESUME_GENERATION);
      const run = runChild("stage.ts", stageArgs, path.join(tmpDir, "stage.json"));
      const validation = validateStageResult(run);
      const ok = run.exitCode === 0 && run.signal === null && validation.errors.length === 0 && validation.result?.status === "pass";
      report.stage = {
        status: ok ? "pass" : "fail",
        exitCode: run.exitCode,
        ...(run.signal ? { signal: run.signal } : {}),
        durationSec: run.durationSec,
        mismatches: validation.result?.mismatches ?? null,
        acceptedLiveDrifts: validation.result?.acceptedLiveDrifts ?? null,
        failureReason: validation.result?.failureReason ?? null,
        countEvidence: validation.result?.countEvidence ?? null,
        contractErrors: validation.errors,
        resultError: run.resultError,
      };
      if (!ok) {
        failures.push(
          isOomKillExit(run.exitCode, run.signal)
            ? `stage: ${formatChildProcessFailure(run.exitCode, run.signal, taskMemoryMb)} — aborting before any loader runs`
            : run.resultError
              ? `stage: ${run.resultError} (${formatChildProcessFailure(run.exitCode, run.signal, taskMemoryMb)})`
              : `stage: evidence gate failed (${formatChildProcessFailure(run.exitCode, run.signal, taskMemoryMb)}): ${validation.errors.join("; ") || validation.result?.failureReason || "stage reported failure"} — aborting before any loader runs`,
        );
        return; // stage gate: abort everything
      }
    }

    // --- 2. Loader fleet, in ruled order, with ruled allowances -----------
    const fleetRecords: Array<Record<string, unknown>> = [];
    report.fleet = fleetRecords;
    const totals = { created: 0, updated: 0, unchanged: 0, deleted: 0, deactivated: 0, reportOnly: 0, rejected: 0 };
    const findingsByKind: Record<string, number> = {};
    const finalFreezeBlocked: Array<{ step: string; kinds: Record<string, number> }> = [];
    const seedRuns: Array<{ script: string; afterStep: string; exitCode: number }> = [];
    let aborted = false;
    let coverageDetail: Record<string, unknown> | null = null;

    for (const step of FLEET) {
      if (shouldSkipSeeder(MODE, SKIP_SEEDERS, step.id)) {
        console.log(`\n[sync] ── ${step.id}: SKIPPED (--skip-seeders)`);
        fleetRecords.push({
          id: step.id,
          script: step.script,
          status: "skipped",
          reason: "operator ran daily sync with --skip-seeders",
        });
        continue;
      }
      const pol = profile.steps[step.id] ?? {};
      const args: string[] = [];
      if (DRY_RUN) args.push("--dry-run");
      const forcedThisRun = FORCE_RECONCILE && step.supportsForceReconcile;
      if (forcedThisRun) args.push("--force-reconcile");
      if (pol.allowRejects?.length) args.push("--allow-rejects", pol.allowRejects.join(","));
      // Findings: forward the RULED kinds in BOTH modes so the fleet completes
      // and reports; final-freeze blocking is enforced by the orchestrator
      // below. Unknown kinds are never forwarded ⇒ loaders fail closed.
      const allowFindings = [...profile.dailyAllowedFindings, ...(pol.allowFindings ?? [])];
      if (step.supportsAllowFindings && allowFindings.length > 0) {
        args.push("--allow-findings", allowFindings.join(","));
      }
      if (step.id === "benefit-history") {
        // Pin once, including a run crossing a calendar-month boundary.
        args.push("--open-end-through", horizon);
      }
      if (step.extraArgs?.length) args.push(...step.extraArgs);
      if (pol.extraArgs?.length) args.push(...pol.extraArgs);
      // Report-only until the profile setting turns the S1 merge follow on.
      if (step.id === "worker-merges" && profile.workerMerges.live) args.push("--live");
      // Explicit per-stream operator review; never a profile default.
      args.push(...financialApprovalArgs(step.id, financialApprovals));

      console.log(`\n[sync] ── ${step.id} (${step.script}${args.length ? " " + args.join(" ") : ""})`);
      const run = runChild(step.script, args, path.join(tmpDir, `${step.id}.json`));
      const { env, contractErrors } = validateEnvelope(step, run, forcedThisRun);
      if (step.id === "benefit-history") coverageDetail = env?.detail ?? null;

      const stepFailures: string[] = [];
      let stepIdentity: ReturnType<typeof financialIdentitySummary> | undefined;
      if (run.exitCode !== 0 || run.signal !== null) {
        stepFailures.push(formatChildProcessFailure(run.exitCode, run.signal, taskMemoryMb));
      }
      for (const ce of contractErrors) stepFailures.push(`result contract: ${ce}`);
      const peakRssMb =
        typeof env?.runtime?.memory?.peakRssMb === "number" && Number.isFinite(env.runtime.memory.peakRssMb)
          ? env.runtime.memory.peakRssMb
          : null;
      const memWarning = evaluateLoaderMemoryWarning(step.id, peakRssMb, taskMemoryMb);
      if (memWarning) {
        warnings.push(memWarning.message);
        console.warn(`[sync] ⚠ WARNING: ${memWarning.message}`);
      }
      if (env) {
        if (!DRY_RUN && (step.id === "payments" || step.id === "ledger")) {
          try {
            stepIdentity = financialIdentitySummary(env.detail.financialIdentity);
            if (stepIdentity.status !== "pass") stepFailures.push("financial identity/attribution audit failed");
          } catch (error) {
            stepFailures.push(conciseError(error));
          }
        }
        if (env.rejectGate.status === "fail") {
          stepFailures.push(`disallowed rejects: ${env.rejectGate.disallowed.map((d) => `${d.reason}=${d.count}`).join(", ")}`);
        }
        if (env.verify.status === "fail") stepFailures.push(`verifyFailures=${env.verify.failures}`);
        if (env.blockingFindings.length > 0) {
          stepFailures.push(`blocking findings: ${JSON.stringify(countByKind(env.blockingFindings))}`);
        }
        for (const f of SUMMARY_FIELDS) totals[f] += env.summary[f];
        const kinds = countByKind(env.findings);
        for (const [k, n] of Object.entries(kinds)) findingsByKind[k] = (findingsByKind[k] ?? 0) + n;
        // Mode gate: final-freeze treats EVERY unresolved report-only finding
        // as stop-the-line, even the daily-ruled ones. Only step-level
        // config-RULED structural kinds (StepPolicy.allowFindings) are exempt
        // — those are ruled, not "unresolved/unruled".
        const freezeBlocking = env.findings.filter((f) => !(pol.allowFindings ?? []).includes(f.kind));
        if (MODE === "final-freeze" && freezeBlocking.length > 0) {
          finalFreezeBlocked.push({ step: step.id, kinds: countByKind(freezeBlocking) });
        }
      }

      fleetRecords.push({
        id: step.id,
        loader: step.loader,
        logicVersion: env?.logicVersion ?? null,
        exitCode: run.exitCode,
        ...(run.signal ? { signal: run.signal } : {}),
        durationSec: run.durationSec,
        peakRssMb,
        status: stepFailures.length === 0 ? "pass" : "fail",
        failures: stepFailures,
        forceReconcile: env?.forceReconcile ?? forcedThisRun,
        summary: env?.summary ?? null,
        rejectGate: env ? { status: env.rejectGate.status, counts: env.rejectGate.counts, allowed: env.rejectGate.allowed, disallowed: env.rejectGate.disallowed } : null,
        verify: env ? { status: env.verify.status, failures: env.verify.failures,
          ...(env.verify.diagnostics ? { diagnostics: projectVerificationDiagnostics(env.verify.diagnostics) } : {}) } : null,
        ...(env && step.id === "payments" && stepFailures.length
          ? { failureDetail: { rejects: projectPaymentRejects(env.rejectGate.counts, env.detail) } } : {}),
        findingsByKind: env ? countByKind(env.findings) : null,
        blockingFindings: env ? env.blockingFindings.length : null,
        financialIdentity: stepIdentity,
        remediation: stepFailures.length && (step.id === "payments" || step.id === "ledger")
          ? "Review stream-specific repair-financial-links read-only inventory at the retained checkpoint; resolve blockers and separately approve exact evidence before reconciliation. Force does not authorize reassignment."
          : undefined,
      });

      if (stepFailures.length > 0) {
        failures.push(`${step.id}: ${stepFailures.join("; ")}`);
        console.error(`[sync] ✗ ${step.id} FAILED — ${stepFailures.join("; ")}`);
        if (!KEEP_GOING) {
          aborted = true;
          report.fleetAbortedAt = step.id;
          console.error(`[sync] aborting fleet (run with --keep-going to collect all loader results for triage)`);
          break;
        }
      } else {
        const s = env!.summary;
        console.log(
          `[sync] ✓ ${step.id} ${run.durationSec}s created=${s.created} updated=${s.updated} unchanged=${s.unchanged} deleted=${s.deleted} ` +
            `deactivated=${s.deactivated} reportOnly=${s.reportOnly} rejected=${s.rejected}` +
            (peakRssMb != null ? ` peakRss=${peakRssMb}MB` : "") +
            (env!.findings.length ? ` findings=${JSON.stringify(countByKind(env!.findings))}` : ""),
        );
        // Dev-only staged-fake re-seeds gated on this step's id_map rows (a
        // restage sweeps the fakes; --skip-stage keeps them, so no re-seed).
        // NOTE: on a FRESH target a full-stage --dry-run cannot satisfy these
        // seeds (dry loaders create no mappings) — dry-run previews are for
        // already-loaded targets; the smoke uses --skip-stage for its preview.
        if (!SKIP_STAGE) {
          for (const seed of profile.postStageSeeds) {
            if (seed.afterStep !== step.id) continue;
            console.log(`[sync] seed (after ${step.id}): ${seed.script}`);
            const sr = runChild(seed.script, [], path.join(tmpDir, "seed.json"));
            seedRuns.push({ script: seed.script, afterStep: seed.afterStep, exitCode: sr.exitCode });
            report.seeds = seedRuns;
            if (sr.exitCode !== 0 || sr.signal !== null) {
              failures.push(
                `seed ${seed.script} (after ${step.id}) failed (${formatChildProcessFailure(sr.exitCode, sr.signal, taskMemoryMb)}) — aborting: later fleet steps consume the seeded staged fakes`,
              );
              aborted = true;
              report.fleetAbortedAt = step.id;
            }
          }
          if (aborted) break;
        }
      }
    }

    report.fleetTotals = totals;
    report.findingsByKind = findingsByKind;

    // Independent durability gate. The employer-rate child proves its writes
    // before it exits; this second read runs only after the complete fleet, so
    // a later bootstrap/utility/loader deletion cannot leave a green initial
    // load report. It also records enough non-secret identity/version evidence
    // to distinguish an old image or wrong target from post-write deletion.
    if (DRY_RUN || aborted) {
      report.employerRateDurability = {
        status: "skipped",
        reason: DRY_RUN ? "dry-run" : `fleet aborted at ${String(report.fleetAbortedAt)}`,
      };
    } else {
      const rateStep = fleetRecords.find((record) => record.id === "employer-rates");
      const rateEnvelope = rateStep
        ? (FLEET.find((step) => step.id === "employer-rates") ? rateStep : undefined)
        : undefined;
      const rawResult = rateEnvelope
        ? JSON.parse(fs.readFileSync(path.join(tmpDir, "employer-rates.json"), "utf8")) as EnvelopeLike
        : null;
      const accountId = rawResult?.detail?.accountId;
      const expectedSnapshot = rawResult?.detail?.durabilitySnapshot as EmployerRateSnapshot | undefined;
      if (
        typeof accountId !== "string" ||
        !expectedSnapshot ||
        typeof expectedSnapshot.rowCount !== "number" ||
        typeof expectedSnapshot.migrationOwnedRows !== "number" ||
        typeof expectedSnapshot.digest !== "string"
      ) {
        const reason = "employer-rate loader did not provide accountId/durabilitySnapshot evidence";
        report.employerRateDurability = { status: "fail", failures: [reason] };
        failures.push(`employer-rate durability: ${reason}`);
      } else {
        const rows = (await pgPool.query(
          `SELECT employer_id, effective_ymd::text, rate::text, data
             FROM sitespecific_bao_employer_rates
            WHERE account_id = $1
            ORDER BY employer_id, effective_ymd`,
          [accountId],
        )).rows as Array<{ employer_id: string; effective_ymd: string; rate: string; data: unknown }>;
        const actualSnapshot = buildEmployerRateSnapshot(
          rows.map((row) => ({
            employerId: row.employer_id,
            effectiveYmd: row.effective_ymd,
            rate: row.rate,
            data: row.data,
          })),
        );
        const gate = evaluateEmployerRateDurability(expectedSnapshot, actualSnapshot);
        report.employerRateDurability = {
          ...gate,
          loaderLogicVersion: rawResult!.logicVersion,
          expectedLogicVersion: FLEET.find((step) => step.id === "employer-rates")?.logicVersion,
          target: describeDatabaseTarget(resolveDatabaseUrl()),
          accountId,
          expectedSnapshot,
          actualSnapshot,
        };
        for (const failure of gate.failures) failures.push(`employer-rate durability: ${failure}`);
      }
    }

    // Mode gate on report-only findings.
    if (MODE === "final-freeze" && finalFreezeBlocked.length > 0) {
      report.finalFreezeBlocked = finalFreezeBlocked;
      for (const b of finalFreezeBlocked) {
        failures.push(
          `final-freeze: ${b.step} has unresolved report-only finding(s) ${JSON.stringify(b.kinds)} — ` +
            `stop-the-line: resolve in S1 + restage, or rule the mapping away; per-run acknowledgement is a daily-mode measure only`,
        );
      }
    }
    if (MODE === "daily" && Object.keys(findingsByKind).length > 0) {
      console.log(`\n[sync] report-only findings surfaced for triage (daily mode): ${JSON.stringify(findingsByKind)}`);
    }

    // --- 3. Cross-domain parity gates (separate coverage dimensions; their
    //        PASS can never override an earlier loader-level failure). ------
    if (DRY_RUN) {
      report.parity = { status: "skipped", note: "dry-run: parity would judge the un-applied state" };
    } else if (aborted) {
      report.parity = { status: "skipped", note: `fleet aborted at ${String(report.fleetAbortedAt)}` };
    } else {
      const balArgs = ["--tolerance-cents", String(profile.parity.toleranceCents)];
      if (profile.parity.allowMismatches.length) balArgs.push("--allow-mismatches", profile.parity.allowMismatches.join(","));
      console.log(`\n[sync] ── balance parity (${balArgs.join(" ")})`);
      const bal = runChild("verify-balance-parity.ts", balArgs, path.join(tmpDir, "parity-balance.json"));
      const balRes = (bal.result ?? {}) as { result?: string; financialIdentity?: unknown };
      let identityError: string | null = null;
      let identity: ReturnType<typeof financialIdentitySummary> | null = null;
      try {
        identity = financialIdentitySummary(balRes.financialIdentity);
        if (identity.status !== "pass") identityError = "financial participant/payer identity or per-worker attribution mismatch";
      } catch (error) {
        identityError = conciseError(error);
      }
      report.financialIdentity = identity ?? { status: "fail", reason: identityError };
      if (identityError) failures.push(`financial identity: ${identityError}`);
      const balOk = bal.exitCode === 0 && bal.signal === null && balRes.result === "PASS" && !identityError;
      if (!balOk) {
        const balDetail = isOomKillExit(bal.exitCode, bal.signal)
          ? formatChildProcessFailure(bal.exitCode, bal.signal, taskMemoryMb)
          : `exit ${bal.exitCode}${bal.resultError ? `, ${bal.resultError}` : ""}`;
        failures.push(`balance parity FAILED (${balDetail})`);
      }

      // Month parity mirrors the benefit-history allowances EXACTLY (§6).
      const t17Allows = profile.steps["benefit-history"]?.allowRejects ?? [];
      const allowUnresolved = [...t17Allows, ...profile.parity.extraAllowUnresolved];
      const monthRecords: Array<Record<string, unknown>> = [];
      for (const month of months) {
        const mArgs = ["--month", month, "--max-disagreement-pct", String(profile.parity.maxDisagreementPct), "--open-end-through", horizon];
        if (allowUnresolved.length) mArgs.push("--allow-unresolved", allowUnresolved.join(","));
        console.log(`\n[sync] ── month parity ${month} (${mArgs.join(" ")})`);
        const mp = runChild("verify-month-parity.ts", mArgs, path.join(tmpDir, `parity-month-${month}.json`));
        const mpRes = (mp.result ?? {}) as { result?: string };
        const mpOk = mp.exitCode === 0 && mp.signal === null && mpRes.result === "PASS";
        monthRecords.push({ month, status: mpOk ? "pass" : "fail", exitCode: mp.exitCode, ...(mp.signal ? { signal: mp.signal } : {}), durationSec: mp.durationSec });
        if (!mpOk) {
          const mpDetail = isOomKillExit(mp.exitCode, mp.signal)
            ? formatChildProcessFailure(mp.exitCode, mp.signal, taskMemoryMb)
            : `exit ${mp.exitCode}${mp.resultError ? `, ${mp.resultError}` : ""}`;
          failures.push(`month parity ${month} FAILED (${mpDetail})`);
        }
      }
      report.parity = {
        status: balOk && monthRecords.every((m) => m.status === "pass") ? "pass" : "fail",
        balance: { status: balOk ? "pass" : "fail", exitCode: bal.exitCode, durationSec: bal.durationSec, toleranceCents: profile.parity.toleranceCents, financialIdentity: identity, identityError,
          ...(!balOk && bal.result ? { diagnostics: projectBalanceDiagnostics(bal.result) } : {}) },
        months: monthRecords,
        allowUnresolved,
      };
    }
    // Separate post-import phase, outside all record loops and before aggregate
    // persistence. The existing advisory lock and write fence are still held.
    console.log("[sync] historical WMB event phase: evaluating accepted-import stored-coverage evidence (not source-history completeness)");
    const wmbEvents = await runWmbEventPhase({
      enabled: profile.historicalWmbEvents,
      dryRun: DRY_RUN,
      stagingComplete: (report.stage as { status?: string } | undefined)?.status === "pass",
      importSucceeded: !aborted && failures.length === 0 &&
        fleetGateStatus(fleetRecords as Array<{ id: string; status: string }>, MODE, SKIP_SEEDERS) === "pass",
      detail: coverageDetail, horizon,
    });
    report.wmbEvents = wmbEvents;
    console.log(`[sync] historical WMB event phase: ${JSON.stringify(wmbEvents)}`);
    if (wmbEvents.status === "fail") failures.push(`historical WMB events: ${wmbEvents.reason}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`sync aborted by an unexpected error: ${message.split("\n")[0]}`);
    console.error(`[sync] unexpected error: ${message.split("\n")[0]}`);
  } finally {
    // Event reconciliation can schedule storage metadata/log work. Drain it
    // while the fence and migration lock are held, including failure paths.
    try {
      const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
      await drainStorageSideEffects();
    } catch {
      failures.push("historical WMB storage side-effect drain failed");
    }
    // --- 4. One aggregate run report, always ------------------------------
    const durationSec = Math.round((Date.now() - startedAt.getTime()) / 100) / 10;
    report.durationSec = durationSec;
    report.failures = failures;
    report.warnings = warnings;
    report.result = failures.length === 0 ? "PASS" : "FAIL";
    const gates = {
      stage: (report.stage as { status?: string } | undefined)?.status ?? "not-run",
      fleet: Array.isArray(report.fleet)
        ? fleetGateStatus(report.fleet as Array<{ id: string; status: string }>, MODE, SKIP_SEEDERS, report.fleetAbortedAt as string | undefined)
        : "fail",
      findingsMode:
        MODE === "final-freeze"
          ? Array.isArray(report.finalFreezeBlocked) && (report.finalFreezeBlocked as unknown[]).length > 0
            ? "fail"
            : "pass"
          : "pass (daily: ruled findings surface for triage)",
      parity: (report.parity as { status?: string } | undefined)?.status ?? "not-run",
      financialIdentity: (report.financialIdentity as { status?: string } | undefined)?.status ?? "not-run",
      wmbEvents: (report.wmbEvents as { status: string }).status,
    };
    report.gates = gates;

    console.log("\n[sync] ════════════════════════════════════════════════");
    console.log(`[sync] gates: stage=${gates.stage} fleet=${gates.fleet} findings[${MODE}]=${gates.findingsMode} parity=${gates.parity}`);
    if (FORCE_RECONCILE) console.log("[sync] ⚠ this was a FORCE-RECONCILE run");
    if (warnings.length > 0) {
      console.warn(`[sync] warnings:\n${warnings.map((w) => `  - ${w}`).join("\n")}`);
    }
    console.log(`[sync] RESULT: ${String(report.result)} (${durationSec}s)${failures.length ? `\n[sync] failures:\n${failures.map((f) => `  - ${f}`).join("\n")}` : ""}`);

  const resultPath = getEnvironmentVariable("S1_RESULT_JSON_PATH");
    if (resultPath) {
      try {
        fs.writeFileSync(resultPath, JSON.stringify(report));
      } catch (e) {
        console.error(`[sync] could not write S1_RESULT_JSON_PATH: ${(e as Error).message}`);
      }
    }
    if (!DRY_RUN) {
      try {
        aggregateRunId = await recordRun(startedAt, { command: "sync", mode: MODE, profile: PROFILE_NAME, dryRun: DRY_RUN, forceReconcile: FORCE_RECONCILE, skipStage: SKIP_STAGE, keepGoing: KEEP_GOING }, report);
      } catch (e) {
        // Recording is part of the aggregate contract.  Do not let a broken
        // connection turn an otherwise useful stage/fleet failure into an
        // apparently successful process.
        noteCleanupFailure(failures, "aggregate record", e);
        report.failures = failures;
        report.result = "FAIL";
      }
    } else {
      console.log("[sync] dry-run: no runs row recorded");
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (e) {
      noteCleanupFailure(failures, "temporary directory cleanup", e);
    }
    if (writeFence) {
      try {
        await finalizeWriteFenceReport(writeFence, report, failures);
      } catch (e) {
        // finalizeWriteFenceReport is defensive today, but retain the
        // aggregate failure if its implementation or lease changes.
        noteCleanupFailure(failures, "app write fence cleanup", e);
        report.failures = failures;
        report.result = "FAIL";
      }
      if ((report.writeFence as { releaseStatus?: string }).releaseStatus === "released") {
        console.log("[sync] app write fence: RELEASED — writes and background work may resume");
      } else {
        console.error("[sync] app write fence: explicit release failed; lock session discarded and database pool will close");
      }
      if (aggregateRunId !== undefined) {
        try {
          await updateRunReport(aggregateRunId, report);
        } catch (e) {
          noteCleanupFailure(failures, "aggregate update", e);
          report.failures = failures;
          report.result = "FAIL";
        }
      }
      // Write the process result after every cleanup/persistence attempt so
      // operators never read a stale PASS when terminal cleanup failed.
      if (resultPath) {
        try {
          fs.writeFileSync(resultPath, JSON.stringify(report));
        } catch (e) {
          console.error(`[sync] could not update S1_RESULT_JSON_PATH with fence cleanup: ${(e as Error).message}`);
        }
      }
      console.log(`[sync] FINAL RESULT after fence cleanup: ${String(report.result)}`);
    }
    // These are independent terminal operations: always attempt pool
    // shutdown even if releasing the lock client fails.  Neither operation
    // may replace the original stage/fleet/parity failure.
    try {
      lockClient.release();
    } catch (e) {
      noteCleanupFailure(failures, "advisory lock release", e);
    }
    try {
      await pgPool.end();
    } catch (e) {
      noteCleanupFailure(failures, "database pool shutdown", e);
    }
    if (failures.length > 0) {
      report.failures = failures;
      report.result = "FAIL";
      if (resultPath) {
        try {
          fs.writeFileSync(resultPath, JSON.stringify(report));
        } catch (e) {
          console.error(`[sync] could not update S1_RESULT_JSON_PATH after terminal cleanup: ${conciseError(e)}`);
        }
      }
    }
    process.exitCode = failures.length === 0 ? 0 : 1;
  }
}

main().catch((e) => {
  const dbg = getEnvironmentVariable("S1_MIGRATION_DEBUG") === "1";
  console.error(dbg ? e : `FATAL ${(e as Error).name}: ${String((e as Error).message ?? e).split("\n")[0]}`);
  process.exit(1);
});
