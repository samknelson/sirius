import { matchesWorkerBenefitFilters, normalizeBenefitWorkerFilters } from "../../shared/worker-benefit-role-filters";
import { normalizeBenefitComplianceInput } from "../../shared/comms-compliance";
import { lazy, type ComponentType } from "react";
import { Heart } from "lucide-react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));
function staffRoute(Page: ComponentType) {
  return function BenefitStaffRoute() {
    return <ProtectedRoute permission="staff" component="trust.benefits">
      <AuthenticatedLayout><Page /></AuthenticatedLayout>
    </ProtectedRoute>;
  };
}

export const contributions: ComponentBrowserContributions = {
  workerFilters: [{
    component: "trust.benefits",
    normalize: (input, { extendedFilters: roleFilters, operation, drafts }) => operation === "compliance"
      ? normalizeBenefitComplianceInput(input, drafts["trust.benefits"]) : ({
      ...normalizeBenefitWorkerFilters(input, roleFilters),
      ...(operation === "export" ? { includeBenefits: "true" } : {}),
    }),
    matches: matchesWorkerBenefitFilters,
  }],
  routes: [
    { path: "/workers/:id/benefits/current", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/worker-benefits-current")), "benefits-current", "worker") },
    { path: "/workers/:id/benefits/history", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/worker-benefits-history")), "benefits-history", "worker") },
    { path: "/workers/:id/benefits/eligibility", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/worker-benefits-eligibility")), "benefits-eligibility", "worker") },
    { path: "/trust-benefits/add", layout: "bare", page: staffRoute(lazy(() => import("./pages/trust-benefits-add"))) },
    { path: "/trust-benefits/:id/edit", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-benefit-edit")), "edit", "trust_benefit") },
    { path: "/trust-benefits/:id", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-benefit-view")), "details", "trust_benefit") },
    { path: "/trust-benefits", layout: "bare", page: staffRoute(lazy(() => import("./pages/trust-benefits"))) },
    { path: "/policies/:id/benefits", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/policy-benefits")), "benefits", "policy") },
    { path: "/policies/:id/eligibility", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/policy-eligibility")), "eligibility", "policy") },
  ],
  navigation: [{ section: "trust", item: {
    path: "/trust-benefits", label: "Trust Benefits", icon: Heart,
    testId: "nav-trust-benefits", permission: "staff", requiresComponent: "trust.benefits",
  } }],
  pluginViews: {
    wizardSteps: {
      "benefit_election_enrollment:EmployerPolicyStep": lazy(() => import("./components/wizards/framework/enrollment/EmployerPolicyStep").then(m => ({ default: m.EmployerPolicyStep }))),
      "benefit_election_enrollment:BenefitsStep": lazy(() => import("./components/wizards/framework/enrollment/BenefitsStep").then(m => ({ default: m.BenefitsStep }))),
      "benefit_election_enrollment:DependentsStep": lazy(() => import("./components/wizards/framework/enrollment/DependentsStep").then(m => ({ default: m.DependentsStep }))),
      "benefit_election_enrollment:SignatureStep": lazy(() => import("./components/wizards/framework/enrollment/SignatureStep").then(m => ({ default: m.SignatureStep }))),
      "benefit_election_enrollment:ReviewPostStep": lazy(() => import("./components/wizards/framework/enrollment/ReviewPostStep").then(m => ({ default: m.ReviewPostStep }))),
      "life_event_enrollment:LifeEventDependentsStep": lazy(() => import("./plugins/wizards/life_event_enrollment/LifeEventDependentsStep").then(m => ({ default: m.LifeEventDependentsStep }))),
      "life_event_enrollment:SignatureStep": lazy(() => import("./components/wizards/framework/enrollment/SignatureStep").then(m => ({ default: m.SignatureStep }))),
      "life_event_enrollment:LifeEventReviewPostStep": lazy(() => import("./plugins/wizards/life_event_enrollment/LifeEventReviewPostStep").then(m => ({ default: m.LifeEventReviewPostStep }))),
      "report_elections_only_one_violations:RunView": lazy(() => import("../../../../client/src/components/wizards/framework/RunProgressView").then(m => ({ default: m.RunProgressView }))),
      "report_elections_only_one_violations:ResultsTable": lazy(() => import("../../../../client/src/components/wizards/framework/ResultsTable").then(m => ({ default: m.ResultsTable }))),
    },
    dashboard: { "benefit-summary:BenefitSummary": lazy(() => import("./plugins/dashboard/benefit-summary/BenefitSummary").then(m => ({ default: m.BenefitSummary }))) },
  },
  slots: [
    { slot: "wizard.feed.results.extensions", component: "trust.benefits",
      section: lazy(() => import("./components/wizards/feed-benefits-summary")) },
    { slot: "wizard.employer-onboarding.attributes", component: "trust.benefits",
      section: lazy(() => import("./components/wizards/employer-onboarding").then(module => ({ default: module.BenefitAttributes }))) },
    { slot: "wizard.employer-onboarding.review", component: "trust.benefits",
      section: lazy(() => import("./components/wizards/employer-onboarding").then(module => ({ default: module.BenefitReview }))) },
    { slot: "workers.filters.legacy", component: "trust.benefits",
      section: lazy(() => import("./components/workers/directory-filters")) },
    { slot: "workers.filters.contextual", component: "trust.benefits",
      section: lazy(() => import("./components/workers/directory-filters").then(module => ({ default: module.ContextualBenefitFilters }))) },
    { slot: "workers.comms.population", component: "trust.benefits",
      section: lazy(() => import("./components/workers/compliance-population-fields")) },
    { slot: "workers.comms.period", component: "trust.benefits",
      section: lazy(() => import("./components/workers/compliance-period")) },
    { slot: "workers.comms.introduction", component: "trust.benefits",
      section: () => <> Each definition can use the current benefit month, all past benefit history, a rolling lookback, or a specific date range.</> },
    { slot: "workers.table", component: "trust.benefits",
      section: lazy(() => import("./components/workers/benefit-columns")) },
    { slot: "workers.overview.sections", component: "trust.benefits",
      section: lazy(() => import("./components/workers/current-benefits-summary")) },
    { slot: "wizard.schema-step", component: "trust.benefits",
      section: lazy(() => import("./components/wizards/enrollment-schema-step")) },
    { slot: "employers.table", component: "trust.benefits",
      section: lazy(() => import("./components/employers/benefit-columns")) },
  ],
};
