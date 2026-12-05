import { lazy } from "react";
import { componentPolicyRoute } from "../../../../client/src/lib/component-routes";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/bulk/list", page: componentPolicyRoute(lazy(() => import("./pages/bulk-messages")), "bulk.edit") },
    { path: "/bulk/:id/edit", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-edit")), "bulk.edit") },
    { path: "/bulk/:id/message", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-message")), "bulk.edit") },
    { path: "/bulk/:id/recipients/list", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-recipients-list")), "bulk.edit") },
    { path: "/bulk/:id/recipients/add", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-recipients-add")), "bulk.edit") },
    { path: "/bulk/:id/deliver", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-deliver")), "bulk.edit") },
    { path: "/bulk/:id/test", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-test")), "bulk.edit") },
    { path: "/bulk/:id/logs", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-logs")), "bulk.edit") },
    { path: "/bulk/:id", page: componentPolicyRoute(lazy(() => import("./pages/bulk-message-details")), "bulk.edit") },
  ],
  slots: [{
    slot: "contact-list.message-action", component: "bulk",
    section: lazy(() => import("./components/bulk/list-bulk-action").then(m => ({ default: m.ListBulkAction }))),
  }, {
    slot: "employer-compliance.message-action", component: "bulk",
    section: lazy(() => import("./components/bulk/compliance-action")),
  }],
};
