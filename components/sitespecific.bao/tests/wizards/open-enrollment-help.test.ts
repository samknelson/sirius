import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { findSystemHelpsForPath, getAllSystemHelps, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { baoOpenEnrollmentHelp, baoOpenEnrollmentWindowsHelp } from "../../server/help/system/bao-open-enrollment";
import { sanitizeHtml } from "../../../../shared/utils/html";

let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.open-enrollment-help", component: "sitespecific.bao", priority: 10,
    metadata: {}, description: "Offer owned enrollment help through the shared listing",
    alter: entries => [...entries, baoOpenEnrollmentHelp, baoOpenEnrollmentWindowsHelp],
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});
describe("owned Open Enrollment guidance", () => {
  it("lists sanitized help only on the intended election pages and removes it when disabled", () => {
    const windows = getSystemHelp("system:open-enrollment-windows")!;
    expect(windows.paths).toEqual(["/config/trust/open-enrollment-windows"]);
    for (const text of ["BAO", "Trust Elections", "Trust Benefits", "Plan year", "Opens on",
      "Closes on", "Notes", "Open now", "Closed", "January 1", "posted", "COBRA"]) {
      expect(windows.details).toContain(text);
    }
    expect(windows.details).toBe(sanitizeHtml(windows.details!, "rich-document"));
    expect(findSystemHelpsForPath("/config/trust/open-enrollment-windows").some(help => help.id === windows.id)).toBe(true);
    for (const path of ["/config/trust/open-enrollment-windows/extra", "/trust/enrollment-queue"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === windows.id)).toBe(false);
    }
    const entry = getAllSystemHelps().find(help => help.id === baoOpenEnrollmentHelp.id);
    expect(entry).toMatchObject({ source: "system", summary: baoOpenEnrollmentHelp.summary });
    for (const text of ["<strong>Open Enrollment</strong>", "January 1", "creates a draft", "disabled or removed", "failed availability check"]) {
      expect(entry?.details).toContain(text);
    }
    for (const path of ["/workers/example/elections/current", "/workers/example/elections/list"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoOpenEnrollmentHelp.id)).toBe(true);
    }
    for (const path of ["/workers/example/elections", "/workers/example/elections/current/",
      "/workers/example/elections/current/details", "/workers/example/benefits", "/employers/example/elections/current"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoOpenEnrollmentHelp.id)).toBe(false);
    }
    enabled = false;
    expect(getSystemHelp(windows.id)).toBeUndefined();
    expect(getSystemHelp(baoOpenEnrollmentHelp.id)).toBeUndefined();
    expect(getSystemHelp("system:elections-current")).toBeDefined();
  });
});
