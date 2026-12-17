import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanSourceForViolations } from "../../scripts/dev/check-async-task-harness";

describe("async-task-harness architecture lint rule", () => {
  it("flags direct node-cron usage outside the cron scheduler", () => {
    const violations = scanSourceForViolations(
      "server/modules/example.ts",
      `import cron from "node-cron";\ncron.schedule("* * * * *", () => {});`,
    );
    expect(violations.length).toBeGreaterThanOrEqual(2);
    expect(violations.every((v) => v.kind === "direct node-cron usage")).toBe(true);
  });

  it("flags unapproved setInterval loops and detached fire-and-forget async launches", () => {
    const violations = scanSourceForViolations(
      "server/modules/example.ts",
      [
        `setInterval(() => poll(), 5000);`,
        `setImmediate(async () => { await doWork(); });`,
        `void (async () => { await moreWork(); })();`,
      ].join("\n"),
    );
    expect(violations.map((v) => v.kind)).toEqual([
      "unapproved setInterval loop",
      "unapproved detached async launch",
      "unapproved detached async launch",
    ]);
  });

  it("flags direct self-rescheduling setTimeout loops in functions, arrows, and class methods", () => {
    const code = [
      `function poll() {`,
      `  doWork();`,
      `  setTimeout(poll, 5000);`,
      `}`,
      `const tick = async () => {`,
      `  await doWork();`,
      `  globalThis.setTimeout(() => { void tick(); }, 1000);`,
      `};`,
      `class Poller {`,
      `  private timer?: ReturnType<typeof setTimeout>;`,
      `  private beat() {`,
      `    this.run().finally(() => {`,
      `      this.timer = setTimeout(() => this.beat(), 60_000);`,
      `    });`,
      `  }`,
      `  private boundBeat() {`,
      `    this.timer = setTimeout(this.boundBeat.bind(this), 60_000);`,
      `  }`,
      `  private async run() {}`,
      `}`,
      `setTimeout(function namedLoop() {`,
      `  setTimeout(namedLoop, 2000);`,
      `}, 2000);`,
    ].join("\n");

    const violations = scanSourceForViolations("server/modules/example.ts", code);
    expect(violations.map((v) => v.kind)).toEqual([
      "unapproved self-rescheduling setTimeout loop",
      "unapproved self-rescheduling setTimeout loop",
      "unapproved self-rescheduling setTimeout loop",
      "unapproved self-rescheduling setTimeout loop",
      "unapproved self-rescheduling setTimeout loop",
    ]);
    expect(violations.map((v) => v.line)).toEqual([3, 7, 13, 17, 22]);
  });

  it("flags mutually recursive self-rescheduling setTimeout loops", () => {
    const code = [
      `class LeaseLoop {`,
      `  private schedule() {`,
      `    setTimeout(() => { void this.renew(); }, 5000);`,
      `  }`,
      `  private async renew() {`,
      `    await checkLease();`,
      `    this.schedule();`,
      `  }`,
      `}`,
      `function scheduleNext() {`,
      `  setTimeout(runPoll, 5000);`,
      `}`,
      `function runPoll() {`,
      `  doWork().finally(scheduleNext);`,
      `}`,
    ].join("\n");

    const violations = scanSourceForViolations("server/modules/example.ts", code);
    expect(violations.map((v) => v.kind)).toEqual([
      "unapproved self-rescheduling setTimeout loop",
      "unapproved self-rescheduling setTimeout loop",
    ]);
    expect(violations.map((v) => v.line)).toEqual([3, 11]);
  });

  it("allows one-shot timeouts, debounces, and Promise sleep delays", () => {
    const code = [
      `export function sleep(ms: number) {`,
      `  return new Promise((resolve) => setTimeout(resolve, ms));`,
      `}`,
      `let debounceTimer: ReturnType<typeof setTimeout> | undefined;`,
      `export function scheduleFlush() {`,
      `  if (debounceTimer) clearTimeout(debounceTimer);`,
      `  debounceTimer = setTimeout(() => flushNow(), 250);`,
      `}`,
      `function flushNow() {`,
      `  // Does not call scheduleFlush().`,
      `  console.log("flushed");`,
      `}`,
      `export async function withTimeout<T>(work: Promise<T>, ms: number) {`,
      `  return Promise.race([`,
      `    work,`,
      `    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),`,
      `  ]);`,
      `}`,
    ].join("\n");

    expect(scanSourceForViolations("server/modules/example.ts", code)).toEqual([]);
  });

  it("allows documented infrastructure self-rescheduling setTimeout timers but still guards setInterval", () => {
    const processReporterSource = readFileSync("server/services/process-reporter.ts", "utf8");
    expect(
      scanSourceForViolations("server/services/process-reporter.ts", processReporterSource),
    ).toEqual([]);
    // The same self-rescheduling pattern is flagged outside the allowlist.
    expect(
      scanSourceForViolations("server/modules/unapproved-reporter.ts", processReporterSource).map(
        (v) => v.kind,
      ),
    ).toEqual(["unapproved self-rescheduling setTimeout loop"]);
    // Allowing self-rescheduling setTimeout does not silently allow setInterval.
    expect(
      scanSourceForViolations(
        "server/services/process-reporter.ts",
        `setInterval(() => {}, 1000);`,
      ).map((v) => v.kind),
    ).toEqual(["unapproved setInterval loop"]);

    for (const file of [
      "server/services/resource-lease.ts",
      "server/plugins/system/cron/ownership.ts",
      "server/services/async-tasks/harness.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(scanSourceForViolations(file, src)).toEqual([]);
    }
  });

  it("allows normal async/await handlers, comments, and allowlisted infrastructure files", () => {
    const normalCode = [
      `// Comments mentioning setInterval(), setTimeout(() => poll(), 1000), and node-cron are ignored.`,
      `export async function handleRequest(req: any, res: any) {`,
      `  const row = await loadData(req.params.id);`,
      `  res.json(row);`,
      `}`,
    ].join("\n");
    expect(scanSourceForViolations("server/modules/example.ts", normalCode)).toEqual([]);
    expect(
      scanSourceForViolations(
        "server/plugins/system/cron/scheduler.ts",
        `import * as cron from "node-cron";\ncron.createTask("* * * * *", async () => {});`,
      ),
    ).toEqual([]);
    expect(
      scanSourceForViolations(
        "server/services/async-tasks/harness.ts",
        `const t = setInterval(() => {}, 5000);`,
      ),
    ).toEqual([]);
  });
});
