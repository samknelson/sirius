import { listEnvironmentVariables, getEnvironmentVariable } from "../../../../server/config/env-registry";
import { BTU_CARDCHECK_PLUGIN_ID, LEGACY_BTU_CHROMIUM_PATH, LEGACY_BTU_SITE_URL } from "../plugins/wc-vendors/plugins/btu-cardcheck";

export function planLegacyBtuScrapeWcVendorConfig(input: {
  hasExistingConfig: boolean; username?: string; passwordSecretIsSet: boolean;
}): Record<string, unknown> | null {
  if (input.hasExistingConfig || !input.username?.trim() || !input.passwordSecretIsSet) return null;
  return { secretName: "BTU_SCRAPER_PASSWORD", siteUrl: LEGACY_BTU_SITE_URL,
    username: input.username.trim(), chromiumPath: LEGACY_BTU_CHROMIUM_PATH };
}
export async function migrateLegacyBtuScrapeWcVendorConfig(): Promise<void> {
  const { storage } = await import("../../../../server/storage");
  const { withFrameworkWrite } = await import("../../../../server/middleware/request-context");
  await withFrameworkWrite(() => storage.advisoryLock.withTransactionLock(
    "wc-vendors:btu-scrape-config-migration", async () => {
      const existing = await storage.pluginConfigs.getByKindAndPlugin("wc-vendors", BTU_CARDCHECK_PLUGIN_ID);
      const data = planLegacyBtuScrapeWcVendorConfig({
        hasExistingConfig: existing.length > 0,
        username: getEnvironmentVariable("BTU_SCRAPER_USERNAME"),
        passwordSecretIsSet: listEnvironmentVariables().find(entry => entry.name === "BTU_SCRAPER_PASSWORD")?.isSet === true,
      });
      if (!data) return;
      const row = await storage.pluginConfigs.create({
        pluginKind: "wc-vendors", pluginId: BTU_CARDCHECK_PLUGIN_ID,
        enabled: true, name: "BTU Card Check", ordering: 0, data,
      });
      await storage.pluginConfigs.upsertSubsidiary("wc-vendors", { id: row.id });
    },
  ));
}
