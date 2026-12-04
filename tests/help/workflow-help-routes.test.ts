import { describe, expect, it } from "vitest";
import { getAllSystemHelps } from "../../server/help/system";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "../../shared/utils/html";
import { createHelpRouteFixture } from "./fixtures/help-routes";

// No database or real session. This harness exercises the real read handlers
// with test-only auth and a read-only local-help double.
const { localHelp, before, local, url, read } = createHelpRouteFixture();

describe("backfilled guidance through existing authenticated read handlers", () => {
  it("serves coverage refusal recovery guidance only on the wizard path", async () => {
    const response = await read("/api/helps/lookup?path=/wizards/fictional-run");
    const entries = await response.json();
    const help = entries.find((entry: any) => entry.id === "system:edi-wizard-terminations");
    expect(help.details).toContain("exceeded dimension");
    expect(help.details).toContain("application server console");
    expect(help.details).toContain("Do not repeatedly retry");
    expect(help.details).toContain("A database failure names the phase and a diagnostic reference");
    expect(help.details).toContain("another cancellation");
    expect(help.details).toBe(sanitizeHtml(help.details, "rich-document"));
    for (const path of ["/wizards", "/config/wizards", "/workers/fictional-run"]) {
      expect(help.paths.some((pattern: string) => likePatternMatches(pattern, path))).toBe(false);
    }
  });
  it("requires sign-in for listing, lookup, and individual built-ins", async () => {
    for (const path of ["/api/helps", "/api/helps/lookup?path=/config/helps",
      "/api/helps/system:benefits-scan"]) {
      expect((await fetch(url(path))).status).toBe(401);
    }
  });
  it("lists every sanitized built-in and retains local content without mutation", async () => {
    const response = await read("/api/helps");
    expect(response.status).toBe(200);
    const entries = await response.json();
    for (const expected of getAllSystemHelps()) {
      expect(entries).toContainEqual(expected);
      if (expected.details) expect(expected.details).toBe(sanitizeHtml(expected.details, "rich-document"));
    }
    expect(entries).toContainEqual({ ...localHelp, source: "config" });
    expect(JSON.stringify(localHelp)).toBe(before);
    expect(local.create).not.toHaveBeenCalled();
    expect(local.update).not.toHaveBeenCalled();
    expect(local.delete).not.toHaveBeenCalled();
  });
  it.each([
    ["/wizards/example", "system:upload-limits"],
    ["/workers/example/files", "system:upload-limits"],
    ["/admin/file-browser/private", "system:upload-limits"],
    ["/workers/example/benefits/scan", "system:benefits-scan"],
    ["/ledger/payment/example/edit", "system:staff-payment-entry"],
    ["/admin/letter-templates/example", "system:letter-template-studio"],
    ["/workers/example/aat", "system:worker-access-tokens"],
    ["/sitespecific/btu/worker-import", "system:btu-worker-import"],
    ["/edls/sheet/example/manage", "system:edls-scheduling"],
    ["/admin/denorm/example", "system:denorm-maintenance"],
    ["/config/helps", "system:help-text-listing"],
    ["/wizards/example", "system:enrollment-next"],
  ])("returns inline summary and expanded details for %s", async (path, id) => {
    const response = await read(`/api/helps/lookup?path=${encodeURIComponent(path)}`);
    expect(response.status).toBe(200);
    const matches = await response.json();
    const entry = matches.find((item: { id: string }) => item.id === id);
    expect(entry.summary).toBeTruthy();
    expect(entry.details).toContain("<h3>Purpose</h3>");
    expect(entry.source).toBe("system");
    expect(matches.some((item: { id: string }) => item.id === localHelp.id))
      .toBe(path === "/workers/example/benefits/scan");
  });
});

describe("enrollment Next help boundaries", () => {
  it("is conditional on enrollment and matches generic wizard paths only", () => {
    const help = getAllSystemHelps().find(entry => entry.id === "system:enrollment-next")!;
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    expect(help.details).toContain("Use this guidance for enrollment wizards");
    expect(help.details).toContain("does not post");
    for (const path of ["/wizards", "/workers/example", "/trust/enrollment-queue", "/config/wizards", "/__mockup/"]) {
      expect(help.paths.some(pattern => likePatternMatches(pattern, path))).toBe(false);
    }
  });
});

describe("record-correction guidance", () => {
  it.each([
    ["system:employer-upload-launcher", "/employers/example/wizards",
      ["/employers/example/wizards/extra", "/employers/monthly-uploads", "/workers/example/wizards"],
      "Create New Wizard"],
    ["system:shared-wizard-runner", "/wizards/example",
      ["/wizards", "/config/wizards", "/workers/example"], "new run identity"],
  ])("registers, sanitizes and scopes %s", async (id, intended, misses, required) => {
    const response = await read(`/api/helps/lookup?path=${encodeURIComponent(intended as string)}`);
    const entry = (await response.json()).find((e: { id: string }) => e.id === id);
    expect(entry.source).toBe("system");
    expect(entry.details).toContain(required);
    expect(entry.details).toBe(sanitizeHtml(entry.details, "rich-document"));
    for (const path of misses) {
      const matches = await (await read(`/api/helps/lookup?path=${encodeURIComponent(path)}`)).json();
      expect(matches.some((e: { id: string }) => e.id === id)).toBe(false);
    }
    expect(JSON.stringify(localHelp)).toBe(before);
  });
});
