import { lazy } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";

export const contributions: ComponentBrowserContributions = {
  routes: [{
    path: "/workers/:id/benefits/exemptions",
    layout: "bare",
    page: componentTabRoute(lazy(() => import("./pages/worker-benefits-exemptions")), "benefits-exemptions", "worker"),
  }],
};
