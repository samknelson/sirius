/** Opt-in advisory: same source-only engine, never writes historical reports. */
import { spawnSync } from "node:child_process";
const result = spawnSync(process.execPath, [
  "--max-old-space-size=4096", "--import", "tsx", "scripts/tools/audit-storage.ts", "--check",
], { stdio: "inherit" });
if (result.error) console.error("[storage-audit] FAILED", result.error.message);
process.exitCode = result.status ?? 1;
