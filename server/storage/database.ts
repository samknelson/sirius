import { runInTransaction } from "./transaction-context";
import { getStorage } from "./registry";
import { type VariableStorage, createVariableStorageImpl, variableLoggingConfig, variableReadCacheConfig } from "./system/variables";
import { type SnapshotsStorage, createSnapshotsStorage, snapshotsLoggingConfig } from "./system/snapshots";
import { type UserStorage, createUserStorage, userLoggingConfig, userReadCacheConfig } from "./users";
import { type WorkerStorage, createWorkerStorage, workerLoggingConfig, workerReadCacheConfig } from "./workers";
import { type EmployerStorage, createEmployerStorage, employerLoggingConfig, employerReadCacheConfig } from "./employers/employers";
import {
  type ContactsStorage,
  type AddressStorage,
  type PhoneNumberStorage,
  contactStorage,
  addressStorage,
  phoneNumberStorage,
} from "./contacts";
import { type WorkerIdStorage, createWorkerIdStorage, workerIdLoggingConfig } from "./workers/ids";
import {
  type LedgerStorage,
  ledgerAccountStorage,
  ledgerEaStorage,
  ledgerPaymentStorage,
  ledgerPaymentTypeStorage,
  ledgerEntryStorage,
  ledgerInvoiceStorage,
  ledgerPaymentBatchStorage,
  ledgerPaymentBatchAssignmentStorage,
} from "./ledger";
import {
  type PaymentMethodStorage,
  paymentMethodStorage,
} from "./ledger/payment_methods";
import {
  type GatewayCustomerStorage,
  gatewayCustomerStorage,
} from "./ledger/gateway_customers";
import { type PaymentAttemptStorage, paymentAttemptStorage } from "./ledger/payment_attempts";

