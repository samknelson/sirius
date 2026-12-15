import { lazy } from "react";
import { BookOpen, Radio } from "lucide-react";
import { componentConfigRoute } from "../../../../client/src/lib/component-routes";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { RECORD_ACTIONS_SLOT } from "../../../../client/src/lib/record-actions";
import { ELIGIBLE_WORKER_ACTIONS_SLOT } from "../../../../client/src/lib/eligible-worker-actions";
import { REQUEST_EFFECTIVE_DATE_INPUTS_SLOT } from "../../../../client/src/lib/request-effective-date-inputs";

export const contributions: ComponentBrowserContributions = {
  routes: [{
    path: "/config/catalogs", layout: "bare",
    page: componentConfigRoute(lazy(() => import("./pages/catalogs")), "debug"),
  }, {
    path: "/config/catalogs/:catalogId", layout: "bare",
    page: componentConfigRoute(lazy(() => import("./pages/catalog-detail")), "debug"),
  }, {
    path: "/admin/debug/event-bus", layout: "bare",
    page: lazy(() => import("./pages/event-bus-route")),
  }],
  navigation: [{
    section: "system", before: "/admin/denorm",
    item: { path: "/config/catalogs", label: "Catalogs", icon: BookOpen, testId: "nav-config-catalogs", permission: "admin", requiresComponent: "debug" },
  }, {
    section: "system", before: "/admin/ebs",
    item: { path: "/admin/debug/event-bus", label: "Event Bus", icon: Radio, testId: "nav-admin-debug-event-bus", permission: "admin", requiresComponent: "debug" },
  }],
  slots: [
    { slot: "header.actions", component: "debug", order: 20, section: lazy(() => import("./components/QuickMasquerade").then(m => ({ default: m.QuickMasquerade }))) },
    { slot: RECORD_ACTIONS_SLOT, component: "debug", section: lazy(() => import("./components/DebugRecordViewer").then(m => ({ default: m.DebugRecordViewer }))) },
    { slot: ELIGIBLE_WORKER_ACTIONS_SLOT, component: "debug", section: lazy(() => import("./components/EligibleWorkersSql")) },
    { slot: REQUEST_EFFECTIVE_DATE_INPUTS_SLOT, component: "debug", section: lazy(() => import("./components/RequestEffectiveDateInputs")) },
  ],
};
