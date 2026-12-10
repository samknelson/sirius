/**
 * Read-only manual smoke check for Legal hours-impact expansion.
 * Plugin-config reads are stubbed; component state is read from the dev DB.
 * Checks empty/unknown rules, Legal component gating, current-month clamping,
 * and future-month passthrough without importing another client's plugins.
 *
 * Historical fixture; see docs/ownership.md before attempting to run it.
 */
import { storage } from "../../../../server/storage/database";
import { loadComponentCache, isComponentEnabledSync } from "../../../../server/services/component/cache";
// Its retired registrar import predates GBHET Legal's extraction. Kept as a
// historical fixture, not a reason to make Scan depend on a site-specific rule.
import {
  resolveHoursImpactHorizon, affectedMonthsForHours, resetHoursHorizonCache,
} from "../../server/services/wmb-auto-rescan";

type StubRow = { config: { pluginId: string; data: Record<string, unknown> } };
let failures = 0;
function check(label: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`  PASS ${label}: ${a}`);
  else {
    failures++;
    console.error(`  FAIL ${label}: expected ${e}, got ${a}`);
  }
}
async function withConfigs<T>(rows: StubRow[], fn: () => Promise<T>): Promise<T> {
  const original = storage.pluginConfigs.search;
  (storage.pluginConfigs as any).search = async (kind: string) => {
    if (kind !== "trust-eligibility") throw new Error(`unexpected kind ${kind}`);
    return rows;
  };
  resetHoursHorizonCache();
  try {
    return await fn();
  } finally {
    (storage.pluginConfigs as any).search = original;
    resetHoursHorizonCache();
  }
}
function fmt(months: { month: number; year: number }[]): string[] {
  return months.map(m => `${m.year}-${String(m.month).padStart(2, "0")}`);
}
async function main(): Promise<void> {
  await loadComponentCache();
  const enabled = isComponentEnabledSync("sitespecific.gbhet.legal");
  console.log(`Component: sitespecific.gbhet.legal=${enabled}`);
  console.log("\n1. No configured rules -> horizon 0, edited month only");
  await withConfigs([], async () => {
    check("horizon", await resolveHoursImpactHorizon(), 0);
    check("affected(2021-01)", fmt(await affectedMonthsForHours({ month: 1, year: 2021 })), ["2021-01"]);
  });
  console.log("\n2. Legal (monthsOffset 6) -> gated by its component");
  await withConfigs([{ config: { pluginId: "gbhet-legal", data: { monthsOffset: 6 } } }], async () => {
    check("horizon", await resolveHoursImpactHorizon(), enabled ? 6 : 0);
    const now = new Date();
    const current = { month: now.getMonth() + 1, year: now.getFullYear() };
    const previous = current.month === 1
      ? { month: 12, year: current.year - 1 } : { month: current.month - 1, year: current.year };
    const next = current.month === 12
      ? { month: 1, year: current.year + 1 } : { month: current.month + 1, year: current.year };
    check("previous month respects gating and clamps at now",
      fmt(await affectedMonthsForHours(previous)), fmt(enabled ? [previous, current] : [previous]));
    check("future month is itself", fmt(await affectedMonthsForHours(next)), fmt([next]));
  });
  console.log("\n3. Unknown plugin id rows are ignored");
  await withConfigs([{ config: { pluginId: "no-such-plugin", data: {} } }], async () => {
    check("horizon", await resolveHoursImpactHorizon(), 0);
  });
  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch(err => {
  console.error("Test crashed:", err);
  process.exit(1);
});