type LedgerStorageWithPaymentMethods = LedgerStorage & {
  paymentMethods: PaymentMethodStorage;
  gatewayCustomers: GatewayCustomerStorage;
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
  wizardReadCacheConfig,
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
  createPluginConfigStorageImpl,
  pluginConfigLoggingConfig,
  pluginConfigReadCacheConfig,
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
import { type MemberStatusScanStorage, createMemberStatusScanStorage } from "./member-status-scan";
import { type WorkerHoursStorage, createWorkerHoursStorageImpl, workerHoursLoggingConfig } from "./worker-hours";
import { type PolicyStorage, createPolicyStorage, policyLoggingConfig } from "./policies";
import { type BargainingUnitStorage, createBargainingUnitStorageImpl, bargainingUnitLoggingConfig } from "./bargaining-units";
import { type BusinessCalendarStorage, createBusinessCalendarStorage } from "./business-calendars";
import { type HelpStorage, createHelpStorage } from "./helps";
import { type TokenEntitiesStorage, createTokenEntitiesStorage } from "./token-entities";
import { type EmployerPolicyHistoryStorage, createEmployerPolicyHistoryStorage, employerPolicyHistoryLoggingConfig } from "./employers/policy-history";
import { notifyWorkerEvidenceChanged } from "./workers/evidence-changed";
import { type EsigStorage, createEsigStorage, esigLoggingConfig } from "./esigs";
import { type SessionStorage, createSessionStorageImpl, sessionLoggingConfig } from "./system/sessions";
import { type ProcessesStorage, createProcessesStorage } from "./system/processes";
import { type FloodStorage, createFloodStorage } from "./system/flood";
import { type EventStorage, createEventStorage, eventLoggingConfig, type EventOccurrenceStorage, createEventOccurrenceStorage, eventOccurrenceLoggingConfig, type EventParticipantStorage, createEventParticipantStorage, eventParticipantLoggingConfig } from "./events";
import { type DispatchJobStorage, createDispatchJobStorageImpl, dispatchJobLoggingConfig, dispatchJobReadCacheConfig } from "./dispatch/jobs";
import { type DispatchJobGroupStorage, createDispatchJobGroupStorage, dispatchJobGroupLoggingConfig } from "./dispatch/job-groups";
import { type FacilityStorage, createFacilityStorage, facilityLoggingConfig } from "./facility/facilities";
import { type DispatchStorage, createDispatchStorageImpl, dispatchLoggingConfig } from "./dispatch/dispatches";
import { type WorkerDispatchStatusStorage, createWorkerDispatchStatusStorageImpl, workerDispatchStatusLoggingConfig } from "./dispatch/worker-status";
import { type DispatchJobFacilityStorage, createDispatchJobFacilityStorageImpl, dispatchJobFacilityLoggingConfig } from "./dispatch/facility";
import { type BtuCsgStorage, createBtuCsgStorage, btuCsgLoggingConfig } from "./sitespecific/btu/csg";
import { type BtuEmployerMapStorage, createBtuEmployerMapStorage, btuEmployerMapLoggingConfig } from "./sitespecific/btu/employer-map";
import { type BtuTerritoriesStorage, createBtuTerritoriesStorage } from "./sitespecific/btu/territories";
import { createComponentStorage, type ComponentStorage } from "../generated/component-storage";
import { type DispatchJobEmployerContactsStorage, createDispatchJobEmployerContactsStorage, dispatchJobEmployerContactsLoggingConfig } from "./dispatch/job-employer-contacts";
import { type BtuSchoolTypesStorage, createBtuSchoolTypesStorage } from "./sitespecific/btu/school-types";
import { type BtuRegionsStorage, createBtuRegionsStorage } from "./sitespecific/btu/regions";
import { type BtuSchoolAttributesStorage, createBtuSchoolAttributesStorage } from "./sitespecific/btu/school-attributes";
import { type WorkerBanStorage, createWorkerBanStorageImpl, workerBanLoggingConfig } from "./worker-bans";
import { type EntityNotesStorage, type EntityNoteWithDetails, createEntityNotesStorageImpl, entityNotesLoggingConfig } from "./entity-notes";
import { type WorkerDispatchEligDenormStorage, createWorkerDispatchEligDenormStorage } from "./dispatch/worker-elig-denorm";
import { type RawSqlStorage, createRawSqlStorage, rawSqlReadCacheConfig } from "./raw-sql";
import { type ReadOnlyStorage, createReadOnlyStorage } from "./read-only";
import { type BtuPoliticalStorage, createBtuPoliticalStorage, btuPoliticalLoggingConfig } from "./sitespecific/btu/political";
import { type WcCacheStorage, createWcCacheStorage } from "./wc-cache";
import { type WcStatsStorage, createWcStatsStorage } from "./wc-stats";
import { type WsStatsStorage, createWsStatsStorage } from "./ws-stats";
import { type CompanyStorage, createCompanyStorage, companyLoggingConfig, type EmployerCompanyStorage, createEmployerCompanyStorageImpl, employerCompanyLoggingConfig } from "./employers/companies";
import { type ContactLinkStorage, createContactLinkStorage } from "./contact-links";
import { type CommTagsStorage, createCommTagsStorageImpl, commTagsLoggingConfig } from "./comm-tags";
import {
  type CommStorage,
  createCommStorageImpl,
  commLoggingConfig,
  type CommSmsStorage,
  createCommSmsStorageImpl,
  type CommSmsOptinStorage,
  createCommSmsOptinStorageImpl,
  type CommEmailStorage,
  createCommEmailStorageImpl,
  type CommEmailOptinStorage,
  createCommEmailOptinStorageImpl,
  type CommPostalStorage,
  createCommPostalStorageImpl,
  type CommPostalOptinStorage,
  createCommPostalOptinStorageImpl,
  type CommInappStorage,
  createCommInappStorageImpl,
} from "./comm";
import {
  type EntityFilesStorage,
  createEntityFilesStorage,
  entityFilesLoggingConfig,
} from "./entity-files";
import { withStorageLogging, type StorageLoggingConfig } from "./middleware/logging";
import { withStorageReadCache } from "./middleware/read-cache";
import { db } from "./db";
import { employers, workers, contacts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { type AdvisoryLockStorage, createAdvisoryLockStorage } from "./advisory-lock";
import { type WsClientStorage, type WsClientGrantStorage, type WsClientCredentialStorage, type WsClientIpRuleStorage, createWsClientStorage, createWsClientGrantStorage, createWsClientCredentialStorage, createWsClientIpRuleStorage, wsClientLoggingConfig, wsClientGrantLoggingConfig, wsClientCredentialLoggingConfig, wsClientIpRuleLoggingConfig } from "./webservices";
import { type AuthIdentitiesStorage, createAuthIdentitiesStorage, authIdentitiesLoggingConfig } from "./auth-identities";
import { type LetterTemplateStorage, createLetterTemplateStorage, letterTemplateLoggingConfig } from "./letter-templates";
import {
  type UnifiedOptionsStorage,
  createUnifiedOptionsStorageImpl,
  unifiedOptionsLoggingConfig,
} from "./unified-options";
import { publishComposedStorage } from "./composed";

export interface IStorage extends ComponentStorage {
  memberStatusScan: MemberStatusScanStorage;
  processes: ProcessesStorage;
  variables: VariableStorage;
  users: UserStorage;
  workers: WorkerStorage;
  employers: EmployerStorage;
  contacts: ContactsStorage;
  workerIds: WorkerIdStorage;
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
  workerWshDenorm: WorkerWshDenormStorage;
  workerEmploymentDenorm: WorkerEmploymentDenormStorage;
  ebs: EbsStorage;
  logs: LogsStorage;
  entityMetadataAdmin: EntityMetadataAdminStorage;
  entityMetadataSeed: EntityMetadataSeedStorage;
  workerWsh: WorkerWshStorage;
  workerMsh: WorkerMshStorage;
  workerHours: WorkerHoursStorage;
  policies: PolicyStorage;
  bargainingUnits: BargainingUnitStorage;
  employerPolicyHistory: EmployerPolicyHistoryStorage;
  esigs: EsigStorage;
  sessions: SessionStorage;
  flood: FloodStorage;
  events: EventStorage;
  eventOccurrences: EventOccurrenceStorage;
  eventParticipants: EventParticipantStorage;
  dispatchJobs: DispatchJobStorage;
  dispatchJobGroups: DispatchJobGroupStorage;
  dispatches: DispatchStorage;
  workerDispatchStatus: WorkerDispatchStatusStorage;
  dispatchJobFacility: DispatchJobFacilityStorage;
  dispatchJobEmployerContacts: DispatchJobEmployerContactsStorage;
  btuCsg: BtuCsgStorage;
  btuEmployerMap: BtuEmployerMapStorage;
  btuTerritories: BtuTerritoriesStorage;
  btuSchoolTypes: BtuSchoolTypesStorage;
  btuRegions: BtuRegionsStorage;
  btuSchoolAttributes: BtuSchoolAttributesStorage;
  workerBans: WorkerBanStorage;
  entityNotes: EntityNotesStorage;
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
  businessCalendars: BusinessCalendarStorage;
  helps: HelpStorage;
  tokenEntities: TokenEntitiesStorage;
  facilities: FacilityStorage;
  contactLinks: ContactLinkStorage;
  commTags: CommTagsStorage;
  comm: CommStorage;
  commSms: CommSmsStorage;
  commSmsOptin: CommSmsOptinStorage;
  commEmail: CommEmailStorage;
  commEmailOptin: CommEmailOptinStorage;
  commPostal: CommPostalStorage;
  commPostalOptin: CommPostalOptinStorage;
  commInapp: CommInappStorage;
  letterTemplates: LetterTemplateStorage;
  options: UnifiedOptionsStorage;
}

export interface DatabaseStorage extends ComponentStorage {}
export class DatabaseStorage implements IStorage {
  memberStatusScan: MemberStatusScanStorage;
  processes: ProcessesStorage;
  variables: VariableStorage;
  users: UserStorage;
  workers: WorkerStorage;
  employers: EmployerStorage;
  contacts: ContactsStorage;
  workerIds: WorkerIdStorage;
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
  workerWshDenorm: WorkerWshDenormStorage;
  workerEmploymentDenorm: WorkerEmploymentDenormStorage;
  ebs: EbsStorage;
  logs: LogsStorage;
  entityMetadataAdmin: EntityMetadataAdminStorage;
  entityMetadataSeed: EntityMetadataSeedStorage;
  workerWsh: WorkerWshStorage;
  workerMsh: WorkerMshStorage;
  workerHours: WorkerHoursStorage;
  policies: PolicyStorage;
  bargainingUnits: BargainingUnitStorage;
  employerPolicyHistory: EmployerPolicyHistoryStorage;
  esigs: EsigStorage;
  sessions: SessionStorage;
  flood: FloodStorage;
  events: EventStorage;
  eventOccurrences: EventOccurrenceStorage;
  eventParticipants: EventParticipantStorage;
  dispatchJobs: DispatchJobStorage;
  dispatchJobGroups: DispatchJobGroupStorage;
  dispatches: DispatchStorage;
  workerDispatchStatus: WorkerDispatchStatusStorage;
  dispatchJobFacility: DispatchJobFacilityStorage;
  dispatchJobEmployerContacts: DispatchJobEmployerContactsStorage;
  btuCsg: BtuCsgStorage;
  btuEmployerMap: BtuEmployerMapStorage;
  btuTerritories: BtuTerritoriesStorage;
  btuSchoolTypes: BtuSchoolTypesStorage;
  btuRegions: BtuRegionsStorage;
  btuSchoolAttributes: BtuSchoolAttributesStorage;
  workerBans: WorkerBanStorage;
  entityNotes: EntityNotesStorage;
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
  businessCalendars: BusinessCalendarStorage;
  helps: HelpStorage;
  tokenEntities: TokenEntitiesStorage;
  facilities: FacilityStorage;
  contactLinks: ContactLinkStorage;
  commTags: CommTagsStorage;
  comm: CommStorage;
  commSms: CommSmsStorage;
  commSmsOptin: CommSmsOptinStorage;
  commEmail: CommEmailStorage;
  commEmailOptin: CommEmailOptinStorage;
  commPostal: CommPostalStorage;
  commPostalOptin: CommPostalOptinStorage;
  commInapp: CommInappStorage;
  letterTemplates: LetterTemplateStorage;
  options: UnifiedOptionsStorage;

  constructor() {
    this.memberStatusScan = createMemberStatusScanStorage();
    Object.assign(this, createComponentStorage());
    this.processes = createProcessesStorage();
    this.variables = withStorageLogging(
      withStorageReadCache(createVariableStorageImpl(), variableReadCacheConfig),
      variableLoggingConfig,
    );
    // Lazy grouped facade over the three independent contact singletons.
    this.contacts = new Proxy({} as ContactsStorage, {
      get(_target, prop) {
        if (prop === "addresses") return getStorage(addressStorage);
        if (prop === "phoneNumbers") return getStorage(phoneNumberStorage);
        const target = getStorage(contactStorage) as unknown as Record<PropertyKey, unknown>;
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
      has(_target, prop) {
        return prop === "addresses" || prop === "phoneNumbers" || prop in getStorage(contactStorage);
      },
      ownKeys() {
        return [...new Set([...Reflect.ownKeys(getStorage(contactStorage)), "addresses", "phoneNumbers"])];
      },
      getOwnPropertyDescriptor(_target, prop) {
        if (prop === "addresses") {
          return { configurable: true, enumerable: true, value: getStorage(addressStorage) };
        }
        if (prop === "phoneNumbers") {
          return { configurable: true, enumerable: true, value: getStorage(phoneNumberStorage) };
        }
        const desc = Object.getOwnPropertyDescriptor(getStorage(contactStorage), prop);
        return desc ? { ...desc, configurable: true } : undefined;
      },
    });
    this.users = withStorageLogging(
      withStorageReadCache(createUserStorage(this.contacts), userReadCacheConfig),
      userLoggingConfig,
    );
    this.workers = withStorageLogging(
      withStorageReadCache(createWorkerStorage(this.contacts), workerReadCacheConfig),
      workerLoggingConfig,
    );
    this.employers = withStorageLogging(
      withStorageReadCache(createEmployerStorage(), employerReadCacheConfig),
      employerLoggingConfig,
    );
    
    this.workerIds = withStorageLogging(
      createWorkerIdStorage(),
      workerIdLoggingConfig,
    );
    this.ledger = {
      get accounts() { return getStorage(ledgerAccountStorage); },
      get ea() { return getStorage(ledgerEaStorage); },
      get payments() { return getStorage(ledgerPaymentStorage); },
      get paymentTypes() { return getStorage(ledgerPaymentTypeStorage); },
      get entries() { return getStorage(ledgerEntryStorage); },
      get invoices() { return getStorage(ledgerInvoiceStorage); },
      get paymentBatches() { return getStorage(ledgerPaymentBatchStorage); },
      get paymentBatchAssignments() { return getStorage(ledgerPaymentBatchAssignmentStorage); },
      get paymentMethods() { return getStorage(paymentMethodStorage); },
      get gatewayCustomers() { return getStorage(gatewayCustomerStorage); },
      get paymentAttempts() { return getStorage(paymentAttemptStorage); },
    };
    this.employerContacts = withStorageLogging(
      createEmployerContactStorage(this.contacts),
      employerContactLoggingConfig,
    );
    this.wizards = withStorageLogging(
      withStorageReadCache(createWizardStorage(), wizardReadCacheConfig),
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
        withStorageReadCache(createPluginConfigStorageImpl(), pluginConfigReadCacheConfig),
        pluginConfigLoggingConfig,
      ),
    );
    // No logging for denorm - high-volume internal workflow state churn.
    this.denorm = createDenormStorage();
    this.workerMshDenorm = createWorkerMshDenormStorage();
    this.workerWshDenorm = createWorkerWshDenormStorage();
    this.workerEmploymentDenorm = createWorkerEmploymentDenormStorage();
    // No logging for ebs - internal scheduled-event churn maintained by plugins.
    this.ebs = createEbsStorage();
    this.logs = createLogsStorage();
    this.entityMetadataAdmin = createEntityMetadataAdminStorage();
    this.entityMetadataSeed = createEntityMetadataSeedStorage();

    this.workerWsh = withStorageLogging(
      createWorkerWshStorage(
        async (workerId: string) => {
          await notifyWorkerEvidenceChanged(workerId);
        },
      ),
      workerWshLoggingConfig,
    );
    this.workerMsh = withStorageLogging(
      createWorkerMshStorage(
        async (workerId: string) => {
          await notifyWorkerEvidenceChanged(workerId);
        }
      ),
      workerMshLoggingConfig
    );
    this.workerHours = withStorageLogging(
      createWorkerHoursStorageImpl(
        async (workerId: string) => {
          await notifyWorkerEvidenceChanged(workerId);
        },
      ),
      workerHoursLoggingConfig,
    );

    this.policies = withStorageLogging(
      createPolicyStorage(this.pluginConfigs),
      policyLoggingConfig,
    );
    this.bargainingUnits = withStorageLogging(
      createBargainingUnitStorageImpl(),
      bargainingUnitLoggingConfig,
    );
    this.employerPolicyHistory = withStorageLogging(
      createEmployerPolicyHistoryStorage(
        this.employers.updateEmployerPolicy.bind(this.employers),
      ),
      employerPolicyHistoryLoggingConfig,
    );
    this.esigs = withStorageLogging(
      createEsigStorage(),
      esigLoggingConfig,
    );
    this.sessions = withStorageLogging(
      createSessionStorageImpl(),
      sessionLoggingConfig,
    );
    // Internal observations: no audit logging and no entity metadata.
    this.flood = createFloodStorage();
    this.events = withStorageLogging(createEventStorage(), eventLoggingConfig);
    this.eventOccurrences = withStorageLogging(createEventOccurrenceStorage(), eventOccurrenceLoggingConfig);
    this.eventParticipants = withStorageLogging(createEventParticipantStorage(), eventParticipantLoggingConfig);
    this.dispatchJobs = withStorageLogging(
      withStorageReadCache(createDispatchJobStorageImpl(), dispatchJobReadCacheConfig),
      dispatchJobLoggingConfig,
    );
    this.dispatchJobGroups = withStorageLogging(createDispatchJobGroupStorage(), dispatchJobGroupLoggingConfig);
    this.dispatches = withStorageLogging(createDispatchStorageImpl(), dispatchLoggingConfig);
    this.workerDispatchStatus = withStorageLogging(createWorkerDispatchStatusStorageImpl(), workerDispatchStatusLoggingConfig);
    this.dispatchJobFacility = withStorageLogging(createDispatchJobFacilityStorageImpl(), dispatchJobFacilityLoggingConfig);
    this.dispatchJobEmployerContacts = withStorageLogging(createDispatchJobEmployerContactsStorage(), dispatchJobEmployerContactsLoggingConfig);
    this.btuCsg = withStorageLogging(createBtuCsgStorage(), btuCsgLoggingConfig);
    this.btuEmployerMap = withStorageLogging(createBtuEmployerMapStorage(), btuEmployerMapLoggingConfig);
    this.btuTerritories = createBtuTerritoriesStorage();
    this.btuSchoolTypes = createBtuSchoolTypesStorage();
    this.btuRegions = createBtuRegionsStorage();
    this.btuSchoolAttributes = createBtuSchoolAttributesStorage();
    this.workerBans = withStorageLogging(createWorkerBanStorageImpl(), workerBanLoggingConfig);
    this.entityNotes = withStorageLogging(createEntityNotesStorageImpl(), entityNotesLoggingConfig);
    this.snapshots = withStorageLogging(createSnapshotsStorage(), snapshotsLoggingConfig);
    this.authIdentities = withStorageLogging(createAuthIdentitiesStorage(), authIdentitiesLoggingConfig);
    this.workerDispatchEligDenorm = createWorkerDispatchEligDenormStorage();
    this.rawSql = withStorageReadCache(createRawSqlStorage(), rawSqlReadCacheConfig);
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
    this.employerCompanies = withStorageLogging(createEmployerCompanyStorageImpl(), employerCompanyLoggingConfig);
    this.businessCalendars = createBusinessCalendarStorage();
    this.letterTemplates = withStorageLogging(
      createLetterTemplateStorage(),
      letterTemplateLoggingConfig,
    );
    this.helps = createHelpStorage();
    // One storage over every options table; the logging config names the
    // table from the type argument. Wrapped here rather than inside the
    // factory so the composition rule holds for it too.
    this.options = withStorageLogging(
      createUnifiedOptionsStorageImpl(),
      unifiedOptionsLoggingConfig,
    );
    this.tokenEntities = createTokenEntitiesStorage();
    this.facilities = withStorageLogging(createFacilityStorage(this.contacts), facilityLoggingConfig);
    this.contactLinks = createContactLinkStorage();
    this.commTags = withStorageLogging(
      createCommTagsStorageImpl({
        resolveCommLabel: (id) => this.comm.getLogLabel(id),
      }),
      commTagsLoggingConfig,
    );
    const rawComm = createCommStorageImpl(this.commTags);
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

    // Per-medium comm records and opt-ins: plain rows under a comm, with no
    // logging config of their own — the comm itself carries the audit line.
    this.commSms = createCommSmsStorageImpl();
    this.commSmsOptin = createCommSmsOptinStorageImpl();
    this.commEmail = createCommEmailStorageImpl();
    this.commEmailOptin = createCommEmailOptinStorageImpl();
    this.commPostal = createCommPostalStorageImpl();
    this.commPostalOptin = createCommPostalOptinStorageImpl();
    this.commInapp = createCommInappStorageImpl();

    // Last: every field above is assigned, so the lazy accessors in
    // ./composed can hand out any of them.
    publishComposedStorage(this);
  }
}

export const storage = new DatabaseStorage();
