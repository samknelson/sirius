import { Switch, Route, Redirect, useLocation, useParams } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { TerminologyProvider } from "@/contexts/TerminologyContext";
import { PageTitleProvider } from "@/contexts/PageTitleContext";
import { WebSocketProvider } from "@/contexts/WebSocketContext";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import Header from "@/components/layout/Header";
import { HelpDisplay } from "@/components/HelpDisplay";
import Footer from "@/components/layout/Footer";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiRequest } from "@/lib/queryClient";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { ServerInjections } from "@/components/ServerInjections";

// Essential pages loaded eagerly for fast initial render
import LoginPage from "@/pages/login";
import AuthErrorPage from "@/pages/auth-error";
import UnauthorizedPage from "@/pages/unauthorized";
import NotFound from "@/pages/not-found";
import VerifyWorkerPage from "@/pages/verify-worker";
import RegisterPage from "@/pages/register";

// Lazy-loaded pages
const Bootstrap = lazy(() => import("@/pages/bootstrap"));
const RecordGoPage = lazy(() => import("@/pages/record-go"));
function RecordGoResolverRoute() {
  const navigationStarted = useRef(false);

  useEffect(() => {
    if (navigationStarted.current) return;
    navigationStarted.current = true;
    window.location.assign(window.location.href);
  }, []);

  return <PageLoader />;
}

const SmsOptinPage = lazy(() => import("@/pages/sms-optin"));
const EdlsSchedulePage = lazy(() => import("@/pages/edls-schedule"));
const T631ArrivalPage = lazy(() => import("@/pages/sitespecific/t631-arrive"));
const Dashboard = lazy(() => import("@/pages/dashboard"));
const Bookmarks = lazy(() => import("@/pages/bookmarks"));
const AccountPassword = lazy(() => import("@/pages/account-password"));
const AlertsPage = lazy(() => import("@/pages/alerts").then(m => ({ default: m.default })));
const AlertsRedirect = lazy(() => import("@/pages/alerts").then(m => ({ default: m.AlertsRedirect })));
const Reports = lazy(() => import("@/pages/reports"));
const ReportType = lazy(() => import("@/pages/report-type"));
const ContactExport = lazy(() => import("@/pages/contact-export"));
const Workers = lazy(() => import("@/pages/workers"));
const WorkerCommsCompliance = lazy(() => import("@/pages/worker-comms-compliance"));
const WorkersAdd = lazy(() => import("@/pages/workers-add"));
const WorkerView = lazy(() => import("@/pages/worker-view"));
const WorkerName = lazy(() => import("@/pages/worker-name"));
const WorkerEmail = lazy(() => import("@/pages/worker-email"));
const WorkerIDs = lazy(() => import("@/pages/worker-ids"));
const WorkerBirthDate = lazy(() => import("@/pages/worker-birth-date"));
const WorkerGender = lazy(() => import("@/pages/worker-gender"));
const WorkerWorkStatus = lazy(() => import("@/pages/worker-work-status"));
const WorkerMemberStatus = lazy(() => import("@/pages/worker-member-status"));
const WorkerUserPage = lazy(() => import("@/pages/worker-user"));
const WorkerDashboardPage = lazy(() => import("@/pages/worker-dashboard"));
const WorkerBargainingUnit = lazy(() => import("@/pages/worker-bargaining-unit"));
const WorkerSteward = lazy(() => import("@/pages/worker-steward"));
const WorkerDispatchStatus = lazy(() => import("@/pages/workers/dispatch-status"));
const WorkerDispatchDoNotCall = lazy(() => import("@/pages/workers/dispatch-do-not-call"));
const WorkerDispatchDepartments = lazy(() => import("@/pages/workers/dispatch-departments"));
const WorkerDispatchHoldForEmployer = lazy(() => import("@/pages/workers/dispatch-hold-for-employer"));
const WorkerDispatchT631Interviews = lazy(() => import("@/pages/workers/dispatch-t631-interviews"));
const DispatchJobT631InterviewsPage = lazy(() => import("@/pages/dispatch/job-t631-interviews"));
const DispatchJobT631InterviewOffersPage = lazy(() => import("@/pages/dispatch/job-t631-interview-offers"));
const DispatchJobEmployerContactsPage = lazy(() => import("@/pages/dispatch/job-employer-contacts"));
const WorkerDispatchEba = lazy(() => import("@/pages/workers/dispatch-eba"));
const WorkerDispatchAsi = lazy(() => import("@/pages/workers/dispatch-asi"));
const WorkerBans = lazy(() => import("@/pages/workers/bans"));
const WorkerNotes = lazy(() => import("@/pages/workers/notes"));
const WorkerFiles = lazy(() => import("@/pages/workers/files"));
const EmployerNotes = lazy(() => import("@/pages/employers/notes"));
const EmployerFiles = lazy(() => import("@/pages/employers/files"));
const TrustProviderNotesPage = lazy(() => import("@/pages/trust-provider-notes"));
const WorkerCases = lazy(() => import("@/pages/workers/cases"));
const EmployerCases = lazy(() => import("@/pages/employers/cases"));
const TrustProviderCases = lazy(() => import("@/pages/trust-provider-cases"));
const TrustProviderFilesPage = lazy(() => import("@/pages/trust-provider-files"));
const WorkerEdls = lazy(() => import("@/pages/worker-edls"));
const WorkerEdlsAssignments = lazy(() => import("@/pages/worker-edls-assignments"));
const WorkerSecondShift = lazy(() => import("@/pages/worker-sitespecific-freeman-2shift"));
const WorkerBaoBeneficiaries = lazy(() => import("@/pages/worker-sitespecific-bao-beneficiaries"));
const WorkerBaoCobra = lazy(() => import("@/pages/worker-sitespecific-bao-cobra"));
const WorkerBaoDp = lazy(() => import("@/pages/worker-sitespecific-bao-dp"));
const WorkerSkills = lazy(() => import("@/pages/worker-skills"));
const WorkerBadges = lazy(() => import("@/pages/workers/badges"));
const WorkerRelations = lazy(() => import("@/pages/workers/relations"));
const WorkerElectionsCurrent = lazy(() => import("@/pages/workers/elections-current"));
const WorkerElectionsList = lazy(() => import("@/pages/workers/elections-list"));
const TrustElectionDetail = lazy(() => import("@/pages/trust/election-detail"));
const TrustElectionEdit = lazy(() => import("@/pages/trust/election-edit"));
const EnrollmentQueue = lazy(() => import("@/pages/trust/enrollment-queue"));
const WorkerTos = lazy(() => import("@/pages/worker-tos"));
const WorkerCertifications = lazy(() => import("@/pages/worker-certifications"));
const WorkerCertificationView = lazy(() => import("@/pages/worker-certification-view"));
const WorkerRatings = lazy(() => import("@/pages/worker-ratings"));
const WorkerAat = lazy(() => import("@/pages/worker-aat"));
const WorkerLedgerAccounts = lazy(() => import("@/pages/worker-ledger-accounts"));
const WorkerLedgerPayment = lazy(() => import("@/pages/worker-ledger-payment"));
const WorkerPaymentMethods = lazy(() => import("@/pages/worker-payment-methods"));
const SharedCheckoutPage = lazy(() => import("@/pages/shared-checkout"));
const SharedPaymentReceipt = lazy(() => import("@/pages/shared-payment-receipt"));
const WorkerSitespecificBaoEchp = lazy(() => import("@/pages/worker-sitespecific-bao-echp"));
const Stewards = lazy(() => import("@/pages/stewards"));
const WorkerBenefitsCurrent = lazy(() => import("@/pages/worker-benefits-current"));
const WorkerBenefitsSummary = lazy(() => import("@/pages/worker-benefits-summary"));
const WorkerBenefitsHistory = lazy(() => import("@/pages/worker-benefits-history"));
const WorkerBenefitsEligibility = lazy(() => import("@/pages/worker-benefits-eligibility"));
const WorkerBenefitsExemptions = lazy(() => import("@/pages/worker-benefits-exemptions"));
const BaoExemptions = lazy(() => import("@/pages/workers-bao-exemptions"));
const BaoCareIncentives = lazy(() => import("@/pages/workers-bao-care-incentives"));
const WorkerBenefitsScan = lazy(() => import("@/pages/worker-benefits-scan"));
const WorkerCurrentEmployment = lazy(() => import("@/pages/worker-current-employment"));
const WorkerEmploymentHistory = lazy(() => import("@/pages/worker-employment-history"));
const WorkerHoursMonthly = lazy(() => import("@/pages/worker-hours-monthly"));
const WorkerHoursDaily = lazy(() => import("@/pages/worker-hours-daily"));
const WorkerDispatches = lazy(() => import("@/pages/worker-dispatches"));
const WorkerHoursView = lazy(() => import("@/pages/worker-hours-view"));
const WorkerHoursEdit = lazy(() => import("@/pages/worker-hours-edit"));
const WorkerHoursDelete = lazy(() => import("@/pages/worker-hours-delete"));
const WorkerLogs = lazy(() => import("@/pages/worker-logs"));
const WorkerAddresses = lazy(() => import("@/pages/worker-addresses"));
const WorkerPhoneNumbers = lazy(() => import("@/pages/worker-phone-numbers"));
const WorkerCommHistory = lazy(() => import("@/pages/worker-comm-history"));
const WorkerSendSms = lazy(() => import("@/pages/worker-send-sms"));
const WorkerSendEmail = lazy(() => import("@/pages/worker-send-email"));
const WorkerSendPostal = lazy(() => import("@/pages/worker-send-postal"));
const WorkerSendInApp = lazy(() => import("@/pages/worker-send-inapp"));
const CommDetail = lazy(() => import("@/pages/comm-detail"));
const CommEdit = lazy(() => import("@/pages/comm-edit"));
const Grievances = lazy(() => import("@/pages/grievances"));
const WorkerGrievances = lazy(() => import("@/pages/worker-grievances"));
const EmployerGrievances = lazy(() => import("@/pages/employer-grievances"));
const GrievancesAdd = lazy(() => import("@/pages/grievances-add"));
const GrievanceView = lazy(() => import("@/pages/grievance-view"));
const GrievanceEdit = lazy(() => import("@/pages/grievance-edit"));
const GrievanceStatusHistory = lazy(() => import("@/pages/grievance-status-history"));
const GrievanceLogs = lazy(() => import("@/pages/grievance-logs"));
const GrievanceNotes = lazy(() => import("@/pages/grievance-notes"));
const GrievanceTimeline = lazy(() => import("@/pages/grievance-timeline"));
const GrievanceSettlements = lazy(() => import("@/pages/grievance-settlements"));
const GrievanceFiles = lazy(() => import("@/pages/grievance-files"));
const CatalogsConfigPage = lazy(() => import("@/pages/config/catalogs"));
const CatalogDetailConfigPage = lazy(() => import("@/pages/config/catalog-detail"));
const EntityFilesConfigPage = lazy(() => import("@/pages/config/entity-files"));
const EntityNotesConfigPage = lazy(() => import("@/pages/config/entity-notes"));
const GrievanceTimelineTemplatesPage = lazy(() => import("@/pages/config/grievance-timeline-templates"));
const GrievanceTimelineTemplateView = lazy(() => import("@/pages/grievance-timeline-template-view"));
const GrievanceTimelineTemplateEdit = lazy(() => import("@/pages/grievance-timeline-template-edit"));
const GrievanceTimelineTemplateItems = lazy(() => import("@/pages/grievance-timeline-template-items"));
const GrievanceTimelineTemplateLogs = lazy(() => import("@/pages/grievance-timeline-template-logs"));
const WorkerDelete = lazy(() => import("@/pages/worker-delete"));
const WorkerMerge = lazy(() => import("@/pages/worker-merge"));
const WorkerPossibleDuplicates = lazy(() => import("@/pages/worker-possible-duplicates"));
const WorkerIdentityReview = lazy(() => import("@/pages/worker-identity-review"));
const WorkerIdentityReviewItem = lazy(() => import("@/pages/worker-identity-review-item"));
const WorkerSsnChanges = lazy(() => import("@/pages/worker-ssn-changes"));
const Companies = lazy(() => import("@/pages/companies"));
const CompanyView = lazy(() => import("@/pages/company-view"));
const CompanyEdit = lazy(() => import("@/pages/company-edit"));
const CompanyLogs = lazy(() => import("@/pages/company-logs"));
const CompanyAdd = lazy(() => import("@/pages/company-add"));
const Employers = lazy(() => import("@/pages/employers"));
const EmployersAdd = lazy(() => import("@/pages/employers-add"));
const EmployersOnboarding = lazy(() => import("@/pages/employers-onboarding"));
const EmployersOrganizing = lazy(() => import("@/pages/employers-organizing"));
const EmployerMissingCardchecks = lazy(() => import("@/pages/employer-missing-cardchecks"));
const EmployerView = lazy(() => import("@/pages/employer-view"));
const EmployerEdit = lazy(() => import("@/pages/employer-edit"));
const EmployerWorkers = lazy(() => import("@/pages/employer-workers"));
const EmployerContacts = lazy(() => import("@/pages/employer-contacts"));
const EmployerWizards = lazy(() => import("@/pages/employer-wizards"));
const EmployersMonthlyUploads = lazy(() => import("@/pages/employers-monthly-uploads"));
const EmployerComplianceDashboard = lazy(() => import("@/pages/employer-compliance-dashboard"));
const AllEmployerContacts = lazy(() => import("@/pages/all-employer-contacts"));
const EmployerContactView = lazy(() => import("@/pages/employer-contact-view"));
const EmployerContactEdit = lazy(() => import("@/pages/employer-contact-edit"));
const EmployerContactName = lazy(() => import("@/pages/employer-contact-name"));
const EmployerContactEmail = lazy(() => import("@/pages/employer-contact-email"));
const EmployerContactPhoneNumbers = lazy(() => import("@/pages/employer-contact-phone-numbers"));
const EmployerContactAddresses = lazy(() => import("@/pages/employer-contact-addresses"));
const EmployerContactEmployers = lazy(() => import("@/pages/employer-contact-employers"));
const EmployerContactUser = lazy(() => import("@/pages/employer-contact-user"));
const EmployerContactCommHistory = lazy(() => import("@/pages/employer-contact-comm-history"));
const EmployerContactSendSms = lazy(() => import("@/pages/employer-contact-send-sms"));
const EmployerContactSendEmail = lazy(() => import("@/pages/employer-contact-send-email"));
const EmployerContactSendPostal = lazy(() => import("@/pages/employer-contact-send-postal"));
const EmployerContactSendInApp = lazy(() => import("@/pages/employer-contact-send-inapp"));
const EmployerLogs = lazy(() => import("@/pages/employer-logs"));
const EmployerPolicyHistory = lazy(() => import("@/pages/employer-policy-history"));
const EmployerStewards = lazy(() => import("@/pages/employer-stewards"));
const EmployerDispatchPage = lazy(() => import("@/pages/employers/dispatch"));
const WizardView = lazy(() => import("@/pages/wizard-view"));
const CustomerPage = lazy(() => import("@/pages/employers/customer"));
const PaymentMethodsPage = lazy(() => import("@/pages/employers/payment-methods"));
const EmployerSchoolAttributesPage = lazy(() => import("@/pages/employers/school-attributes"));
const EmployerBaoImmediateEligibilityPage = lazy(() => import("@/pages/employers/sitespecific-bao-immediate-eligibility"));
const EmployerLedgerAccountsWrapper = lazy(() => import("@/pages/employer-ledger-accounts-wrapper"));
const EAView = lazy(() => import("@/pages/ea-view"));
const EAInvoices = lazy(() => import("@/pages/ea-invoices"));
const EAInvoiceView = lazy(() => import("@/pages/ea-invoice-view"));
const EAPayments = lazy(() => import("@/pages/ea-payments"));
const EATransactions = lazy(() => import("@/pages/ea-transactions"));
const PaymentView = lazy(() => import("@/pages/payment-view"));
const PaymentEdit = lazy(() => import("@/pages/payment-edit"));
const PaymentLogs = lazy(() => import("@/pages/payment-logs"));
const PaymentCreate = lazy(() => import("@/pages/payment-create"));
const EAPaymentCreate = lazy(() => import("@/pages/ea-payment-create"));
const EASummary = lazy(() => import("@/pages/ea-summary"));
const TrustBenefits = lazy(() => import("@/pages/trust-benefits"));
const TrustBenefitsAdd = lazy(() => import("@/pages/trust-benefits-add"));
const TrustBenefitView = lazy(() => import("@/pages/trust-benefit-view"));
const TrustBenefitEdit = lazy(() => import("@/pages/trust-benefit-edit"));
const ContractsListPage = lazy(() => import("@/pages/contracts/list"));
const ContractViewPage = lazy(() => import("@/pages/contracts/view"));
const ContractEditPage = lazy(() => import("@/pages/contracts/edit"));
const ContractArticlesOverviewPage = lazy(() => import("@/pages/contracts/articles-overview"));
const ContractArticlesOutlinePage = lazy(() => import("@/pages/contracts/articles-outline"));
const ContractArticlesEditPage = lazy(() => import("@/pages/contracts/articles-edit"));
const ContractOutlinePage = lazy(() => import("@/pages/contracts/outline"));
const ContractFullTextPage = lazy(() => import("@/pages/contracts/full-text"));
const ContractSectionManagePage = lazy(() => import("@/pages/contracts/section-manage"));
const ContractLogsPage = lazy(() => import("@/pages/contracts/logs"));
const TrustProvidersPage = lazy(() => import("@/pages/trust-providers"));
const TrustProviderEdiDashboardPage = lazy(() => import("@/pages/trust/provider-edi-dashboard"));
const TrustProviderViewPage = lazy(() => import("@/pages/trust-provider-view"));
const TrustProviderEditPage = lazy(() => import("@/pages/trust-provider-edit"));
const TrustProviderContactsPage = lazy(() => import("@/pages/trust-provider-contacts"));
const TrustProviderContactView = lazy(() => import("@/pages/trust-provider-contact-view"));
const TrustProviderContactEdit = lazy(() => import("@/pages/trust-provider-contact-edit"));
const TrustProviderContactName = lazy(() => import("@/pages/trust-provider-contact-name"));
const TrustProviderContactEmail = lazy(() => import("@/pages/trust-provider-contact-email"));
const TrustProviderContactPhoneNumbers = lazy(() => import("@/pages/trust-provider-contact-phone-numbers"));
const TrustProviderContactAddresses = lazy(() => import("@/pages/trust-provider-contact-addresses"));
const TrustProviderContactProviders = lazy(() => import("@/pages/trust-provider-contact-providers"));
const TrustProviderContactUser = lazy(() => import("@/pages/trust-provider-contact-user"));
const TrustProviderContactCommHistory = lazy(() => import("@/pages/trust-provider-contact-comm-history"));
const TrustProviderContactSendSms = lazy(() => import("@/pages/trust-provider-contact-send-sms"));
const TrustProviderContactSendEmail = lazy(() => import("@/pages/trust-provider-contact-send-email"));
const TrustProviderContactSendPostal = lazy(() => import("@/pages/trust-provider-contact-send-postal"));
const TrustProviderContactSendInApp = lazy(() => import("@/pages/trust-provider-contact-send-inapp"));
const TrustProviderLogsPage = lazy(() => import("@/pages/trust-provider-logs"));
const TrustProviderPremiumFilesPage = lazy(() => import("@/pages/trust-provider-premium-files"));
const BargainingUnitsPage = lazy(() => import("@/pages/bargaining-units"));
const BargainingUnitViewPage = lazy(() => import("@/pages/bargaining-unit-view"));
const BargainingUnitEditPage = lazy(() => import("@/pages/bargaining-unit-edit"));
const BargainingUnitDeletePage = lazy(() => import("@/pages/bargaining-unit-delete"));
const AdminUsersPage = lazy(() => import("@/pages/admin/users"));
const UserAccountPage = lazy(() => import("@/pages/admin/user-account"));
const UserLogs = lazy(() => import("@/pages/admin/user-logs"));
const UserSessionHistory = lazy(() => import("@/pages/admin/user-session-history"));

