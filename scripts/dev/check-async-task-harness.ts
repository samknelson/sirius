#!/usr/bin/env tsx
/**
 * Check Async Task Harness Usage
 *
 * Detached background work in Sirius must run through the shared async-task
 * harness (`startAsyncTask` / `runAsyncTask` in `server/services/async-tasks`)
 * or a registered cron plugin (`server/plugins/system/cron/`) so every long-
 * running job has database-backed visibility, heartbeats, orphan recovery, and
 * cooperative cancellation.
 *
 * What this rule flags in production server code (`server/` and
 * `components/<id>/server/`):
 *
 *  1. Direct `node-cron` imports or `cron.schedule(` / `cron.createTask(`
 *     outside `server/plugins/system/cron/scheduler.ts`.
 *  2. Unapproved `setInterval(` loops outside the documented infrastructure
 *     allowlist (process heartbeats, cache watchers, WS keepalive, runner
 *     heartbeats).
 *  3. Unapproved detached fire-and-forget async launches
 *     (`setImmediate(async ...)` or `void (async () => ...)`), outside the
 *     documented infrastructure allowlist.
 *
 * Normal short-lived `async`/`await` route handlers, storage methods, and
 * helpers are untouched.
 *
 * Run with:  npx tsx scripts/dev/check-async-task-harness.ts
 *
 * Exits 0 on pass, 1 on violations.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SCANNED_EXTENSIONS = [".ts", ".js"];

/** Only the cron scheduler itself may import node-cron or schedule tasks. */
const CRON_ALLOWLIST = new Set<string>([
  "server/plugins/system/cron/scheduler.ts",
]);

/**
 * Infrastructure timers that intentionally run outside per-task tracking
 * (or serve as secondary heartbeats inside a harness-managed runner).
 */
const INTERVAL_ALLOWLIST = new Map<string, string>([
  [
    "server/services/async-tasks/harness.ts",
    "async-task harness itself: heartbeat and cooperative cancel poller",
  ],
  [
    "server/services/websocket.ts",
    "WebSocket connection ping/pong keepalive timer",
  ],
  [
    "server/services/component/cache.ts",
    "component-state cache invalidation poller",
  ],
  [
    "server/services/configuration-coherency.ts",
    "cross-process configuration revision poll timer",
  ],
  [
    "server/plugins/system/oneoff/runner.ts",
    "oneoff job_runs heartbeat/cancel bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/dispatcher.ts",
    "wizard step progress heartbeat bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/validation-run.ts",
    "wizard validation heartbeat bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/process-run.ts",
    "wizard process heartbeat bridge alongside startAsyncTask",
  ],
  [
    "components/sitespecific.freeman.edls_migrate/server/modules/sitespecific/freeman/edls-migrate/import.ts",
    "temporary Freeman cutover migration tool (excluded from framework churn)",
  ],
]);

/**
 * Short-lived infrastructure side effects or single-flight queue drainers that
 * intentionally use fire-and-forget async blocks rather than tracked user tasks.
 */
const DETACHED_ASYNC_ALLOWLIST = new Map<string, string>([
  [
    "server/storage/middleware/logging.ts",
    "best-effort audit log write after storage mutation",
  ],
  [
    "server/modules/webservices/index.ts",
    "best-effort usage counter write after HTTP response closes",
  ],
  [
    "server/services/websocket.ts",
    "per-message WebSocket frame dispatch",
  ],
  [
    "server/auth/sign-in-events.ts",
    "best-effort post-login history/event side effect",
  ],
  [
    "server/auth/providers/local.ts",
    "best-effort post-login side effect in local auth provider",
  ],
  [
    "server/plugins/system/oneoff/runner.ts",
    "oneoff heartbeat tick callback inside harness-managed run",
  ],
  [
    "components/trust.benefits.scan/server/services/wmb-auto-rescan.ts",
    "single-flight queue drainer for auto-enqueued benefit scans",
  ],
  [
    "components/sitespecific.bao/server/services/bao-dp-auto-rescan.ts",
    "single-flight queue drainer for BAO auto-rescans",
  ],
  [
    "components/sitespecific.bao/server/services/industry-benefits-rescan.ts",
    "post-commit trigger for industry benefits rescan queue",
  ],
]);

