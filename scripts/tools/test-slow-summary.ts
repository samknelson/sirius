/** Shared by the CLI's launch and evidence-only paths. All durations are ms. */
interface Case {
  name: string;
  state: string;
  duration?: number;
  errors?: string[];
  note?: string;
}
interface ImportTiming {
  selfTime: number;
  totalTime: number;
  external?: boolean;
  importer?: string;
}
interface ImportMeasurement {
  limit: number; print?: boolean | "on-warn"; failOnDanger?: boolean;
  isolate?: boolean; pool?: string; viteModuleRunner?: boolean; project?: string;
}
interface Module {
  file: string;
  state: string;
  diagnostic?: { collectDuration?: number; duration?: number; importDurations?: Record<string, ImportTiming> };
  importMeasurement?: ImportMeasurement;
  tests: Case[];
  errors?: string[];
}
interface ProfileModule extends Omit<Module, "tests"> {
  kind?: string;
  tests: { name: string; state: string; note?: string; diagnostic?: { duration?: number } }[];
}
interface Report {
  success?: boolean;
  testResults?: {
    name: string;
    status: string;
    message?: string;
    assertionResults: {
      fullName?: string; title?: string; ancestorTitles?: string[];
      status: string; duration?: number; failureMessages?: string[];
    }[];
  }[];
  slowProfile?: {
    version?: number;
    importMeasurement?: ImportMeasurement;
    modules?: ProfileModule[];
    unhandledErrors?: string[];
    execution?: { wallMs?: number; exitCode?: number | null; signal?: string | null; error?: string };
  };
  // Retained audit profile.mjs evidence (hook events deliberately ignored).
  events?: ProfileModule[];
  elapsedWallSeconds?: number;
  exitCode?: number;
}

const known = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const ms = (value: number | undefined) => known(value) ? `${value.toFixed(1)} ms` : "unavailable";
const sum = (values: (number | undefined)[]) =>
  values.reduce<number>((total, value) => total + (known(value) ? value : 0), 0);

function summarizeImports(modules: Module[], runSettings?: ImportMeasurement): void {
  console.log("\nDependency imports (advisory; per test module, no cross-module sum):");
  if (runSettings) console.log(`Run import retention limit=${runSettings.limit}; print=${String(runSettings.print)}; failOnDanger=${String(runSettings.failOnDanger)} (module settings below are per project).`);
  console.log("Inclusive = elapsed import/evaluation including nested imports; self = elapsed time excluding tracked nested imports.");
  console.log("Neither is CPU time or additive collection/wall time. Async waits and runner overhead can contribute.");
  console.log("Externalized entries are opaque: self = inclusive, including hidden native dependency work.");
  console.log("Only runner-observed imports at collection snapshot are covered, not later test-body imports.");
  console.log("Snapshots can include setup/harness imports; overlapping async evaluation can blur self attribution.");
  console.log("Importer is the first recorded importer, not every dependency edge; cached/shared imports are not repeated charges.");
  const withEvidence = modules.filter(mod => Object.keys(mod.diagnostic?.importDurations ?? {}).length > 0);
  console.log(`Import evidence coverage: ${withEvidence.length}/${modules.length} modules have retained entries; unobserved work is not zero cost.`);
  if (!modules.length) console.log(`  No module evidence; import measurements unavailable${runSettings ? "" : "; settings unavailable"}.`);
  // Bound terminal output independently of the retained per-module collection cap.
  console.log(`Showing up to 30 module contexts and 10 imports each; ${Math.max(0, modules.length - 30)} module contexts omitted from display.`);
  const ranked = [...modules].sort((a, b) => {
    const peak = (mod: Module) => Math.max(0, ...Object.values(mod.diagnostic?.importDurations ?? {}).map(d => known(d?.totalTime) ? d.totalTime : 0));
    return peak(b) - peak(a);
  });
  for (const mod of ranked.slice(0, 30)) {
    const settings = mod.importMeasurement;
    const entries = Object.entries(mod.diagnostic?.importDurations ?? {});
    console.log(`  [${mod.state}] ${mod.file}${settings?.project ? ` (project: ${settings.project})` : ""}`);
    if (settings) {
      console.log(`    Collection limit=${settings.limit}; print=${String(settings.print)}; failOnDanger=${String(settings.failOnDanger)}; pool=${settings.pool ?? "unknown"}; isolate=${String(settings.isolate)}; viteModuleRunner=${String(settings.viteModuleRunner)}`);
      if (settings.isolate === false) console.log("    Isolation disabled: worker cache/history may span test files; entries are not uniquely attributable to this file.");
    } else {
      console.log("    Import settings unavailable (legacy or directly collected evidence); collection truncation unknown.");
    }
    if (settings?.limit === 0) console.log("    Import retention disabled (limit=0); no attribution claimed.");
    if (!entries.length) {
      console.log(`    No retained import timings${settings && settings.limit > 0 ? " despite enabled retention" : ""}; not evidence of free imports.`);
      continue;
    }
    const valid = entries.filter(([, d]) => d && known(d.selfTime) && known(d.totalTime));
    if (valid.length !== entries.length) console.log(`    ${entries.length - valid.length} invalid timing entries unavailable, not zero.`);
    console.log(`    Retained ${entries.length} entries; ${settings && settings.limit > 0
      ? entries.length >= settings.limit ? "collection cap reached: possibly truncated (original count unavailable)" : "below collection cap (not a complete dependency graph)"
      : "collection truncation unknown"}.`);
    console.log(`    Ranked by inclusive time within retained entries; ${Math.max(0, valid.length - 10)} valid entries omitted from display.`);
    for (const [file, timing] of valid.sort((a, b) => b[1].totalTime - a[1].totalTime).slice(0, 10)) {
      console.log(`    inclusive=${ms(timing.totalTime)}, self=${ms(timing.selfTime)} [${timing.external ? "externalized/opaque" : "runner-evaluated"}${file === mod.file ? "; test entry" : ""}] ${file}`);
      console.log(`      first importer: ${timing.importer ?? "not recorded"}`);
    }
    if (!["passed", "skipped", "todo"].includes(mod.state)) console.log("    Failed/incomplete module: retained imports may be partial; zero placeholders do not prove completed evaluation.");
  }
}

