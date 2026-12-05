import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { sanitizeHtml } from "../../../../shared/utils/html";
import { likePatternMatches } from "../../../../server/help/path-match";
import { createHelpRouteFixture } from "../../../../tests/help/fixtures/help-routes";
import { baoBenefitsWorkflowHelp } from "../../server/help/system/bao-benefits-workflows";
import { baoReportHelp } from "../../server/help/system/bao-reports";
import { baoConfigurationHelp } from "../../server/help/system/bao-configuration";
import { baoEntityCasesHelp } from "../../server/help/system/bao-entity-cases";
import { baoMaskModeHelp } from "../../server/help/system/bao-mask-mode";
import { baoMonthlyHoursHelp } from "../../server/help/system/bao-monthly-hours";
import { baoHistoricalEmployerUploadsHelp } from "../../server/help/system/bao-historical-employer-uploads";
import { workerBenefitsSummaryHelp } from "../../server/help/system/worker-benefits-summary";
import { baoCobraHelp } from "../../server/help/system/bao-cobra";
import { baoOpenEnrollmentHelp, baoOpenEnrollmentWindowsHelp } from "../../server/help/system/bao-open-enrollment";
import { withBaoEdiCoverageGuidance } from "../../server/help/system/bao-edi-coverage";
import { ediWizardTerminationHelp } from "../../../trust.providers.edi/server/help/system/edi-termination-guidance";
import { registerBenefitHelp } from "../../../trust.benefits/server/help";

const declarations = [
  workerBenefitsSummaryHelp, baoCobraHelp, baoOpenEnrollmentHelp, baoOpenEnrollmentWindowsHelp,
  ...baoBenefitsWorkflowHelp, ...baoReportHelp, ...baoConfigurationHelp,
  baoEntityCasesHelp, baoMaskModeHelp, baoMonthlyHoursHelp, baoHistoricalEmployerUploadsHelp,
];

let enabled = true;
beforeAll(() => {
  registerBenefitHelp();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.edi-help", component: "trust.providers.edi",
    priority: 10, metadata: {}, description: "Supply EDI-owned wizard guidance",
    alter: entries => [...entries, ediWizardTerminationHelp],
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.bao-benefits-workflow-help", component: "sitespecific.bao",
    priority: 20, metadata: {}, description: "Offer removable benefit workflow guidance",
    alter: entries => withBaoEdiCoverageGuidance([...entries, ...declarations]),
  });
  const isEnabled = (id: string) => id !== "sitespecific.bao" || enabled;
  alterHooks.close({ isKnown: () => true, isEnabled, isEnabledSync: isEnabled });
});
const { localHelp, before, local, read } = createHelpRouteFixture();
const lookup = async (path: string) => {
  const response = await read(`/api/helps/lookup?path=${encodeURIComponent(path)}`);
  expect(response.status).toBe(200);
  return response.json();
};

