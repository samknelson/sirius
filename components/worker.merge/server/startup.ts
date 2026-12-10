import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerWorkerMergeRoutes } from "./modules/workers/merge";

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  registerWorkerMergeRoutes(app, requireAuth, requirePermission);
};
