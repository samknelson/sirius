import { describe, expect, it } from "vitest";
import { exemptionCoversRequest } from "../../shared/trust-exemption-grant";

// Grant duplication is irreversible data risk shared by appeals and imports.
describe("covering eligibility exemption reuse", () => {
  const requested = { startYmd: "2026-02-01", endYmd: "2026-06-01", eligibilityPlugins: ["hours", "employment"] };
  const existing = { startYmd: "2026-01-01", endYmd: "2026-07-01", eligibilityPlugins: ["employment", "hours"] };
  it("reuses a covering bounded or open grant independent of check order and duplicates", () => {
    expect(exemptionCoversRequest(existing, requested)).toBe(true);
    expect(exemptionCoversRequest({ ...existing, endYmd: null }, requested)).toBe(true);
    expect(exemptionCoversRequest(existing, { ...requested, eligibilityPlugins: ["hours", "employment", "hours"] })).toBe(true);
    expect(exemptionCoversRequest(existing, { ...requested, startYmd: existing.startYmd, endYmd: existing.endYmd })).toBe(true);
  });
  it("never treats a narrower period or different check set as covering", () => {
    expect(exemptionCoversRequest({ ...existing, startYmd: "2026-03-01" }, requested)).toBe(false);
    expect(exemptionCoversRequest({ ...existing, endYmd: "2026-05-01" }, requested)).toBe(false);
    expect(exemptionCoversRequest(existing, { ...requested, endYmd: null })).toBe(false);
    expect(exemptionCoversRequest(existing, { ...requested, eligibilityPlugins: ["hours"] })).toBe(false);
    expect(exemptionCoversRequest(existing, { ...requested, eligibilityPlugins: ["hours", "employment", "election"] })).toBe(false);
  });
  it("preserves appeal callers' open-ended contract", () => {
    const appeal = { startYmd: "2026-02-01", eligibilityPlugins: ["hours"] };
    expect(exemptionCoversRequest({ ...appeal, startYmd: "2026-01-01", endYmd: null }, appeal)).toBe(true);
    expect(exemptionCoversRequest({ ...appeal, endYmd: "2099-01-01" }, appeal)).toBe(false);
  });
});
