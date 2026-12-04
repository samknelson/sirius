import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerGbhetPensionRoutes } from "./modules/sitespecific/gbhet/pension";
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app, auth, permission) => registerGbhetPensionRoutes(app, auth, permission);
