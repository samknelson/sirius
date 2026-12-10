import { describe, expect, it } from "vitest";
import { alterHooks } from "../../../../shared/alter";
import { systemHelpEntriesHook, getSystemHelp, findSystemHelpsForPath } from "../../../../server/help/system";
import { likePatternMatches } from "../../../../server/help/path-match";
import { sanitizeHtml } from "../../../../shared/utils/html";
import { createHelpRouteFixture } from "../../../../tests/help/fixtures/help-routes";
import { providerEdiHelp } from "../../server/help/system/provider-edi";
import { ediWizardTerminationHelp } from "../../server/help/system/edi-termination-guidance";
import { addEdiDenormGuidance } from "../../server/help/host-guidance";
const { read, localHelp, before, local } = createHelpRouteFixture({
  enabled: () => true,
  register: () => alterHooks.registerSync(systemHelpEntriesHook, {
    id: "edi.help-fixture", component: "trust.providers.edi", priority: 10,
    metadata: {}, description: "Declare EDI workflow guidance",
    alter: entries => [...entries.map(addEdiDenormGuidance), providerEdiHelp, ediWizardTerminationHelp],
  }),
});
const idsFor = (path: string) => findSystemHelpsForPath(path).map(entry => entry.id);
describe("EDI workflow guidance", () => {
  it("explains carrier-layout QA without matching unrelated pages", () => {
    const help = getSystemHelp("system:provider-edi")!;
    expect(idsFor("/trust/provider-edi")).toContain(help.id);
    for (const path of ["/trust/provider-edi/extra", "/trust/providers", "/workers/example", "/reports/example"]) {
      expect(idsFor(path)).not.toContain(help.id);
    }
    for (const text of ["Provider file", "Carrier-layout CSV", "Results CSV", "QA-only", "SFTP", "as text",
      "sensitive", "without regenerating"]) expect(help.details).toContain(text);
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
  });
  it("offers membership termination combinations without changing records or help scope", () => {
    const help = getSystemHelp("system:edi-wizard-terminations")!;
    expect(help.source).toBe("system");
    expect(help.paths).toEqual(["/wizards/%"]);
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    for (const pattern of [/Registered membership carrier serializers support generation/,
      /Ordinary employer changes do not restart dates/, /Nothing is\s+chosen by hand/,
      /Acknowledge exclusion list/, /temporary rule/, /Coverage sources/,
      /never change coverage,\s+relationship or employer records/, /does not establish carrier\s+acceptance/]) {
      expect(help.details).toMatch(pattern);
    }
    expect(help.details).not.toMatch(/turn both flags off|contract.*blocker|unsupported carrier status/i);
    for (const path of ["/wizards/example", "/wizards/example/params", "/wizards/example/"]) {
      expect(idsFor(path)).toContain(help.id);
    }
    for (const path of ["/wizards", "/wizards-other/example", "/Wizards/example", "/trust/providers", "/config/helps"]) {
      expect(idsFor(path)).not.toContain(help.id);
    }
  });
  it("serves refusal recovery through authenticated handlers without editing local help", async () => {
    expect(getSystemHelp("system:denorm-status")!.details).toContain("Coverage sources");
    expect(getSystemHelp("system:denorm-status")!.details).toContain("Trust WMB Terminate Events");
    const response = await read("/api/helps/lookup?path=/wizards/fictional-run");
    expect(response.status).toBe(200);
    const help = (await response.json()).find((entry: any) => entry.id === "system:edi-wizard-terminations");
    for (const text of ["exceeded dimension", "application server console", "Do not repeatedly retry",
      "A database failure names the phase and a diagnostic reference", "another cancellation"]) {
      expect(help.details).toContain(text);
    }
    expect(help.details).toBe(sanitizeHtml(help.details, "rich-document"));
    for (const path of ["/wizards", "/config/wizards", "/workers/fictional-run"]) {
      expect(help.paths.some((pattern: string) => likePatternMatches(pattern, path))).toBe(false);
    }
    expect(JSON.stringify(localHelp)).toBe(before);
    expect(local.create).not.toHaveBeenCalled();
    expect(local.update).not.toHaveBeenCalled();
    expect(local.delete).not.toHaveBeenCalled();
  });
});
