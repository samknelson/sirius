import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertNoForbiddenScheduledFlags,
  assertScheduledDailyReport,
  DAILY_SYNC_COMMAND,
  SCHEDULED_SYNC_ARGS,
  sanitizeDailySummary,
  summaryMessage,
} from "../../scripts/s1-migration/lib/daily-automation";
import { emptyWmbPhase, runWmbEventPhase } from "../../scripts/s1-migration/lib/wmb-event-phase";
import { reviewedCoverageDetail } from "./wmb-coverage-fixture";
import { projectBalanceDiagnostics, projectPaymentRejects } from "../../scripts/s1-migration/lib/report-diagnostics";
import { migrationDirectory, migrationScriptPath } from "../../scripts/s1-migration/lib/paths";

const disabledWmb = { ...emptyWmbPhase(false), status: "disabled" as const,
  reason: "awaiting-tested-image-activation" };

const passing = {
  command: "sync",
  mode: "daily",
  profile: "production",
  result: "PASS",
  durationSec: 123,
  forceReconcile: false,
  skipStage: false,
  skipSeeders: true,
  keepGoing: true,
  dryRun: false,
  financialLinkApprovals: { payment: false, ar: false },
  financialIdentity: { blocked: 0, mismatched: 0, counts: { attribution_mismatches: 0 } },
  gates: { stage: "pass", fleet: "pass", findingsMode: "pass", parity: "pass", financialIdentity: "pass", wmbEvents: "disabled" },
  wmbEvents: disabledWmb,
  fleetTotals: { created: 1, unchanged: 20, rejected: 0 },
  findingsByKind: {},
};

