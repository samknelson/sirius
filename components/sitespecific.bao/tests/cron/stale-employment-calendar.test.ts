import { describe, expect, it } from "vitest";
import { siteWorkMonth, staleEmploymentMonth } from "../../server/services/bao-stale-employment-calendar";

// This writes irreversible employment history. Preserve the explicit month
// boundary, not elapsed-day arithmetic or a configurable lookback.
describe("termination after twelve full intervening work months", () => {
  it.each([
    [2024, 1, 2025, 2],
    [2024, 12, 2026, 1],
    [2023, 11, 2024, 12],
  ])("last report %i/%i terminates %i/%i on day one", (year, month, targetYear, targetMonth) => {
    expect(staleEmploymentMonth(year, month)).toEqual({ year: targetYear, month: targetMonth, day: 1 });
  });

  it("refuses January 2025 and permits February 2025, including a delayed run", () => {
    const target = staleEmploymentMonth(2024, 1);
    const targetMonth = target.year * 12 + target.month - 1;
    expect(targetMonth <= siteWorkMonth(new Date(2025, 0, 31, 23, 59))).toBe(false);
    expect(targetMonth <= siteWorkMonth(new Date(2025, 1, 1))).toBe(true);
    expect(targetMonth <= siteWorkMonth(new Date(2026, 11, 1))).toBe(true);
    expect(target).toEqual({ year: 2025, month: 2, day: 1 });
  });
});
