import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { findSystemHelpsForPath, getAllSystemHelps, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { sanitizeHtml } from "../../../../shared/utils/html";
import { workerBenefitsSummaryHelp } from "../../server/help/system/worker-benefits-summary";

let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.worker-benefits-summary-help", component: "sitespecific.bao", priority: 10,
    metadata: {}, description: "Offer the removable benefits summary guidance",
    alter: entries => [...entries, workerBenefitsSummaryHelp],
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});

describe("Benefits Summary built-in help", () => {
  const id = "system:worker-benefits-summary";
  it("registers sanitized, focused guidance without local help writes", () => {
    const help = getSystemHelp(id)!;
    expect(help.source).toBe("system");
    expect(getAllSystemHelps().filter(item => item.id === id)).toHaveLength(1);
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    expect(help.details).toContain("Staff with access can review a selected worker");
    expect(help.details).toContain("A signed-in worker can review only the record linked to their account");
    expect(help.details).toContain("The BAO component must be enabled");
    expect(help.details).toContain("<h3>Results and status meanings</h3>");
    expect(help.details).toContain("Each dependent appears once");
    expect(help.details).toContain("scanned in the previous system");
    expect(help.details).toContain("Scan pending");
    expect(help.details).toContain("<strong>Account balance</strong>");
    expect(help.details).toContain("<strong>Pay Balance</strong>");
    expect(help.details).toContain("never had a nonzero balance");
    expect(help.details).toContain("including charges paid in the same month");
    expect(help.details).toContain("work-hours accounts do not count");
    expect(help.details).toContain("unavailable balance history keeps the block visible");
    expect(help.details).toContain("Coverage unavailable");
    expect(help.details).toContain("<strong>Unreported</strong>");
    expect(help.details).toContain("no employer hours records exist for that work month");
    expect(help.details).toContain("<strong>0 hours</strong> means reports were recorded and their total is zero");
    expect(help.details).toContain("<strong>Unavailable</strong> means hours evidence is missing, unreadable, or could not be loaded");
    expect(help.details).not.toContain("<script");
  });
  it("matches the summary route but not sibling screens, suffixes or unrelated pages", () => {
    expect(findSystemHelpsForPath("/workers/fictional/benefits/summary").some(h => h.id === id)).toBe(true);
    for (const path of ["/workers", "/workers/fictional/benefits/history", "/workers/fictional/benefits/current",
      "/workers/fictional/benefits/summary/", "/workers/fictional/benefits/summary/extra",
      "/workers/fictional/benefits/summary-other", "/dashboard", "/config/helps", "/__mockup/"]) {
      expect(findSystemHelpsForPath(path).some(h => h.id === id), path).toBe(false);
    }
  });
  it("removes its guidance when disabled without removing generic benefits help", () => {
    enabled = false;
    expect(getSystemHelp(id)).toBeUndefined();
    expect(getSystemHelp("system:benefits-recorded-coverage")).toBeDefined();
  });
});
