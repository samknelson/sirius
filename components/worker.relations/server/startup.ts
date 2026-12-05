import type { ComponentStartup } from "../../../server/services/component/startup-types";
import "./options";
import { relationshipTypeEligibilityPlugin } from "./plugins/trust/eligibility/plugins/relationshipType";
import { getPluginKind } from "../../../server/plugins/_core/kinds";
import { registerWorkerDirectoryRelations } from "./directory-relations";
export const register = registerWorkerDirectoryRelations;
import { registerWorkerRelationsRoutes } from "./modules/workers/relations";
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, _permission, access) => registerWorkerRelationsRoutes(app, auth, access);

export async function start(): Promise<void> {
  getPluginKind("trust-eligibility")?.registry.register(relationshipTypeEligibilityPlugin);
}
