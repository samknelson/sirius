import { alterHooks } from "@shared/alter";
import "../shared/access-policies/worker/cobra";
import "../shared/access-policies/worker/dp";
import "../shared/access-policies/worker/dc";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { baoCareIncentivesHelp } from "./help/system/bao-care-incentives";
import { baoCobraHelp, baoCobraWorkerHelp } from "./help/system/bao-cobra";
import { baoConfigurationHelp } from "./help/system/bao-configuration";
import { baoExemptionsHelp } from "./help/system/bao-exemptions";
import { baoNotesHelp } from "./help/system/bao-notes";
import { baoPaymentAllocationHelp } from "./help/system/bao-payment-allocation";
import { baoOpenEnrollmentHelp, baoOpenEnrollmentWindowsHelp } from "./help/system/bao-open-enrollment";
import { workerBenefitsSummaryHelp } from "./help/system/worker-benefits-summary";
import { baoBenefitsWorkflowHelp } from "./help/system/bao-benefits-workflows";
import { baoReportHelp } from "./help/system/bao-reports";
import { baoEntityCasesHelp } from "./help/system/bao-entity-cases";
import { baoMaskModeHelp } from "./help/system/bao-mask-mode";
import { baoMonthlyHoursHelp } from "./help/system/bao-monthly-hours";
import { baoHistoricalEmployerUploadsHelp } from "./help/system/bao-historical-employer-uploads";
import { baoStaleEmploymentHelp } from "./help/system/bao-stale-employment";
import { baoS1DeferredPaymentsHelp } from "./help/system/s1-deferred-payments";
import { registerIdentityReviewUploadBridge } from "../../worker.identity/server/services/worker-identity-review";
import { previewUploadHoursMove, runUploadHoursMove } from "./storage/move-upload-hours";
import { baoMonthlyHours } from "./plugins/wizards/engine/types/bao_monthly_hours";
import {
  REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON,
  leavesSsnQuestion,
  readDecisions,
  readScan,
  ssnQuestionReviewReason,
} from "./plugins/wizards/engine/types/bao-verify-workers";
import { tabEntityPolicyHook } from "@shared/tab-visibility";
import { registerNotes } from "./notes";
import { registerEnrollment } from "./enrollment";
import { registerPayments } from "./payments";
import { registerExemptionSources } from "./exemption-source";
import { registerBaoDcEntityFileContext } from "./modules/sitespecific/bao/dc-files-context";
import { registerBaoCaseEntityFileContext } from "./modules/sitespecific/bao/case-files-context";
import { initBaoCobraAutoCase } from "./services/bao-cobra-auto-case";
import { initBaoCobraLifecycle } from "./services/bao-cobra-lifecycle";
import { initBaoDpAutoRescan } from "./services/bao-dp-auto-rescan";
import { initDcGrantReconciliation } from "./services/sitespecific/bao/dc-grant";
import { registerCobraElectionChargeListener } from "./services/cobra-election-charge";
import { registerCobraBenefitsRescan } from "./services/cobra-benefits-rescan";
import { registerAppealMailStatus } from "./services/appeal-mail-status";
import { registerBenefitsRescanSources } from "./services/benefit-rescan-sources";
import { registerIndustryBenefitsRescan } from "./services/industry-benefits-rescan";
import { registerCoverageSourceClassification } from "./coverage-source-classification";
import { withBaoEdiCoverageGuidance } from "./help/system/bao-edi-coverage";

export function register(): void {
  registerIdentityReviewUploadBridge({
    previewUploadHoursMove,
    runUploadHoursMove,
    normalizeUploadedDate: (raw) => baoMonthlyHours.normalizeUploadedDate(raw),
    reportedSsnBelongsToOtherReason: REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON,
    readScan,
    readDecisions,
    leavesSsnQuestion,
    ssnQuestionReviewReason,
  });
  registerCoverageSourceClassification();
  registerNotes();
  registerEnrollment();
  registerPayments();
  registerExemptionSources();
  registerBenefitsRescanSources();
  registerBaoDcEntityFileContext();
  registerBaoCaseEntityFileContext();
  alterHooks.register(tabEntityPolicyHook, {
    id: "sitespecific.bao.tabs.entity-policy", component: "sitespecific.bao",
    priority: 0, metadata: {},
    description: "Keep COBRA case tab batches staff-only while BAO is enabled",
    alter: (policy, { entityType }) => entityType === "bao_cobra_case" ? "staff" : policy,
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "sitespecific.bao.system-help", component: "sitespecific.bao",
    // Enrich entries after their owning components have supplied them.
    priority: 20, metadata: {},
    description: "Offer BAO built-in guidance while the component is enabled",
    alter: entries => withBaoEdiCoverageGuidance([
      ...entries, baoCareIncentivesHelp, baoCobraHelp, baoCobraWorkerHelp, ...baoConfigurationHelp,
      baoExemptionsHelp, baoNotesHelp, baoPaymentAllocationHelp, baoOpenEnrollmentHelp,
      baoOpenEnrollmentWindowsHelp, workerBenefitsSummaryHelp, ...baoBenefitsWorkflowHelp,
      ...baoReportHelp, baoEntityCasesHelp, baoMaskModeHelp,
      baoMonthlyHoursHelp, baoHistoricalEmployerUploadsHelp, baoStaleEmploymentHelp, baoS1DeferredPaymentsHelp,
    ]),
  });
}
export { registerRoutes } from "./routes";
export { registerEarlyRoutes } from "./early-routes";

export async function start(): Promise<void> {
  // Apply the Facilities/Elections/Benefit Scan contract to saved BAO-enabled
  // settings too. Other, pre-existing prerequisites keep their lifecycle behavior;
  // this task does not introduce new startup refusals for unrelated providers.
  const { isComponentEnabledSync } = await import("../../../server/services/component/cache");
  if (isComponentEnabledSync("sitespecific.bao")) {
    const { checkComponentDependencies, formatMissingDependencies } =
      await import("../../../server/services/component/lifecycle");
    const { component } = await import("../shared/component");
    const missing = (await checkComponentDependencies(component))
      .filter(dependency => dependency.componentId === "facility" ||
        dependency.componentId === "trust.elections" || dependency.componentId === "trust.benefits.scan");
    if (missing.length) throw new Error(formatMissingDependencies(component.name, missing));
  }
  initBaoCobraAutoCase();
  initBaoCobraLifecycle();
  initBaoDpAutoRescan();
  initDcGrantReconciliation();
  registerCobraElectionChargeListener();
  registerCobraBenefitsRescan();
  registerIndustryBenefitsRescan();
  registerAppealMailStatus();
}