const UserDashboardPage = lazy(() => import("@/pages/admin/user-dashboard"));
const UserEmail = lazy(() => import("@/pages/admin/user-email"));
const UserPhoneNumbers = lazy(() => import("@/pages/admin/user-phone-numbers"));
const UserAddresses = lazy(() => import("@/pages/admin/user-addresses"));
const UserCommHistory = lazy(() => import("@/pages/admin/user-comm-history"));
const UserSendSms = lazy(() => import("@/pages/admin/user-send-sms"));
const UserSendEmail = lazy(() => import("@/pages/admin/user-send-email"));
const UserSendPostal = lazy(() => import("@/pages/admin/user-send-postal"));
const UserSendInApp = lazy(() => import("@/pages/admin/user-send-inapp"));
const AdminPermissionsPage = lazy(() => import("@/pages/admin/permissions"));
const LetterTemplatesPage = lazy(() => import("@/pages/admin/letter-templates"));
const LetterTemplateDetailPage = lazy(() => import("@/pages/admin/letter-template-detail"));
const WmbScanQueue = lazy(() => import("@/pages/admin/wmb-scan-queue"));
const WmbScanDetail = lazy(() => import("@/pages/admin/wmb-scan-detail"));
const CronJobs = lazy(() => import("@/pages/cron-jobs"));
const EventBusDebug = lazy(() => import("@/pages/admin/debug/event-bus"));
const CronJobView = lazy(() => import("@/pages/cron-job-view"));
const CronJobRun = lazy(() => import("@/pages/cron-job-run"));
const CronJobHistory = lazy(() => import("@/pages/cron-job-history"));
import AdminLayout from "@/components/layouts/AdminLayout";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";
import { isConfigurationRoute } from "@/config/navigation-registry";
import UserRolesLayout from "@/components/layouts/UserRolesLayout";
const UsersListPage = lazy(() => import("@/pages/config/users/list"));
const RolesPage = lazy(() => import("@/pages/config/users/roles"));
const PermissionsPage = lazy(() => import("@/pages/config/users/permissions"));
const PoliciesPage = lazy(() => import("@/pages/config/users/policies"));
// Fork compatibility URLs below reuse upstream role views instead of restoring
// three removed, duplicate role editors.
const OpenEnrollmentWindowsPage = lazy(() => import("@/pages/config/trust/open-enrollment-windows"));
const WorkerListSettingsPage = lazy(() => import("@/pages/config/worker-list-settings"));
const SessionsPage = lazy(() => import("@/pages/sessions"));
const FloodEventsPage = lazy(() => import("@/pages/flood-events"));
const FloodEventsConfigPage = lazy(() => import("@/pages/flood-events-config"));
const PostalAddressesConfigPage = lazy(() => import("@/pages/config/addresses"));
const DynamicOptionsPage = lazy(() => import("@/pages/config/options"));

