import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { baoCareIncentivesHelp } from "./help/system/bao-care-incentives";
import { baoCobraHelp } from "./help/system/bao-cobra";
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
    priority: 10, metadata: {},
    description: "Offer BAO built-in guidance while the component is enabled",
    alter: entries => withBaoEdiCoverageGuidance([
      ...entries, baoCareIncentivesHelp, baoCobraHelp, ...baoConfigurationHelp,
      baoExemptionsHelp, baoNotesHelp, baoPaymentAllocationHelp, baoOpenEnrollmentHelp,
      baoOpenEnrollmentWindowsHelp, workerBenefitsSummaryHelp, ...baoBenefitsWorkflowHelp,
      ...baoReportHelp, baoEntityCasesHelp, baoMaskModeHelp,
      baoMonthlyHoursHelp, baoHistoricalEmployerUploadsHelp,
    ]),
  });
}
export { registerRoutes } from "./routes";
export { registerEarlyRoutes } from "./early-routes";

export async function start(): Promise<void> {
  initBaoCobraAutoCase();
  initBaoCobraLifecycle();
  initBaoDpAutoRescan();
  initDcGrantReconciliation();
  registerCobraElectionChargeListener();
  registerCobraBenefitsRescan();
  registerIndustryBenefitsRescan();
  registerAppealMailStatus();
}