export function summarize(input: unknown): void {
  if (!input || typeof input !== "object") throw new Error("Expected a Vitest JSON or audit profile report");
  const report = input as Report;
  if (!Array.isArray(report.testResults) && !Array.isArray(report.events)) {
    throw new Error("No testResults or audit events found; not a supported report");
  }
  if (report.slowProfile?.version !== undefined && report.slowProfile.version !== 1) {
    throw new Error("Unsupported slow profile version");
  }
  const raw = report.testResults ?? [];
  const profiles = report.slowProfile?.modules ?? report.events?.filter(event => event.kind === "module");
  if (!Array.isArray(raw) || raw.some(file =>
    typeof file.name !== "string" || typeof file.status !== "string" || !Array.isArray(file.assertionResults))) {
    throw new Error("Malformed Vitest file results");
  }
  if (profiles && (!Array.isArray(profiles) || profiles.some(mod =>
    typeof mod.file !== "string" || typeof mod.state !== "string" || !Array.isArray(mod.tests)))) {
    throw new Error("Malformed module diagnostics");
  }
  const modules: Module[] = profiles ? profiles.map(mod => ({
    ...mod,
    tests: mod.tests.map(test => ({
      name: test.name, state: test.state, note: test.note, duration: test.diagnostic?.duration,
    })),
  })) : raw.map(file => ({
    file: file.name, state: file.status, errors: file.message ? [file.message] : [],
    tests: file.assertionResults.map(test => ({
      name: test.fullName ?? [...(test.ancestorTitles ?? []), test.title ?? "(unknown test)"].join(" > "),
      state: test.status, duration: test.duration, errors: test.failureMessages,
    })),
  }));
  const execution = report.slowProfile?.execution;
  const wallMs = execution?.wallMs ?? (known(report.elapsedWallSeconds) ? report.elapsedWallSeconds * 1000 : undefined);
  console.log("\nSlow-test budgets (advisory): 250 ms/case, 2000 ms/module (collection + tests/hooks)");
  console.log(`Elapsed wall time (external): ${ms(wallMs)}`);
  console.log(`Execution exit status: ${execution ? execution.exitCode ?? "unavailable" : report.exitCode ?? "unavailable"}${execution?.signal ? `; signal: ${execution.signal}` : ""}`);
  if (execution?.error) console.log(`Execution error: ${execution.error}`);
  console.log(`Saved runner success: ${report.success ?? "unavailable"}`);
  console.log("Module aggregates below are NOT wall time; parallel work and runner startup/shutdown differ.");
  console.log("Tests/hooks include framework overhead; case durations are not isolated fixture measurements.");
  console.log("Fixture-only cost: unavailable (not inferred from JSON spans or parent hook IPC receipt intervals).");

  // A failed import can report zero for every phase despite doing real work.
  const phases = modules.map(mod => {
    const blocked = !["passed", "skipped", "todo"].includes(mod.state) && mod.tests.length === 0;
    return {
      mod,
      collect: blocked ? undefined : mod.diagnostic?.collectDuration,
      run: blocked ? undefined : mod.diagnostic?.duration,
    };
  });
  for (const [label, values] of [
    ["Collection", phases.map(phase => phase.collect)],
    ["Tests/hooks", phases.map(phase => phase.run)],
  ] as const) {
    const available = values.filter(known);
    console.log(`${label} aggregate: ${available.length ? ms(sum(available)) : "unavailable"} (${available.length}/${modules.length} modules measured)`);
  }
  const cases = modules.flatMap(mod => mod.tests.map(test => ({ ...test, file: mod.file })));
  const measured = cases.filter(test => known(test.duration));
  console.log(`Case duration aggregate: ${measured.length ? ms(sum(measured.map(test => test.duration))) : "unavailable"} (${measured.length}/${cases.length} cases measured)`);
  const counts = new Map<string, number>();
  for (const test of cases) counts.set(test.state, (counts.get(test.state) ?? 0) + 1);
  console.log(`Case outcomes: ${[...counts].map(([state, count]) => `${state}=${count}`).join(", ") || "none collected"}`);
  console.log("\nModule timings (slowest available collection + tests/hooks first; n/a is not zero):");
  for (const phase of [...phases].sort((a, b) =>
    sum([b.collect, b.run]) - sum([a.collect, a.run])).slice(0, 30)) {
    const { mod, collect, run } = phase;
    const over = sum([collect, run]) >= 2000;
    console.log(`  ${over ? "OVER BUDGET " : ""}[${mod.state}] ${mod.file}: collection=${ms(collect)}, tests/hooks=${ms(run)}, cases=${mod.tests.some(test => known(test.duration)) ? ms(sum(mod.tests.map(test => test.duration))) : "unavailable"}`);
  }
  const slow = measured.filter(test => test.duration! >= 250).sort((a, b) => b.duration! - a.duration!);
  console.log(`\nSlow cases (top 30): ${slow.length ? "" : "none among measured cases"}`);
  for (const test of slow.slice(0, 30)) {
    console.log(`  ${ms(test.duration)} [${test.state}] ${test.name} (${test.file})`);
  }
  summarizeImports(modules, report.slowProfile?.importMeasurement);
  console.log("\nFailures / skipped / blocked / incomplete (not timing-budget failures):");
  let issues = 0;
  for (const mod of modules) {
    if (!["passed"].includes(mod.state) || mod.errors?.length) {
      console.log(`  Module [${mod.state}] ${mod.file}${mod.tests.length === 0 ? " — no cases collected; execution cost may be unavailable" : ""}`);
      issues++;
    }
    for (const error of mod.errors ?? []) console.log(`    ${error}`);
    for (const test of mod.tests.filter(test => test.state !== "passed")) {
      console.log(`    [${test.state}] ${test.name} (${mod.file})${test.note ? ` — ${test.note}` : ""}`);
      for (const error of test.errors ?? []) console.log(`      ${error}`);
      issues++;
    }
  }
  // JSON retains assertion errors even when diagnostic cases are used above.
  if (profiles) {
    for (const file of raw) for (const test of file.assertionResults) {
      for (const error of test.failureMessages ?? []) console.log(`  ${file.name}: ${error}`);
    }
  }
  for (const error of report.slowProfile?.unhandledErrors ?? []) {
    console.log(`  Unhandled: ${error}`);
    issues++;
  }
  if (!issues) console.log("  None recorded.");
  if (!profiles) console.log("\nLegacy JSON start/end spans are not module durations; collection and hooks are unavailable.");
}
