import { runInTransaction } from "./transaction-context";
import { createWorkerCommsComplianceStorage, type WorkerCommsComplianceStorage } from "./worker-comms-compliance";
import { type VariableStorage, createVariableStorage, variableLoggingConfig } from "./system/variables";
import { type SnapshotsStorage, createSnapshotsStorage, snapshotsLoggingConfig } from "./system/snapshots";
import { type UserStorage, createUserStorage, userLoggingConfig } from "./users";
import { type WorkerStorage, createWorkerStorage, workerLoggingConfig } from "./workers";
import {
  type FreemanEdlsFullResetStorage,
  createFreemanEdlsFullResetStorage,
} from "./sitespecific/freeman/edls-full-reset";
import { type EmployerStorage, createEmployerStorage, employerLoggingConfig } from "./employers/employers";
import { type ContactsStorage, createContactsStorage, type AddressStorage, type PhoneNumberStorage, contactLoggingConfig, addressLoggingConfig, phoneNumberLoggingConfig } from "./contacts";
import { type TrustBenefitStorage, createTrustBenefitStorage, trustBenefitLoggingConfig } from "./trust/benefits";
import { type TrustProviderStorage, createTrustProviderStorage } from "./trust/providers";
import { type TrustWmbStorage, createTrustWmbStorage, trustWmbLoggingConfig } from "./trust/wmb";
import { type TrustWmbEventsStorage, createTrustWmbEventsStorage } from "./trust/wmb-events";
import {
  type WorkerBenefitRoleHistoryStorage,
  createWorkerBenefitRoleHistoryStorage,
} from "./trust/worker-benefit-role-history";
import { type TrustProviderContactStorage, createTrustProviderContactStorage, trustProviderContactLoggingConfig } from "./trust/provider/contacts";
import { type WorkerIdStorage, createWorkerIdStorage, workerIdLoggingConfig } from "./workers/ids";
import { type BookmarkStorage, createBookmarkStorage, bookmarkLoggingConfig } from "./bookmarks";
import {
  type LedgerStorage,
  createLedgerStorage,
  ledgerAccountLoggingConfig,
  ledgerPaymentLoggingConfig,
  ledgerPaymentBatchLoggingConfig,
} from "./ledger";
import {
  type PaymentMethodStorage,
  createPaymentMethodStorage,
  paymentMethodLoggingConfig,
} from "./ledger/payment_methods";
import {
  createGatewayCustomerStorage,
  gatewayCustomerLoggingConfig,
} from "./ledger/gateway_customers";
import { type PaymentAttemptStorage, createPaymentAttemptStorage } from "./ledger/payment_attempts";

