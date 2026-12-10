import { lazy, type ComponentProps, type ComponentType } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

type Access = Omit<ComponentProps<typeof ProtectedRoute>, "children">;
type OwnedRoute = NonNullable<ComponentBrowserContributions["routes"]>[number];
function route(path: string, Page: ComponentType, access: Access, configuration = false): OwnedRoute {
  return { path, layout: "bare", page: function BaoRoute() {
    return <ProtectedRoute {...access}><AuthenticatedLayout>
      {configuration ? <ConfigurationLayout><Page /></ConfigurationLayout> : <Page />}
    </AuthenticatedLayout></ProtectedRoute>;
  } };
}
const staff: Access = { permission: "staff", component: "sitespecific.bao" };
const admin: Access = { permission: "admin", component: "sitespecific.bao" };

/** Stable public addresses and their original page-level access gates. */
export const routes: OwnedRoute[] = [
  route("/ledger/payments/deferred-from-s1", lazy(() => import("./pages/ledger/s1-deferred-payments")), { policy: "staff", component: "ledger" }),
  route("/wizards/bao-exemptions/:id", lazy(() => import("@/pages/wizard-view")), {}),
  route("/trust/provider/:id/premium-files", lazy(() => import("./pages/trust-provider-premium-files")), { tabId: "premium-files", entityType: "provider" }),
  route("/workers/:id/cases", lazy(() => import("./pages/workers/cases")), { tabId: "cases", entityType: "worker" }),
  route("/employers/:id/cases", lazy(() => import("./pages/employers/cases")), { tabId: "cases", entityType: "employer" }),
  route("/trust/provider/:id/cases", lazy(() => import("./pages/trust-provider-cases")), { tabId: "cases", entityType: "provider" }),
  route("/workers/bao-exemptions", lazy(() => import("./pages/workers-bao-exemptions")), { policy: "staff", componentAll: ["sitespecific.bao", "trust.benefits.eligibility.exemptions"] }),
  route("/workers/bao-care-incentives", lazy(() => import("./pages/workers-bao-care-incentives")), { policy: "staff", component: "sitespecific.bao" }),
  route("/workers/:id/sitespecific/bao/cobra", lazy(() => import("./pages/worker-sitespecific-bao-cobra")), { tabId: "sitespecific-bao-cobra", entityType: "worker" }),
  route("/workers/:id/sitespecific/bao/disability-credit", lazy(() => import("./pages/worker-sitespecific-bao-dc")), { tabId: "sitespecific-bao-dc", entityType: "worker" }),
  route("/workers/:id/sitespecific/bao/dp", lazy(() => import("./pages/worker-sitespecific-bao-dp")), { tabId: "sitespecific-bao-dp", entityType: "worker" }),
  route("/workers/:id/sitespecific/bao/beneficiaries", lazy(() => import("./pages/worker-sitespecific-bao-beneficiaries")), { tabId: "sitespecific-bao-beneficiaries", entityType: "worker" }),
  route("/workers/:id/benefits/summary", lazy(() => import("./pages/worker-benefits-summary")), { tabId: "benefits-summary", entityType: "worker", component: "sitespecific.bao" }),
  route("/workers/:id/ledger/sitespecific/bao/echp", lazy(() => import("./pages/worker-sitespecific-bao-echp")), { tabId: "sitespecific-bao-echp", entityType: "worker" }),
  route("/employers/:id/sitespecific-bao-immediate-eligibility", lazy(() => import("./pages/employers/sitespecific-bao-immediate-eligibility")), { tabId: "sitespecific-bao-immediate-eligibility", entityType: "employer" }),
  route("/config/trust/open-enrollment-windows", lazy(() => import("./pages/config/trust/open-enrollment-windows")), { permission: "admin", componentAll: ["sitespecific.bao", "trust.elections"] }, true),
  route("/config/trust/sitespecific/bao/thresholds", lazy(() => import("./pages/config/trust/sitespecific/bao/thresholds")), admin, true),
  route("/config/sitespecific/bao/employer-rates", lazy(() => import("./pages/config/sitespecific/bao/employer-rates")), admin, true),
  route("/config/sitespecific/bao/rate-sources", lazy(() => import("./pages/config/sitespecific/bao/rate-sources")), admin, true),
  route("/config/sitespecific/bao/rate-sources/:id/rates", lazy(() => import("./pages/config/sitespecific/bao/rate-source-rates")), admin, true),
  route("/config/sitespecific/bao/distance-cache", lazy(() => import("./pages/config/sitespecific/bao/distance-cache")), admin, true),
  route("/config/sitespecific/bao/cobra-rates", lazy(() => import("./pages/config/sitespecific/bao/cobra-rates")), admin, true),
  route("/config/sitespecific/bao/dp-rates", lazy(() => import("./pages/config/sitespecific/bao/dp-rates")), admin, true),
  route("/config/sitespecific/bao/premium-rates", lazy(() => import("./pages/config/sitespecific/bao/premium-rates")), admin, true),
  route("/config/sitespecific/bao/premium-files", lazy(() => import("./pages/config/sitespecific/bao/premium-files")), staff, true),
  route("/config/sitespecific/bao/cobra-triggers", lazy(() => import("./pages/config/sitespecific/bao/cobra-triggers")), admin, true),
  route("/bao/dc/queue", lazy(() => import("./pages/sitespecific/bao/dc-queue")), staff),
  route("/bao/dc/drafts", lazy(() => import("./pages/sitespecific/bao/dc-drafts")), staff),
  route("/bao/dc/recently-denied", lazy(() => import("./pages/sitespecific/bao/dc-recently-denied")), staff),
  route("/bao/dc/fmla-eligible", lazy(() => import("./pages/sitespecific/bao/dc-fmla-eligible")), staff),
  route("/bao/dc/cases/:id", lazy(() => import("./pages/sitespecific/bao/dc-case-detail")), staff),
  route("/bao/dp/workers", lazy(() => import("./pages/sitespecific/bao/dp-workers")), staff),
  route("/bao/cases/new", lazy(() => import("./pages/sitespecific/bao/case-new")), staff),
  route("/bao/cases/:id", lazy(() => import("./pages/sitespecific/bao/case-detail")), staff),
  route("/bao/cases", lazy(() => import("./pages/sitespecific/bao/cases")), staff),
  route("/cobra/cases/add", lazy(() => import("./pages/sitespecific/bao/cobra-case-add")), staff),
  route("/cobra/cases/:id/edit", lazy(() => import("./pages/sitespecific/bao/cobra-case-edit")), { tabId: "edit", entityType: "bao_cobra_case" }),
  route("/cobra/cases/:id", lazy(() => import("./pages/sitespecific/bao/cobra-case-view")), { tabId: "details", entityType: "bao_cobra_case" }),
  route("/cobra/cases", lazy(() => import("./pages/sitespecific/bao/cobra-cases")), staff),
];
