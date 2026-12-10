import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { storage } from "../../../server/storage";
import { registerCardchecksRoutes } from "./modules/cardchecks";
import { registerCardcheckDefinitionsRoutes } from "./modules/cardcheck-definitions";
import { setCardcheckStorageDeps } from "./storage/cardchecks";
import { registerEntityLoader } from "../../../server/services/access-policy-evaluator";
import { isComponentEnabledSync } from "../../../server/services/component/cache";
import { runOrDeferStartupOperation } from "../../../server/services/boot/startup-deferrals";
import { migrateLegacyBtuScrapeWcVendorConfig } from "./services/legacy-btu-connection";
import { alterHooks } from "@shared/alter";
import { documentAccessPolicyHook } from "@shared/document-access-policy";
import { registerWorkerDirectoryRoutes } from "./modules/worker-directory";
import { registerWorkerQuery } from "./storage/worker-query";
export const registerEarlyRoutes = registerWorkerDirectoryRoutes;

export function register() {
  registerWorkerQuery();
  alterHooks.registerSync(documentAccessPolicyHook, {
    id: "cardcheck.document-policy", component: "cardcheck", priority: 0, metadata: {},
    description: "Preserve Card Check document authority for signatures and attachments",
    alter: (policy, { documentType, verb }) => documentType === "cardcheck" ? `cardcheck.${verb}` : policy,
  });
  registerEntityLoader("cardcheck", async id => (await storage.cardchecks.getCardcheckById(id)) ?? null);
  setCardcheckStorageDeps({
    getFileById: id => storage.files.getById(id),
    updateFile: (id, updates) => storage.files.update(id, updates),
    createEsig: data => storage.esigs.createEsig(data),
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, permission, access) => {
    registerCardcheckDefinitionsRoutes(app, auth, permission, access);
    registerCardchecksRoutes(app, auth, permission, access);
  };

export async function start() {
  if (isComponentEnabledSync("cardcheck") && isComponentEnabledSync("sitespecific.btu")) {
    await runOrDeferStartupOperation("cardcheck-btu-connection-reconciliation", migrateLegacyBtuScrapeWcVendorConfig);
  }
}
