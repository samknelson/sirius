import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";
import { componentConfigRoute } from "../../../../client/src/lib/component-routes";
import { Settings } from "lucide-react";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
function guarded(Page: ComponentType, permission?: "staff" | "admin", btu = false) {
  return function CardCheckRoute() {
    return <ProtectedRoute component="cardcheck" componentAll={btu ? ["sitespecific.btu", "cardcheck"] : undefined} permission={permission}><Page /></ProtectedRoute>;
  };
}
export const contributions: ComponentBrowserContributions = {
  pluginViews: {
    dashboard: { "btu-bu-summary": lazy(() => import("./plugins/dashboard/btu-bu-summary/BtuBuSummary").then(m => ({ default: m.BtuBuSummary }))) },
    wizardSteps: {
    "btu_cardcheck_import:CardcheckConfigure": lazy(() => import("./plugins/wizards/btu_cardcheck_import/CardcheckConfigure").then(m => ({ default: m.CardcheckConfigure }))),
    "btu_cardcheck_import:FeedMap": lazy(() => import("./plugins/wizards/btu_cardcheck_import/FeedMap").then(m => ({ default: m.FeedMap }))),
    "btu_cardcheck_import:FeedResults": lazy(() => import("./plugins/wizards/btu_cardcheck_import/FeedResults").then(m => ({ default: m.FeedResults }))),
    "btu_cardcheck_import:FeedUpload": lazy(() => import("./plugins/wizards/btu_cardcheck_import/FeedUpload").then(m => ({ default: m.FeedUpload }))),
    "btu_cardcheck_import:RunView": lazy(() => import("./plugins/wizards/btu_cardcheck_import/RunView").then(m => ({ default: m.RunView }))),
    "btu_cardcheck_sig_import:RunView": lazy(() => import("./plugins/wizards/btu_cardcheck_sig_import/RunView").then(m => ({ default: m.RunView }))),
    "btu_cardcheck_sig_import:SigConfigure": lazy(() => import("./plugins/wizards/btu_cardcheck_sig_import/SigConfigure").then(m => ({ default: m.SigConfigure }))),
    "btu_cardcheck_sig_import:SigPreview": lazy(() => import("./plugins/wizards/btu_cardcheck_sig_import/SigPreview").then(m => ({ default: m.SigPreview }))),
    "btu_cardcheck_sig_import:SigResults": lazy(() => import("./plugins/wizards/btu_cardcheck_sig_import/SigResults").then(m => ({ default: m.SigResults }))),
    "btu_cardcheck_sig_import:SigUpload": lazy(() => import("./plugins/wizards/btu_cardcheck_sig_import/SigUpload").then(m => ({ default: m.SigUpload }))),
    "btu_cardcheck_scrape_import:ScrapeConfigure": lazy(() => import("./plugins/wizards/btu_cardcheck_scrape_import/ScrapeConfigure").then(m => ({ default: m.ScrapeConfigure }))),
    "btu_cardcheck_scrape_import:ScrapeProcess": lazy(() => import("./plugins/wizards/btu_cardcheck_scrape_import/ScrapeProcess").then(m => ({ default: m.ScrapeProcess }))),
    "btu_cardcheck_scrape_import:ScrapeResults": lazy(() => import("./plugins/wizards/btu_cardcheck_scrape_import/ScrapeResults").then(m => ({ default: m.ScrapeResults }))),
  } },
  navigation: [{ section: "workers", item: { path: "/config/workers/list-settings", label: "Worker List",
    icon: Settings, testId: "nav-config-worker-list-settings", permission: "admin", requiresComponent: "cardcheck" } }],
  slots: [{
    slot: "wizard.feed.results.extensions", component: "cardcheck",
    section: lazy(() => import("./plugins/wizards/import-results")),
  }, {
    slot: "workers.table", component: "cardcheck",
    section: lazy(() => import("./components/workers/membership-column")),
  }, {
    slot: "workers.filters.membership-status", component: "cardcheck",
    section: lazy(() => import("./components/workers/member-status-filter").then(m => ({ default: m.MemberStatusFilter }))),
  }, {
    slot: "workers.filters.legacy-member-status", component: "cardcheck",
    section: lazy(() => import("./components/workers/member-status-filter").then(m => ({ default: m.LegacyMemberStatusFilter }))),
  }],
  routes: [
    { path: "/config/workers/list-settings", layout: "bare",
      page: componentConfigRoute(lazy(() => import("./pages/config/worker-list-settings")), "cardcheck") },
    { path: "/sitespecific/btu/cardcheck-import", page: guarded(lazy(() => import("./pages/sitespecific/btu/cardcheck-import")), "admin", true) },
    { path: "/sitespecific/btu/cardcheck-sig-import", page: guarded(lazy(() => import("./pages/sitespecific/btu/cardcheck-sig-import")), "admin", true) },
    { path: "/sitespecific/btu/cardcheck-scrape-import", page: guarded(lazy(() => import("./pages/sitespecific/btu/cardcheck-scrape-import")), "admin", true) },
    { path: "/cardcheck-definitions", page: guarded(lazy(() => import("./pages/cardcheck-definitions")), "staff") },
    { path: "/cardcheck-definitions/:id/edit", page: guarded(lazy(() => import("./pages/cardcheck-definition-edit")), "staff") },
    { path: "/cardcheck-definitions/:id", page: guarded(lazy(() => import("./pages/cardcheck-definition-view")), "staff") },
    { path: "/cardchecks/:id", page: guarded(lazy(() => import("./pages/cardcheck-view"))) },
    { path: "/reports/cardchecks", page: guarded(lazy(() => import("./pages/cardcheck-report")), "staff") },
    { path: "/workers/:id/union/cardchecks", layout: "bare",
      page: componentTabRoute(lazy(() => import("./pages/worker-cardchecks")), "cardchecks", "worker") },
  ],
};