const OptionsExportPage = lazy(() => import("@/pages/config/options-export"));
const OptionsIndexPage = lazy(() => import("@/pages/config/options-index"));
const StewardSettingsPage = lazy(() => import("@/pages/config/steward-settings"));
const DuplicateWorkerUploadsSettingsPage = lazy(() => import("@/pages/config/duplicate-worker-uploads"));
const EventTypesPage = lazy(() => import("@/pages/config/event-types"));
const DispatchJobTypesPage = lazy(() => import("@/pages/config/dispatch-job-types"));
const DispatchJobTypeViewPage = lazy(() => import("@/pages/config/dispatch-job-type-view"));
const DispatchJobTypeEditPage = lazy(() => import("@/pages/config/dispatch-job-type-edit"));
const DispatchJobTypeDeletePage = lazy(() => import("@/pages/config/dispatch-job-type-delete"));
const DispatchJobTypeNotificationsPage = lazy(() => import("@/pages/config/dispatch-job-type-notifications"));
const DispatchJobTypeEligibilityPluginsPage = lazy(() => import("@/pages/config/dispatch-job-type-eligibility-plugins"));
const DispatchDncConfigPage = lazy(() => import("@/pages/config/dispatch-dnc"));
const DispatchJobTypeRunSettingsPage = lazy(() => import("@/pages/config/dispatch-job-type-run-settings"));
const DispatchEbaSettingsPage = lazy(() => import("@/pages/config/dispatch-eba-settings"));
const DispatchSeniorityResetConfigPage = lazy(() => import("@/pages/config/dispatch-seniority-reset"));
const DispatchBackfillPage = lazy(() => import("@/pages/config/dispatch-backfill"));
const HtaHomeEmploymentStatusesPage = lazy(() => import("@/pages/config/hta-home-employment-statuses"));
const EdlsSettingsPage = lazy(() => import("@/pages/config/edls/settings"));
const EdlsTasksPage = lazy(() => import("@/pages/config/edls/tasks"));
const T631FetchPage = lazy(() => import("@/pages/config/edls/t631-fetch"));
const FreemanEdlsMigratePage = lazy(() => import("@/pages/admin/sitespecific/freeman/edls-migrate"));
const T631MemberStatusSyncPage = lazy(() => import("@/pages/config/edls/t631-ms"));
const BaoMemberStatusThresholdsPage = lazy(() => import("@/pages/config/trust/sitespecific/bao/thresholds"));
const BaoEmployerRatesPage = lazy(() => import("@/pages/config/sitespecific/bao/employer-rates"));
const BaoRateSourcesPage = lazy(() => import("@/pages/config/sitespecific/bao/rate-sources"));
const BaoRateSourceRatesPage = lazy(() => import("@/pages/config/sitespecific/bao/rate-source-rates"));
const BaoDistanceCachePage = lazy(() => import("@/pages/config/sitespecific/bao/distance-cache"));
const BaoCobraRatesPage = lazy(() => import("@/pages/config/sitespecific/bao/cobra-rates"));
const BaoDpRatesPage = lazy(() => import("@/pages/config/sitespecific/bao/dp-rates"));
const BaoPremiumRatesPage = lazy(() => import("@/pages/config/sitespecific/bao/premium-rates"));
const BaoPremiumFilesPage = lazy(() => import("@/pages/config/sitespecific/bao/premium-files"));
const BaoCobraTriggersPage = lazy(() => import("@/pages/config/sitespecific/bao/cobra-triggers"));
const BaoCobraCases = lazy(() => import("@/pages/sitespecific/bao/cobra-cases"));
const BaoCobraCaseAdd = lazy(() => import("@/pages/sitespecific/bao/cobra-case-add"));
const BaoCobraCaseView = lazy(() => import("@/pages/sitespecific/bao/cobra-case-view"));
const BaoCobraCaseEdit = lazy(() => import("@/pages/sitespecific/bao/cobra-case-edit"));
const BaoCases = lazy(() => import("@/pages/sitespecific/bao/cases"));
const BaoDcCaseDetailPage = lazy(() => import("@/pages/sitespecific/bao/dc-case-detail"));
const BaoDcQueuePage = lazy(() => import("@/pages/sitespecific/bao/dc-queue"));
const BaoDcDraftQueuePage = lazy(() => import("@/pages/sitespecific/bao/dc-drafts"));
const BaoDcRecentlyDeniedPage = lazy(() => import("@/pages/sitespecific/bao/dc-recently-denied"));
const BaoDcFmlaEligiblePage = lazy(() => import("@/pages/sitespecific/bao/dc-fmla-eligible"));
const BaoDpWorkersPage = lazy(() => import("@/pages/sitespecific/bao/dp-workers"));
const WorkerBaoDc = lazy(() => import("@/pages/worker-sitespecific-bao-dc"));
const BaoCaseNew = lazy(() => import("@/pages/sitespecific/bao/case-new"));
const BaoCaseDetail = lazy(() => import("@/pages/sitespecific/bao/case-detail"));
const WsServicesPage = lazy(() => import("@/pages/config/ws/services"));
const WsStatsPage = lazy(() => import("@/pages/admin/ws-stats"));
const WsClientsPage = lazy(() => import("@/pages/config/ws/clients"));
const WsClientSettingsPage = lazy(() => import("@/pages/config/ws/client-settings"));
const WsClientCredentialsPage = lazy(() => import("@/pages/config/ws/client-credentials"));
const WsClientIpRulesPage = lazy(() => import("@/pages/config/ws/client-ip-rules"));
const WsClientTestPage = lazy(() => import("@/pages/config/ws/client-test"));
const WsClientLogsPage = lazy(() => import("@/pages/config/ws/client-logs"));
const WsClientSwaggerPage = lazy(() => import("@/pages/config/ws/client-swagger"));
const WsClientFreemanBearerAuthorizationPage = lazy(
  () => import("@/pages/config/ws/client-freeman-bearer-authorization"),
);
const SftpClientsPage = lazy(() => import("@/pages/config/sftp/clients"));
const HelpsConfigPage = lazy(() => import("@/pages/config/helps"));
const BusinessCalendarsPage = lazy(() => import("@/pages/config/business-calendars/index"));
const BusinessCalendarDetailPage = lazy(() => import("@/pages/config/business-calendars/detail"));
const BusinessCalendarClosedDaysPage = lazy(() => import("@/pages/config/business-calendars/closed-days"));
const BusinessCalendarVacationsPage = lazy(() => import("@/pages/config/business-calendars/vacations"));
const BusinessCalendarOpenDaysPage = lazy(() => import("@/pages/config/business-calendars/open-days"));
const BusinessCalendarTestPage = lazy(() => import("@/pages/config/business-calendars/test"));
const SftpClientDetailsPage = lazy(() => import("@/pages/config/sftp/client-details"));
const SftpClientConnectionPage = lazy(() => import("@/pages/config/sftp/client-connection"));
const SftpClientTestPage = lazy(() => import("@/pages/config/sftp/client-test"));
const SftpClientLogsPage = lazy(() => import("@/pages/config/sftp/client-logs"));
const SftpClientEditPage = lazy(() => import("@/pages/config/sftp/client-edit"));
const WorkerBanConfigPage = lazy(() => import("@/pages/config/workers-ban"));
const WorkersTosConfigPage = lazy(() => import("@/pages/config/config-workers-tos"));
const DispatchJobsPage = lazy(() => import("@/pages/dispatch/jobs"));
const DispatchJobDetailsPage = lazy(() => import("@/pages/dispatch/job-details"));
const DispatchJobEditPage = lazy(() => import("@/pages/dispatch/job-edit"));
const DispatchJobDispatchesListPage = lazy(() => import("@/pages/dispatch/job-dispatches"));
const DispatchJobDispatchesCbnPage = lazy(() => import("@/pages/dispatch/job-dispatches-cbn"));
const DispatchJobEligibleWorkersPage = lazy(() => import("@/pages/dispatch/job-eligible-workers"));
const DispatchJobEligibleWorkersCheckPage = lazy(() => import("@/pages/dispatch/job-eligible-check"));
const DispatchJobNewPage = lazy(() => import("@/pages/dispatch/job-new"));
const DispatchJobForePage = lazy(() => import("@/pages/dispatch/job-fore"));
const DispatchJobRunPage = lazy(() => import("@/pages/dispatch/job-run"));
const DispatchJobRunSettingsPage = lazy(() => import("@/pages/dispatch/job-run-settings"));
const DispatchJobRunBatchPage = lazy(() => import("@/pages/dispatch/job-run-batch"));
const DispatchJobGroupListPage = lazy(() => import("@/pages/dispatch/job-group-list"));
const DispatchJobGroupDetailsPage = lazy(() => import("@/pages/dispatch/job-group-details"));
const DispatchJobGroupEditPage = lazy(() => import("@/pages/dispatch/job-group-edit"));
const DispatchJobGroupLogsPage = lazy(() => import("@/pages/dispatch/job-group-logs"));
const DispatchJobGroupNewPage = lazy(() => import("@/pages/dispatch/job-group-new"));
const FacilityListPage = lazy(() => import("@/pages/facility/list"));
const FacilityNewPage = lazy(() => import("@/pages/facility/new"));
const FacilityDetailsPage = lazy(() => import("@/pages/facility/details"));
const FacilityEditPage = lazy(() => import("@/pages/facility/edit"));
const FacilityEmailPage = lazy(() => import("@/pages/facility/email"));
const FacilityAddressesPage = lazy(() => import("@/pages/facility/addresses"));
const FacilityPhoneNumbersPage = lazy(() => import("@/pages/facility/phone-numbers"));
const FacilityLogsPage = lazy(() => import("@/pages/facility/logs"));
const DispatchDetailsPage = lazy(() => import("@/pages/dispatch/dispatch-details"));
const DispatchEditPage = lazy(() => import("@/pages/dispatch/dispatch-edit"));
const DispatchManagePage = lazy(() => import("@/pages/dispatch/dispatch-manage"));
const MasqueradePage = lazy(() => import("@/pages/config/masquerade"));
const SystemModePage = lazy(() => import("@/pages/config/system-mode"));
const WorkerSiriusIdAuthorityPage = lazy(() => import("@/pages/config/worker-sirius-id-authority"));
const AuthSettingsPage = lazy(() => import("@/pages/config/auth-settings"));
const EnvPage = lazy(() => import("@/pages/config/env"));
const TimeZoneConfigPage = lazy(() => import("@/pages/config/timezone"));
const SystemStatusPage = lazy(() => import("@/pages/config/system-status"));
const DefaultPolicyPage = lazy(() => import("@/pages/config/default-policy"));
const LogsPage = lazy(() => import("@/pages/config/logs"));
const ComponentsConfigPage = lazy(() => import("@/pages/config/components"));
const LedgerSettingsPage = lazy(() => import("@/pages/config/ledger/settings"));
const LedgerPaymentTypesPage = lazy(() => import("@/pages/config/ledger-payment-types"));
// Hidden, nav-less generic plugin-config admin (Task #353 foundation). Not in
// any navigation registry; reachable only via this route for verification.
const GenericPluginConfigsPage = lazy(() => import("@/pages/admin/plugin-configs"));
const PluginConfigsIndexPage = lazy(() => import("@/pages/admin/plugin-configs-index"));
const FileBrowserPage = lazy(() => import("@/pages/admin/file-browser"));
const FileBrowserDetailPage = lazy(() => import("@/pages/admin/file-browser-detail"));
const DenormConfigsPage = lazy(() => import("@/pages/admin/denorm"));
const DenormRelationshipsPage = lazy(() => import("@/pages/admin/denorm").then(m => ({ default: m.DenormRelationshipsPage })));
const DenormConfigDetailPage = lazy(() => import("@/pages/admin/denorm-detail"));
const OneoffAdminPage = lazy(() => import("@/pages/admin/oneoff"));
const EbsInspectionPage = lazy(() => import("@/pages/admin/ebs"));
const WcStatusPage = lazy(() => import("@/pages/admin/wc-status"));
const WcOverviewPage = lazy(() => import("@/pages/admin/wc-overview"));
const WcInfoPage = lazy(() => import("@/pages/admin/wc-info"));
const WcCachePage = lazy(() => import("@/pages/admin/wc-cache"));
const WcStatsPage = lazy(() => import("@/pages/admin/wc-stats"));
const MetadataListPage = lazy(() => import("@/pages/admin/metadata-list"));
const MetadataBackfillPage = lazy(() => import("@/pages/admin/metadata-backfill"));
const RestartPage = lazy(() => import("@/pages/admin/restart"));
const ConfigurationLandingPage = lazy(() => import("@/pages/config/index"));
const EmailConfigPage = lazy(() => import("@/pages/config/email"));
const PostalConfigPage = lazy(() => import("@/pages/config/postal"));
const LedgerAccountsPage = lazy(() => import("@/pages/config/ledger/accounts"));
const S1DeferredPaymentsPage = lazy(() => import("@/pages/ledger/s1-deferred-payments"));
const LedgerAccountView = lazy(() => import("@/pages/config/ledger/account-view"));
const LedgerAccountEdit = lazy(() => import("@/pages/config/ledger/account-edit"));
const AccountPayments = lazy(() => import("@/pages/config/ledger/account-payments"));
const AccountTransactions = lazy(() => import("@/pages/config/ledger/account-transactions"));
const AccountSummary = lazy(() => import("@/pages/config/ledger/account-summary"));
const AccountParticipants = lazy(() => import("@/pages/account-participants"));
const AccountSettings = lazy(() => import("@/pages/config/ledger/account-settings"));
const AccountBatches = lazy(() => import("@/pages/config/ledger/account-batches"));
const PaymentBatchDetailsPage = lazy(() => import("@/pages/ledger/payment-batch-details"));
const PaymentBatchEditPage = lazy(() => import("@/pages/ledger/payment-batch-edit"));
const PaymentBatchPaymentsPage = lazy(() => import("@/pages/ledger/payment-batch-payments"));
const PaymentBatchLogsPage = lazy(() => import("@/pages/ledger/payment-batch-logs"));
const SiteInformation = lazy(() => import("@/pages/site-information"));
const TerminologyConfigPage = lazy(() => import("@/pages/config/terminology"));
const PolicyView = lazy(() => import("@/pages/policy-view"));
const PolicyEdit = lazy(() => import("@/pages/policy-edit"));
const PolicyBenefits = lazy(() => import("@/pages/policy-benefits"));
const PolicyEligibility = lazy(() => import("@/pages/policy-eligibility"));
const PoliciesConfigPage = lazy(() => import("@/pages/config/policies"));
const BargainingUnitsConfigPage = lazy(() => import("@/pages/config/bargaining-units"));
const CardcheckDefinitionsPage = lazy(() => import("@/pages/cardcheck-definitions"));
const CardcheckDefinitionViewPage = lazy(() => import("@/pages/cardcheck-definition-view"));
const CardcheckDefinitionEditPage = lazy(() => import("@/pages/cardcheck-definition-edit"));
const WorkerCardchecks = lazy(() => import("@/pages/worker-cardchecks"));
const CardcheckViewPage = lazy(() => import("@/pages/cardcheck-view"));
const CardcheckReportPage = lazy(() => import("@/pages/cardcheck-report"));
const EventsListPage = lazy(() => import("@/pages/events"));
const EventViewPage = lazy(() => import("@/pages/event-view"));
const EventEditPage = lazy(() => import("@/pages/event-edit"));
const EventScanCheckinPage = lazy(() => import("@/pages/event-scan-checkin"));
const WorkerQRCodePage = lazy(() => import("@/pages/worker-qr-code"));
const EventDeletePage = lazy(() => import("@/pages/event-delete"));
const EventRegisterPage = lazy(() => import("@/pages/event-register"));
const EventRosterPage = lazy(() => import("@/pages/event-roster"));
const EventSelfRegisterPage = lazy(() => import("@/pages/event-self-register"));
const BtuCsgListPage = lazy(() => import("@/pages/sitespecific/btu/csg-list"));
const BtuCsgViewPage = lazy(() => import("@/pages/sitespecific/btu/csg-view"));
const BtuCsgEditPage = lazy(() => import("@/pages/sitespecific/btu/csg-edit"));
const BtuCsgNewPage = lazy(() => import("@/pages/sitespecific/btu/csg-new"));
const BtuEmployerMapListPage = lazy(() => import("@/pages/sitespecific/btu/employer-map-list"));
const BtuTerritoriesListPage = lazy(() => import("@/pages/sitespecific/btu/territories-list"));
const BtuSchoolTypesListPage = lazy(() => import("@/pages/sitespecific/btu/school-types-list"));
const BtuRegionsListPage = lazy(() => import("@/pages/sitespecific/btu/regions-list"));
const BtuWorkerImportPage = lazy(() => import("@/pages/sitespecific/btu/worker-import"));
const BtuDuesAllocationPage = lazy(() => import("@/pages/sitespecific/btu/dues-allocation"));
const BtuCardcheckImportPage = lazy(() => import("@/pages/sitespecific/btu/cardcheck-import"));
const BtuCardcheckSigImportPage = lazy(() => import("@/pages/sitespecific/btu/cardcheck-sig-import"));
const BtuCardcheckScrapeImportPage = lazy(() => import("@/pages/sitespecific/btu/cardcheck-scrape-import"));
const BtuBuildingRepImportPage = lazy(() => import("@/pages/sitespecific/btu/building-rep-import"));
const WorkerPoliticalProfile = lazy(() => import("@/pages/worker-political-profile"));
const PoliticalProfilesReport = lazy(() => import("@/pages/political-profiles-report"));
const EdlsSheetsPage = lazy(() => import("@/pages/edls/sheets"));
const EdlsTosPage = lazy(() => import("@/pages/edls/tos"));
const EdlsWorkersPage = lazy(() => import("@/pages/edls/workers"));
const EdlsSheetDetailsPage = lazy(() => import("@/pages/edls/sheet-details"));
const EdlsSheetAssignmentsPage = lazy(() => import("@/pages/edls/sheet-assignments"));
const EdlsSheetNextAssignmentsPage = lazy(() => import("@/pages/edls/sheet-next-assignments"));
const EdlsSheetManagePage = lazy(() => import("@/pages/edls/sheet-manage"));
const EdlsSheetEditPage = lazy(() => import("@/pages/edls/sheet-edit"));
const EdlsSheetLogsPage = lazy(() => import("@/pages/edls/sheet-logs"));
const EdlsSheetSnapshotsPage = lazy(() => import("@/pages/edls/sheet-snapshots"));
const FreemanCrewleadsPage = lazy(() => import("@/pages/sitespecific/freeman/crewleads-list"));
const FreemanChangelogPage = lazy(() => import("@/pages/sitespecific/freeman/changelog"));
const BulkMessagesPage = lazy(() => import("@/pages/bulk-messages"));
const BulkMessageDetailsPage = lazy(() => import("@/pages/bulk-message-details"));
const BulkMessageEditPage = lazy(() => import("@/pages/bulk-message-edit"));
const BulkMessageMessagePage = lazy(() => import("@/pages/bulk-message-message"));
const BulkMessageLogsPage = lazy(() => import("@/pages/bulk-message-logs"));
const BulkMessageRecipientsListPage = lazy(() => import("@/pages/bulk-message-recipients-list"));
const BulkMessageRecipientsAddPage = lazy(() => import("@/pages/bulk-message-recipients-add"));
const BulkMessageDeliverPage = lazy(() => import("@/pages/bulk-message-deliver"));
const PensionPlanYearsPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-plan-years"));
const PensionEmployerPlansPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-employer-plans"));
const PensionAccrualTiersPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-accrual-tiers"));
const PensionBenefitSchedulesPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-benefit-schedules"));
const PensionActuarialFactorsPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-actuarial-factors"));
const PensionPayoutCalculatorPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-payout-calculator"));
const PensionShareValuesPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-share-values"));
const PensionAnnualSummariesPage = lazy(() => import("@/pages/sitespecific/gbhet/pension-annual-summaries"));
const WorkerVdbPensionPage = lazy(() => import("@/pages/worker-vdb-pension"));
const BulkMessageTestPage = lazy(() => import("@/pages/bulk-message-test"));

