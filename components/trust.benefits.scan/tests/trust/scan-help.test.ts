import { describe, expect, it } from "vitest";
import { alterHooks } from "../../../../shared/alter";
import { systemHelpEntriesHook, findSystemHelpsForPath, getSystemHelp } from "../../../../server/help/system";
import { createHelpRouteFixture } from "../../../../tests/help/fixtures/help-routes";
import { benefitsScanHelp } from "../../server/help";
const { read } = createHelpRouteFixture({
  enabled: () => true,
  register: () => alterHooks.registerSync(systemHelpEntriesHook, {
    id: "scan.help-fixture", component: "trust.benefits.scan", priority: 0,
    metadata: {}, description: "Declare scan workflow guidance", alter: entries => [...entries, benefitsScanHelp],
  }),
});
describe("benefit scan guidance", () => {
  it("keeps suffix matching narrow and distinguishes test, live and deletion", async () => {
    const id = "system:benefits-scan";
    for (const path of ["/workers", "/workers/example/benefits/current", "/workers/example/benefits/scan/",
      "/workers/example/benefits/scan/extra", "/workers/example/benefits/scan-other",
      "/Workers/example/benefits/scan", "/config/helps", "/__mockup/"]) {
      expect(findSystemHelpsForPath(path).map(entry => entry.id)).not.toContain(id);
    }
    expect(findSystemHelpsForPath("/workers/example/nested/benefits/scan").map(entry => entry.id)).toContain(id);
    const help = getSystemHelp(id)!;
    expect(help.details).toMatch(/Run Test Scan/);
    expect(help.details).toMatch(/Run Live Scan/);
    expect(help.details).toMatch(/delet/i);
    const response = await read("/api/helps/lookup?path=/workers/example/benefits/scan");
    expect((await response.json()).find((entry: any) => entry.id === id)).toMatchObject({
      summary: help.summary, details: help.details, source: "system",
    });
  });
});
