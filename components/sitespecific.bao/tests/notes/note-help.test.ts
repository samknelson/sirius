import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { findSystemHelpsForPath, getAllSystemHelps, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { baoNotesHelp } from "../../server/help/system/bao-notes";

let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.notes-help", component: "sitespecific.bao", priority: 10,
    metadata: {}, description: "Exercise owned note help in the shared listing",
    alter: entries => [...entries, baoNotesHelp],
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});
describe("owned note guidance", () => {
  it("lists sanitized built-in guidance on notes pages, not sibling tabs", () => {
    const entry = getAllSystemHelps().find(help => help.id === baoNotesHelp.id);
    expect(entry).toMatchObject({ source: "system", summary: baoNotesHelp.summary });
    expect(entry?.details).toContain("<strong>Create Case</strong>");
    for (const path of ["/workers/example/notes", "/employers/example/notes", "/trust/provider/example/notes", "/grievance/example/notes"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoNotesHelp.id)).toBe(true);
    }
    for (const path of ["/workers/example", "/workers/example/benefits", "/config/helps", "/workers/example/notes-extra"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoNotesHelp.id)).toBe(false);
    }
    enabled = false;
    expect(getSystemHelp(baoNotesHelp.id)).toBeUndefined();
    expect(getSystemHelp("system:entity-notes")).toBeDefined();
  });
});
