import { lazy } from "react";
import type { ComponentBrowserContributions, WizardRecordViewContext } from "../../../../client/src/lib/component-contributions";
import { isBaoProcessAdmitted, BAO_PROCESS_DELETE_REFUSAL } from "../../shared/wizard-process-lifecycle";
import { s1ImportedUpload, S1_MIGRATED_DELETE_REFUSAL } from "../../shared/s1-imported-upload";
import { routes } from "./routes";
import { navigation } from "./configuration";

const deleteRefusal = (wizard: WizardRecordViewContext): string | null =>
  s1ImportedUpload(wizard.data) ? S1_MIGRATED_DELETE_REFUSAL :
    isBaoProcessAdmitted(wizard) ? BAO_PROCESS_DELETE_REFUSAL : null;

export const contributions: ComponentBrowserContributions = {
  routes,
  navigation,
  slots: [{
    slot: "wizard.view.banners", component: "sitespecific.bao",
    section: lazy(() => import("./BaoWizardSlots").then(m => ({ default: m.BaoWizardBanners }))),
  }, {
    slot: "employer-wizard.labels", component: "sitespecific.bao",
    section: lazy(() => import("./BaoWizardSlots").then(m => ({ default: m.BaoEmployerWizardLabels }))),
  }, {
    slot: "worker-identity-review.move-hours", component: "sitespecific.bao",
    section: lazy(() => import("./components/worker-identity-review/MoveHoursDialog").then(m => ({ default: m.MoveHoursDialog }))),
  }, { slot: "wizard.schema-step", component: "sitespecific.bao",
    section: lazy(() => import("./EnrollmentSchemaStep")),
  }, { slot: "policy-benefits.rate-inputs", component: "sitespecific.bao",
    section: lazy(() => import("./components/sitespecific/bao/PolicyContributionRatesCard").then(m => ({ default: m.PolicyContributionRatesCard }))),
  }, {
    slot: "worker.enrollment.actions", component: "sitespecific.bao",
    section: lazy(() => import("./OpenEnrollmentAction")),
  }, {
    slot: "trust-exemption.source", component: "sitespecific.bao",
    section: lazy(() => import("./ExemptionSource")),
  }, {
    slot: "entity-notes.heading-badges", component: "sitespecific.bao",
    section: lazy(() => import("./components/notes/NoteExtensions").then(m => ({ default: m.NoteHeadingBadges }))),
  }, {
    slot: "entity-notes.actions", component: "sitespecific.bao",
    section: lazy(() => import("./components/notes/NoteExtensions").then(m => ({ default: m.NoteActions }))),
  }, {
    slot: "entity-notes.footer", component: "sitespecific.bao",
    section: lazy(() => import("./components/notes/NoteExtensions").then(m => ({ default: m.NoteFooter }))),
  }, {
    slot: "entity-notes.form-fields", component: "sitespecific.bao",
    section: lazy(() => import("./components/notes/NoteExtensions").then(m => ({ default: m.NoteTagFields }))),
  }, {
    slot: "ledger-payment.create-allocation", component: "sitespecific.bao",
    section: lazy(() => import("./components/ledger/PaymentAllocation").then(m => ({ default: m.PaymentCreateAllocation }))),
  }, {
    slot: "ledger-payment.allocation-origin", component: "sitespecific.bao",
    section: lazy(() => import("./components/ledger/PaymentAllocation").then(m => ({ default: m.PaymentAllocationOrigin }))),
  }, {
    slot: "ledger.accounts.actions", component: "sitespecific.bao",
    section: lazy(() => import("./BaoWizardSlots").then(m => ({ default: m.BaoLedgerAccountsActions }))),
  }, {
    slot: "ledger.payment.details", component: "sitespecific.bao",
    section: lazy(() => import("./BaoWizardSlots").then(m => ({ default: m.BaoPaymentS1Details }))),
  }],
  pluginViews: {
    wizardRecords: {
      bao_monthly_hours: { component: "sitespecific.bao", deleteRefusal },
      bao_exemptions: {
        component: "sitespecific.bao", deleteRefusal,
        redirect: wizard => `/wizards/bao-exemptions/${wizard.id}`,
      },
    },
    dashboard: {
      "bao-dc-summary:BaoDcSummary": lazy(() => import("./plugins/dashboard/bao-dc-summary/BaoDcSummary").then(m => ({ default: m.BaoDcSummary }))),
      "bao-dp-summary:BaoDpSummary": lazy(() => import("./plugins/dashboard/bao-dp-summary/BaoDpSummary").then(m => ({ default: m.BaoDpSummary }))),
      "bao-worker-coverage:BaoWorkerCoverage": lazy(() => import("./plugins/dashboard/bao-worker-coverage/BaoWorkerCoverage").then(m => ({ default: m.BaoWorkerCoverage }))),
    },
    wizardSteps: {
      "open_enrollment_enrollment:BenefitsStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/BenefitsStep").then(m => ({ default: m.BenefitsStep }))),
      "open_enrollment_enrollment:DependentsStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/DependentsStep").then(m => ({ default: m.DependentsStep }))),
      "open_enrollment_enrollment:EmployerPolicyStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/EmployerPolicyStep").then(m => ({ default: m.EmployerPolicyStep }))),
      "open_enrollment_enrollment:ReviewPostStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/ReviewPostStep").then(m => ({ default: m.ReviewPostStep }))),
      "open_enrollment_enrollment:SignatureStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/SignatureStep").then(m => ({ default: m.SignatureStep }))),
      "bao_care_incentives:CareConfigure": lazy(() => import("./plugins/wizards/bao_care_incentives/CareConfigure").then(m => ({ default: m.CareConfigure }))),
      "bao_care_incentives:CareResults": lazy(() => import("./plugins/wizards/bao_care_incentives/CareResults").then(m => ({ default: m.CareResults }))),
      "bao_care_incentives:CareReview": lazy(() => import("./plugins/wizards/bao_care_incentives/CareReview").then(m => ({ default: m.CareReview }))),
      "bao_care_incentives:FeedMap": lazy(() => import("./plugins/wizards/bao_care_incentives/FeedMap").then(m => ({ default: m.FeedMap }))),
      "bao_care_incentives:FeedUpload": lazy(() => import("./plugins/wizards/bao_care_incentives/FeedUpload").then(m => ({ default: m.FeedUpload }))),
      "bao_care_incentives:RunView": lazy(() => import("./plugins/wizards/bao_care_incentives/RunView").then(m => ({ default: m.RunView }))),
      "bao_cobra_enrollment:CobraCoveredPeopleStep": lazy(() => import("./plugins/wizards/bao_cobra_enrollment/CobraCoveredPeopleStep").then(m => ({ default: m.CobraCoveredPeopleStep }))),
      "bao_cobra_enrollment:CobraReviewPostStep": lazy(() => import("./plugins/wizards/bao_cobra_enrollment/CobraReviewPostStep").then(m => ({ default: m.CobraReviewPostStep }))),
      "bao_cobra_enrollment:SignatureStep": lazy(() => import("../../../trust.benefits/client/src/components/wizards/framework/enrollment/SignatureStep").then(m => ({ default: m.SignatureStep }))),
      "bao_exemptions:ExemptionsConfigure": lazy(() => import("./plugins/wizards/bao_exemptions/ExemptionsConfigure").then(m => ({ default: m.ExemptionsConfigure }))),
      "bao_exemptions:ExemptionsResults": lazy(() => import("./plugins/wizards/bao_exemptions/ExemptionsResults").then(m => ({ default: m.ExemptionsResults }))),
      "bao_exemptions:ExemptionsReview": lazy(() => import("./plugins/wizards/bao_exemptions/ExemptionsReview").then(m => ({ default: m.ExemptionsReview }))),
      "bao_exemptions:FeedMap": lazy(() => import("./plugins/wizards/bao_exemptions/FeedMap").then(m => ({ default: m.FeedMap }))),
      "bao_exemptions:FeedUpload": lazy(() => import("./plugins/wizards/bao_exemptions/FeedUpload").then(m => ({ default: m.FeedUpload }))),
      "bao_exemptions:RunView": lazy(() => import("./plugins/wizards/bao_exemptions/RunView").then(m => ({ default: m.RunView }))),
      "bao_monthly_hours:BaoPreview": lazy(() => import("./plugins/wizards/bao_monthly_hours/BaoPreview").then(m => ({ default: m.BaoPreview }))),
      "bao_monthly_hours:FeedMap": lazy(() => import("./plugins/wizards/bao_monthly_hours/FeedMap").then(m => ({ default: m.FeedMap }))),
      "bao_monthly_hours:FeedResults": lazy(() => import("./plugins/wizards/bao_monthly_hours/FeedResults").then(m => ({ default: m.FeedResults }))),
      "bao_monthly_hours:FeedUpload": lazy(() => import("./plugins/wizards/bao_monthly_hours/FeedUpload").then(m => ({ default: m.FeedUpload }))),
      "bao_monthly_hours:GbhetValidate": lazy(() => import("./plugins/wizards/bao_monthly_hours/GbhetValidate").then(m => ({ default: m.GbhetValidate }))),
      "bao_monthly_hours:RunView": lazy(() => import("./plugins/wizards/bao_monthly_hours/RunView").then(m => ({ default: m.RunView }))),
      "bao_monthly_hours:VerifyNewWorkers": lazy(() => import("./plugins/wizards/bao_monthly_hours/VerifyNewWorkers").then(m => ({ default: m.VerifyNewWorkers }))),
      "bao_monthly_hours_correction:FeedUpload": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/FeedUpload").then(m => ({ default: m.FeedUpload }))),
      "bao_monthly_hours_correction:FeedMap": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/FeedMap").then(m => ({ default: m.FeedMap }))),
      "bao_monthly_hours_correction:GbhetValidate": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/GbhetValidate").then(m => ({ default: m.GbhetValidate }))),
      "bao_monthly_hours_correction:VerifyNewWorkers": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/VerifyNewWorkers").then(m => ({ default: m.VerifyNewWorkers }))),
      "bao_monthly_hours_correction:BaoPreview": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/BaoPreview").then(m => ({ default: m.BaoPreview }))),
      "bao_monthly_hours_correction:RunView": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/RunView").then(m => ({ default: m.RunView }))),
      "bao_monthly_hours_correction:FeedResults": lazy(() => import("./plugins/wizards/bao_monthly_hours_correction/FeedResults").then(m => ({ default: m.FeedResults }))),
      "report_bao_dc_net_grants:RunView": lazy(() => import("../../../../client/src/components/wizards/framework/RunProgressView").then(m => ({ default: m.RunProgressView }))),
      "report_bao_dc_net_grants:ResultsTable": lazy(() => import("../../../../client/src/components/wizards/framework/ResultsTable").then(m => ({ default: m.ResultsTable }))),
      "report_bao_dc_upload_review:RunView": lazy(() => import("../../../../client/src/components/wizards/framework/RunProgressView").then(m => ({ default: m.RunProgressView }))),
      "report_bao_dc_upload_review:ResultsTable": lazy(() => import("../../../../client/src/components/wizards/framework/ResultsTable").then(m => ({ default: m.ResultsTable }))),
    },
  },
};
