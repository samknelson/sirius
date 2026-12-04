#!/usr/bin/env npx tsx
/** Advisory timing summary; --report never launches Vitest. See docs/test-slow.md. */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { constants } from "node:os";
import { getRawProcessEnv } from "../../server/config/env-registry";
import { summarize } from "./test-slow-summary";

function main(): number {
  const filters: string[] = [];
  let report: string | undefined;
  let save: string | undefined;
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help") {
      console.log("test:slow [--save-report path] [Vitest filters/options]\ntest:slow --report path\nSee docs/test-slow.md. Budgets are advisory.");
      return 0;
    }
    if (arg === "--report" || arg === "--save-report") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new Error(`${arg} needs a path`);
      if (arg === "--report") {
        if (report) throw new Error("Use --report only once");
        report = value;
      } else {
        if (save) throw new Error("Use --save-report only once");
        save = value;
      }
    } else {
      // This wrapper owns the reporter/output and always performs one finite run.
      if (/^--(?:reporter|outputFile|watch|ui|run|save-report|report)(?:[.=]|$)/.test(arg) || arg === "-w") {
        throw new Error(`Unsupported wrapper option: ${arg}. See --help.`);
      }
      filters.push(arg);
    }
  }
  if (report) {
    if (save || filters.length) throw new Error("--report cannot be combined with run options");
    summarize(JSON.parse(readFileSync(report, "utf8")));
    return 0; // Reading evidence succeeds independently of the saved test outcome.
  }

  const directory = mkdtempSync(join(tmpdir(), "sirius-vitest-slow-"));
  const output = join(directory, "report.json");
  let executionStatus = 2;
  try {
    const started = performance.now();
    const result = spawnSync(process.execPath, [
      "node_modules/vitest/vitest.mjs", "run", ...filters,
      "--reporter=default", `--reporter=${resolve("scripts/tools/test-slow-reporter.ts")}`,
      `--outputFile=${output}`,
    ], { stdio: "inherit", env: getRawProcessEnv() });
    const execution = {
      wallMs: performance.now() - started,
      exitCode: result.status,
      signal: result.signal,
      error: result.error?.message,
    };
    executionStatus = result.status ?? (result.signal ? 128 + constants.signals[result.signal] : 1);
    if (result.error) console.error(`[test:slow] ${result.error.message}`);
    try {
      const data = JSON.parse(readFileSync(output, "utf8"));
      data.slowProfile = { ...data.slowProfile, execution };
      if (save) {
        mkdirSync(dirname(resolve(save)), { recursive: true });
        writeFileSync(save, JSON.stringify(data, null, 2) + "\n");
        console.log(`[test:slow] Retained report: ${save}`);
      }
      summarize(data);
    } catch (error) {
      console.error(`[test:slow] Could not read, save or summarize report: ${error instanceof Error ? error.message : String(error)}`);
      if (executionStatus === 0) executionStatus = 2;
    }
    return executionStatus;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`[test:slow] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
