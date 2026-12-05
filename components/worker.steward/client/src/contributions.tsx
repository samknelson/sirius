import { lazy } from "react";
import { Users } from "lucide-react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute, componentConfigRoute } from "../../../../client/src/lib/component-routes";
export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/workers/:id/union/steward", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/worker-steward")), "steward", "worker") },
    { path: "/employers/:id/union/stewards", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/employer-stewards")), "stewards", "employer") },
    { path: "/config/steward-settings", layout: "bare", page: componentConfigRoute(lazy(() => import("./pages/config/steward-settings")), "worker.steward") },
    { path: "/stewards", layout: "bare", page: lazy(() => import("./stewards-route")) },
  ],
  navigation: [{ section: "workers", before: "/config/workers/tos", item: { path: "/config/steward-settings", label: "Steward", icon: Users, testId: "nav-config-steward-settings", permission: "admin", requiresComponent: "worker.steward" } }],
  pluginViews: { dashboard: {
    "my-steward:MySteward": lazy(() => import("./plugins/dashboard/my-steward/MySteward").then(m => ({ default: m.MySteward }))),
  } },
};
