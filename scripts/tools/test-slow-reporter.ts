/** Opt-in only. Retain worker diagnostics, never parent hook receipt intervals. */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { JsonReporter, type TestModule } from "vitest/node";

function errorText(error: unknown): string {
  if (error && typeof error === "object") {
    if ("stack" in error && typeof error.stack === "string") return error.stack;
    if ("message" in error && typeof error.message === "string") return error.message;
  }
  return String(error);
}

export default class SlowReporter extends JsonReporter {
  constructor() {
    super({});
  }

  override async onTestRunEnd(modules: readonly TestModule[]) {
    await super.onTestRunEnd(modules);
    const output = this.ctx.config.outputFile;
    if (typeof output !== "string") throw new Error("Slow reporter requires --outputFile=<path>");
    const path = resolve(this.ctx.config.root, output);
    const report = JSON.parse(readFileSync(path, "utf8"));
    report.slowProfile = {
      version: 1,
      // Keep run settings even if no module could be collected.
      importMeasurement: this.ctx.config.experimental.importDurations,
      modules: modules.map(mod => ({
        file: mod.moduleId,
        state: mod.state(),
        diagnostic: mod.diagnostic(),
        // Resolve per project, not just the root config. Additive v1 evidence.
        importMeasurement: {
          ...mod.project.config.experimental.importDurations,
          isolate: mod.project.config.isolate,
          pool: mod.project.config.pool,
          viteModuleRunner: mod.project.config.experimental.viteModuleRunner ?? true,
          project: mod.project.name,
        },
        errors: [
          ...mod.errors(),
          ...Array.from(mod.children.allSuites()).flatMap(suite => suite.errors()),
        ].map(errorText),
        tests: Array.from(mod.children.allTests(), test => ({
          name: test.fullName,
          state: test.result().state === "skipped" && test.options.mode === "todo" ? "todo" : test.result().state,
          note: test.result().state === "skipped" ? `declared mode: ${test.options.mode}; may be blocked if its suite failed` : undefined,
          diagnostic: test.diagnostic(),
        })),
      })),
      unhandledErrors: this.ctx.state.getUnhandledErrors().map(errorText),
    };
    writeFileSync(path, JSON.stringify(report) + "\n");
  }
}
