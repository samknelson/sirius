#!/usr/bin/env npx tsx
/** Advisory timing summary; --report never launches Vitest. See docs/development/test-slow.md. */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { constants } from "node:os";
import { getRawProcessEnv } from "../../server/config/env-registry";
import { summarize } from "./test-slow-summary";

function main(): number {
  const filters: string[] = [];
  let report: string | undefined;
  let save: string | undefined;
  let importLimit: number | undefined;
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help") {
      console.log("test:slow [--imports 1..1000] [--save-report path] [Vitest filters/options]\ntest:slow --report path\nSee docs/development/test-slow.md. Budgets and import rankings are advisory.");
      return 0;
    }
    if (arg === "--imports" || arg.startsWith("--imports=")) {
      if (importLimit !== undefined) throw new Error("Use --imports only once");
      const value = arg === "--imports" ? args[++i] : arg.slice("--imports=".length);
      if (!value || !/^[1-9]\d*$/.test(value) || Number(value) > 1000) {
        throw new Error("--imports needs an integer from 1 to 1000 (per test module)");
      }
      importLimit = Number(value);
    } else if (arg === "--report" || arg === "--save-report") {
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
      if (/^--(?:no-)?experimental(?:$|=|\.importDurations(?:[.=]|$))/.test(arg)) {
        throw new Error("Use --imports for advisory import measurement, not raw experimental.importDurations options");
      }
      filters.push(arg);
    }
  }
  if (report) {
    if (save || filters.length || importLimit !== undefined) throw new Error("--report cannot be combined with run options");
    summarize(JSON.parse(readFileSync(report, "utf8")));
    return 0; // Reading evidence succeeds independently of the saved test outcome.
  }

  save ??= "scratch/test-cost/latest.json";
  mkdirSync("scratch/.cache", { recursive: true });
  const directory = mkdtempSync(join("scratch/.cache", "sirius-vitest-slow-"));
  const output = join(directory, "report.json");
  let executionStatus = 2;
  try {
    const started = performance.now();
    const result = spawnSync(process.execPath, [
      "node_modules/vitest/vitest.mjs", "run", ...filters,
      ...(importLimit === undefined ? [] : [
        `--experimental.importDurations.limit=${importLimit}`,
        "--experimental.importDurations.print=false",
        "--experimental.importDurations.failOnDanger=false",
      ]),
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
