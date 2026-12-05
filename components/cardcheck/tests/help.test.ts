import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ cardcheck: true, btu: false }));
vi.mock("../../../server/services/component/cache", () => ({
  isComponentEnabledSync: (id: string) => id === "cardcheck" ? state.cardcheck : state.btu,
}));
import { alterHooks } from "../../../shared/alter";
import { findSystemHelpsForPath, getSystemHelp } from "../../../server/help/system";
import "../server/help";
alterHooks.close({ isKnown: () => true,
  isEnabled: id => id === "cardcheck" ? state.cardcheck : state.btu,
  isEnabledSync: id => id === "cardcheck" ? state.cardcheck : state.btu });
describe("Card Check guidance discovery", () => {
  it("offers generic card help without BTU and retains shared-guide IDs", () => {
    expect(findSystemHelpsForPath("/workers/example/union/cardchecks").map(help => help.id)).toContain("system:cardcheck-records");
    expect(findSystemHelpsForPath("/workers/example/bans").map(help => help.id)).not.toContain("system:cardcheck-records");
    expect(getSystemHelp("system:cardcheck-records")?.details).toContain("Generic cards do not require BTU");
    expect(findSystemHelpsForPath("/cardcheck-definitions/example/edit").map(help => help.id))
      .toContain("system:rich-editor-formatting");
    expect(getSystemHelp("system:btu-signature-import")).toBeUndefined();
  });
  it("offers BTU imports only with both owners and withdraws owned paths when disabled", () => {
    state.btu = true;
    for (const [id, path] of [
      ["system:btu-cardcheck-import", "/sitespecific/btu/cardcheck-import"],
      ["system:btu-signature-import", "/sitespecific/btu/cardcheck-sig-import"],
      ["system:btu-cardcheck-scraper", "/sitespecific/btu/cardcheck-scrape-import"],
    ]) {
      expect(findSystemHelpsForPath(path).map(help => help.id)).toContain(id);
      expect(findSystemHelpsForPath("/workers/example").map(help => help.id)).not.toContain(id);
    }
    expect(getSystemHelp("system:btu-signature-import")?.details).toContain("Re-uploading invalidates preview");
    expect(findSystemHelpsForPath("/config/workers/list-settings").map(help => help.id)).toContain("system:linked-user-settings");
    state.cardcheck = false;
    expect(getSystemHelp("system:cardcheck-records")).toBeUndefined();
    expect(getSystemHelp("system:btu-signature-import")).toBeUndefined();
    expect(findSystemHelpsForPath("/config/workers/list-settings")).toEqual([]);
    state.cardcheck = true;
  });
});
