import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/bringup-report.ts
function setBringUpMode(mode) {
  report.mode = mode;
}
function recordDatabaseIdentity(identity) {
  report.database = identity;
}
function recordDatabaseState(state, liveTableCount) {
  report.databaseState = state;
  report.liveTableCount = liveTableCount;
}
function recordDatabaseBootstrapped() {
  report.bootstrapped = true;
}
function recordCoreMigrationStatus(status) {
  report.core.storedVersion = status.storedVersion;
  report.core.highestRegisteredVersion = status.highestRegisteredVersion;
  report.core.highestBaselineVersion = status.highestBaselineVersion;
  report.core.pending = status.pending;
}
function recordCoreMigrationRun(ran) {
  report.core.ran = ran;
}
function recordMigrationResume(resume) {
  report.core.resume = resume;
}
function recordComponentMigrationStatus(enabledCount, schemaManaging) {
  report.components = { enabledCount, schemaManaging };
}
function recordDriftOutcome(status, summary) {
  report.drift = { status, summary };
}
function recordBringUpConcurrency(outcome, details) {
  report.concurrency.outcome = outcome;
  if (details && "waitedMs" in details) report.concurrency.waitedMs = details.waitedMs ?? null;
  if (details && "peer" in details) report.concurrency.peer = details.peer ?? null;
}
function recordBringUpConcurrencyNote(note) {
  report.concurrency.notes.push(note);
}
function recordBringUpFailure(phase, message) {
  report.failure = { phase, message };
}
function section(lines, title) {
  lines.push("");
  lines.push(`-- ${title} ${"-".repeat(Math.max(0, WIDTH - title.length - 4))}`);
}
function describeState(state) {
  switch (state) {
    case "empty":
      return "EMPTY (no tables in the public schema)";
    case "partially-initialized":
      return "PARTIALLY INITIALIZED (tables present, but no `variables` table)";
    case "initialized":
      return "INITIALIZED (this app's `variables` table is present)";
    default:
      return "UNKNOWN (not classified)";
  }
}
function describeConcurrency(outcome) {
  switch (outcome) {
    case "unlocked-report-only":
      return "no lock taken (report-only writes nothing, so it cannot race)";
    case "sole":
      return "SOLE \u2014 the lock was free; this task did the bring-up alone";
    case "waited-and-proceeded":
      return "WAITED for another booting task, then did remaining work itself";
    case "deferred-to-peer":
      return "DEFERRED \u2014 another task brought the schema up; verified and skipped";
    case "peer-failed":
      return "PEER FAILED \u2014 another task's bring-up failed while this one waited";
    case "lock-timeout":
      return "TIMED OUT waiting for the lock (another task holds it, or died holding it)";
    default:
      return "not run";
  }
}
function formatBringUpReport() {
  const r = report;
  const lines = [];
  lines.push(RULE);
  lines.push(
    `SCHEMA BRING-UP REPORT${r.mode === "report-only" ? "  [REPORT-ONLY \u2014 nothing was written]" : ""}`
  );
  lines.push(RULE);
  section(lines, "Database");
  if (r.database) {
    lines.push(`  host:       ${r.database.host}:${r.database.port}`);
    lines.push(`  database:   ${r.database.database}`);
    lines.push(`  user:       ${r.database.user}`);
    lines.push(`  driver:     ${r.database.driver}`);
    lines.push(`  tls:        ${r.database.tls}`);
    lines.push(`  url source: ${r.database.urlSource}`);
  } else {
    lines.push("  (no connection was established \u2014 the URL could not be resolved)");
  }
  lines.push(`  state:      ${describeState(r.databaseState)}`);
  if (r.liveTableCount !== null) {
    lines.push(`  tables:     ${r.liveTableCount} in the public schema`);
  }
  if (r.bootstrapped) {
    lines.push("  bootstrap:  this boot CREATED the schema (ALLOW_EMPTY_DB_BOOTSTRAP=1)");
  }
  section(lines, "Core migrations (migrations_version)");
  lines.push(
    `  stored version:            ${r.core.storedVersion === null ? "(not read)" : r.core.storedVersion}`
  );
  lines.push(`  highest registered:        ${r.core.highestRegisteredVersion}`);
  lines.push(
    `  highest baseline script:   ${r.core.highestBaselineVersion === 0 ? "(none registered)" : r.core.highestBaselineVersion}`
  );
  if (r.core.resume) {
    lines.push(
      `  resume override:           MIGRATIONS_RESUME_FROM_VERSION=${r.core.resume.requestedVersion} ` + (!r.core.resume.applied ? `\u2014 no change (stored version was already ${r.core.resume.previousVersion})` : r.core.resume.requestedVersion < r.core.resume.previousVersion ? `\u2014 stored version LOWERED from ${r.core.resume.previousVersion} (migrations above it replay)` : `\u2014 stored version RAISED from ${r.core.resume.previousVersion} (migrations up to ${r.core.resume.requestedVersion} declared applied and will NEVER run here)`)
    );
  }
  if (r.core.pending.length === 0) {
    lines.push("  pending:                   none");
  } else {
    lines.push(`  pending (${r.core.pending.length}):`);
    for (const m of r.core.pending) lines.push(`    - ${m.version}  ${m.name}`);
  }
  lines.push(
    `  applied this boot:         ${r.core.ran === null ? "(runner did not run)" : r.core.ran}`
  );
  section(lines, "Component migrations");
  if (!r.components) {
    lines.push("  (component cache was not loaded)");
  } else {
    lines.push(
      `  enabled components:        ${r.components.enabledCount} (${r.components.schemaManaging.length} schema-managing, listed below)`
    );
    if (r.components.schemaManaging.length === 0) {
      lines.push("  (no enabled schema-managing component has registered migrations)");
    } else {
      for (const c of r.components.schemaManaging) {
        const stored = c.storedVersion === null ? "unstamped" : c.storedVersion;
        const pending = c.pending.length === 0 ? "up to date" : `pending ${c.pending.map((m) => `${m.version}:${m.name}`).join(", ")}`;
        lines.push(`    - ${c.componentId}: at ${stored} of ${c.highestVersion} \u2014 ${pending}`);
      }
    }
  }
  section(lines, "Concurrent boot (schema bring-up lock)");
  lines.push(`  outcome: ${describeConcurrency(r.concurrency.outcome)}`);
  if (r.concurrency.waitedMs !== null) {
    lines.push(`  waited:  ${r.concurrency.waitedMs} ms for the lock`);
  }
  if (r.concurrency.peer) {
    const p = r.concurrency.peer;
    lines.push(
      `  peer:    boot ${p.bootId} ${p.status}` + (p.finishedAt ? ` at ${p.finishedAt}` : ` (started ${p.startedAt})`)
    );
    if (p.phase) lines.push(`           phase: ${p.phase}`);
    if (p.error) for (const line of p.error.split("\n")) lines.push(`           ${line}`);
  }
  for (const note of r.concurrency.notes) lines.push(`  ${note}`);
  section(lines, "Schema drift gate");
  lines.push(`  status: ${r.drift.status}`);
  for (const line of r.drift.summary) lines.push(`  ${line}`);
  if (r.failure) {
    section(lines, "BRING-UP FAILED");
    lines.push(`  phase: ${r.failure.phase}`);
    for (const line of r.failure.message.split("\n")) lines.push(`  ${line}`);
  }
  lines.push("");
  lines.push(RULE);
  return lines.join("\n");
}
function printBringUpReport() {
  if (printed) return;
  printed = true;
  console.log("\n" + formatBringUpReport() + "\n");
}
var report, WIDTH, RULE, printed;
var init_bringup_report = __esm({
  "server/services/bringup-report.ts"() {
    "use strict";
    report = {
      mode: "normal",
      database: null,
      databaseState: "unknown",
      liveTableCount: null,
      bootstrapped: false,
      core: {
        storedVersion: null,
        highestRegisteredVersion: 0,
        highestBaselineVersion: 0,
        pending: [],
        ran: null,
        resume: null
      },
      components: null,
      drift: { status: "not-run", summary: [] },
      concurrency: { outcome: "not-run", waitedMs: null, peer: null, notes: [] },
      failure: null
    };
    WIDTH = 78;
    RULE = "=".repeat(WIDTH);
    printed = false;
  }
});

export {
  setBringUpMode,
  recordDatabaseIdentity,
  recordDatabaseState,
  recordDatabaseBootstrapped,
  recordCoreMigrationStatus,
  recordCoreMigrationRun,
  recordMigrationResume,
  recordComponentMigrationStatus,
  recordDriftOutcome,
  recordBringUpConcurrency,
  recordBringUpConcurrencyNote,
  recordBringUpFailure,
  formatBringUpReport,
  printBringUpReport,
  init_bringup_report
};
