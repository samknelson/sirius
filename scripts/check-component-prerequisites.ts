#!/usr/bin/env npx tsx
import { assembleDatabaseUrl } from "../server/config/assemble-database-url";
import { getAllComponents } from "../shared/components";
import { buildPrerequisiteReport, formatPrerequisiteReport } from "../server/services/component/prerequisite-report";

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
  console.log(`Usage: npm run components:prerequisites

Explicit read-only check of saved component settings and declared tables.
Run from the proposed upgrade checkout with the target deployment's database
configuration, before starting the upgraded app. Does not initialize the app,
change settings, push schema, run migrations, or process queued work.

Exit codes: 0 ready; 1 saved prerequisites unavailable; 2 report could not run.
This is not a deployment source-omission preview or a complete schema check.`);
} else if (args.length) {
  console.error("Unsupported arguments. Use --help for usage.");
  process.exitCode = 2;
} else {
  let close: (() => Promise<void>) | undefined;
  try {
    assembleDatabaseUrl();
    const reader = await import("../server/storage/component-prerequisites");
    close = reader.closePrerequisiteConnection;
    const snapshot = await reader.readPrerequisiteSnapshot();
    const report = await buildPrerequisiteReport(getAllComponents(), snapshot.savedState, snapshot.tables);
    console.log(formatPrerequisiteReport(report));
    process.exitCode = report.ready ? 0 : 1;
  } catch {
    // Driver errors may contain connection credentials. Never relay them.
    console.error("Prerequisite report FAILED; readiness is unknown. Check database connectivity, read access to variables and public tables, valid boolean component settings, and current component declarations. No remediation was attempted.");
    process.exitCode = 2;
  } finally {
    if (close) await close();
  }
}
