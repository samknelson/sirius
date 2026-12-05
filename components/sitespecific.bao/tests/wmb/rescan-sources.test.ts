import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { getWmbAutoRescanSources } from "../../../trust.benefits.scan/server/services/wmb-auto-rescan-sources";
import { registerBenefitsRescanSources } from "../../server/services/benefit-rescan-sources";

let enabled = true;
beforeAll(() => {
  registerBenefitsRescanSources();
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});
describe("owned automatic rescan identities", () => {
  it("offers existing source IDs only while the component is enabled", () => {
    expect(getWmbAutoRescanSources().perWorker).toContain("cobra_case_saved");
    expect(getWmbAutoRescanSources().bulk).toContain("auto_industry_bulk");
    enabled = false;
    expect(getWmbAutoRescanSources().perWorker).not.toContain("cobra_case_saved");
    expect(getWmbAutoRescanSources().bulk).not.toContain("auto_industry_bulk");
    expect(getWmbAutoRescanSources().bulk).toContain("auto_hours_bulk");
  });
});
