import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * ONE-TIME S1-migration cleanup — move invalid 9-digit actual SSNs already
 * loaded in `workers.ssn` into `worker_ids` under `system:alternate-tax-id`
 * and clear `workers.ssn`.
 *
 * Defaults to dry-run (aggregate counts by subtype and collision counts only —
 * never prints SSNs). Pass `--wet` to apply in batched transactions with a
 * redacted per-worker audit log entry and match-index refresh. Safe to rerun.
 *
 * Usage:
 *   npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/repair-invalid-ssns.ts
 *   npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/repair-invalid-ssns.ts --wet
 *   npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/repair-invalid-ssns.ts --wet --batch-size 200
 */
import { pathToFileURL } from "node:url";
import { pool } from "../../../../server/storage/db";
import { drainStorageSideEffects } from "../../../../server/storage/drain-storage-side-effects";
import { repairInvalidSsns } from "./lib/repair-invalid-ssns";

function parseBatchSize(argv: readonly string[]): number | undefined {
  const idx = argv.indexOf("--batch-size");
  if (idx < 0) return undefined;
  const raw = argv[idx + 1];
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error("--batch-size must be a positive integer");
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error("--batch-size must be a positive integer");
  }
  return parsed;
}

async function main() {
  if (isImportOnlyCheck()) return;
  const wet = process.argv.includes("--wet");
  const batchSize = parseBatchSize(process.argv);
  try {
    const report = await repairInvalidSsns({ wet, batchSize });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await drainStorageSideEffects();
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error("repair-invalid-ssns failed:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
