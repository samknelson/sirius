import { describe, expect, it } from "vitest";
import { alterHooks } from "../../../../shared/alter";
import { findSystemHelpsForPath, systemHelpEntriesHook } from "../../../../server/help/system";
import { electionWorkflowHelp } from "../../server/help/system/elections-workflows";

alterHooks.registerSync(systemHelpEntriesHook, {
  id: "test.elections-help", component: "trust.elections", priority: 0,
  description: "Install the election guides without optional benefit workflows", metadata: {},
  alter: entries => [...entries, ...electionWorkflowHelp],
});
alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });

describe("election guidance", () => {
  it("separates worker and staff help and keeps matching narrow", () => {
    for (const tab of ["current", "list"]) {
      const helps = findSystemHelpsForPath(`/workers/fictional/elections/${tab}`);
      const entry = helps.find(help => help.id === "system:elections-current")!;
      expect(entry.details).toContain("own linked worker");
      expect(entry.details).toContain("<strong>New Election");
      expect(helps.some(help => help.id === "system:enrollment-review")).toBe(false);
    }
    for (const path of ["/workers/fictional/elections/current/edit", "/workers/fictional/benefits/current",
      "/workers/fictional/elections/listing", "/config/helps"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === "system:elections-current")).toBe(false);
    }
    expect(findSystemHelpsForPath("/trust/enrollment-queue").some(help => help.id === "system:enrollment-review")).toBe(true);
    const review = findSystemHelpsForPath("/trust/enrollment-queue")
      .find(help => help.id === "system:enrollment-review")!;
    expect(review.details).toContain("Gender is optional");
    expect(review.details).toContain("Specify Gender");
  });
});