interface Violation {
  file: string;
  line: number;
  kind: string;
  snippet: string;
}

function isProductionServerFile(filePath: string): boolean {
  if (!SCANNED_EXTENSIONS.some((ext) => filePath.endsWith(ext))) return false;
  if (filePath.includes("/tests/") || filePath.includes("/__tests__/")) return false;
  if (filePath.endsWith(".test.ts") || filePath.endsWith(".spec.ts")) return false;
  if (filePath.startsWith("server/")) return true;
  if (/^components\/[^/]+\/server\//.test(filePath)) return true;
  return false;
}

function listCandidateFiles(): string[] {
  const tracked = execSync("git ls-files", { encoding: "utf8" }).split("\n");
  const untracked = execSync("git ls-files --others --exclude-standard", {
    encoding: "utf8",
  }).split("\n");
  const set = new Set<string>();
  for (const f of [...tracked, ...untracked]) {
    if (f && isProductionServerFile(f) && existsSync(f)) set.add(f);
  }
  return Array.from(set).sort();
}

/**
 * Replace line and block comments with spaces while preserving line numbers,
 * so prose comments referencing `node-cron` or `setInterval` do not trigger.
 */
function stripCommentsPreservingLines(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function scanSourceForViolations(file: string, rawSource: string): Violation[] {
  const violations: Violation[] = [];
  const cleaned = stripCommentsPreservingLines(rawSource);
  const rawLines = rawSource.split("\n");

  const checkPattern = (
    pattern: RegExp,
    kind: string,
    isAllowed: boolean,
  ) => {
    if (isAllowed) return;
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(cleaned)) !== null) {
      const line = lineNumberAt(cleaned, match.index);
      violations.push({
        file,
        line,
        kind,
        snippet: (rawLines[line - 1] ?? "").trim(),
      });
    }
  };

  checkPattern(
    /(?:from\s+["']node-cron["']|require\(\s*["']node-cron["']\s*\)|\bcron\.(?:schedule|createTask)\s*\()/g,
    "direct node-cron usage",
    CRON_ALLOWLIST.has(file),
  );

  checkPattern(
    /\bsetInterval\s*\(/g,
    "unapproved setInterval loop",
    INTERVAL_ALLOWLIST.has(file),
  );

  checkPattern(
    /(?:\bsetImmediate\s*\(\s*async\b|\bvoid\s*\(\s*async\b)/g,
    "unapproved detached async launch",
    DETACHED_ASYNC_ALLOWLIST.has(file),
  );

  return violations;
}

function main(): void {
  const files = listCandidateFiles();
  const violations: Violation[] = [];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    violations.push(...scanSourceForViolations(file, source));
  }

  if (violations.length === 0) {
    console.log(
      `[check-async-task-harness] OK — detached background launches, intervals, and cron scheduling go through the async-task harness (${files.length} server files scanned).`,
    );
    process.exit(0);
  }

  console.error(
    `[check-async-task-harness] FAILED — ${violations.length} violation(s) found:\n`,
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} — ${v.kind}`);
    console.error(`    ${v.snippet}`);
  }
  console.error(
    `\nHow to fix:\n` +
      `  • For detached background tasks, use startAsyncTask(...) or runAsyncTask(...) from server/services/async-tasks.\n` +
      `  • For recurring scheduled work, register a cron plugin under server/plugins/system/cron/.\n` +
      `  • For genuine low-level infrastructure timers (heartbeats, cache watchers, keepalives), document and add the file to the allowlist in scripts/dev/check-async-task-harness.ts.\n`,
  );
  process.exit(1);
}

const isDirectExecution =
  process.argv[1]?.endsWith("check-async-task-harness.ts") ||
  process.argv[1]?.endsWith("check-async-task-harness.js");
if (isDirectExecution) {
  main();
}
