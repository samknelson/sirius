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

  it("allows normal async/await handlers, comments, and allowlisted infrastructure files", () => {
    const normalCode = [
      `// Comments mentioning setInterval() and node-cron are ignored.`,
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