// Loading fallback component
function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[400px]">
      <div className="space-y-4 w-full max-w-md">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const content = isConfigurationRoute(location)
    ? <ConfigurationLayout>{children}</ConfigurationLayout>
    : children;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
      <Header />
      <HelpDisplay />
      <main id="site-content" className="flex-1">{content}</main>
      <Footer />
    </div>
  );
}

// The canonical worker payment URL includes the ledger entry ID. Keep the
// original query-string URL working for bookmarks and old notifications while
// allowing the payment page to continue consuming its established query input.
function WorkerLedgerPaymentEntryRedirect() {
  const { id, eaId } = useParams<{ id: string; eaId: string }>();
  return <Redirect to={`/workers/${id}/ledger/pay?eaId=${encodeURIComponent(eaId)}`} />;
}

/**
 * The public EDLS worker schedule is the one route both audiences share: an
 * anonymous visitor holding the link gets bare content (no header, menu or
 * footer), while a signed-in staff member sees the same page inside the normal
 * site chrome. The choice waits for the auth check to settle so the layout
 * never flips on load. Deliberately local to this route — every other public
 * route is unwrapped unconditionally.
 */
function EdlsScheduleRoute() {
  const { isAuthenticated, authReady } = useAuth();

  if (!authReady) {
    return <PageLoader />;
  }

  if (isAuthenticated) {
    return (
      <AuthenticatedLayout>
        <EdlsSchedulePage />
      </AuthenticatedLayout>
    );
  }

  return <EdlsSchedulePage />;
}

function T631ArrivalRoute() {
  const { isAuthenticated, authReady } = useAuth();

  if (!authReady) {
    return <PageLoader />;
  }

  if (isAuthenticated) {
    return (
      <AuthenticatedLayout>
        <T631ArrivalPage />
      </AuthenticatedLayout>
    );
  }

  return <T631ArrivalPage />;
}

