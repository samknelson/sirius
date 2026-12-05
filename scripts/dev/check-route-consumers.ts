#!/usr/bin/env tsx
import { runAudit } from "../tools/audit-routes";

try {
  const started = performance.now();
  const audit = runAudit();
  console.log(`[route-consumers] ADVISORY — ${audit.summary.total} route declarations, ${audit.summary.files} files, ${((performance.now() - started) / 1000).toFixed(2)}s.`);
  console.log(`  Consumer classifications: ${JSON.stringify(audit.summary.classification)}`);
  console.log(`  Registration: ${JSON.stringify(audit.summary.registration)}; unresolved sinks: ${audit.summary.unresolvedConsumers}; excluded surfaces: ${audit.summary.excluded}.`);
  console.log("  Source evidence only; candidates do not imply safe deletion. No reports written.");
  console.log("  Investigate: npm run audit:routes — saves complete candidate tables and inventory under docs/audits/routes/.");
} catch (error) {
  console.error("[route-consumers] SCAN FAILED — no clean result is available.", error);
  process.exitCode = 1;
}