describe("scheduled S1 daily automation", () => {
  it("runs at 00:01 Pacific on weekdays with a weekday late check", () => {
    const setup = readFileSync(migrationScriptPath("aws/configure-daily-sync.sh"), "utf8");
    expect(setup).toContain('DAILY_EXPRESSION="cron(1 0 ? * MON-FRI *)"');
    expect(setup).toContain('LATE_EXPRESSION="cron(0 9 ? * MON-FRI *)"');
    expect(setup).toContain("--schedule-expression-timezone America/Los_Angeles");
    expect(setup).toContain('AssignPublicIp: "ENABLED"');
    expect(setup).toContain("assignPublicIp=ENABLED");
    const commands = [...setup.matchAll(/command: \["sh","-c","([^"]+)"\]/g)].map(match => match[1]);
    expect(commands).toEqual([
      "cd /app && exec npx tsx /app/components/sitespecific.bao.s1migration/scripts/s1-migration/run-scheduled-daily.ts",
      "cd /app && exec npx tsx /app/components/sitespecific.bao.s1migration/scripts/s1-migration/check-scheduled-daily-late.ts",
    ]);
  });

  it.each([
    ["repository root", resolve(migrationDirectory, "../../../..")],
    ["component directory", resolve(migrationDirectory, "../..")],
  ])("resolves scheduled entrypoints from the %s without changing data-path semantics", (_label, cwd) => {
    const original = process.cwd();
    try {
      process.chdir(cwd);
      for (const entry of [DAILY_SYNC_COMMAND[2], SCHEDULED_SYNC_ARGS[1]]) {
        expect(isAbsolute(entry)).toBe(true);
        expect(existsSync(entry)).toBe(true);
        expect(resolve(cwd, entry)).toBe(entry);
      }
      expect(process.cwd()).toBe(cwd);
      expect(resolve("relative-output.json")).toBe(resolve(cwd, "relative-output.json"));
    } finally {
      process.chdir(original);
    }
  });

  it("pins the wrapper command and refuses operator-only flags", () => {
    expect(DAILY_SYNC_COMMAND).toEqual(["npx", "tsx", migrationScriptPath("run-scheduled-daily.ts")]);
    expect(SCHEDULED_SYNC_ARGS).toEqual([
      "tsx",
      migrationScriptPath("sync.ts"),
      "--mode",
      "daily",
      "--profile",
      "production",
      "--skip-seeders",
      "--keep-going",
    ]);
    expect(() => assertNoForbiddenScheduledFlags([])).not.toThrow();
    for (const flag of [
      "--skip-stage",
      "--force-reconcile",
      "--allow-rejects",
      "--allow-findings",
      "--keep-going",
      "--dry-run",
      "--approve-payment-links",
      "--approve-ledger-links",
      "--financial-links-checkpoint",
    ]) {
      expect(() => assertNoForbiddenScheduledFlags([flag])).toThrow(/operator-only/);
    }
  });

  it("builds an aggregate-only clean completion summary", () => {
    const summary = sanitizeDailySummary(passing);
    expect(summary.status).toBe("success");
    expect(summary.counters).toEqual({ created: 1, unchanged: 20, rejected: 0 });
    expect(summaryMessage(summary, new Date("2026-09-16T12:00:00Z"))).not.toContain("database");
  });

  it("keeps detailed run diagnostics out of daily alert summaries", () => {
    const diagnostic = { nid: 12345, name: "private-canary-name", stderr: "private-canary-error" };
    const summary = sanitizeDailySummary({ ...passing, result: "FAIL",
      ...{ fleet: [{ failureDetail: diagnostic, verify: { diagnostics: diagnostic } }],
        parity: { balance: { diagnostics: diagnostic } } },
    });
    expect(summary.status).toBe("failure");
    expect(JSON.stringify(summary)).not.toContain("private-canary");
    expect(JSON.stringify(summary)).not.toContain("12345");
  });

  it.each([0, 25, 26])("bounds parity and payment samples with accurate totals at %i failures", n => {
    const samples = Array.from({ length: n }, (_, nid) => ({ nid, email: "private-canary@example.com",
      status: "private-canary-status", key: "private-canary-key" }));
    const payments = projectPaymentRejects({ status_missing: n }, { rejectSamples: { status_missing: samples } });
    expect(payments.counts.status_missing).toBe(n);
    expect(payments.samples.status_missing).toHaveLength(Math.min(25, n));
    expect(payments.samplesTruncated.status_missing).toBe(n > 25);
    const balance = projectBalanceDiagnostics({
      failures: Array.from({ length: n }, () => "mismatch class not allowed: payment_status_missing=1"),
      mismatches: { payment_status_missing: n }, mismatchSamples: { payment_status_missing: samples },
      perAccount: Array.from({ length: n }, (_, i) => ({
        accountId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, ok: i !== n - 1,
        accountName: "private-canary-account", ar: { s1Sum: "1.00", s2Sum: "2.00", driftCents: 100 },
      })),
    });
    expect(balance.mismatches.payment_status_missing).toBe(n);
    expect(balance.mismatchSamples.payment_status_missing).toHaveLength(Math.min(25, n));
    expect(balance.samplesTruncated.payment_status_missing).toBe(n > 25);
    expect(balance).toMatchObject({ failureCount: n, accountCount: n,
      failuresTruncated: n > 25, accountsTruncated: n > 25 });
    expect(balance.failures).toHaveLength(Math.min(25, n));
    expect(balance.perAccount).toHaveLength(Math.min(25, n));
    if (n > 0) expect(balance.perAccount[0].ok).toBe(false);
    expect(JSON.stringify({ balance, payments })).not.toContain("private-canary");
  });

  it("separates report-only findings from hard failure", () => {
    expect(sanitizeDailySummary({
      ...passing,
      findingsByKind: { deleted_in_s1: 3, pending_retention: 1 },
    }).status).toBe("findings");
    expect(sanitizeDailySummary({ ...passing, result: "FAIL" }).status).toBe("failure");
  });

  it("fails closed on an unsafe or malformed report", () => {
    expect(() => assertScheduledDailyReport({ ...passing, dryRun: true })).toThrow(/dryRun/);
    expect(() => assertScheduledDailyReport({ ...passing, financialLinkApprovals: { payment: true, ar: false } }))
      .toThrow(/approvals/);
    expect(() => assertScheduledDailyReport({ ...passing, financialIdentity: undefined })).toThrow(/identity evidence missing/);
    expect(() => assertScheduledDailyReport({ ...passing,
      financialIdentity: { blocked: 0, mismatched: 0, counts: { attribution_mismatches: 2 } } }))
      .toThrow(/identity evidence to pass/);
    expect(() => assertScheduledDailyReport({ ...passing, skipStage: true })).toThrow(/skipStage/);
    expect(() => assertScheduledDailyReport({ ...passing, keepGoing: false })).toThrow(/keepGoing/);
    expect(() => assertScheduledDailyReport({ ...passing, keepGoing: undefined })).toThrow(/keepGoing/);
    expect(() => assertScheduledDailyReport({ ...passing, mode: "final-freeze" })).toThrow(/mode/);
    expect(() => assertScheduledDailyReport({ ...passing, skipSeeders: false })).toThrow(/skipSeeders/);
    const { skipSeeders: _omitted, ...withoutSkipSeeders } = passing;
    expect(() => assertScheduledDailyReport(withoutSkipSeeders)).toThrow(/skipSeeders/);
    expect(() => assertScheduledDailyReport({ ...passing, forceReconcile: true })).toThrow(/forceReconcile/);
    expect(() => assertScheduledDailyReport({ ...passing, profile: "dev" })).toThrow(/profile/);
    expect(() => assertScheduledDailyReport({ ...passing, gates: { ...passing.gates, fleet: "fail" } }))
      .toThrow(/fleet gate/);
    expect(() => assertScheduledDailyReport({ ...passing, gates: { ...passing.gates, parity: "skipped" } }))
      .toThrow(/parity gate/);
    expect(() => assertScheduledDailyReport({ ...passing, gates: {} })).toThrow(/stage gate/);
    expect(() => assertScheduledDailyReport({ ...passing, result: "FAIL", gates: { fleet: "fail", wmbEvents: "disabled" } }))
      .not.toThrow();
  });

  it("includes separate event counters and removes untrusted fields from alerts", () => {
    const summary = sanitizeDailySummary({ ...passing, wmbEvents: {
      ...disabledWmb, credentials: "must-not-leak", workersSample: ["must-not-leak"],
    } });
    expect(summary.wmbEvents.status).toBe("disabled");
    expect(summaryMessage(summary)).not.toContain("must-not-leak");
    expect(() => sanitizeDailySummary({ ...passing, wmbEvents: {
      ...disabledWmb, reason: "credential=must-not-leak",
    } })).toThrow("malformed WMB");
    expect(() => sanitizeDailySummary({ ...passing, wmbEvents: {
      ...disabledWmb, totals: { ...disabledWmb.totals, failed: -1 },
    } })).toThrow("malformed WMB");
    expect(() => sanitizeDailySummary({ ...passing, wmbEvents: {
      ...disabledWmb, status: "pass",
    } })).toThrow("malformed WMB");
    expect(() => sanitizeDailySummary({ ...passing, wmbEvents: {
      ...disabledWmb, status: "fail", reason: "page-execution-failed",
    }, gates: { ...passing.gates, wmbEvents: "fail" } })).toThrow("PASS requires WMB");
  });

  it("reports accepted rejects and completed candidate traversal without source-completeness claims", async () => {
    const wmbEvents = await runWmbEventPhase({ enabled: true, dryRun: false,
      importSucceeded: true, stagingComplete: true, detail: reviewedCoverageDetail, horizon: "2026-10" },
    async () => ({ mode: "live", basis: "stored-coverage", cutoff: "2026-10", workers: 0,
      afterWorker: "", lastWorker: null, nextAfterWorker: null, incomplete: false,
      totals: { created: 0, unchanged: 0, removed: 0, skipped: 0, failed: 0 }, byTypeBenefitMonth: [] }));
    const report = { ...passing, wmbEvents: { ...wmbEvents,
      sourceHistory: { ...wmbEvents.sourceHistory, sourceRows: ["must-not-leak"], credentials: "must-not-leak" } },
      gates: { ...passing.gates, wmbEvents: "pass" }, fleetTotals: { rejected: 82854 } };
    const summary = sanitizeDailySummary(report);
    expect(summary).toMatchObject({ result: "PASS", gates: { wmbEvents: "pass" },
      wmbEvents: { complete: true, cutoff: "2026-10", policy: "accepted-import-stored-coverage",
        sourceHistory: { complete: false, rejectedSpans: 82854, stagedSpans: 646623, processedSpans: 646623 } } });
    expect(summaryMessage(summary)).not.toContain("must-not-leak");
    for (const patch of [{ complete: true }, { rejectedSpans: -1 }, { processedSpans: 1 },
      { inclusiveCutoff: "2026-09" }, { verifyFailures: 1 }]) {
      expect(() => sanitizeDailySummary({ ...report, wmbEvents: { ...wmbEvents,
        sourceHistory: { ...wmbEvents.sourceHistory, ...patch } } })).toThrow("malformed WMB");
    }
    expect(() => sanitizeDailySummary({ ...report, wmbEvents: { ...wmbEvents, sourceHistory: null } }))
      .toThrow("malformed WMB");
    expect(() => sanitizeDailySummary({ ...report, wmbEvents: { ...wmbEvents, policy: "complete-source-history" } }))
      .toThrow("malformed WMB");
  });
});
