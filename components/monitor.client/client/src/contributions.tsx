import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const route = (name: string) => lazy(() => import("./routes").then((m) => ({
  default: (m as Record<string, ComponentType>)[name],
})));

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/monitor/sites", layout: "bare", page: route("ListRoute") },
    { path: "/monitor/site/:id/edit", layout: "bare", page: route("EditRoute") },
    { path: "/monitor/site/:id/polls", layout: "bare", page: route("PollsRoute") },
    { path: "/monitor/site/:id/incidents", layout: "bare", page: route("IncidentsRoute") },
    { path: "/monitor/site/:id/subscriptions", layout: "bare", page: route("SubscriptionsRoute") },
    { path: "/monitor/site/:id/logs", layout: "bare", page: route("LogsRoute") },
    { path: "/monitor/site/:id", layout: "bare", page: route("ViewRoute") },
  ],
  pluginViews: {
    dashboard: {
      "monitor-open-incidents:OpenIncidents": lazy(() => import("./plugins/dashboard/open-incidents/OpenIncidents")
        .then((m) => ({ default: m.OpenIncidents }))),
    },
  },
};