describe("BAO benefits guidance through the unchanged help handlers", () => {
  it("lists sanitized owned guidance with preserved paths and serves representative surfaces", async () => {
    const listed = await (await read("/api/helps")).json();
    const byId = new Map<string, any>(listed.map((item: any) => [item.id, item]));
    const edi = byId.get("system:edi-wizard-terminations");
    expect(edi.details).toContain("13226164");
    expect(edi.paths).toEqual(["/wizards/%"]);
    expect(edi.details).toBe(sanitizeHtml(edi.details, "rich-document"));
    for (const declaration of declarations) {
      const entry = listed.find((item: any) => item.id === declaration.id);
      expect(entry.source).toBe("system");
      expect(entry.summary).toBeTruthy();
      expect(entry.details).toBe(sanitizeHtml(entry.details, "rich-document"));
      expect(entry.paths).toEqual(declaration.paths);
    }
    const rows = readFileSync(new URL("../../docs/help-workflow-coverage.md", import.meta.url), "utf8")
      .split("\n").filter(line => /^\| F\d\d \|/.test(line))
      .map(line => line.split("|").slice(1, -1).map(cell => cell.trim()));
    expect(rows).toHaveLength(13);
    for (const [family, , positive, ids, negative, , , browser] of rows) {
      const entryIds = ids.split(", ").map(id => `system:${id}`);
      for (const id of entryIds) expect(byId.has(id), `${family}: ${id}`).toBe(true);
      const focus = byId.get(entryIds[0]);
      expect(focus.paths.some((path: string) => likePatternMatches(path, positive)), family).toBe(true);
      expect(focus.paths.some((path: string) => likePatternMatches(path, negative)), family).toBe(false);
      expect(browser).toBe("B0");
    }
    const headings = ["Purpose", "Before you start", "How to use this page",
      "Results and status meanings", "Limitations and common problems"];
    for (const declaration of baoConfigurationHelp) {
      const help = byId.get(declaration.id);
      expect(help.summary).not.toMatch(/<|>|[\r\n]|^\s*#/);
      expect(help.summary.split(/\s+/).length).toBeGreaterThanOrEqual(10);
      expect(help.summary.split(/\s+/).length).toBeLessThanOrEqual(40);
      const sections = [...help.details.matchAll(/<h3>(.*?)<\/h3>/g)].map(match => match[1]);
      expect(sections[0]).toBe("Purpose");
      expect(sections).toContain("How to use this page");
      const ordered = sections.map(section => headings.indexOf(section));
      expect(ordered.every(index => index >= 0), declaration.id).toBe(true);
      expect(ordered).toEqual([...new Set(ordered)].sort((a, b) => a - b));
      expect(help.details).not.toMatch(/<(?:script|iframe|img|style|form)\b|\son\w+=|javascript:/i);
      expect(help.details).not.toMatch(/<(?:p|h3|ol|ul|li|strong)\s+[^>]/i);
    }
    for (const [path, id] of [
      ["/bao/dc/queue", "system:disability-credit-staff"],
      ["/reports/report_bao_dc_net_grants", "system:dc-net-grant-report"],
      ["/trust/provider/example/premium-files", "system:bao-premium-files"],
    ]) {
      expect((await lookup(path)).some((item: any) => item.id === id)).toBe(true);
    }
    expect(listed).toContainEqual({ ...localHelp, source: "config" });
    expect(JSON.stringify(localHelp)).toBe(before);
    expect(local.create).not.toHaveBeenCalled();
    expect(local.update).not.toHaveBeenCalled();
    expect(local.delete).not.toHaveBeenCalled();
  });
  it("preserves the worker-tab staff handoff and its separate exception-case action", async () => {
    const matches = await lookup("/workers/example/sitespecific/bao/disability-credit");
    const entry = matches.find((item: any) => item.id === "system:disability-credit-worker");
    for (const text of ["<strong>Start case</strong>", "new case's detail page opens for preparation",
      "separate action does not use", "Workers:"]) expect(entry.details).toContain(text);
  });
  it.each([
    ["system:disability-credit-worker", ["/workers/example/sitespecific/bao/dp",
      "/workers/example/sitespecific/bao/disability-credit/extra", "/bao/dc/queue"]],
    ["system:disability-credit-staff", ["/bao/dc", "/bao/dc/queue/extra", "/workers/example/benefits/current"]],
  ] as const)("does not offer %s on unrelated or near-miss pages", async (id, paths) => {
    for (const path of paths) {
      expect((await lookup(path)).some((item: any) => item.id === id)).toBe(false);
    }
  });
  it("keeps fixed-date, pending-price, exemption-source and hours-purchase distinctions", () => {
    const next = getSystemHelp("system:bao-enrollment-next")!.details!;
    expect(next).toContain("January 1");
    expect(next).toContain("fixed and read-only");
    expect(next).toContain("not priced as though already saved");
    expect(next).toContain("not a verified empty list");
    const exemptions = getSystemHelp("system:bao-benefit-exemptions")!.details!;
    expect(exemptions).toContain("not a trustee approval");
    expect(exemptions).toContain("retain their original source");
    const purchase = getSystemHelp("system:event-center-hours-purchase")!.details!;
    expect(purchase).toMatch(/records.*hours/i);
    expect(purchase).toMatch(/does not.*(?:collect|charg)/i);
    expect(getSystemHelp("system:bao-premium-files")!.details).toMatch(/offsetting.*entries/i);
    const monthly = getSystemHelp(baoMonthlyHoursHelp.id)!.details!;
    for (const text of ["saved continuation threshold", "annual month capacity",
      "other removals need staff review", "cannot be run again after admission"]) {
      expect(monthly).toContain(text);
    }
    const historical = getSystemHelp(baoHistoricalEmployerUploadsHelp.id)!.details!;
    for (const text of ["Correction", "Prior file", "No file was migrated", "cannot be edited",
      "conflicting saved Post flag", "no files can be added"]) expect(historical).toContain(text);
    expect(getSystemHelp(baoMaskModeHelp.id)!.details).toContain("Case narratives, notes and letters remain unchanged");
  });
  it("removes all owned entries when disabled while retaining core and local guidance", async () => {
    enabled = false;
    const listed = await (await read("/api/helps")).json();
    const ids = new Set(listed.map((entry: any) => entry.id));
    for (const entry of declarations) expect(ids.has(entry.id)).toBe(false);
    expect(ids.has("system:enrollment-next")).toBe(true);
    expect(ids.has(localHelp.id)).toBe(true);
    const edi = listed.find((entry: any) => entry.id === "system:edi-wizard-terminations");
    expect(edi).toBeTruthy();
    expect(edi.details).not.toContain("13226164");
    expect(edi.paths).toEqual(["/wizards/%"]);
  });
});
