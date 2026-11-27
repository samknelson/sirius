import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
const ProtectedRoute = lazy(() => import("../../../../client/src/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("../../../../client/src/components/layouts/AuthenticatedLayout"));
const PensionPlanYearsPage = lazy(() => import("./pages/sitespecific/gbhet/pension-plan-years"));
const PensionEmployerPlansPage = lazy(() => import("./pages/sitespecific/gbhet/pension-employer-plans"));
const PensionAccrualTiersPage = lazy(() => import("./pages/sitespecific/gbhet/pension-accrual-tiers"));
const PensionBenefitSchedulesPage = lazy(() => import("./pages/sitespecific/gbhet/pension-benefit-schedules"));
const PensionActuarialFactorsPage = lazy(() => import("./pages/sitespecific/gbhet/pension-actuarial-factors"));
const PensionPayoutCalculatorPage = lazy(() => import("./pages/sitespecific/gbhet/pension-payout-calculator"));
const PensionShareValuesPage = lazy(() => import("./pages/sitespecific/gbhet/pension-share-values"));
const PensionAnnualSummariesPage = lazy(() => import("./pages/sitespecific/gbhet/pension-annual-summaries"));
const WorkerVdbPensionPage = lazy(() => import("./pages/worker-vdb-pension"));

function guarded(Page: ComponentType, permission: string) {
 return function PensionRoute() {return <ProtectedRoute permission={permission} component="sitespecific.gbhet.pension"><AuthenticatedLayout><Page /></AuthenticatedLayout></ProtectedRoute>;};
}
export const contributions: ComponentBrowserContributions = { routes: [
{path: "/workers/:id/vdb-pension", layout: "bare" as const, page: guarded(WorkerVdbPensionPage, "staff")},
{path: "/sitespecific/gbhet/pension/plan-years", layout: "bare" as const, page: guarded(PensionPlanYearsPage, "admin")},
{path: "/sitespecific/gbhet/pension/employer-plans", layout: "bare" as const, page: guarded(PensionEmployerPlansPage, "admin")},
{path: "/sitespecific/gbhet/pension/accrual-tiers", layout: "bare" as const, page: guarded(PensionAccrualTiersPage, "admin")},
{path: "/sitespecific/gbhet/pension/benefit-schedules", layout: "bare" as const, page: guarded(PensionBenefitSchedulesPage, "admin")},
{path: "/sitespecific/gbhet/pension/actuarial-factors", layout: "bare" as const, page: guarded(PensionActuarialFactorsPage, "admin")},
{path: "/sitespecific/gbhet/pension/payout-calculator", layout: "bare" as const, page: guarded(PensionPayoutCalculatorPage, "staff")},
{path: "/sitespecific/gbhet/pension/share-values", layout: "bare" as const, page: guarded(PensionShareValuesPage, "admin")},
{path: "/sitespecific/gbhet/pension/annual-summaries", layout: "bare" as const, page: guarded(PensionAnnualSummariesPage, "staff")}
] };
