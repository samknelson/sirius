import { describe, expect, it } from "vitest";
import { buildDefaultMenuTree } from "../../../../server/plugins/menu/plugins/default";
import { baoExemptionsHelp } from "../../server/help/system/bao-exemptions";
import { likePatternMatches } from "../../../../server/help/path-match";
import { alterHooks } from "@shared/alter";

if (!alterHooks.isClosed()) {
  alterHooks.close({ isKnown: () => true, isEnabled: async () => true, isEnabledSync: () => true });
}

describe("default Workers navigation", () => {
  it("offers the bulk BAO Exemptions launcher under Workers with staff and both component gates", () => {
    const menu = buildDefaultMenuTree();
    const workers = menu.find(item => item.id === "workers");
    expect(menu.some(item => item.id === "bao-exemptions")).toBe(false);
    expect(workers?.children?.find(item => item.id === "bao-exemptions")).toMatchObject({
      label: "BAO Exemptions",
      href: "/workers/bao-exemptions",
      active: { type: "includes", value: "/bao-exemptions" },
      gate: { allOf: [
        { policy: "staff" },
        { component: "sitespecific.bao" },
        { component: "trust.benefits.eligibility.exemptions" },
      ] },
    });
    expect(baoExemptionsHelp.details).toContain("Workers → BAO Exemptions");
    for (const path of ["/workers/bao-exemptions", "/wizards/bao-exemptions/fictional"]) {
      expect(baoExemptionsHelp.paths.some(pattern => likePatternMatches(pattern, path))).toBe(true);
    }
    for (const path of ["/workers", "/workers/fictional/benefits/exemptions", "/workers/bao-exemptions-other"]) {
      expect(baoExemptionsHelp.paths.some(pattern => likePatternMatches(pattern, path))).toBe(false);
    }
  });
  it("offers staff COBRA cases inside Workers rather than as a top-level button", () => {
    const menu = buildDefaultMenuTree();
    const workers = menu.find((item) => item.id === "workers");
    const cobra = workers?.children?.find((item) => item.id === "bao-cobra-cases");

    expect(menu.some((item) => item.id === "bao-cobra-cases")).toBe(false);
    expect(cobra).toMatchObject({
      label: "COBRA",
      href: "/cobra/cases",
      active: { type: "prefix", value: "/cobra" },
      gate: { allOf: [{ component: "sitespecific.bao" }, { policy: "staff" }] },
    });
    expect(workers?.gate).toMatchObject({
      anyOf: expect.arrayContaining([{ policy: "staff" }]),
    });
  });
});