import { lazy } from "react";
import { Building2 } from "lucide-react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

export const contributions: ComponentBrowserContributions = {
  routes: [{
    path: "/config/sitespecific/hta/home-employment-statuses",
    layout: "bare",
    page: lazy(() => import("./routes")),
  }],
  navigation: [{ section: "dispatch", item: {
    path: "/config/sitespecific/hta/home-employment-statuses",
    label: "Home Employment Statuses", icon: Building2,
    testId: "nav-config-hta-home-employment-statuses", permission: "staff",
    requiresComponent: "sitespecific.hta",
  } }],
  pluginViews: { wizardSteps: {
    "hta_union_import:FeedMap": lazy(() => import("./plugins/wizards/hta_union_import/FeedMap").then(m => ({ default: m.FeedMap }))),
    "hta_union_import:FeedResults": lazy(() => import("./plugins/wizards/hta_union_import/FeedResults").then(m => ({ default: m.FeedResults }))),
    "hta_union_import:FeedUpload": lazy(() => import("./plugins/wizards/hta_union_import/FeedUpload").then(m => ({ default: m.FeedUpload }))),
    "hta_union_import:RunView": lazy(() => import("./plugins/wizards/hta_union_import/RunView").then(m => ({ default: m.RunView }))),
  } },
};