function Router() {
  const { isAuthenticated, isLoading } = useAuth();
  const [location, setLocation] = useLocation();

  // Check if bootstrap is needed - only for unauthenticated users
  // If user is authenticated, bootstrap was already completed (can't have users without bootstrap)
  const { data: bootstrapData, isLoading: isBootstrapLoading } = useQuery<{
    needed: boolean;
  }>({
    queryKey: ["/api/bootstrap/needed"],
    retry: false,
    enabled: !isAuthenticated && !isLoading,
  });

  // Redirect to bootstrap page if needed (only for unauthenticated users)
  useEffect(() => {
    // Skip redirect logic for authenticated users - they don't need bootstrap
    if (isAuthenticated) return;
    
    if (!isBootstrapLoading && bootstrapData) {
      if (bootstrapData.needed && location !== "/bootstrap") {
        setLocation("/bootstrap");
      } else if (!bootstrapData.needed && location === "/bootstrap") {
        setLocation("/login");
      }
    }
  }, [bootstrapData, isBootstrapLoading, location, setLocation, isAuthenticated]);

  // Show loading while checking auth or bootstrap status (for unauthenticated users only)
  const showLoading = isLoading || (!isAuthenticated && isBootstrapLoading);
  if (showLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 dark:border-gray-100 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-400">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/admin-pay/receipt/:sessionId">
          <ProtectedRoute permission="admin">
            <AuthenticatedLayout>
              <SharedPaymentReceipt />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/admin-pay/worker/:entityId/:eaId">
          <ProtectedRoute permission="admin">
            <AuthenticatedLayout>
              <SharedCheckoutPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/admin-test-pay/receipt/:sessionId">
          <ProtectedRoute permission="admin">
            <AuthenticatedLayout>
              <SharedPaymentReceipt />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/admin-test-pay/worker/:entityId/:eaId">
          {params => <Redirect to={`/admin-pay/worker/${encodeURIComponent(params.entityId)}/${encodeURIComponent(params.eaId)}`} />}
        </Route>
        <Route path="/admin-test-pay/:entityType/:entityId/:eaId">
          <ProtectedRoute permission="admin">
            <AuthenticatedLayout>
              <SharedCheckoutPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>
        {/* Keep receipt ahead of the generic EA parameter route. */}
        <Route path="/pay/receipt/:sessionId">
          <ProtectedRoute component="ledger">
            <AuthenticatedLayout>
              <SharedPaymentReceipt />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/pay/:eaId">
          <ProtectedRoute component="ledger">
            <AuthenticatedLayout>
              <SharedCheckoutPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        </Route>

        {/* Public routes */}
        <Route path="/bootstrap" component={Bootstrap} />
        <Route path="/login" component={LoginPage} />
        <Route path="/verify-worker" component={VerifyWorkerPage} />
        <Route path="/register" component={RegisterPage} />
        <Route path="/unauthorized" component={UnauthorizedPage} />
        <Route path="/auth-error" component={AuthErrorPage} />
        <Route path="/sms/optin/:token" component={SmsOptinPage} />
        <Route path="/edls-sched/:id" component={EdlsScheduleRoute} />
        <Route path="/sitespecific/t631/arrive" component={T631ArrivalRoute} />

      {/* Protected routes */}
      <Route path="/go/:id">
        <ProtectedRoute>
          <RecordGoResolverRoute />
        </ProtectedRoute>
      </Route>
      <Route path="/go">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <RecordGoPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/merge">
        <ProtectedRoute permission="worker.merge">
          <AuthenticatedLayout>
            <WorkerMerge />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/possible-duplicates">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <WorkerPossibleDuplicates />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/identity-review">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <WorkerIdentityReview />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/identity-review/:id">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <WorkerIdentityReviewItem />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/ssn-changes">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <WorkerSsnChanges />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/add">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <WorkersAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/comms-compliance">
        <ProtectedRoute policy="staff" component="worker.comms_compliance">
          <AuthenticatedLayout>
            <WorkerCommsCompliance />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/bao-exemptions">
        <ProtectedRoute policy="staff" componentAll={["sitespecific.bao", "trust.benefits.eligibility.exemptions"]}>
          <AuthenticatedLayout>
            <BaoExemptions />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/bao-care-incentives">
        <ProtectedRoute policy="staff" component="sitespecific.bao">
          <AuthenticatedLayout>
            <BaoCareIncentives />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/phone-numbers">
        <ProtectedRoute tabId="phone-numbers" entityType="worker">
          <AuthenticatedLayout>
            <WorkerPhoneNumbers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/history">
        <ProtectedRoute tabId="comm-history" entityType="worker">
          <AuthenticatedLayout>
            <WorkerCommHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/send-sms">
        <ProtectedRoute tabId="send-sms" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSendSms />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/send-email">
        <ProtectedRoute tabId="send-email" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSendEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/send-postal">
        <ProtectedRoute tabId="send-postal" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSendPostal />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/send-inapp">
        <ProtectedRoute tabId="send-inapp" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSendInApp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/comm/log-call">
        {(params) => <Redirect to={`/workers/${params.id}/comm/history`} />}
      </Route>

      <Route path="/comm/:commId">
        <ProtectedRoute tabId="details" entityType="comm">
          <AuthenticatedLayout>
            <CommDetail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/comm/:commId/edit">
        <ProtectedRoute tabId="edit" entityType="comm">
          <AuthenticatedLayout>
            <CommEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievances/add">
        <ProtectedRoute permission="staff" component="grievance">
          <AuthenticatedLayout>
            <GrievancesAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievances">
        <ProtectedRoute permission="staff" component="grievance">
          <AuthenticatedLayout>
            <Grievances />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/edit">
        <ProtectedRoute tabId="edit" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/status-history">
        <ProtectedRoute tabId="status-history" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceStatusHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/logs">
        <ProtectedRoute tabId="logs" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/notes">
        <ProtectedRoute tabId="notes" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceNotes />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/timeline">
        <ProtectedRoute tabId="timeline" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceTimeline />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/settlements">
        <ProtectedRoute tabId="settlements" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceSettlements />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id/files">
        <ProtectedRoute tabId="files" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceFiles />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance/:id">
        <ProtectedRoute tabId="details" entityType="grievance">
          <AuthenticatedLayout>
            <GrievanceView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance-timeline-templates">
        <ProtectedRoute permission="admin" component="grievance">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <GrievanceTimelineTemplatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance-timeline-template/:id/edit">
        <ProtectedRoute tabId="edit" entityType="grievanceTimelineTemplate">
          <AuthenticatedLayout>
            <GrievanceTimelineTemplateEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance-timeline-template/:id/items">
        <ProtectedRoute tabId="items" entityType="grievanceTimelineTemplate">
          <AuthenticatedLayout>
            <GrievanceTimelineTemplateItems />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance-timeline-template/:id/logs">
        <ProtectedRoute tabId="logs" entityType="grievanceTimelineTemplate">
          <AuthenticatedLayout>
            <GrievanceTimelineTemplateLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/grievance-timeline-template/:id">
        <ProtectedRoute tabId="details" entityType="grievanceTimelineTemplate">
          <AuthenticatedLayout>
            <GrievanceTimelineTemplateView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contracts">
        <ProtectedRoute permission="staff" component="contract">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <ContractsListPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/article/:articleId/edit">
        <ProtectedRoute tabId="articles" entityType="contract">
          <AuthenticatedLayout>
            <ContractSectionManagePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/articles/outline">
        <ProtectedRoute tabId="articles-outline" entityType="contract">
          <AuthenticatedLayout>
            <ContractArticlesOutlinePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/articles/edit">
        <ProtectedRoute tabId="articles-edit" entityType="contract">
          <AuthenticatedLayout>
            <ContractArticlesEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/articles">
        <ProtectedRoute tabId="articles-overview" entityType="contract">
          <AuthenticatedLayout>
            <ContractArticlesOverviewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/outline">
        <ProtectedRoute tabId="outline" entityType="contract">
          <AuthenticatedLayout>
            <ContractOutlinePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/full-text">
        <ProtectedRoute tabId="fulltext" entityType="contract">
          <AuthenticatedLayout>
            <ContractFullTextPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/logs">
        <ProtectedRoute tabId="logs" entityType="contract">
          <AuthenticatedLayout>
            <ContractLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id/edit">
        <ProtectedRoute tabId="edit" entityType="contract">
          <AuthenticatedLayout>
            <ContractEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/contract/:id">
        <ProtectedRoute tabId="details" entityType="contract">
          <AuthenticatedLayout>
            <ContractViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/addresses">
        <ProtectedRoute tabId="addresses" entityType="worker">
          <AuthenticatedLayout>
            <WorkerAddresses />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/name">
        <ProtectedRoute tabId="name" entityType="worker">
          <AuthenticatedLayout>
            <WorkerName />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/email">
        <ProtectedRoute tabId="email" entityType="worker">
          <AuthenticatedLayout>
            <WorkerEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ids">
        <ProtectedRoute tabId="ids" entityType="worker">
          <AuthenticatedLayout>
            <WorkerIDs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/birth-date">
        <ProtectedRoute tabId="birth-date" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBirthDate />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/gender">
        <ProtectedRoute tabId="gender" entityType="worker">
          <AuthenticatedLayout>
            <WorkerGender />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/work-status">
        <ProtectedRoute tabId="work-status" entityType="worker">
          <AuthenticatedLayout>
            <WorkerWorkStatus />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/member-status">
        <ProtectedRoute tabId="member-status" entityType="worker">
          <AuthenticatedLayout>
            <WorkerMemberStatus />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/user">
        <ProtectedRoute tabId="user" entityType="worker">
          <AuthenticatedLayout>
            <WorkerUserPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dashboard">
        <ProtectedRoute tabId="dashboard" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDashboardPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/bans">
        <ProtectedRoute tabId="bans" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBans />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/badges">
        <ProtectedRoute tabId="badges" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBadges />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/notes">
        <ProtectedRoute tabId="notes" entityType="worker">
          <AuthenticatedLayout>
            <WorkerNotes />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/workers/:id/cases">
        <ProtectedRoute tabId="cases" entityType="worker">
          <AuthenticatedLayout><WorkerCases /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/files">
        <ProtectedRoute tabId="files" entityType="worker">
          <AuthenticatedLayout>
            <WorkerFiles />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/grievances">
        <ProtectedRoute tabId="grievances" entityType="worker">
          <AuthenticatedLayout>
            <WorkerGrievances />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/edls">
        <ProtectedRoute tabId="edls-status" entityType="worker">
          <AuthenticatedLayout>
            <WorkerEdls />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/edls/assignments">
        <ProtectedRoute tabId="edls-assignments" entityType="worker">
          <AuthenticatedLayout>
            <WorkerEdlsAssignments />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/sitespecific-freeman-2shift">
        <ProtectedRoute tabId="sitespecific-freeman-2shift" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSecondShift />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/sitespecific/bao/cobra">
        <ProtectedRoute tabId="sitespecific-bao-cobra" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBaoCobra />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/sitespecific/bao/disability-credit">
        <ProtectedRoute tabId="sitespecific-bao-dc" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBaoDc />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/sitespecific/bao/dp">
        <ProtectedRoute tabId="sitespecific-bao-dp" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBaoDp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/sitespecific/bao/beneficiaries">
        <ProtectedRoute tabId="sitespecific-bao-beneficiaries" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBaoBeneficiaries />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/skills">
        <ProtectedRoute tabId="skills" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSkills />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/relations">
        <ProtectedRoute tabId="relations" entityType="worker">
          <AuthenticatedLayout>
            <WorkerRelations />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/elections/current">
        <ProtectedRoute tabId="elections-current" entityType="worker">
          <AuthenticatedLayout>
            <WorkerElectionsCurrent />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/elections/list">
        <ProtectedRoute tabId="elections-list" entityType="worker">
          <AuthenticatedLayout>
            <WorkerElectionsList />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/enrollment-queue">
        <ProtectedRoute permission="staff" component="trust.elections">
          <AuthenticatedLayout>
            <EnrollmentQueue />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/election/:id">
        <ProtectedRoute permission="staff" component="trust.elections">
          <AuthenticatedLayout>
            <TrustElectionDetail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/election/:id/edit">
        <ProtectedRoute permission="staff" component="trust.elections">
          <AuthenticatedLayout>
            <TrustElectionEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/certifications">
        <ProtectedRoute tabId="certifications" entityType="worker">
          <AuthenticatedLayout>
            <WorkerCertifications />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/worker-certification/:id">
        <ProtectedRoute tabId="view" entityType="worker_certification">
          <AuthenticatedLayout>
            <WorkerCertificationView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/worker-certification/:id/edit">
        <ProtectedRoute tabId="edit" entityType="worker_certification">
          <AuthenticatedLayout>
            <WorkerCertificationView defaultTab="edit" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ratings">
        <ProtectedRoute tabId="ratings" entityType="worker">
          <AuthenticatedLayout>
            <WorkerRatings />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/aat">
        <ProtectedRoute tabId="aat" entityType="worker">
          <AuthenticatedLayout>
            <WorkerAat />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/union/bargaining-unit">
        <ProtectedRoute tabId="bargaining-unit" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBargainingUnit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/summary">
        <ProtectedRoute tabId="benefits-summary" entityType="worker" component="sitespecific.bao">
          <AuthenticatedLayout>
            <WorkerBenefitsSummary />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/current">
        <ProtectedRoute tabId="benefits-current" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBenefitsCurrent />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/history">
        <ProtectedRoute tabId="benefits-history" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBenefitsHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/eligibility">
        <ProtectedRoute tabId="benefits-eligibility" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBenefitsEligibility />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/exemptions">
        <ProtectedRoute tabId="benefits-exemptions" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBenefitsExemptions />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/benefits/scan">
        <ProtectedRoute tabId="benefits-scan" entityType="worker">
          <AuthenticatedLayout>
            <WorkerBenefitsScan />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/union/cardchecks">
        <ProtectedRoute tabId="cardchecks" entityType="worker">
          <AuthenticatedLayout>
            <WorkerCardchecks />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/union/steward">
        <ProtectedRoute tabId="steward" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSteward />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/status">
        <ProtectedRoute tabId="dispatch-status" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchStatus />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/do-not-call">
        <ProtectedRoute tabId="dispatch-dnc" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchDoNotCall />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/departments">
        <ProtectedRoute tabId="dispatch-departments" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchDepartments />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/hold-for-employer">
        <ProtectedRoute tabId="dispatch-hfe" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchHoldForEmployer />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/eba">
        <ProtectedRoute tabId="dispatch-eba" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchEba />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/sitespecific_t631_interviews">
        <ProtectedRoute tabId="dispatch-t631-interviews" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchT631Interviews />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/asi">
        <ProtectedRoute tabId="dispatch-asi" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatchAsi />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ledger/accounts">
        <ProtectedRoute tabId="accounts" entityType="worker">
          <AuthenticatedLayout>
            <WorkerLedgerAccounts />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ledger/payment-methods">
        <ProtectedRoute tabId="payment-methods" entityType="worker">
          <AuthenticatedLayout>
            <WorkerPaymentMethods />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ledger/pay/:eaId">
        <ProtectedRoute policy="worker.ledger" entityType="worker">
          <AuthenticatedLayout>
            <WorkerLedgerPaymentEntryRedirect />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ledger/pay">
        <ProtectedRoute policy="worker.ledger" entityType="worker">
          <AuthenticatedLayout>
            <WorkerLedgerPayment />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/ledger/sitespecific/bao/echp">
        <ProtectedRoute tabId="sitespecific-bao-echp" entityType="worker">
          <AuthenticatedLayout>
            <WorkerSitespecificBaoEchp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/vdb-pension">
        <ProtectedRoute permission="staff" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <WorkerVdbPensionPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/plan-years">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionPlanYearsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/employer-plans">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionEmployerPlansPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/accrual-tiers">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionAccrualTiersPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/benefit-schedules">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionBenefitSchedulesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/actuarial-factors">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionActuarialFactorsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/payout-calculator">
        <ProtectedRoute permission="staff" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionPayoutCalculatorPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/share-values">
        <ProtectedRoute permission="admin" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionShareValuesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/gbhet/pension/annual-summaries">
        <ProtectedRoute permission="staff" component="sitespecific.gbhet.pension">
          <AuthenticatedLayout>
            <PensionAnnualSummariesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cardchecks/:id">
        <ProtectedRoute component="cardcheck">
          <AuthenticatedLayout>
            <CardcheckViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/employment/current">
        <ProtectedRoute tabId="current" entityType="worker">
          <AuthenticatedLayout>
            <WorkerCurrentEmployment />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/employment/history">
        <ProtectedRoute tabId="history" entityType="worker">
          <AuthenticatedLayout>
            <WorkerEmploymentHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/employment/monthly">
        <ProtectedRoute tabId="monthly" entityType="worker">
          <AuthenticatedLayout>
            <WorkerHoursMonthly />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/employment/daily">
        <ProtectedRoute tabId="daily" entityType="worker">
          <AuthenticatedLayout>
            <WorkerHoursDaily />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/employment/tos">
        <ProtectedRoute tabId="tos" entityType="worker">
          <AuthenticatedLayout>
            <WorkerTos />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/dispatch/list">
        <ProtectedRoute tabId="dispatch-list" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDispatches />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/hours/:hoursId">
        <ProtectedRoute permission="staff">
          <WorkerHoursView />
        </ProtectedRoute>
      </Route>

      <Route path="/hours/:hoursId/edit">
        <ProtectedRoute permission="staff">
          <WorkerHoursEdit />
        </ProtectedRoute>
      </Route>

      <Route path="/hours/:hoursId/delete">
        <ProtectedRoute permission="staff">
          <WorkerHoursDelete />
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/logs">
        <ProtectedRoute tabId="logs" entityType="worker">
          <AuthenticatedLayout>
            <WorkerLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/political">
        <ProtectedRoute tabId="political" entityType="worker">
          <AuthenticatedLayout>
            <WorkerPoliticalProfile />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id/delete">
        <ProtectedRoute tabId="delete" entityType="worker">
          <AuthenticatedLayout>
            <WorkerDelete />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers/:id">
        <ProtectedRoute tabId="details" entityType="worker">
          <AuthenticatedLayout>
            <WorkerView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/workers">
        <ProtectedRoute policy="worker.list">
          <AuthenticatedLayout>
            <Workers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bookmarks">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <Bookmarks />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/account/password">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <AccountPassword />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      
      <Route path="/alerts/unread">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <AlertsPage activeTab="unread" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/alerts/read">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <AlertsPage activeTab="read" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/alerts/all">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <AlertsPage activeTab="all" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/alerts">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <AlertsRedirect />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/workers">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="Workers" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/employers">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="Employers" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/ledger">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="Ledger" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/compliance">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="Compliance" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/btu">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="BTU" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/edls">
        <ProtectedRoute permission="admin" component="edls">
          <AuthenticatedLayout>
            <Reports activeCategory="EDLS" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/trust">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports activeCategory="Trust" />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/cardchecks">
        <ProtectedRoute permission="staff" component="cardcheck">
          <AuthenticatedLayout>
            <CardcheckReportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/political-profiles">
        <ProtectedRoute permission="staff" component="sitespecific.btu.political">
          <AuthenticatedLayout>
            <PoliticalProfilesReport />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/contact-export">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <ContactExport />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports/:reportType">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ReportType />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <Reports />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/monthly-uploads">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <EmployersMonthlyUploads />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/compliance">
        <ProtectedRoute permission="staff" component="ledger">
          <AuthenticatedLayout>
            <EmployerComplianceDashboard />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/onboarding">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <EmployersOnboarding />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/add">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployersAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/edit">
        <ProtectedRoute tabId="edit" entityType="employer">
          <AuthenticatedLayout>
            <EmployerEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/workers">
        <ProtectedRoute tabId="workers" entityType="employer">
          <AuthenticatedLayout>
            <EmployerWorkers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/contacts">
        <ProtectedRoute tabId="contacts" entityType="employer">
          <AuthenticatedLayout>
            <EmployerContacts />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/grievances">
        <ProtectedRoute tabId="grievances" entityType="employer">
          <AuthenticatedLayout>
            <EmployerGrievances />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/wizards">
        <ProtectedRoute tabId="wizards" entityType="employer">
          <AuthenticatedLayout>
            <EmployerWizards />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/wizards/bao-exemptions/:id">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <WizardView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/wizards/:id">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <WizardView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EAView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/invoices/:month/:year">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EAInvoiceView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/invoices">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EAInvoices />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/payments/new/:paymentTypeId?">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EAPaymentCreate />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/payments">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EAPayments />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/transactions">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EATransactions />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ea/:id/summary">
        <ProtectedRoute policy="ledger.ea.view" component="ledger">
          <AuthenticatedLayout>
            <EASummary />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment/:id">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <PaymentView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment/:id/edit">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <PaymentEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment/:id/logs">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <PaymentLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:accountId/payments/new">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <PaymentCreate />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/all">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <AllEmployerContacts />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/edit">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/name">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactName />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/email">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/phone-numbers">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactPhoneNumbers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/addresses">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactAddresses />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/employers">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactEmployers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/user">
        <ProtectedRoute policy="employer.manage">
          <AuthenticatedLayout>
            <EmployerContactUser />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/comm/history">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactCommHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/comm/send-sms">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactSendSms />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/comm/send-email">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactSendEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/comm/send-postal">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactSendPostal />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employer-contacts/:id/comm/send-inapp">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <EmployerContactSendInApp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/ledger/customer">
        <ProtectedRoute tabId="customer" entityType="employer">
          <AuthenticatedLayout>
            <CustomerPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/ledger/payment_methods">
        <ProtectedRoute tabId="payment-methods" entityType="employer">
          <AuthenticatedLayout>
            <PaymentMethodsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/ledger/accounts">
        <ProtectedRoute tabId="accounts" entityType="employer">
          <AuthenticatedLayout>
            <EmployerLedgerAccountsWrapper />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/logs">
        <ProtectedRoute tabId="logs" entityType="employer">
          <AuthenticatedLayout>
            <EmployerLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/notes">
        <ProtectedRoute tabId="notes" entityType="employer">
          <AuthenticatedLayout>
            <EmployerNotes />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/employers/:id/cases">
        <ProtectedRoute tabId="cases" entityType="employer">
          <AuthenticatedLayout><EmployerCases /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/files">
        <ProtectedRoute tabId="files" entityType="employer">
          <AuthenticatedLayout>
            <EmployerFiles />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/policy-history">
        <ProtectedRoute tabId="policy-history" entityType="employer">
          <AuthenticatedLayout>
            <EmployerPolicyHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/union/stewards">
        <ProtectedRoute tabId="stewards" entityType="employer">
          <AuthenticatedLayout>
            <EmployerStewards />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/dispatch">
        <ProtectedRoute tabId="dispatch" entityType="employer">
          <AuthenticatedLayout>
            <EmployerDispatchPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/school-attributes">
        <ProtectedRoute tabId="school-attributes" entityType="employer">
          <AuthenticatedLayout>
            <EmployerSchoolAttributesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id/sitespecific-bao-immediate-eligibility">
        <ProtectedRoute tabId="sitespecific-bao-immediate-eligibility" entityType="employer">
          <AuthenticatedLayout>
            <EmployerBaoImmediateEligibilityPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/organizing">
        <ProtectedRoute permission="staff" componentAny={["sitespecific.btu", "cardcheck"]}>
          <AuthenticatedLayout>
            <EmployersOrganizing />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:employerId/missing-cardchecks">
        <ProtectedRoute permission="staff" componentAny={["sitespecific.btu", "cardcheck"]}>
          <AuthenticatedLayout>
            <EmployerMissingCardchecks />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers/:id">
        <ProtectedRoute tabId="details" entityType="employer">
          <AuthenticatedLayout>
            <EmployerView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/companies/add">
        <ProtectedRoute policy="staff" component="employer.company">
          <AuthenticatedLayout>
            <CompanyAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/companies/:id/edit">
        <ProtectedRoute policy="staff" component="employer.company">
          <AuthenticatedLayout>
            <CompanyEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/companies/:id/logs">
        <ProtectedRoute policy="staff" component="employer.company">
          <AuthenticatedLayout>
            <CompanyLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/companies/:id">
        <ProtectedRoute policy="staff" component="employer.company">
          <AuthenticatedLayout>
            <CompanyView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/companies">
        <ProtectedRoute policy="staff" component="employer.company">
          <AuthenticatedLayout>
            <Companies />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/employers">
        <ProtectedRoute policy="staff">
          <AuthenticatedLayout>
            <Employers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/new">
        <ProtectedRoute permission="admin" component="event">
          <AuthenticatedLayout>
            <EventEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/edit">
        <ProtectedRoute tabId="edit" entityType="event">
          <AuthenticatedLayout>
            <EventEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/delete">
        <ProtectedRoute tabId="delete" entityType="event">
          <AuthenticatedLayout>
            <EventDeletePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/register">
        <ProtectedRoute tabId="register" entityType="event">
          <AuthenticatedLayout>
            <EventRegisterPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/roster">
        <ProtectedRoute tabId="roster" entityType="event">
          <AuthenticatedLayout>
            <EventRosterPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/self-register">
        <ProtectedRoute tabId="self-register" entityType="event">
          <AuthenticatedLayout>
            <EventSelfRegisterPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id/scan-checkin">
        <ProtectedRoute tabId="scan-checkin" entityType="event">
          <AuthenticatedLayout>
            <Suspense fallback={<PageLoader />}>
              <EventScanCheckinPage />
            </Suspense>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events/:id">
        <ProtectedRoute tabId="view" entityType="event">
          <AuthenticatedLayout>
            <EventViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/events">
        <ProtectedRoute permission="admin" component="event">
          <AuthenticatedLayout>
            <EventsListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* BTU Site-specific routes */}
      <Route path="/sitespecific/btu/csgs/new">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCsgNewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/csg/:id/edit">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCsgEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/csg/:id">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCsgViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/csgs">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCsgListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/employer-map">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuEmployerMapListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/territories">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuTerritoriesListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/school-types">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuSchoolTypesListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/regions">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuRegionsListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/worker-import">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuWorkerImportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/dues-allocation">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuDuesAllocationPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/cardcheck-import">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCardcheckImportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/cardcheck-sig-import">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCardcheckSigImportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/cardcheck-scrape-import">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuCardcheckScrapeImportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/sitespecific/btu/building-rep-import">
        <ProtectedRoute permission="admin" component="sitespecific.btu">
          <AuthenticatedLayout>
            <BtuBuildingRepImportPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-benefits/add">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <TrustBenefitsAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-benefits/:id/edit">
        <ProtectedRoute tabId="edit" entityType="trust_benefit">
          <AuthenticatedLayout>
            <TrustBenefitEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-benefits/:id">
        <ProtectedRoute tabId="details" entityType="trust_benefit">
          <AuthenticatedLayout>
            <TrustBenefitView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-benefits">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <TrustBenefits />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/policies/:id/edit">
        <ProtectedRoute tabId="edit" entityType="policy">
          <AuthenticatedLayout>
            <PolicyEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/policies/:id/benefits">
        <ProtectedRoute tabId="benefits" entityType="policy">
          <AuthenticatedLayout>
            <PolicyBenefits />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/policies/:id/eligibility">
        <ProtectedRoute tabId="eligibility" entityType="policy">
          <AuthenticatedLayout>
            <PolicyEligibility />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/policies/:id">
        <ProtectedRoute tabId="details" entityType="policy">
          <AuthenticatedLayout>
            <PolicyView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cardcheck-definitions">
        <ProtectedRoute permission="staff" component="cardcheck">
          <AuthenticatedLayout>
            <CardcheckDefinitionsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cardcheck-definitions/:id/edit">
        <ProtectedRoute permission="staff" component="cardcheck">
          <AuthenticatedLayout>
            <CardcheckDefinitionEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cardcheck-definitions/:id">
        <ProtectedRoute permission="staff" component="cardcheck">
          <AuthenticatedLayout>
            <CardcheckDefinitionViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/logs">
        <ProtectedRoute tabId="logs" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/premium-files">
        <ProtectedRoute tabId="premium-files" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderPremiumFilesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/notes">
        <ProtectedRoute tabId="notes" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderNotesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/trust/provider/:id/cases">
        <ProtectedRoute tabId="cases" entityType="provider">
          <AuthenticatedLayout><TrustProviderCases /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/files">
        <ProtectedRoute tabId="files" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderFilesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/user">
        <ProtectedRoute policy="trust.provider.manage" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactUser />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/providers">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactProviders />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/addresses">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactAddresses />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/phone-numbers">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactPhoneNumbers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/email">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/name">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactName />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/edit">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/comm/history">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactCommHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/comm/send-sms">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactSendSms />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/comm/send-email">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactSendEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/comm/send-postal">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactSendPostal />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id/comm/send-inapp">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactSendInApp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust-provider-contacts/:id">
        <ProtectedRoute policy="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProviderContactView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/contacts">
        <ProtectedRoute tabId="contacts" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderContactsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/list">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessagesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/edit">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/message">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageMessagePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/recipients/list">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageRecipientsListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/recipients/add">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageRecipientsAddPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/deliver">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageDeliverPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/test">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageTestPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id/logs">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bulk/:id">
        <ProtectedRoute policy="bulk.edit">
          <AuthenticatedLayout>
            <BulkMessageDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id/edit">
        <ProtectedRoute tabId="edit" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider/:id">
        <ProtectedRoute tabId="view" entityType="provider">
          <AuthenticatedLayout>
            <TrustProviderViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/providers">
        <ProtectedRoute permission="staff" component="trust.providers">
          <AuthenticatedLayout>
            <TrustProvidersPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/trust/provider-edi">
        <ProtectedRoute permission="admin" component="trust.providers.edi">
          <AuthenticatedLayout>
            <TrustProviderEdiDashboardPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Bargaining Units routes */}
      <Route path="/bargaining-units/:id/edit">
        <ProtectedRoute tabId="edit" entityType="bargaining_unit">
          <AuthenticatedLayout>
            <BargainingUnitEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bargaining-units/:id/delete">
        <ProtectedRoute tabId="delete" entityType="bargaining_unit">
          <AuthenticatedLayout>
            <BargainingUnitDeletePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bargaining-units/:id">
        <ProtectedRoute tabId="view" entityType="bargaining_unit">
          <AuthenticatedLayout>
            <BargainingUnitViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bargaining-units">
        <ProtectedRoute policy="staff" component="bargainingunits">
          <AuthenticatedLayout>
            <BargainingUnitsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Stewards route */}
      <Route path="/stewards">
        <ProtectedRoute permission="staff" component="worker.steward">
          <AuthenticatedLayout>
            <Stewards />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* User management is configuration-owned; AuthenticatedLayout supplies
          the shared sidebar to these routes and their drill-ins. */}
      <Route path="/admin/letter-templates">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <LetterTemplatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/letter-templates/:id">
        <ProtectedRoute permission="staff">
          <AuthenticatedLayout>
            <LetterTemplateDetailPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/list">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <UsersListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/roles">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <UserRolesLayout activeTab="roles">
              <RolesPage />
            </UserRolesLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/roles/workers">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <UserRolesLayout activeTab="worker-users">
              <RolesPage view="workers" />
            </UserRolesLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/roles/employers">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <UserRolesLayout activeTab="employer-users">
              <RolesPage view="employers" />
            </UserRolesLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/roles/providers">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <UserRolesLayout activeTab="provider-users">
              <RolesPage view="providers" />
            </UserRolesLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/permissions">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <PermissionsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/policies">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <PoliciesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/employers/user-settings">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <RolesPage view="employers" />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/trust/providers/user-settings">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <RolesPage view="providers" />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/trust/open-enrollment-windows">
        <ProtectedRoute
          permission="admin"
          componentAll={["sitespecific.bao", "trust.elections"]}
        >
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OpenEnrollmentWindowsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/workers/user-settings">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <RolesPage view="workers" />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/workers/list-settings">
        <ProtectedRoute permission="admin" component="cardcheck">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WorkerListSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/sessions">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <SessionsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/flood-events">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <FloodEventsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/flood-events/config">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <FloodEventsConfigPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Redirect /admin/users to list */}
      <Route path="/admin/users">
        <Redirect to="/admin/users/list" />
      </Route>

      {/* Redirect old /config/users paths to new /admin/users paths */}
      <Route path="/config/users/list">
        <Redirect to="/admin/users/list" />
      </Route>
      <Route path="/config/users/roles">
        <Redirect to="/admin/users/roles" />
      </Route>
      <Route path="/config/users/permissions">
        <Redirect to="/admin/users/permissions" />
      </Route>
      <Route path="/config/users/policies">
        <Redirect to="/admin/users/policies" />
      </Route>
      <Route path="/config/users/sessions">
        <Redirect to="/admin/users/sessions" />
      </Route>
      <Route path="/config/users/flood-events">
        <Redirect to="/admin/users/flood-events" />
      </Route>

      <Route path="/config/users/sessions">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <SessionsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Redirect old /config/users to new structure */}
      <Route path="/config/users">
        <Redirect to="/admin/users/list" />
      </Route>

      <Route path="/config/addresses">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <PostalAddressesConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* The literal index is registered before the drill-in, so it cannot be
          matched as a catalog whose name happens to be missing. */}
      <Route path="/config/catalogs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <CatalogsConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/catalogs/:catalogId">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <CatalogDetailConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/entity-files">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EntityFilesConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/entity-notes">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EntityNotesConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* The index of every dropdown list. Registered before the
          parameterized options routes so "options" isn't read as a type. */}
      <Route path="/config/options">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OptionsIndexPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/options/:type/list">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DynamicOptionsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/options/:type/export">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OptionsExportPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/options/:type/import">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OptionsImportPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Existing links and bookmarks to the plain options URL land on the list */}
      <Route path="/config/options/:type">
        {(params) => <Redirect to={`/config/options/${params.type}/list`} />}
      </Route>

      <Route path="/config/steward-settings">
        <ProtectedRoute permission="admin" component="worker.steward">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <StewardSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/duplicate-worker-uploads">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DuplicateWorkerUploadsSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/event-types">
        <ProtectedRoute permission="admin" component="event">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EventTypesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-types">
        <ProtectedRoute permission="admin" component="dispatch">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchJobTypesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id">
        <ProtectedRoute tabId="view" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <DispatchJobTypeViewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id/edit">
        <ProtectedRoute tabId="edit" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <DispatchJobTypeEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id/notifications">
        <ProtectedRoute tabId="notifications" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <DispatchJobTypeNotificationsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id/eligibility-plugins">
        <ProtectedRoute tabId="eligibility-plugins" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <DispatchJobTypeEligibilityPluginsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id/delete">
        <ProtectedRoute tabId="delete" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <DispatchJobTypeDeletePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch/dnc">
        <ProtectedRoute permission="admin" component="dispatch.dnc">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchDncConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch/eba">
        <ProtectedRoute permission="admin" component="dispatch.eba">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchEbaSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch/seniority-reset">
        <ProtectedRoute permission="admin" component="dispatch">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchSeniorityResetConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch-job-type/:id/run-settings">
        <ProtectedRoute tabId="run-settings" entityType="dispatch_job_type">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchJobTypeRunSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/dispatch/backfill">
        <ProtectedRoute permission="admin" component="dispatch">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DispatchBackfillPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/hta/home-employment-statuses">
        <ProtectedRoute policy="staff" component="sitespecific.hta">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <HtaHomeEmploymentStatusesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/edls/settings">
        <ProtectedRoute permission="admin" component="edls">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EdlsSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/edls/tasks">
        <ProtectedRoute permission="admin" component="edls">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EdlsTasksPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/edls/t631-fetch">
        <ProtectedRoute permission="admin" componentAll={["edls", "sitespecific.t631.client"]}>
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <T631FetchPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/edls/t631-ms">
        <ProtectedRoute permission="admin" componentAll={["edls", "sitespecific.t631.client"]}>
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <T631MemberStatusSyncPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/sitespecific/freeman/edls/migrate">
        <ProtectedRoute permission="admin" componentAll={["edls", "sitespecific.freeman", "sitespecific.freeman.edls_migrate"]}>
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <FreemanEdlsMigratePage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/trust/sitespecific/bao/thresholds">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoMemberStatusThresholdsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/employer-rates">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoEmployerRatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/rate-sources">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoRateSourcesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/rate-sources/:id/rates">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoRateSourceRatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/distance-cache">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoDistanceCachePage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/cobra-rates">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoCobraRatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/dp-rates">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoDpRatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/premium-rates">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoPremiumRatesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/premium-files">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoPremiumFilesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sitespecific/bao/cobra-triggers">
        <ProtectedRoute permission="admin" component="sitespecific.bao">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BaoCobraTriggersPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bao/dc/queue">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDcQueuePage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/dc/drafts">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDcDraftQueuePage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/dc/recently-denied">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDcRecentlyDeniedPage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/dc/fmla-eligible">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDcFmlaEligiblePage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/dc/cases/:id">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDcCaseDetailPage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/dp/workers">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoDpWorkersPage /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/bao/cases/new">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoCaseNew /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/cases/:id">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoCaseDetail /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/bao/cases">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout><BaoCases /></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cobra/cases/add">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout>
            <BaoCobraCaseAdd />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cobra/cases/:id/edit">
        <ProtectedRoute tabId="edit" entityType="bao_cobra_case">
          <AuthenticatedLayout>
            <BaoCobraCaseEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cobra/cases/:id">
        <ProtectedRoute tabId="details" entityType="bao_cobra_case">
          <AuthenticatedLayout>
            <BaoCobraCaseView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cobra/cases">
        <ProtectedRoute permission="staff" component="sitespecific.bao">
          <AuthenticatedLayout>
            <BaoCobraCases />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Web Services - Incoming: what other people call on us. The three tabs
          are one page, so `/admin/ws` is the page's own address and lands on
          the default tab. The client detail pages live under the Clients tab's
          URL because that is where you get to them from. */}
      <Route path="/admin/ws">
        <ProtectedRoute permission="admin">
          <Redirect to="/admin/ws/services" />
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/services">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WsServicesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/stats">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WsStatsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/logs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/test">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientTestPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/swagger">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientSwaggerPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/ip-rules">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientIpRulesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/freeman-bearer-authorization">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientFreemanBearerAuthorizationPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id/credentials">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientCredentialsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients/:id">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <WsClientSettingsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/ws/clients">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WsClientsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/client/:id/connection">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <SftpClientConnectionPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/client/:id/test">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <SftpClientTestPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/client/:id/logs">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <SftpClientLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/client/:id/edit">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <SftpClientEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/client/:id">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <SftpClientDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/sftp/clients">
        <ProtectedRoute permission="admin" component="system.sftp.client">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <SftpClientsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/helps">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <HelpsConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars/:id">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarDetailPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars/:id/closed-days">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarClosedDaysPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars/:id/vacations">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarVacationsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars/:id/open-days">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarOpenDaysPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/business-calendars/:id/test">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BusinessCalendarTestPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/workers/ban">
        <ProtectedRoute permission="admin" component="worker.ban">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WorkerBanConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/workers/tos">
        <ProtectedRoute permission="admin" component="worker.tos">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WorkersTosConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/jobs">
        <ProtectedRoute policy="staff" component="dispatch">
          <AuthenticatedLayout>
            <DispatchJobsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/new">
        <ProtectedRoute policy="staff" component="dispatch">
          <AuthenticatedLayout>
            <DispatchJobNewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id">
        <ProtectedRoute tabId="details" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/edit">
        <ProtectedRoute tabId="edit" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/run/control">
        <ProtectedRoute tabId="run-control" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobRunPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/run/batch">
        <ProtectedRoute tabId="run-batch" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobRunBatchPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/run/settings">
        <ProtectedRoute tabId="run-settings" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobRunSettingsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/dispatches/list">
        <ProtectedRoute tabId="dispatches-list" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobDispatchesListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/dispatches/cbn">
        <ProtectedRoute tabId="dispatches-cbn" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobDispatchesCbnPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/eligible-workers/list">
        <ProtectedRoute tabId="eligible-workers-list" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobEligibleWorkersPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* entityId passed explicitly: URL extraction can't parse /dispatch/job/:id */}
      <Route path="/dispatch/job/:id/sitespecific_t631_interviews">
        {(params) => (
          <ProtectedRoute
            tabId="sitespecific-t631-interviews"
            entityType="dispatch_job"
            entityId={params.id}
          >
            <AuthenticatedLayout>
              <DispatchJobT631InterviewsPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        )}
      </Route>

      {/* entityId passed explicitly: URL extraction can't parse /dispatch/job/:id */}
      <Route path="/dispatch/job/:id/sitespecific_t631_interviews/offers">
        {(params) => (
          <ProtectedRoute
            tabId="sitespecific-t631-interviews-offers"
            entityType="dispatch_job"
            entityId={params.id}
          >
            <AuthenticatedLayout>
              <DispatchJobT631InterviewOffersPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        )}
      </Route>

      {/* entityId passed explicitly: URL extraction can't parse /dispatch/job/:id */}
      <Route path="/dispatch/job/:id/employer_contacts">
        {(params) => (
          <ProtectedRoute
            tabId="dispatch-job-employer-contacts"
            entityType="dispatch_job"
            entityId={params.id}
          >
            <AuthenticatedLayout>
              <DispatchJobEmployerContactsPage />
            </AuthenticatedLayout>
          </ProtectedRoute>
        )}
      </Route>

      <Route path="/dispatch/job/:id/foreperson">
        <ProtectedRoute tabId="foreperson" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobForePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job/:id/eligible-workers/check">
        <ProtectedRoute tabId="eligible-workers-check" entityType="dispatch_job">
          <AuthenticatedLayout>
            <DispatchJobEligibleWorkersCheckPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job_groups">
        <ProtectedRoute policy="staff" component="dispatch.job_group">
          <AuthenticatedLayout>
            <DispatchJobGroupListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job_group/new">
        <ProtectedRoute policy="staff" component="dispatch.job_group">
          <AuthenticatedLayout>
            <DispatchJobGroupNewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job_group/:id">
        <ProtectedRoute tabId="details" entityType="dispatch_job_group">
          <AuthenticatedLayout>
            <DispatchJobGroupDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job_group/:id/edit">
        <ProtectedRoute tabId="edit" entityType="dispatch_job_group">
          <AuthenticatedLayout>
            <DispatchJobGroupEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/job_group/:id/logs">
        <ProtectedRoute tabId="logs" entityType="dispatch_job_group">
          <AuthenticatedLayout>
            <DispatchJobGroupLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/facilities">
        <ProtectedRoute component="facility" policy="facility.view">
          <AuthenticatedLayout>
            <FacilityListPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facilities/new">
        <ProtectedRoute component="facility" policy="facility.edit">
          <AuthenticatedLayout>
            <FacilityNewPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id">
        <ProtectedRoute component="facility" tabId="details" entityType="facility">
          <AuthenticatedLayout>
            <FacilityDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id/edit">
        <ProtectedRoute component="facility" tabId="edit" entityType="facility">
          <AuthenticatedLayout>
            <FacilityEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id/email">
        <ProtectedRoute component="facility" tabId="email" entityType="facility">
          <AuthenticatedLayout>
            <FacilityEmailPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id/addresses">
        <ProtectedRoute component="facility" tabId="addresses" entityType="facility">
          <AuthenticatedLayout>
            <FacilityAddressesPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id/phone-numbers">
        <ProtectedRoute component="facility" tabId="phone-numbers" entityType="facility">
          <AuthenticatedLayout>
            <FacilityPhoneNumbersPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/facility/:id/logs">
        <ProtectedRoute component="facility" tabId="logs" entityType="facility">
          <AuthenticatedLayout>
            <FacilityLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/:id">
        <ProtectedRoute tabId="details" entityType="dispatch">
          <AuthenticatedLayout>
            <DispatchDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/:id/edit">
        <ProtectedRoute tabId="edit" entityType="dispatch">
          <AuthenticatedLayout>
            <DispatchEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/dispatch/:id/manage">
        <ProtectedRoute tabId="manage" entityType="dispatch">
          <AuthenticatedLayout>
            <DispatchManagePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheets">
        <ProtectedRoute policy="edls.any" component="edls">
          <AuthenticatedLayout>
            <EdlsSheetsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/workers">
        <ProtectedRoute policy="edls.any" component="edls">
          <AuthenticatedLayout>
            <EdlsWorkersPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/tos">
        <ProtectedRoute policy="edls.any" component="worker.tos">
          <AuthenticatedLayout>
            <EdlsTosPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id">
        <ProtectedRoute tabId="details" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/next-assignments">
        <ProtectedRoute tabId="next-assignments" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetNextAssignmentsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/assignments">
        <ProtectedRoute tabId="assignments" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetAssignmentsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/manage">
        <ProtectedRoute tabId="manage" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetManagePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/edit">
        <ProtectedRoute tabId="edit" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/logs">
        <ProtectedRoute tabId="logs" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/sheet/:id/logs/snapshots">
        <ProtectedRoute tabId="snapshots" entityType="edls_sheet">
          <AuthenticatedLayout>
            <EdlsSheetSnapshotsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/edls/freeman/crewleads">
        <ProtectedRoute policy="edls.any" component="sitespecific.freeman">
          <AuthenticatedLayout>
            <FreemanCrewleadsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/static/sitespecific/freeman/changelog">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <FreemanChangelogPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/site">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <SiteInformation />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/terminology">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <TerminologyConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>


      <Route path="/config/components">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <ComponentsConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/users/masquerade">
        <ProtectedRoute policy="masquerade">
          <AuthenticatedLayout>
            <MasqueradePage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/system-mode">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <SystemModePage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/worker-sirius-id-authority">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WorkerSiriusIdAuthorityPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/auth-settings">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <AuthSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/env">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EnvPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/timezone">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <TimeZoneConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/system-status">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <SystemStatusPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/s1-migration">
        <ProtectedRoute permission="admin" component="sitespecific.bao.s1migration">
          <Redirect to="/admin/oneoff/s1-migration" />
        </ProtectedRoute>
      </Route>

      <Route path="/config/policies">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <PoliciesConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/bargaining-units">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <BargainingUnitsConfigPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/default-policy">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DefaultPolicyPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/logs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <LogsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/ledger/settings">
        <ProtectedRoute policy="admin" component="ledger">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <LedgerSettingsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/wc-vendors/test">
        <ProtectedRoute permission="admin"><Redirect to="/admin/wc/status" /></ProtectedRoute>
      </Route>

      <Route path="/config/email">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout><ConfigurationLayout><EmailConfigPage /></ConfigurationLayout></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/config/postal">
        <ProtectedRoute policy="admin">
          <AuthenticatedLayout><ConfigurationLayout><PostalConfigPage /></ConfigurationLayout></AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/config/ledger/wc-vendors/payment-types">
        <ProtectedRoute permission="admin">
          <Redirect to="/admin/plugin-configs/wc-vendors" />
        </ProtectedRoute>
      </Route>

      <Route path="/config/ledger/payment-types">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <LedgerPaymentTypesPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Navigation-only index linking to every configurable plugin kind.
          Registered before the :kind route so it isn't shadowed. */}
      <Route path="/admin/plugin-configs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <PluginConfigsIndexPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Admin raw file browser over the configured filesystems. */}
      <Route path="/admin/file-browser/:id">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <FileBrowserDetailPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/file-browser">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <FileBrowserPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Generic plugin-config admin (unified config surface). Dashboard
          plugins are served here via the "Dashboard Plugins" nav entry
          (/admin/plugin-configs/dashboard); other kinds remain reachable by
          direct URL. */}
      <Route path="/admin/plugin-configs/:kind">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <GenericPluginConfigsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Denorm system visibility. The list page is registered before the
          :plugin_config_id detail route so it isn't shadowed. */}
      <Route path="/admin/denorm">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DenormConfigsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/denorm/relationships">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DenormRelationshipsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/oneoff/:pluginId">
        {params => <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OneoffAdminPage initialPluginId={params.pluginId} />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>}
      </Route>

      <Route path="/admin/oneoff">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <OneoffAdminPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/denorm/:plugin_config_id">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <DenormConfigDetailPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Restart the app / reload configuration in place (Task #1258). */}
      <Route path="/admin/restart">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <RestartPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Read-only EBS (deferred event bus) inspection. */}
      <Route path="/admin/ebs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <EbsInspectionPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Web Services - Outgoing: what we call on other people. Admin-gated
          throughout to match the endpoints — the stored responses are whatever
          the vendor returned. `/admin/wc` is the page's own address and lands
          on the default tab. */}
      <Route path="/admin/wc">
        <ProtectedRoute permission="admin">
          <Redirect to="/admin/wc/status" />
        </ProtectedRoute>
      </Route>

      {/* Current connectivity for each enabled outgoing connection. */}
      <Route path="/admin/wc/status">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WcStatusPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* What we are able to call: the registry as it stands in this process. */}
      <Route path="/admin/wc/overview">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WcOverviewPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Cached third-party responses. */}
      <Route path="/admin/wc/cache">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WcCachePage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/wc/info">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WcInfoPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* How often we actually called out, per service and request type. */}
      <Route path="/admin/wc/stats">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <WcStatsPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Record history: the provenance rows themselves, and filling them in
          for records that predate the bookkeeping. `/admin/metadata` is the
          page's own address and lands on the default tab. */}
      <Route path="/admin/metadata">
        <ProtectedRoute permission="admin">
          <Redirect to="/admin/metadata/list" />
        </ProtectedRoute>
      </Route>

      {/* Every record history row in the system. */}
      <Route path="/admin/metadata/list">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <MetadataListPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Filling in history for records that have none. */}
      <Route path="/admin/metadata/backfill">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <MetadataBackfillPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Payment batch detail pages */}
      <Route path="/ledger/payment-batch/:id/edit">
        <ProtectedRoute tabId="edit" entityType="ledger_payment_batch">
          <AuthenticatedLayout>
            <PaymentBatchEditPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment-batch/:id/payments">
        <ProtectedRoute tabId="payments" entityType="ledger_payment_batch">
          <AuthenticatedLayout>
            <PaymentBatchPaymentsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment-batch/:id/logs">
        <ProtectedRoute tabId="logs" entityType="ledger_payment_batch">
          <AuthenticatedLayout>
            <PaymentBatchLogsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payment-batch/:id">
        <ProtectedRoute tabId="details" entityType="ledger_payment_batch">
          <AuthenticatedLayout>
            <PaymentBatchDetailsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Ledger account detail pages */}
      <Route path="/ledger/accounts/:id/batches">
        <ProtectedRoute tabId="batches" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountBatches />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/payments">
        <ProtectedRoute tabId="payments" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountPayments />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/transactions">
        <ProtectedRoute tabId="transactions" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountTransactions />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/summary">
        <ProtectedRoute tabId="summary" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountSummary />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/participants">
        <ProtectedRoute tabId="participants" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountParticipants />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/settings">
        <ProtectedRoute tabId="settings" entityType="ledger_account">
          <AuthenticatedLayout>
            <AccountSettings />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id/edit">
        <ProtectedRoute tabId="edit" entityType="ledger_account">
          <AuthenticatedLayout>
            <LedgerAccountEdit />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts/:id">
        <ProtectedRoute tabId="view" entityType="ledger_account">
          <AuthenticatedLayout>
            <LedgerAccountView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/payments/deferred-from-s1">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <S1DeferredPaymentsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/ledger/accounts">
        <ProtectedRoute policy="staff" component="ledger">
          <AuthenticatedLayout>
            <LedgerAccountsPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* User detail page */}
      <Route path="/users/:id">
        <ProtectedRoute tabId="details" entityType="user">
          <AuthenticatedLayout>
            <UserAccountPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Staff view of another user's dashboard */}
      <Route path="/users/:id/dashboard">
        <ProtectedRoute tabId="dashboard" entityType="user">
          <AuthenticatedLayout>
            <UserDashboardPage />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/logs">
        <ProtectedRoute tabId="logs" entityType="user">
          <AuthenticatedLayout>
            <UserLogs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/session_history">
        <ProtectedRoute tabId="session_history" entityType="user">
          <AuthenticatedLayout>
            <UserSessionHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* User Contact sub-tabs */}
      <Route path="/users/:id/contact/email">
        <ProtectedRoute tabId="email" entityType="user">
          <AuthenticatedLayout>
            <UserEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/contact/phone-numbers">
        <ProtectedRoute tabId="phone-numbers" entityType="user">
          <AuthenticatedLayout>
            <UserPhoneNumbers />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/contact/addresses">
        <ProtectedRoute tabId="addresses" entityType="user">
          <AuthenticatedLayout>
            <UserAddresses />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* User Comm sub-tabs */}
      <Route path="/users/:id/comm/history">
        <ProtectedRoute tabId="comm-history" entityType="user">
          <AuthenticatedLayout>
            <UserCommHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/comm/send-sms">
        <ProtectedRoute tabId="send-sms" entityType="user">
          <AuthenticatedLayout>
            <UserSendSms />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/comm/send-email">
        <ProtectedRoute tabId="send-email" entityType="user">
          <AuthenticatedLayout>
            <UserSendEmail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/comm/send-postal">
        <ProtectedRoute tabId="send-postal" entityType="user">
          <AuthenticatedLayout>
            <UserSendPostal />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/comm/send-inapp">
        <ProtectedRoute tabId="send-inapp" entityType="user">
          <AuthenticatedLayout>
            <UserSendInApp />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/users/:id/comm/log-call">
        {(params) => <Redirect to={`/users/${params.id}/comm/history`} />}
      </Route>

      {/* Legacy admin routes - redirect user detail to /users/:id */}
      <Route path="/admin/users/:id">
        <Redirect to="/users/:id" />
      </Route>

      <Route path="/config/users/:id">
        <Redirect to="/users/:id" />
      </Route>

      {/* Legacy ledger account routes - redirect to new location */}
      <Route path="/config/ledger/accounts/:id/edit">
        <Redirect to="/ledger/accounts/:id/edit" />
      </Route>

      <Route path="/config/ledger/accounts/:id/payments">
        <Redirect to="/ledger/accounts/:id/payments" />
      </Route>

      <Route path="/config/ledger/accounts/:id">
        <Redirect to="/ledger/accounts/:id" />
      </Route>

      <Route path="/config/ledger/accounts">
        <Redirect to="/ledger/accounts" />
      </Route>

      <Route path="/admin/permissions">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <AdminLayout>
              <AdminPermissionsPage />
            </AdminLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>


      <Route path="/admin/wmb-scan-queue">
        <ProtectedRoute permission="admin" component="trust.benefits.scan">
          <AuthenticatedLayout>
            <WmbScanQueue />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/wmb-scan/:id">
        <ProtectedRoute permission="admin" component="trust.benefits.scan">
          <AuthenticatedLayout>
            <WmbScanDetail />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cron-jobs/:name/view">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <CronJobView />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cron-jobs/:name/run">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <CronJobRun />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cron-jobs/:name/settings">
        {(params) => <Redirect to={`/cron-jobs/${params.name}/run`} />}
      </Route>

      <Route path="/cron-jobs/:name/history">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <CronJobHistory />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/cron-jobs/:name">
        {(params) => <Redirect to={`/cron-jobs/${params.name}/view`} />}
      </Route>

      <Route path="/cron-jobs">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <CronJobs />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/admin/cron-jobs">
        <Redirect to="/cron-jobs" />
      </Route>

      <Route path="/admin/debug/event-bus">
        <ProtectedRoute permission="admin" component="debug">
          <AuthenticatedLayout>
            <EventBusDebug />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* Legacy admin route - redirect to configuration */}
      <Route path="/admin">
        <Redirect to="/config" />
      </Route>

      {/* Dashboard route */}
      <Route path="/dashboard">
        <ProtectedRoute>
          <AuthenticatedLayout>
            <Dashboard />
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/my-qr-code">
        <ProtectedRoute>
          <Suspense fallback={<PageLoader />}>
            <WorkerQRCodePage />
          </Suspense>
        </ProtectedRoute>
      </Route>

      {/* Root route - redirect to dashboard */}
      <Route path="/">
        <Redirect to="/dashboard" />
      </Route>

      {/* Configuration landing page */}
      <Route path="/config">
        <ProtectedRoute permission="admin">
          <AuthenticatedLayout>
            <ConfigurationLayout>
              <ConfigurationLandingPage />
            </ConfigurationLayout>
          </AuthenticatedLayout>
        </ProtectedRoute>
      </Route>

      {/* 404 for unmatched routes */}
      <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

