import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export interface Evidence {
  path: string;
  sourceSha256: string;
  resources: string[];
  environmentFlagNames: string[];
  fixtureEnvironmentFlagNames: string[];
  currentMeasurements?: Record<string, { state: string }> | null;
}

const OPT_INS = [
  "BALANCE_HISTORY_PG", "NOTES_DELETE_PG", "S1_CLEANUP_PG",
  "RUN_WORKER_DIRECTORY_DB", "RUN_WORKER_EXPORT_DB_SCALE", "RUN_WORKER_SIRIUS_ID_POSTGRES",
  "WMB_QUEUE_INDEX_PG", "WMB_QUEUE_STORAGE_PG", "WORKER_DEPENDENT_HISTORY_PG",
];
let evidence: Map<string, Evidence> | undefined;
const commands = new Map<string, boolean>();
function available(command: string): boolean {
  if (!commands.has(command)) commands.set(command, spawnSync("which", [command], { stdio: "ignore" }).status === 0);
  return commands.get(command)!;
}

/** Audit evidence only annotates selection; stale/missing evidence never drops tests. */
export function resourceReport(file: string, env: NodeJS.ProcessEnv): string[] {
  if (!evidence) {
    const path = "docs/audits/test-cost/inventory.json";
    evidence = new Map(existsSync(path)
      ? (JSON.parse(readFileSync(path, "utf8")) as Evidence[]).map(row => [row.path, row])
      : []);
  }
  const source = readFileSync(file, "utf8");
  const row = evidence.get(file);
  return describeResourceEvidence(source, row, env, available);
}

export function describeResourceEvidence(
  source: string,
  row: Evidence | undefined,
  env: NodeJS.ProcessEnv,
  hasCommand: (command: string) => boolean,
): string[] {
  const fresh = row?.sourceSha256 === createHash("sha256").update(source).digest("hex");
  const notes: string[] = [];
  if (!fresh) notes.push("UNKNOWN resource evidence: new/changed since audit; inspect fixture and transitive imports before execution");
  if (Object.values(row?.currentMeasurements ?? {}).some(run => run.state === "failed")) {
    notes.push(`HISTORICAL audit failure (${fresh ? "suite hash unchanged" : "stale suite hash"}); current status unverified, outside-graph exclusion is not a clean baseline`);
  }
  const flags = OPT_INS.filter(flag => source.includes(flag) ||
    (fresh && [...row.environmentFlagNames, ...row.fixtureEnvironmentFlagNames].includes(flag)));
  for (const flag of flags) notes.push(env[flag] === "1"
    ? `OPT-IN enabled: ${flag}; disposable target still requires review`
    : `DISABLED opt-in: ${flag}; guarded cases will not verify behavior`);
  if (row) {
    for (const resource of row.resources) {
      notes.push(`${fresh ? "RESOURCE" : "STALE audit resource"}: ${resource}`);
      if (resource === "disposable-postgres") {
        for (const command of ["initdb", "pg_ctl", "psql"]) {
          if (!hasCommand(command)) notes.push(`UNAVAILABLE executable: ${command}`);
        }
      }
      if (/database-reference|unmocked application DB/.test(resource)) {
        notes.push("REVIEW REQUIRED: database isolation unavailable from static evidence; never supply application credentials to satisfy a fixture");
      }
      if (/chromium/.test(resource)) {
        notes.push("REVIEW REQUIRED: Chromium launch availability unproven (planning does not launch browsers)");
      }
    }
  }
  // Known PDF consumers invoke these directly; do not infer from filenames.
  for (const command of ["pdfimages", "pdftotext", "pdftoppm"]) {
    if (source.includes(command) && !hasCommand(command)) notes.push(`UNAVAILABLE executable: ${command}`);
  }
  return notes;
}
