import { describe, expect, it } from "vitest";
import { connection, getExternalServiceFixture } from "../../../../tests/maintenance/external-services-fixture";
import { MaintenanceModeError, setMaintenanceActive } from "../../../../server/services/maintenance-flag";
import { wcRequest } from "../../../../server/services/webclient";
import { BTU_CARDCHECK_PLUGIN_ID } from "../../server/plugins/wc-vendors/plugins/btu-cardcheck";

const fixture = getExternalServiceFixture();
const run = () => wcRequest({
  vendor: { pluginId: BTU_CARDCHECK_PLUGIN_ID },
  operation: "sitespecific.btu.cardcheck.login",
  args: undefined,
});

describe("BTU vendor maintenance boundary", () => {
  it("does not turn maintenance refusal into a remote-system failure", async () => {
    setMaintenanceActive(true);
    await expect(run()).rejects.toBeInstanceOf(MaintenanceModeError);
    expect(fixture.launch).not.toHaveBeenCalled();
    expect(fixture.httpFetch).not.toHaveBeenCalled();
    expect(fixture.cacheWriteSuccess).not.toHaveBeenCalled();
    expect(fixture.cacheWriteFailure).not.toHaveBeenCalled();
    expect(fixture.recordCall).not.toHaveBeenCalled();
  });

  it("reaches only the blocked browser when maintenance is off", async () => {
    setMaintenanceActive(false);
    await run();
    expect(fixture.launch).toHaveBeenCalledOnce();
  });
});

describe("BTU browser executable selection", () => {
  it.each([
    ["explicit connection path wins", "/explicit/chrome", "/image/chrome", "/explicit/chrome"],
    ["environment supplies an omitted path", undefined, "/image/chrome", "/image/chrome"],
    ["whitespace path uses the environment", "  ", " /image/chrome ", "/image/chrome"],
    ["missing paths refuse before launch", "", undefined, undefined],
  ])("%s", async (_name, configured, environment, expected) => {
    fixture.getEnvironmentVariable.mockImplementation((name: string) =>
      name === "PUPPETEER_EXECUTABLE_PATH" ? environment :
        name === "MAINTENANCE_TEST_CREDENTIAL" ? "SG.fixture-never-sent" : undefined);
    const config = connection(BTU_CARDCHECK_PLUGIN_ID);
    config.data = { ...(config.data as Record<string, unknown>), chromiumPath: configured };
    fixture.getByPlugin.mockResolvedValue([config]);
    fixture.getConfig.mockResolvedValue(config);
    if (expected) {
      await run();
      expect(fixture.launch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        executablePath: expected, headless: true,
      }));
    } else {
      expect(await run()).toMatchObject({
        error: expect.stringContaining("Chromium Path (or PUPPETEER_EXECUTABLE_PATH)"),
      });
      expect(fixture.launch).not.toHaveBeenCalled();
    }
  });
});