type SessionIdleStatus = {
  enabled: boolean;
  deadline: string | null;
};

function SessionIdleWarning() {
  const { isAuthenticated } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  const statusQuery = useQuery<SessionIdleStatus>({
    queryKey: ["/api/auth/session-idle"],
    enabled: isAuthenticated,
    refetchInterval: 30_000,
    staleTime: 0,
    retry: false,
  });
  const continueMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/auth/session-idle/continue") as Promise<SessionIdleStatus>,
    onSuccess: (status) => {
      queryClient.setQueryData(["/api/auth/session-idle"], status);
      setNow(Date.now());
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        window.location.assign("/api/logout");
      }
    },
  });

  useEffect(() => {
    if (!isAuthenticated || !statusQuery.data?.enabled) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [isAuthenticated, statusQuery.data?.enabled]);

  useEffect(() => {
    if (statusQuery.error instanceof ApiError && statusQuery.error.status === 401) {
      window.location.assign("/api/logout");
    }
  }, [statusQuery.error]);

  const deadlineMs = Date.parse(statusQuery.data?.deadline ?? "");
  const remainingMs = deadlineMs - now;
  const open =
    isAuthenticated &&
    statusQuery.data?.enabled === true &&
    Number.isFinite(deadlineMs) &&
    remainingMs <= 2 * 60_000;
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1_000));
  const remainingLabel =
    remainingSeconds >= 60
      ? `${Math.ceil(remainingSeconds / 60)} minute${Math.ceil(remainingSeconds / 60) === 1 ? "" : "s"}`
      : `${remainingSeconds} second${remainingSeconds === 1 ? "" : "s"}`;

  return (
    <AlertDialog open={open}>
      <AlertDialogContent data-testid="session-idle-warning">
        <AlertDialogHeader>
          <AlertDialogTitle>Your session is about to expire</AlertDialogTitle>
          <AlertDialogDescription>
            You will be signed out after {remainingLabel} without authenticated activity.
            Continue your session to avoid losing unsaved work.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            data-testid="button-continue-session"
            disabled={continueMutation.isPending}
            onClick={(event) => {
              event.preventDefault();
              continueMutation.mutate();
            }}
          >
            {continueMutation.isPending ? "Continuing..." : "Continue session"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <TerminologyProvider>
            <PageTitleProvider>
              <Toaster />
              <ServerInjections />
              <SessionIdleWarning />
              <WebSocketProvider>
                <Router />
              </WebSocketProvider>
            </PageTitleProvider>
          </TerminologyProvider>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

const OptionsImportPage = lazy(() => import("@/pages/config/options-import"));
