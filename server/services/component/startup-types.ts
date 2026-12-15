import type { Express, RequestHandler } from "express";
import type { requireAccess } from "../access-policy-evaluator";
import type { ResolvedServiceRoles } from "../service-roles";

type ComponentRouteRegistration = (
    app: Express,
    requireAuth: RequestHandler,
    requirePermission: (key: string) => RequestHandler,
    access: typeof requireAccess,
  ) => void;

export interface ComponentStartup {
  register?: () => void | Promise<void>;
  /** Literal routes that must precede generic core parameter routes; handlers own their gates. */
  registerEarlyRoutes?: ComponentRouteRegistration;
  registerRoutes?: ComponentRouteRegistration;
  start?: (context: { roles: ResolvedServiceRoles }) => Promise<void>;
  /** Called after a component is disabled so its owner can clear active runtime/session state. */
  onDisable?: (componentId: string) => void | Promise<void>;
}