type LedgerStorageWithPaymentMethods = LedgerStorage & {
  paymentMethods: PaymentMethodStorage;
  gatewayCustomers: ReturnType<typeof createGatewayCustomerStorage>;
  paymentAttempts: PaymentAttemptStorage;
};
import {
  type EmployerContactStorage,
  createEmployerContactStorage,
  employerContactLoggingConfig,
} from "./employers/contacts";
import {
  type WizardStorage,
  createWizardStorage,
  wizardLoggingConfig,
} from "./wizards";
import {
  type WizardFeedMappingStorage,
  createWizardFeedMappingStorage,
  wizardFeedMappingLoggingConfig,
} from "./wizard_feed_mappings";
import {
  type WizardEmployerMonthlyStorage,
  createWizardEmployerMonthlyStorage,
} from "./wizard_employer_monthly";
import {
  type WizardEmploymentStatusMappingStorage,
  createWizardEmploymentStatusMappingStorage,
  wizardEmploymentStatusMappingLoggingConfig,
} from "./wizard-employment-status-mappings";
import {
  type FileStorage,
  createFileStorage,
  fileLoggingConfig,
} from "./files";
import {
  type JobRunStorage,
  createJobRunStorage,
} from "./system/cron";
import {
  type PluginConfigStorage,
  createPluginConfigStorage,
  pluginConfigLoggingConfig,
  withAuditedPluginConfigBulkOperations,
} from "./system/plugin-configs";
import {
  type DenormStorage,
  createDenormStorage,
} from "./system/denorm";
import {
  type WorkerMshDenormStorage,
  createWorkerMshDenormStorage,
} from "./system/worker-msh-denorm";
import {
  type WorkerEmploymentDenormStorage,
  createWorkerEmploymentDenormStorage,
} from "./system/worker-employment-denorm";
import {
  type GrievanceNameDenormStorage,
  createGrievanceNameDenormStorage,
} from "./system/grievance-name-denorm";
import {
  type GrievanceStepsDenormStorage,
  createGrievanceStepsDenormStorage,
} from "./system/grievance-steps-denorm";
import {
  type WorkerWshDenormStorage,
  createWorkerWshDenormStorage,
} from "./system/worker-wsh-denorm";
import {
  type EbsStorage,
  createEbsStorage,
} from "./system/ebs";
import { type LogsStorage, createLogsStorage } from "./system/logs";
import {
  type EntityMetadataAdminStorage,
  createEntityMetadataAdminStorage,
} from "./system/entity-metadata-admin";
import {
  type EntityMetadataSeedStorage,
  createEntityMetadataSeedStorage,
} from "./system/entity-metadata-seed";
import { type WorkerWshStorage, createWorkerWshStorage, workerWshLoggingConfig } from "./worker-wsh";
import { type WorkerMshStorage, createWorkerMshStorage, workerMshLoggingConfig } from "./worker-msh";
import { type WorkerBadgesDenormStorage, createWorkerBadgesDenormStorage } from "./system/worker-badges-denorm";
import { type WorkerHoursStorage, createWorkerHoursStorage, workerHoursLoggingConfig } from "./worker-hours";
import { type PolicyStorage, createPolicyStorage, policyLoggingConfig } from "./policies";
import { type BargainingUnitStorage, createBargainingUnitStorage, bargainingUnitLoggingConfig } from "./bargaining-units";
import { type SftpClientDestinationStorage, createSftpClientDestinationStorage, sftpClientDestinationLoggingConfig } from "./sftp-client-destinations";
import { type BusinessCalendarStorage, createBusinessCalendarStorage } from "./business-calendars";
import { type HelpStorage, createHelpStorage } from "./helps";
import { type BulkMessageStorage, createBulkMessageStorage, bulkMessageLoggingConfig } from "./bulk/messages";
import { type BulkMessagesEmailStorage, createBulkMessagesEmailStorage, bulkMessagesEmailLoggingConfig } from "./bulk/messages/email";
import { type BulkMessagesSmsStorage, createBulkMessagesSmsStorage, bulkMessagesSmsLoggingConfig } from "./bulk/messages/sms";
import { type BulkMessagesPostalStorage, createBulkMessagesPostalStorage, bulkMessagesPostalLoggingConfig } from "./bulk/messages/postal";
import { type BulkMessagesInappStorage, createBulkMessagesInappStorage, bulkMessagesInappLoggingConfig } from "./bulk/messages/inapp";
import { type BulkParticipantStorage, createBulkParticipantStorage, bulkParticipantLoggingConfig } from "./bulk/participants";
import { type BulkTokensStorage, createBulkTokensStorage } from "./bulk/tokens";
import { type EmployerPolicyHistoryStorage, createEmployerPolicyHistoryStorage, employerPolicyHistoryLoggingConfig } from "./employers/policy-history";
import { type WmbScanQueueStorage, createWmbScanQueueStorage } from "./wmb-scan-queue";
import { type CardcheckDefinitionStorage, createCardcheckDefinitionStorage, cardcheckDefinitionLoggingConfig } from "./cardcheck-definitions";
import { type CardcheckStorage, createCardcheckStorage, cardcheckLoggingConfig, setCardcheckStorageDeps } from "./cardchecks";
import { type EsigStorage, createEsigStorage, esigLoggingConfig } from "./esigs";
import { type SessionStorage, createSessionStorage, sessionLoggingConfig } from "./system/sessions";
import { type SessionHistoryStorage, createSessionHistoryStorage } from "./system/session-history";
import { type FloodStorage, createFloodStorage } from "./system/flood";
import { type EventStorage, createEventStorage, eventLoggingConfig, type EventOccurrenceStorage, createEventOccurrenceStorage, eventOccurrenceLoggingConfig, type EventParticipantStorage, createEventParticipantStorage, eventParticipantLoggingConfig } from "./events";
import { type DispatchJobStorage, createDispatchJobStorage, dispatchJobLoggingConfig } from "./dispatch/jobs";
import { type DispatchJobGroupStorage, createDispatchJobGroupStorage, dispatchJobGroupLoggingConfig } from "./dispatch/job-groups";
import { type FacilityStorage, createFacilityStorage, facilityLoggingConfig } from "./facility/facilities";
import { type GbhetPensionStorage, createGbhetPensionStorage } from "./sitespecific/gbhet/pension";
import { type DispatchStorage, createDispatchStorage, dispatchLoggingConfig } from "./dispatch/dispatches";
import { type DispatchJobForeStorage, createDispatchJobForeStorage, dispatchJobForeLoggingConfig } from "./dispatch/fore";
import { type DispatchJobFacilityStorage, createDispatchJobFacilityStorage, dispatchJobFacilityLoggingConfig } from "./dispatch/facility";
import { type DispatchJobEventStorage, createDispatchJobEventStorage } from "./dispatch/job-events";
import { type WorkerStewardAssignmentStorage, createWorkerStewardAssignmentStorage, workerStewardAssignmentLoggingConfig } from "./worker-steward-assignments";
import { type BtuCsgStorage, createBtuCsgStorage, btuCsgLoggingConfig } from "./sitespecific/btu/csg";
import { type BtuEmployerMapStorage, createBtuEmployerMapStorage, btuEmployerMapLoggingConfig } from "./sitespecific/btu/employer-map";
import { type BtuTerritoriesStorage, createBtuTerritoriesStorage } from "./sitespecific/btu/territories";
import { type FreemanCrewleadsStorage, createFreemanCrewleadsStorage, freemanCrewleadsLoggingConfig } from "./sitespecific/freeman/crewleads";
import { type FreemanEdlsMigrateStagingStorage, createFreemanEdlsMigrateStagingStorage } from "./sitespecific/freeman/edls-migrate-staging";
import { type T631InterviewsStorage, createT631InterviewsStorage, t631InterviewsLoggingConfig } from "./sitespecific/t631/interviews";
import { type DispatchJobEmployerContactsStorage, createDispatchJobEmployerContactsStorage, dispatchJobEmployerContactsLoggingConfig } from "./dispatch/job-employer-contacts";
import { type BtuSchoolTypesStorage, createBtuSchoolTypesStorage } from "./sitespecific/btu/school-types";
import { type BtuRegionsStorage, createBtuRegionsStorage } from "./sitespecific/btu/regions";
import { type BtuSchoolAttributesStorage, createBtuSchoolAttributesStorage } from "./sitespecific/btu/school-attributes";
import { type BaoImmediateEligibilityStorage, createBaoImmediateEligibilityStorage, baoImmediateEligibilityLoggingConfig } from "./sitespecific/bao/immediate-eligibility";
import { type BaoEmployerRatesStorage, createBaoEmployerRatesStorage, baoEmployerRatesLoggingConfig } from "./sitespecific/bao/employer-rates";
import { type BaoRateSourcesStorage, createBaoRateSourcesStorage, baoRateSourcesLoggingConfig } from "./sitespecific/bao/rate-sources";
import { type BaoDistanceCacheStorage, createBaoDistanceCacheStorage, baoDistanceCacheLoggingConfig } from "./sitespecific/bao/distance-cache";
import { type BaoBeneficiariesStorage, createBaoBeneficiariesStorage, baoBeneficiariesLoggingConfig } from "./sitespecific/bao/beneficiaries";
import { type BaoCobraRatesStorage, createBaoCobraRatesStorage, baoCobraRatesLoggingConfig } from "./sitespecific/bao/cobra-rates";
import { type BaoCobraCasesStorage, createBaoCobraCasesStorage, baoCobraCasesLoggingConfig } from "./sitespecific/bao/cobra-cases";
import { type BaoDisabilityCreditStorage, createBaoDisabilityCreditStorage } from "./sitespecific/bao/disability-credit";
import { type BaoNoteTagsStorage, createBaoNoteTagsStorage, baoNoteTagsLoggingConfig } from "./sitespecific/bao/note-tags";
import { type BaoCasesStorage, createBaoCasesStorage } from "./sitespecific/bao/cases";
import { type BaoDpRatesStorage, createBaoDpRatesStorage, baoDpRatesLoggingConfig } from "./sitespecific/bao/dp-rates";
import { type BaoEeContributionRatesStorage, createBaoEeContributionRatesStorage, baoEeContributionRatesLoggingConfig } from "./sitespecific/bao/ee-contribution-rates";
import { type BaoPremiumRatesStorage, createBaoPremiumRatesStorage, baoPremiumRatesLoggingConfig } from "./sitespecific/bao/premium-rates";
import { type BaoPremiumFilesStorage, createBaoPremiumFilesStorage, baoPremiumFilesLoggingConfig } from "./sitespecific/bao/premium-files";
import { type BaoWithholdingAllocationsStorage, createBaoWithholdingAllocationsStorage, baoWithholdingAllocationsLoggingConfig } from "./sitespecific/bao/withholding-allocations";
import { type WorkerBanStorage, createWorkerBanStorage, workerBanLoggingConfig } from "./worker-bans";
import { type WorkerIdentityReviewStorage, createWorkerIdentityReviewStorage, workerIdentityReviewLoggingConfig } from "./workers/identity-review";
import { type WorkerSsnIdentityStorage, createWorkerSsnIdentityStorage, workerSsnIdentityLoggingConfig } from "./workers/ssn-identity";
import { type ContactNameStorage, createContactNameStorage, contactNameLoggingConfig } from "./contact-names";
import { type EntityNotesStorage, type EntityNoteWithDetails, createEntityNotesStorage, entityNotesLoggingConfig } from "./entity-notes";
import { type WorkerDispatchDncStorage, createWorkerDispatchDncStorage, workerDispatchDncLoggingConfig } from "./dispatch/worker-dnc";
import { type WorkerDispatchDepartmentStorage, createWorkerDispatchDepartmentStorage, workerDispatchDepartmentLoggingConfig } from "./dispatch/worker-departments";
import { type DispatchJobDepartmentStorage, createDispatchJobDepartmentStorage } from "./dispatch/job-departments";
import { type WorkerSkillStorage, createWorkerSkillStorage, workerSkillLoggingConfig } from "./workers/skills";
import { type WorkerTosStorage, createWorkerTosStorage, workerTosLoggingConfig } from "./workers/tos";
import { type WorkerAatStorage, createWorkerAatStorage, workerAatLoggingConfig } from "./workers/aat";
import { type WorkerCertificationStorage, createWorkerCertificationStorage, workerCertificationLoggingConfig } from "./workers/certifications";
import { type WorkerRatingStorage, createWorkerRatingStorage, workerRatingLoggingConfig } from "./workers/ratings";
import { type WorkerRelationsStorage, createWorkerRelationsStorage, workerRelationsLoggingConfig } from "./workers/relations";
import { type WorkerTrustElectionsStorage, createWorkerTrustElectionsStorage, workerTrustElectionsLoggingConfig } from "./trust/elections";
import { type OpenEnrollmentWindowsStorage, createOpenEnrollmentWindowsStorage } from "./trust/open-enrollment-windows";
import { type TrustBenefitEligibilityExemptionsStorage, createTrustBenefitEligibilityExemptionsStorage, trustBenefitEligibilityExemptionsLoggingConfig } from "./trust/eligibility-exemptions";
import { type EdlsSheetsStorage, createEdlsSheetsStorage, edlsSheetsLoggingConfig } from "./edls/sheets";
import { type EdlsCrewsStorage, createEdlsCrewsStorage, edlsCrewsLoggingConfig } from "./edls/crews";
import { type EdlsAssignmentsStorage, createEdlsAssignmentsStorage, edlsAssignmentsLoggingConfig } from "./edls/assignments";
import { type WorkerEdlsStorage, createWorkerEdlsStorage, workerEdlsLoggingConfig } from "./edls/workers";
import { type EdlsWorkerDirectoryStorage, createEdlsWorkerDirectoryStorage } from "./edls/worker-directory";
import { type WorkerDispatchEligDenormStorage, createWorkerDispatchEligDenormStorage } from "./dispatch/worker-elig-denorm";
import { type RawSqlStorage, createRawSqlStorage } from "./raw-sql";
import { type ReadOnlyStorage, createReadOnlyStorage } from "./read-only";
import { type BtuPoliticalStorage, createBtuPoliticalStorage, btuPoliticalLoggingConfig } from "./sitespecific/btu/political";
import { type WcCacheStorage, createWcCacheStorage } from "./wc-cache";
import { type WcStatsStorage, createWcStatsStorage } from "./wc-stats";
import { type WsStatsStorage, createWsStatsStorage } from "./ws-stats";
import { type CompanyStorage, createCompanyStorage, companyLoggingConfig, type EmployerCompanyStorage, createEmployerCompanyStorage, employerCompanyLoggingConfig } from "./employers/companies";
import { type ContractStorage, createContractStorage, contractLoggingConfig } from "./contract";
import { type ContactLinkStorage, createContactLinkStorage } from "./contact-links";
import { type CommTagsStorage, createCommTagsStorage, commTagsLoggingConfig } from "./comm-tags";
import { type CommStorage, createCommStorage, commLoggingConfig } from "./comm";
import { type GrievanceStorage, createGrievanceStorage, grievanceLoggingConfig } from "./grievances/grievances";
import {
  type GrievanceSettlementStorage,
  createGrievanceSettlementStorage,
  grievanceSettlementLoggingConfig,
} from "./grievances/grievance-settlements";
import {
  type EntityFilesStorage,
  createEntityFilesStorage,
  entityFilesLoggingConfig,
} from "./entity-files";
import {
  type GrievanceStatusHistoryStorage,
  createGrievanceStatusHistoryStorage,
  grievanceStatusHistoryLoggingConfig,
} from "./grievances/grievance-status-history";
import {
  type GrievanceContractStorage,
  createGrievanceContractStorage,
  grievanceContractLoggingConfig,
} from "./grievances/grievance-contract-links";
import {
  type GrievanceTimelineTemplateStorage,
  createGrievanceTimelineTemplateStorage,
  grievanceTimelineTemplateLoggingConfig,
} from "./grievances/grievance-timeline-templates";
import { withStorageLogging, type StorageLoggingConfig } from "./middleware/logging";
import { db } from "./db";
import { employers, workers, contacts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { type AdvisoryLockStorage, createAdvisoryLockStorage } from "./advisory-lock";
import { type WsClientStorage, type WsClientGrantStorage, type WsClientCredentialStorage, type WsClientIpRuleStorage, createWsClientStorage, createWsClientGrantStorage, createWsClientCredentialStorage, createWsClientIpRuleStorage, wsClientLoggingConfig, wsClientGrantLoggingConfig, wsClientCredentialLoggingConfig, wsClientIpRuleLoggingConfig } from "./webservices";
import { type AuthIdentitiesStorage, createAuthIdentitiesStorage, authIdentitiesLoggingConfig } from "./auth-identities";
import { type LetterTemplateStorage, createLetterTemplateStorage, letterTemplateLoggingConfig } from "./letter-templates";

export interface IStorage {
  workerCommsCompliance: WorkerCommsComplianceStorage;
  variables: VariableStorage;
  users: UserStorage;
  workers: WorkerStorage;
  freemanEdlsFullReset: FreemanEdlsFullResetStorage;
  employers: EmployerStorage;
  contacts: ContactsStorage;
  trustBenefits: TrustBenefitStorage;
  trustProviders: TrustProviderStorage;
  trustProviderContacts: TrustProviderContactStorage;
  trust: { wmb: TrustWmbStorage };
  trustWmbEvents: TrustWmbEventsStorage;
  workerBenefitRoleHistory: WorkerBenefitRoleHistoryStorage;
  workerIds: WorkerIdStorage;
  bookmarks: BookmarkStorage;
  ledger: LedgerStorageWithPaymentMethods;
  employerContacts: EmployerContactStorage;
  wizards: WizardStorage;
  wizardFeedMappings: WizardFeedMappingStorage;
  wizardEmployerMonthly: WizardEmployerMonthlyStorage;
  wizardEmploymentStatusMappings: WizardEmploymentStatusMappingStorage;
  files: FileStorage;
  entityFiles: EntityFilesStorage;
  jobRuns: JobRunStorage;
  pluginConfigs: PluginConfigStorage;
  denorm: DenormStorage;
  workerMshDenorm: WorkerMshDenormStorage;
  workerBadgesDenorm: WorkerBadgesDenormStorage;
  workerWshDenorm: WorkerWshDenormStorage;
  workerEmploymentDenorm: WorkerEmploymentDenormStorage;
  ebs: EbsStorage;
  grievanceNameDenorm: GrievanceNameDenormStorage;
  grievanceStepsDenorm: GrievanceStepsDenormStorage;
  logs: LogsStorage;
  entityMetadataAdmin: EntityMetadataAdminStorage;
  entityMetadataSeed: EntityMetadataSeedStorage;
  workerWsh: WorkerWshStorage;
  workerMsh: WorkerMshStorage;
  workerHours: WorkerHoursStorage;
  policies: PolicyStorage;
  bargainingUnits: BargainingUnitStorage;
  employerPolicyHistory: EmployerPolicyHistoryStorage;
  wmbScanQueue: WmbScanQueueStorage;
  cardcheckDefinitions: CardcheckDefinitionStorage;
  cardchecks: CardcheckStorage;
  esigs: EsigStorage;
  sessions: SessionStorage;
  sessionHistory: SessionHistoryStorage;
  flood: FloodStorage;
  events: EventStorage;
  eventOccurrences: EventOccurrenceStorage;
  eventParticipants: EventParticipantStorage;
  dispatchJobs: DispatchJobStorage;
  dispatchJobGroups: DispatchJobGroupStorage;
  dispatches: DispatchStorage;
  dispatchJobFore: DispatchJobForeStorage;
  dispatchJobFacility: DispatchJobFacilityStorage;
  dispatchJobEmployerContacts: DispatchJobEmployerContactsStorage;
  dispatchJobEvents: DispatchJobEventStorage;
  workerStewardAssignments: WorkerStewardAssignmentStorage;
  btuCsg: BtuCsgStorage;
  btuEmployerMap: BtuEmployerMapStorage;
  btuTerritories: BtuTerritoriesStorage;
  btuSchoolTypes: BtuSchoolTypesStorage;
  btuRegions: BtuRegionsStorage;
  btuSchoolAttributes: BtuSchoolAttributesStorage;
  baoImmediateEligibility: BaoImmediateEligibilityStorage;
  baoEmployerRates: BaoEmployerRatesStorage;
  baoRateSources: BaoRateSourcesStorage;
  baoDistanceCache: BaoDistanceCacheStorage;
  baoBeneficiaries: BaoBeneficiariesStorage;
  baoCobraRates: BaoCobraRatesStorage;
  baoCobraCases: BaoCobraCasesStorage;
  baoNoteTags: BaoNoteTagsStorage;
  baoCases: BaoCasesStorage;
  baoDisabilityCredit: BaoDisabilityCreditStorage;
  baoDpRates: BaoDpRatesStorage;
  baoEeContributionRates: BaoEeContributionRatesStorage;
  baoPremiumRates: BaoPremiumRatesStorage;
  baoPremiumFiles: BaoPremiumFilesStorage;
  baoWithholdingAllocations: BaoWithholdingAllocationsStorage;
  freemanCrewleads: FreemanCrewleadsStorage;
  freemanEdlsMigrateStaging: FreemanEdlsMigrateStagingStorage;
  t631Interviews: T631InterviewsStorage;
  workerBans: WorkerBanStorage;
  workerIdentityReview: WorkerIdentityReviewStorage;
  workerSsnIdentity: WorkerSsnIdentityStorage;
  contactNames: ContactNameStorage;
  entityNotes: EntityNotesStorage;
  workerDispatchDnc: WorkerDispatchDncStorage;
  workerDispatchDepartments: WorkerDispatchDepartmentStorage;
  dispatchJobDepartments: DispatchJobDepartmentStorage;
  workerSkills: WorkerSkillStorage;
  workerTos: WorkerTosStorage;
  workerAat: WorkerAatStorage;
  workerCertifications: WorkerCertificationStorage;
  workerRatings: WorkerRatingStorage;
  workerRelations: WorkerRelationsStorage;
  workerTrustElections: WorkerTrustElectionsStorage;
  openEnrollmentWindows: OpenEnrollmentWindowsStorage;
  trustBenefitEligibilityExemptions: TrustBenefitEligibilityExemptionsStorage;
  edlsSheets: EdlsSheetsStorage;
  edlsCrews: EdlsCrewsStorage;
  edlsAssignments: EdlsAssignmentsStorage;
  workerEdls: WorkerEdlsStorage;
  edlsWorkerDirectory: EdlsWorkerDirectoryStorage;
  snapshots: SnapshotsStorage;
  authIdentities: AuthIdentitiesStorage;
  workerDispatchEligDenorm: WorkerDispatchEligDenormStorage;
  rawSql: RawSqlStorage;
  advisoryLock: AdvisoryLockStorage;
  readOnly: ReadOnlyStorage;
  wsClients: WsClientStorage;
  wsClientGrants: WsClientGrantStorage;
  wsClientCredentials: WsClientCredentialStorage;
  wsClientIpRules: WsClientIpRuleStorage;
  wcCache: WcCacheStorage;
  wcStats: WcStatsStorage;
  wsStats: WsStatsStorage;
  btuPolitical: BtuPoliticalStorage;
  companies: CompanyStorage;
  employerCompanies: EmployerCompanyStorage;
  contracts: ContractStorage;
  sftpClientDestinations: SftpClientDestinationStorage;
  businessCalendars: BusinessCalendarStorage;
  helps: HelpStorage;
  bulkMessages: BulkMessageStorage;
  bulkMessagesEmail: BulkMessagesEmailStorage;
  bulkMessagesSms: BulkMessagesSmsStorage;
  bulkMessagesPostal: BulkMessagesPostalStorage;
  bulkMessagesInapp: BulkMessagesInappStorage;
  bulkParticipants: BulkParticipantStorage;
  bulkTokens: BulkTokensStorage;
  facilities: FacilityStorage;
  gbhetPension: GbhetPensionStorage;
  contactLinks: ContactLinkStorage;
  commTags: CommTagsStorage;
  comm: CommStorage;
  grievances: GrievanceStorage;
  letterTemplates: LetterTemplateStorage;
  grievanceStatusHistory: GrievanceStatusHistoryStorage;
  grievanceTimelineTemplates: GrievanceTimelineTemplateStorage;
  grievanceSettlements: GrievanceSettlementStorage;
  grievanceContracts: GrievanceContractStorage;
}

export class DatabaseStorage implements IStorage {
  workerCommsCompliance = createWorkerCommsComplianceStorage();
  variables: VariableStorage;
  users: UserStorage;
  workers: WorkerStorage;
  freemanEdlsFullReset: FreemanEdlsFullResetStorage;
  employers: EmployerStorage;
  contacts: ContactsStorage;
  trustBenefits: TrustBenefitStorage;
  trustProviders: TrustProviderStorage;
  trustProviderContacts: TrustProviderContactStorage;
  trust: { wmb: TrustWmbStorage };
  trustWmbEvents: TrustWmbEventsStorage;
  workerBenefitRoleHistory: WorkerBenefitRoleHistoryStorage;
  workerIds: WorkerIdStorage;
  bookmarks: BookmarkStorage;
  ledger: LedgerStorageWithPaymentMethods;
  employerContacts: EmployerContactStorage;
  wizards: WizardStorage;
  wizardFeedMappings: WizardFeedMappingStorage;
  wizardEmployerMonthly: WizardEmployerMonthlyStorage;
  wizardEmploymentStatusMappings: WizardEmploymentStatusMappingStorage;
  files: FileStorage;
  entityFiles: EntityFilesStorage;
  jobRuns: JobRunStorage;
  pluginConfigs: PluginConfigStorage;
  denorm: DenormStorage;
  workerMshDenorm: WorkerMshDenormStorage;
  workerBadgesDenorm: WorkerBadgesDenormStorage;
  workerWshDenorm: WorkerWshDenormStorage;
  workerEmploymentDenorm: WorkerEmploymentDenormStorage;
  ebs: EbsStorage;
  grievanceNameDenorm: GrievanceNameDenormStorage;
  grievanceStepsDenorm: GrievanceStepsDenormStorage;
  logs: LogsStorage;
  entityMetadataAdmin: EntityMetadataAdminStorage;
  entityMetadataSeed: EntityMetadataSeedStorage;
  workerWsh: WorkerWshStorage;
  workerMsh: WorkerMshStorage;
  workerHours: WorkerHoursStorage;
  policies: PolicyStorage;
  bargainingUnits: BargainingUnitStorage;
  employerPolicyHistory: EmployerPolicyHistoryStorage;
  wmbScanQueue: WmbScanQueueStorage;
  cardcheckDefinitions: CardcheckDefinitionStorage;
  cardchecks: CardcheckStorage;
  esigs: EsigStorage;
  sessions: SessionStorage;
  sessionHistory: SessionHistoryStorage;
  flood: FloodStorage;
  events: EventStorage;
  eventOccurrences: EventOccurrenceStorage;
  eventParticipants: EventParticipantStorage;
  dispatchJobs: DispatchJobStorage;
  dispatchJobGroups: DispatchJobGroupStorage;
  dispatches: DispatchStorage;
  dispatchJobFore: DispatchJobForeStorage;
  dispatchJobFacility: DispatchJobFacilityStorage;
  dispatchJobEmployerContacts: DispatchJobEmployerContactsStorage;
  dispatchJobEvents: DispatchJobEventStorage;
  workerStewardAssignments: WorkerStewardAssignmentStorage;
  btuCsg: BtuCsgStorage;
  btuEmployerMap: BtuEmployerMapStorage;
  btuTerritories: BtuTerritoriesStorage;
  btuSchoolTypes: BtuSchoolTypesStorage;
  btuRegions: BtuRegionsStorage;
  btuSchoolAttributes: BtuSchoolAttributesStorage;
  baoImmediateEligibility: BaoImmediateEligibilityStorage;
  baoEmployerRates: BaoEmployerRatesStorage;
  baoRateSources: BaoRateSourcesStorage;
  baoDistanceCache: BaoDistanceCacheStorage;
  baoBeneficiaries: BaoBeneficiariesStorage;
  baoCobraRates: BaoCobraRatesStorage;
  baoCobraCases: BaoCobraCasesStorage;
  baoNoteTags: BaoNoteTagsStorage;
  baoCases: BaoCasesStorage;
  baoDisabilityCredit: BaoDisabilityCreditStorage;
  baoDpRates: BaoDpRatesStorage;
  baoEeContributionRates: BaoEeContributionRatesStorage;
  baoPremiumRates: BaoPremiumRatesStorage;
  baoPremiumFiles: BaoPremiumFilesStorage;
  baoWithholdingAllocations: BaoWithholdingAllocationsStorage;
  freemanCrewleads: FreemanCrewleadsStorage;
  freemanEdlsMigrateStaging: FreemanEdlsMigrateStagingStorage;
  t631Interviews: T631InterviewsStorage;
  workerBans: WorkerBanStorage;
  workerIdentityReview: WorkerIdentityReviewStorage;
  workerSsnIdentity: WorkerSsnIdentityStorage;
  contactNames: ContactNameStorage;
  entityNotes: EntityNotesStorage;
  workerDispatchDnc: WorkerDispatchDncStorage;
  workerDispatchDepartments: WorkerDispatchDepartmentStorage;
  dispatchJobDepartments: DispatchJobDepartmentStorage;
  workerSkills: WorkerSkillStorage;
  workerTos: WorkerTosStorage;
  workerAat: WorkerAatStorage;
  workerCertifications: WorkerCertificationStorage;
  workerRatings: WorkerRatingStorage;
  workerRelations: WorkerRelationsStorage;
  workerTrustElections: WorkerTrustElectionsStorage;
  openEnrollmentWindows: OpenEnrollmentWindowsStorage;
  trustBenefitEligibilityExemptions: TrustBenefitEligibilityExemptionsStorage;
  edlsSheets: EdlsSheetsStorage;
  edlsCrews: EdlsCrewsStorage;
  edlsAssignments: EdlsAssignmentsStorage;
  workerEdls: WorkerEdlsStorage;
  edlsWorkerDirectory: EdlsWorkerDirectoryStorage;
  snapshots: SnapshotsStorage;
  authIdentities: AuthIdentitiesStorage;
  workerDispatchEligDenorm: WorkerDispatchEligDenormStorage;
  rawSql: RawSqlStorage;
  advisoryLock: AdvisoryLockStorage;
  readOnly: ReadOnlyStorage;
  wsClients: WsClientStorage;
  wsClientGrants: WsClientGrantStorage;
  wsClientCredentials: WsClientCredentialStorage;
  wsClientIpRules: WsClientIpRuleStorage;
  wcCache: WcCacheStorage;
  wcStats: WcStatsStorage;
  wsStats: WsStatsStorage;
  btuPolitical: BtuPoliticalStorage;
  companies: CompanyStorage;
  employerCompanies: EmployerCompanyStorage;
  contracts: ContractStorage;
  sftpClientDestinations: SftpClientDestinationStorage;
  businessCalendars: BusinessCalendarStorage;
  helps: HelpStorage;
  bulkMessages: BulkMessageStorage;
  bulkMessagesEmail: BulkMessagesEmailStorage;
  bulkMessagesSms: BulkMessagesSmsStorage;
  bulkMessagesPostal: BulkMessagesPostalStorage;
  bulkMessagesInapp: BulkMessagesInappStorage;
  bulkParticipants: BulkParticipantStorage;
  bulkTokens: BulkTokensStorage;
  facilities: FacilityStorage;
  gbhetPension: GbhetPensionStorage;
  contactLinks: ContactLinkStorage;
  commTags: CommTagsStorage;
  comm: CommStorage;
  grievances: GrievanceStorage;
  letterTemplates: LetterTemplateStorage;
  grievanceStatusHistory: GrievanceStatusHistoryStorage;
  grievanceTimelineTemplates: GrievanceTimelineTemplateStorage;
  grievanceSettlements: GrievanceSettlementStorage;
  grievanceContracts: GrievanceContractStorage;

  constructor() {
    this.variables = withStorageLogging(
      createVariableStorage(),
      variableLoggingConfig,
    );
    // Create contacts storage with logging for sub-storages
    const contactsBase = createContactsStorage(addressLoggingConfig, phoneNumberLoggingConfig);
    // Apply logging to contact methods and preserve sub-storages
    const contactsWithLogging = withStorageLogging(contactsBase, contactLoggingConfig);
    this.contacts = {
      ...contactsWithLogging,
      addresses: contactsBase.addresses,
      phoneNumbers: contactsBase.phoneNumbers,
    };
    this.users = withStorageLogging(createUserStorage(this.contacts), userLoggingConfig);
    this.workers = withStorageLogging(
      createWorkerStorage(this.contacts),
      workerLoggingConfig,
    );
    this.freemanEdlsFullReset = createFreemanEdlsFullResetStorage();
    this.employers = withStorageLogging(createEmployerStorage(), employerLoggingConfig);
    
    this.trustBenefits = withStorageLogging(
      createTrustBenefitStorage(),
      trustBenefitLoggingConfig,
    );
    this.trustProviders = createTrustProviderStorage();
    this.trust = {
      wmb: withStorageLogging(createTrustWmbStorage(), trustWmbLoggingConfig),
    };
    this.trustWmbEvents = createTrustWmbEventsStorage();
    this.workerBenefitRoleHistory = createWorkerBenefitRoleHistoryStorage();
    this.trustProviderContacts = withStorageLogging(
      createTrustProviderContactStorage(this.contacts),
      trustProviderContactLoggingConfig,
    );
    this.workerIds = withStorageLogging(
      createWorkerIdStorage(),
      workerIdLoggingConfig,
    );
    this.bookmarks = withStorageLogging(
      createBookmarkStorage(),
      bookmarkLoggingConfig,
    );
    this.ledger = {
      ...createLedgerStorage(
        ledgerAccountLoggingConfig,
        undefined,
        ledgerPaymentLoggingConfig,
        undefined,
        ledgerPaymentBatchLoggingConfig,
      ),
      paymentMethods: withStorageLogging(
        createPaymentMethodStorage(),
        paymentMethodLoggingConfig,
      ),
      gatewayCustomers: withStorageLogging(
        createGatewayCustomerStorage(),
        gatewayCustomerLoggingConfig,
      ),
      paymentAttempts: createPaymentAttemptStorage(),
    };
    this.employerContacts = withStorageLogging(
      createEmployerContactStorage(this.contacts),
      employerContactLoggingConfig,
    );
    this.wizards = withStorageLogging(
      createWizardStorage(),
      wizardLoggingConfig,
    );
    this.wizardFeedMappings = withStorageLogging(
      createWizardFeedMappingStorage(),
      wizardFeedMappingLoggingConfig,
    );
    this.wizardEmployerMonthly = createWizardEmployerMonthlyStorage();
    this.wizardEmploymentStatusMappings = withStorageLogging(
      createWizardEmploymentStatusMappingStorage(),
      wizardEmploymentStatusMappingLoggingConfig,
    );
    this.files = withStorageLogging(createFileStorage(), fileLoggingConfig);
    this.entityFiles = withStorageLogging(
      createEntityFilesStorage(),
      entityFilesLoggingConfig,
    );
    this.jobRuns = createJobRunStorage();
    this.pluginConfigs = withAuditedPluginConfigBulkOperations(
      withStorageLogging(
        createPluginConfigStorage(),
        pluginConfigLoggingConfig,
      ),
    );
    // No logging for denorm - high-volume internal workflow state churn.
    this.denorm = createDenormStorage();
    this.workerMshDenorm = createWorkerMshDenormStorage();
    this.workerBadgesDenorm = createWorkerBadgesDenormStorage();
    this.workerWshDenorm = createWorkerWshDenormStorage();
    this.workerEmploymentDenorm = createWorkerEmploymentDenormStorage();
    // No logging for ebs - internal scheduled-event churn maintained by plugins.
    this.ebs = createEbsStorage();
    this.grievanceNameDenorm = createGrievanceNameDenormStorage();
    this.grievanceStepsDenorm = createGrievanceStepsDenormStorage();
    this.logs = createLogsStorage();
    this.entityMetadataAdmin = createEntityMetadataAdminStorage();
    this.entityMetadataSeed = createEntityMetadataSeedStorage();

    // No logging for wmb scan queue - high-volume internal state changes
    // Actual benefit changes are logged via the benefits-scan service
    this.wmbScanQueue = createWmbScanQueueStorage();

    this.workerWsh = withStorageLogging(
      createWorkerWshStorage(
        async (workerId: string) => {
          await this.wmbScanQueue.invalidateWorkerScans(workerId);
        },
      ),
      workerWshLoggingConfig,
    );
    this.workerMsh = withStorageLogging(
      createWorkerMshStorage(
        async (workerId: string) => {
          await this.wmbScanQueue.invalidateWorkerScans(workerId);
        }
      ),
      workerMshLoggingConfig
    );
    this.workerHours = withStorageLogging(
      createWorkerHoursStorage(
        async (workerId: string) => {
          await this.wmbScanQueue.invalidateWorkerScans(workerId);
        },
      ),
      workerHoursLoggingConfig,
    );

    this.policies = withStorageLogging(
      createPolicyStorage(this.pluginConfigs),
      policyLoggingConfig,
    );
    this.bargainingUnits = withStorageLogging(
      createBargainingUnitStorage(),
      bargainingUnitLoggingConfig,
    );
    this.employerPolicyHistory = withStorageLogging(
      createEmployerPolicyHistoryStorage(
        this.employers.updateEmployerPolicy.bind(this.employers),
      ),
      employerPolicyHistoryLoggingConfig,
    );
    this.cardcheckDefinitions = withStorageLogging(
      createCardcheckDefinitionStorage(),
      cardcheckDefinitionLoggingConfig,
    );
    this.cardchecks = withStorageLogging(
      createCardcheckStorage(),
      cardcheckLoggingConfig,
    );
    this.esigs = withStorageLogging(
      createEsigStorage(),
      esigLoggingConfig,
    );
    setCardcheckStorageDeps({
      getFileById: this.files.getById.bind(this.files),
      updateFile: this.files.update.bind(this.files),
      createEsig: this.esigs.createEsig.bind(this.esigs),
    });
    this.sessions = withStorageLogging(
      createSessionStorage(),
      sessionLoggingConfig,
    );
    // Internal observations: no audit logging and no entity metadata.
    this.sessionHistory = createSessionHistoryStorage();
    this.flood = createFloodStorage();
    this.events = withStorageLogging(createEventStorage(), eventLoggingConfig);
    this.eventOccurrences = withStorageLogging(createEventOccurrenceStorage(), eventOccurrenceLoggingConfig);
    this.eventParticipants = withStorageLogging(createEventParticipantStorage(), eventParticipantLoggingConfig);
    this.dispatchJobs = withStorageLogging(createDispatchJobStorage(), dispatchJobLoggingConfig);
    this.dispatchJobGroups = withStorageLogging(createDispatchJobGroupStorage(), dispatchJobGroupLoggingConfig);
    this.dispatches = withStorageLogging(createDispatchStorage(), dispatchLoggingConfig);
    this.dispatchJobFore = withStorageLogging(createDispatchJobForeStorage(), dispatchJobForeLoggingConfig);
    this.dispatchJobFacility = withStorageLogging(createDispatchJobFacilityStorage(), dispatchJobFacilityLoggingConfig);
    this.dispatchJobEmployerContacts = withStorageLogging(createDispatchJobEmployerContactsStorage(), dispatchJobEmployerContactsLoggingConfig);
    // No logging for dispatchJobEvents - written only by the dispatch_job_event denorm plugin (internal sync churn).
    this.dispatchJobEvents = createDispatchJobEventStorage();
    this.workerStewardAssignments = withStorageLogging(createWorkerStewardAssignmentStorage(), workerStewardAssignmentLoggingConfig);
    this.btuCsg = withStorageLogging(createBtuCsgStorage(), btuCsgLoggingConfig);
    this.btuEmployerMap = withStorageLogging(createBtuEmployerMapStorage(), btuEmployerMapLoggingConfig);
    this.btuTerritories = createBtuTerritoriesStorage();
    this.btuSchoolTypes = createBtuSchoolTypesStorage();
    this.btuRegions = createBtuRegionsStorage();
    this.btuSchoolAttributes = createBtuSchoolAttributesStorage();
    this.baoImmediateEligibility = withStorageLogging(
      createBaoImmediateEligibilityStorage(),
      baoImmediateEligibilityLoggingConfig,
    );
    this.baoEmployerRates = withStorageLogging(
      createBaoEmployerRatesStorage(),
      baoEmployerRatesLoggingConfig,
    );
    this.baoRateSources = withStorageLogging(
      createBaoRateSourcesStorage(),
      baoRateSourcesLoggingConfig,
    );
    this.baoDistanceCache = withStorageLogging(
      createBaoDistanceCacheStorage(),
      baoDistanceCacheLoggingConfig,
    );
    this.baoBeneficiaries = withStorageLogging(
      createBaoBeneficiariesStorage(this.workers),
      baoBeneficiariesLoggingConfig,
    );
    this.baoCobraRates = withStorageLogging(
      createBaoCobraRatesStorage(),
      baoCobraRatesLoggingConfig,
    );
    this.baoCobraCases = withStorageLogging(
      createBaoCobraCasesStorage(),
      baoCobraCasesLoggingConfig,
    );
    this.baoNoteTags = withStorageLogging(
      createBaoNoteTagsStorage(),
      baoNoteTagsLoggingConfig,
    );
    this.baoCases = createBaoCasesStorage();
    this.baoDisabilityCredit = createBaoDisabilityCreditStorage();
    this.baoDpRates = withStorageLogging(
      createBaoDpRatesStorage(),
      baoDpRatesLoggingConfig,
    );
    this.baoEeContributionRates = withStorageLogging(
      createBaoEeContributionRatesStorage(),
      baoEeContributionRatesLoggingConfig,
    );
    this.baoPremiumRates = withStorageLogging(
      createBaoPremiumRatesStorage(),
      baoPremiumRatesLoggingConfig,
    );
    this.baoPremiumFiles = withStorageLogging(
      createBaoPremiumFilesStorage(),
      baoPremiumFilesLoggingConfig,
    );
    this.baoWithholdingAllocations = withStorageLogging(
      createBaoWithholdingAllocationsStorage(),
      baoWithholdingAllocationsLoggingConfig,
    );
    this.freemanCrewleads = withStorageLogging(
      createFreemanCrewleadsStorage(),
      freemanCrewleadsLoggingConfig,
    );
    // Unlogged on purpose: this is a bulk copy of legacy rows into a staging
    // table, and per-row audit entries for a sweep would bury the log.
    this.freemanEdlsMigrateStaging = createFreemanEdlsMigrateStagingStorage();
    this.t631Interviews = withStorageLogging(
      createT631InterviewsStorage(),
      t631InterviewsLoggingConfig,
    );
    this.workerBans = withStorageLogging(createWorkerBanStorage(), workerBanLoggingConfig);
    this.workerIdentityReview = withStorageLogging(createWorkerIdentityReviewStorage(), workerIdentityReviewLoggingConfig);
    this.workerSsnIdentity = withStorageLogging(createWorkerSsnIdentityStorage(), workerSsnIdentityLoggingConfig);
    this.contactNames = withStorageLogging(createContactNameStorage(), contactNameLoggingConfig);
    this.entityNotes = withStorageLogging(createEntityNotesStorage(), entityNotesLoggingConfig);
    this.workerDispatchDnc = withStorageLogging(createWorkerDispatchDncStorage(), workerDispatchDncLoggingConfig);
    this.workerDispatchDepartments = withStorageLogging(createWorkerDispatchDepartmentStorage(), workerDispatchDepartmentLoggingConfig);
    this.dispatchJobDepartments = createDispatchJobDepartmentStorage();
    this.workerSkills = withStorageLogging(createWorkerSkillStorage(), workerSkillLoggingConfig);
    this.workerTos = withStorageLogging(createWorkerTosStorage(), workerTosLoggingConfig);
    this.workerAat = withStorageLogging(createWorkerAatStorage(), workerAatLoggingConfig);
    this.workerCertifications = withStorageLogging(
      createWorkerCertificationStorage({ workerSkills: this.workerSkills }), 
      workerCertificationLoggingConfig
    );
    this.workerRatings = withStorageLogging(createWorkerRatingStorage(), workerRatingLoggingConfig);
    this.workerRelations = withStorageLogging(createWorkerRelationsStorage(), workerRelationsLoggingConfig);
    this.workerTrustElections = withStorageLogging(createWorkerTrustElectionsStorage(), workerTrustElectionsLoggingConfig);
    this.openEnrollmentWindows = createOpenEnrollmentWindowsStorage();
    this.trustBenefitEligibilityExemptions = withStorageLogging(createTrustBenefitEligibilityExemptionsStorage(), trustBenefitEligibilityExemptionsLoggingConfig);
    this.edlsSheets = withStorageLogging(createEdlsSheetsStorage(), edlsSheetsLoggingConfig);
    this.edlsCrews = withStorageLogging(createEdlsCrewsStorage(), edlsCrewsLoggingConfig);
    this.edlsAssignments = withStorageLogging(createEdlsAssignmentsStorage(), edlsAssignmentsLoggingConfig);
    this.workerEdls = withStorageLogging(createWorkerEdlsStorage(), workerEdlsLoggingConfig);
    this.edlsWorkerDirectory = createEdlsWorkerDirectoryStorage();
    this.snapshots = withStorageLogging(createSnapshotsStorage(), snapshotsLoggingConfig);
    this.authIdentities = withStorageLogging(createAuthIdentitiesStorage(), authIdentitiesLoggingConfig);
    this.workerDispatchEligDenorm = createWorkerDispatchEligDenormStorage();
    this.rawSql = createRawSqlStorage();
    this.advisoryLock = createAdvisoryLockStorage();
    this.readOnly = createReadOnlyStorage();
    this.wsClients = withStorageLogging(createWsClientStorage(), wsClientLoggingConfig);
    this.wsClientGrants = withStorageLogging(createWsClientGrantStorage(), wsClientGrantLoggingConfig);
    this.wsClientCredentials = withStorageLogging(
      createWsClientCredentialStorage(),
      wsClientCredentialLoggingConfig
    );
    this.wsClientIpRules = withStorageLogging(createWsClientIpRuleStorage(), wsClientIpRuleLoggingConfig);
    this.wcCache = createWcCacheStorage();
    this.wcStats = createWcStatsStorage();
    this.wsStats = createWsStatsStorage();
    this.btuPolitical = withStorageLogging(createBtuPoliticalStorage(), btuPoliticalLoggingConfig);
    this.companies = withStorageLogging(createCompanyStorage(), companyLoggingConfig);
    this.employerCompanies = withStorageLogging(createEmployerCompanyStorage(), employerCompanyLoggingConfig);
    this.contracts = withStorageLogging(createContractStorage(), contractLoggingConfig);
    this.sftpClientDestinations = withStorageLogging(
      createSftpClientDestinationStorage(),
      sftpClientDestinationLoggingConfig
    );
    this.businessCalendars = createBusinessCalendarStorage();
    this.letterTemplates = withStorageLogging(
      createLetterTemplateStorage(),
      letterTemplateLoggingConfig,
    );
    this.helps = createHelpStorage();
    this.bulkMessages = withStorageLogging(
      createBulkMessageStorage(),
      bulkMessageLoggingConfig
    );
    this.bulkMessagesEmail = withStorageLogging(
      createBulkMessagesEmailStorage(),
      bulkMessagesEmailLoggingConfig
    );
    this.bulkMessagesSms = withStorageLogging(
      createBulkMessagesSmsStorage(),
      bulkMessagesSmsLoggingConfig
    );
    this.bulkMessagesPostal = withStorageLogging(
      createBulkMessagesPostalStorage(),
      bulkMessagesPostalLoggingConfig
    );
    this.bulkMessagesInapp = withStorageLogging(
      createBulkMessagesInappStorage(),
      bulkMessagesInappLoggingConfig
    );
    this.bulkParticipants = withStorageLogging(
      createBulkParticipantStorage(),
      bulkParticipantLoggingConfig
    );
    this.bulkTokens = createBulkTokensStorage();
    this.facilities = withStorageLogging(createFacilityStorage(this.contacts), facilityLoggingConfig);
    this.gbhetPension = createGbhetPensionStorage();
    this.contactLinks = createContactLinkStorage();
    this.commTags = withStorageLogging(
      createCommTagsStorage({
        resolveCommLabel: (id) => this.comm.getLogLabel(id),
      }),
      commTagsLoggingConfig,
    );
    const rawComm = createCommStorage(this.commTags);
    const baseComm = withStorageLogging(rawComm, commLoggingConfig);
    const commTags = this.commTags;
    this.comm = withStorageLogging(
      {
        ...baseComm,
        async updateWithTags(id: string, data: Partial<import("@shared/schema").InsertComm>, tagIds?: string[]) {
          return runInTransaction(async () => {
            // Use the unwrapped rawComm here so the inner updateComm
            // does NOT emit its own log line — the orchestrator-level
            // log below is the single high-level summary for this
            // edit. Calling baseComm.updateComm would double-log.
            let updated;
            if (data && Object.keys(data).length > 0) {
              updated = await rawComm.updateComm(id, data);
            } else {
              updated = await rawComm.getComm(id);
            }
            if (!updated) return undefined;
            if (tagIds !== undefined) {
              await commTags.setTags(id, tagIds);
            }
            return updated;
          });
        },
      },
      {
        module: 'comm',
        table: 'comm',
        methods: {
          updateWithTags: {
            enabled: true,
            getEntityId: (args) => args[0],
            before: async (args, storage) => {
              const id = args[0];
              const data = (args[1] ?? {}) as Record<string, unknown>;
              const tagIds = args[2];
              const c = data.status !== undefined ? await storage.getComm(id) : undefined;
              const tags = tagIds !== undefined ? await commTags.listForComm(id) : [];
              return { status: c?.status, tags };
            },
            after: async (args, result, storage) => {
              const id = args[0];
              const data = (args[1] ?? {}) as Record<string, unknown>;
              const tagIds = args[2];
              const status =
                data.status !== undefined
                  ? (result?.status ?? (await storage.getComm(id))?.status)
                  : undefined;
              const tags = tagIds !== undefined ? await commTags.listForComm(id) : [];
              return { status, tags };
            },
            getDescription: async (args, _result, beforeState, afterState, storage) => {
              const id = args[0];
              const label = (await storage.getLogLabel(id)) ?? `comm ${id.slice(0, 8)}`;
              const parts: string[] = [];
              const fromStatus = beforeState?.status;
              const toStatus = afterState?.status;
              if (fromStatus !== toStatus) {
                parts.push(`status ${fromStatus ?? '∅'} → ${toStatus ?? '∅'}`);
              }
              const beforeTags: Array<{ id: string; name: string }> = beforeState?.tags ?? [];
              const afterTags: Array<{ id: string; name: string }> = afterState?.tags ?? [];
              const beforeIds = new Set(beforeTags.map((t) => t.id));
              const afterIds = new Set(afterTags.map((t) => t.id));
              const added = afterTags.filter((t) => !beforeIds.has(t.id)).map((t) => t.name);
              const removed = beforeTags.filter((t) => !afterIds.has(t.id)).map((t) => t.name);
              for (const name of added) parts.push(`+${name}`);
              for (const name of removed) parts.push(`-${name}`);
              if (parts.length === 0) return `Updated ${label} (no changes)`;
              return `Updated ${label}: ${parts.join(', ')}`;
            },
          },
        },
      },
    );
    this.grievances = withStorageLogging(
      createGrievanceStorage(),
      grievanceLoggingConfig,
    );
    this.grievanceStatusHistory = withStorageLogging(
      createGrievanceStatusHistoryStorage(),
      grievanceStatusHistoryLoggingConfig,
    );
    this.grievanceTimelineTemplates = withStorageLogging(
      createGrievanceTimelineTemplateStorage(),
      grievanceTimelineTemplateLoggingConfig,
    );
    this.grievanceSettlements = withStorageLogging(
      createGrievanceSettlementStorage(),
      grievanceSettlementLoggingConfig,
    );
    this.grievanceContracts = withStorageLogging(
      createGrievanceContractStorage(),
      grievanceContractLoggingConfig,
    );
  }
}

export const storage = new DatabaseStorage();
