import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../../server/help/system";
import { likePatternMatches } from "../../../../server/help/path-match";
import { sanitizeHtml } from "../../../../shared/utils/html";
import { createHelpRouteFixture } from "../../../../tests/help/fixtures/help-routes";
import { s1MigrationMonitoringHelp } from "../../server/help/system/s1-migration-monitoring";
import { registerBenefitHelp } from "../../../trust.benefits/server/help";

let enabled = true;
beforeAll(() => {
  registerBenefitHelp();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.s1-monitoring-help", component: "sitespecific.bao.s1migration",
    priority: 10, metadata: {}, description: "Offer the removable monitoring guidance",
    alter: entries => [...entries, s1MigrationMonitoringHelp],
  });
  const isEnabled = (id: string) => id !== "sitespecific.bao.s1migration" || enabled;
  alterHooks.close({ isKnown: () => true, isEnabled, isEnabledSync: isEnabled });
});
const { read, localHelp } = createHelpRouteFixture();

describe("S1 monitoring help ownership", () => {
  it.each(s1MigrationMonitoringHelp.paths)("offers summary and sanitized details at %s", async path => {
    const response = await read(`/api/helps/lookup?path=${encodeURIComponent(path)}`);
    const entry = (await response.json()).guide;
    expect(entry.id).toBe(s1MigrationMonitoringHelp.id);
    expect(entry.source).toBe("system");
    expect(entry.summary).toBeTruthy();
    expect(entry.details).toContain("<h3>Purpose</h3>");
    expect(entry.details).toContain("CLI");
    expect(entry.details).toContain("creates it disabled");
    expect(entry.details).toBe(sanitizeHtml(entry.details, "rich-document"));
    for (const miss of ["/admin/oneoff", "/admin/oneoff/other",
      "/admin/oneoff/s1-migration/extra", "/config/s1-migration-other"]) {
      expect(entry.paths.some((pattern: string) => likePatternMatches(pattern, miss))).toBe(false);
    }
  });
  it("disappears when disabled without changing generic or locally authored help", async () => {
    enabled = false;
    const entries = await (await read("/api/helps")).json();
    expect(entries.some((entry: any) => entry.id === s1MigrationMonitoringHelp.id)).toBe(false);
    expect(entries.some((entry: any) => entry.id === "system:enrollment-next")).toBe(true);
    expect(entries.some((entry: any) => entry.id === localHelp.id)).toBe(true);
  });
});
