import { lazy } from "react";
import { Redirect } from "wouter";
import { Database } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

function LegacyDashboardAddress() {
  return <ProtectedRoute permission="admin" component="sitespecific.bao.s1migration">
    <Redirect to="/admin/oneoff/s1-migration" />
  </ProtectedRoute>;
}
export const contributions: ComponentBrowserContributions = {
  slots: [{
    slot: "trust-exemption.source", component: "sitespecific.bao.s1migration",
    section: lazy(() => import("./ExemptionSource")),
  }],
  routes: [{ path: "/config/s1-migration", layout: "bare", page: LegacyDashboardAddress }],
  navigation: [{ section: "system", item: {
    path: "/admin/oneoff/s1-migration", label: "S1 Migration", icon: Database,
    testId: "nav-config-s1-migration", permission: "admin", requiresComponent: "sitespecific.bao.s1migration",
  } }],
  pluginViews: { oneoffDashboards: {
    "s1-migration": lazy(() => import("./plugins/oneoff/s1-migration/dashboard")),
  } },
};
