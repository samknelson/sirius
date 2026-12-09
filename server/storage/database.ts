import { getStorage } from "./registry";
import { type VariableStorage, variableStorage } from "./system/variables";
import { type SnapshotsStorage, snapshotsStorage } from "./system/snapshots";
import { type UserStorage, userStorage } from "./users";
import { type WorkerStorage, workerStorage } from "./workers";
import { type EmployerStorage, employerStorage } from "./employers/employers";
import {
  type ContactsStorage,
  contactStorage,
  addressStorage,
  phoneNumberStorage,
} from "./contacts";
import { type WorkerIdStorage, workerIdStorage } from "./workers/ids";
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
import {
  type EmployerContactStorage,
  employerContactStorage,
} from "./employers/contacts";
import { type WizardStorage, wizardStorage } from "./wizards";
import {
  type WizardFeedMappingStorage,
  wizardFeedMappingStorage,
} from "./wizard_feed_mappings";
import {
  type WizardEmployerMonthlyStorage,
  wizardEmployerMonthlyStorage,
} from "./wizard_employer_monthly";
import {
  type WizardEmploymentStatusMappingStorage,
  wizardEmploymentStatusMappingStorage,
} from "./wizard-employment-status-mappings";
import { type FileStorage, fileStorage } from "./files";
import { type JobRunStorage, jobRunStorage } from "./system/cron";
import { type PluginConfigStorage, pluginConfigStorage } from "./system/plugin-configs";
import { type DenormStorage, denormStorage } from "./system/denorm";
import {
  type WorkerMshDenormStorage,
  workerMshDenormStorage,
} from "./system/worker-msh-denorm";
import {
  type WorkerEmploymentDenormStorage,
  workerEmploymentDenormStorage,
} from "./system/worker-employment-denorm";
import {
  type WorkerWshDenormStorage,
  workerWshDenormStorage,
} from "./system/worker-wsh-denorm";
import { type EbsStorage, ebsStorage } from "./system/ebs";
import { type LogsStorage, logsStorage } from "./system/logs";
import {
  type EntityMetadataAdminStorage,
  entityMetadataAdminStorage,
} from "./system/entity-metadata-admin";
import {
  type EntityMetadataSeedStorage,
  entityMetadataSeedStorage,
} from "./system/entity-metadata-seed";
import { type WorkerWshStorage, workerWshStorage } from "./worker-wsh";
import { type WorkerMshStorage, workerMshStorage } from "./worker-msh";
import { type MemberStatusScanStorage, memberStatusScanStorage } from "./member-status-scan";
import { type WorkerHoursStorage, workerHoursStorage } from "./worker-hours";
import { type PolicyStorage, policyStorage } from "./policies";
import { type BargainingUnitStorage, bargainingUnitStorage } from "./bargaining-units";
import { type BusinessCalendarStorage, businessCalendarStorage } from "./business-calendars";
import { type HelpStorage, helpStorage } from "./helps";
import { type TokenEntitiesStorage, tokenEntitiesStorage } from "./token-entities";
import {
  type EmployerPolicyHistoryStorage,
  employerPolicyHistoryStorage,
} from "./employers/policy-history";
import { type EsigStorage, esigStorage } from "./esigs";
import { type SessionStorage, sessionStorage } from "./system/sessions";
import { type ProcessesStorage, processesStorage } from "./system/processes";
import { type FloodStorage, floodStorage } from "./system/flood";
import {
  type EventStorage,
  eventStorage,
  type EventOccurrenceStorage,
  eventOccurrenceStorage,
  type EventParticipantStorage,
  eventParticipantStorage,
} from "./events";
import { type DispatchJobStorage, dispatchJobStorage } from "./dispatch/jobs";
import { type DispatchJobGroupStorage, dispatchJobGroupStorage } from "./dispatch/job-groups";
import { type FacilityStorage, facilityStorage } from "./facility/facilities";
import { type DispatchStorage, dispatchStorage } from "./dispatch/dispatches";
import {
  type WorkerDispatchStatusStorage,
  workerDispatchStatusStorage,
} from "./dispatch/worker-status";
import {
  type DispatchJobFacilityStorage,
  dispatchJobFacilityStorage,
} from "./dispatch/facility";
import { type BtuCsgStorage, btuCsgStorage } from "./sitespecific/btu/csg";
import { type BtuEmployerMapStorage, btuEmployerMapStorage } from "./sitespecific/btu/employer-map";
import { type BtuTerritoriesStorage, btuTerritoriesStorage } from "./sitespecific/btu/territories";
import { createComponentStorage, type ComponentStorage } from "../generated/component-storage";
import {
  type DispatchJobEmployerContactsStorage,
  dispatchJobEmployerContactsStorage,
} from "./dispatch/job-employer-contacts";
import { type BtuSchoolTypesStorage, btuSchoolTypesStorage } from "./sitespecific/btu/school-types";
import { type BtuRegionsStorage, btuRegionsStorage } from "./sitespecific/btu/regions";
import {
  type BtuSchoolAttributesStorage,
  btuSchoolAttributesStorage,
} from "./sitespecific/btu/school-attributes";
import { type WorkerBanStorage, workerBanStorage } from "./worker-bans";
import { type EntityNotesStorage, entityNotesStorage } from "./entity-notes";
import {
  type WorkerDispatchEligDenormStorage,
  workerDispatchEligDenormStorage,
} from "./dispatch/worker-elig-denorm";
import { type RawSqlStorage, rawSqlStorage } from "./raw-sql";
import { type ReadOnlyStorage, readOnlyStorage } from "./read-only";
import { type BtuPoliticalStorage, btuPoliticalStorage } from "./sitespecific/btu/political";
import { type WcCacheStorage, wcCacheStorageDef } from "./wc-cache";
import { type WcStatsStorage, wcStatsStorageDef } from "./wc-stats";
import { type WsStatsStorage, wsStatsStorage } from "./ws-stats";
import {
  type CompanyStorage,
  companyStorage,
  type EmployerCompanyStorage,
  employerCompanyStorage,
} from "./employers/companies";
import { type ContactLinkStorage, contactLinkStorage } from "./contact-links";
import { type CommTagsStorage, commTagsStorage } from "./comm-tags";
import {
  type CommStorage,
  commStorage,
  type CommSmsStorage,
  commSmsStorage,
  type CommSmsOptinStorage,
  commSmsOptinStorage,
  type CommEmailStorage,
  commEmailStorage,
  type CommEmailOptinStorage,
  commEmailOptinStorage,
  type CommPostalStorage,
  commPostalStorage,
  type CommPostalOptinStorage,
  commPostalOptinStorage,
  type CommInappStorage,
  commInappStorage,
} from "./comm";
import { type EntityFilesStorage, entityFilesStorage } from "./entity-files";
import { type AdvisoryLockStorage, advisoryLockStorage } from "./advisory-lock";
import {
  type WsClientStorage,
  type WsClientGrantStorage,
  type WsClientCredentialStorage,
  type WsClientIpRuleStorage,
  wsClientStorage,
  wsClientGrantStorage,
  wsClientCredentialStorage,
  wsClientIpRuleStorage,
} from "./webservices";
import { type AuthIdentitiesStorage, authIdentitiesStorage } from "./auth-identities";
import { type LetterTemplateStorage, letterTemplateStorage } from "./letter-templates";
import { type UnifiedOptionsStorage, unifiedOptionsStorage } from "./unified-options";
import { publishComposedStorage } from "./composed";

type LedgerStorageWithPaymentMethods = LedgerStorage & {
  paymentMethods: PaymentMethodStorage;
  gatewayCustomers: GatewayCustomerStorage;
  paymentAttempts: PaymentAttemptStorage;
};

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
  readonly contacts: ContactsStorage = new Proxy({} as ContactsStorage, {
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

  readonly ledger: LedgerStorageWithPaymentMethods = {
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

  get memberStatusScan(): MemberStatusScanStorage { return getStorage(memberStatusScanStorage); }
  get processes(): ProcessesStorage { return getStorage(processesStorage); }
  get variables(): VariableStorage { return getStorage(variableStorage); }
  get users(): UserStorage { return getStorage(userStorage); }
  get workers(): WorkerStorage { return getStorage(workerStorage); }
  get employers(): EmployerStorage { return getStorage(employerStorage); }
  get workerIds(): WorkerIdStorage { return getStorage(workerIdStorage); }
  get employerContacts(): EmployerContactStorage { return getStorage(employerContactStorage); }
  get wizards(): WizardStorage { return getStorage(wizardStorage); }
  get wizardFeedMappings(): WizardFeedMappingStorage { return getStorage(wizardFeedMappingStorage); }
  get wizardEmployerMonthly(): WizardEmployerMonthlyStorage { return getStorage(wizardEmployerMonthlyStorage); }
  get wizardEmploymentStatusMappings(): WizardEmploymentStatusMappingStorage { return getStorage(wizardEmploymentStatusMappingStorage); }
  get files(): FileStorage { return getStorage(fileStorage); }
  get entityFiles(): EntityFilesStorage { return getStorage(entityFilesStorage); }
  get jobRuns(): JobRunStorage { return getStorage(jobRunStorage); }
  get pluginConfigs(): PluginConfigStorage { return getStorage(pluginConfigStorage); }
  get denorm(): DenormStorage { return getStorage(denormStorage); }
  get workerMshDenorm(): WorkerMshDenormStorage { return getStorage(workerMshDenormStorage); }
  get workerWshDenorm(): WorkerWshDenormStorage { return getStorage(workerWshDenormStorage); }
  get workerEmploymentDenorm(): WorkerEmploymentDenormStorage { return getStorage(workerEmploymentDenormStorage); }
  get ebs(): EbsStorage { return getStorage(ebsStorage); }
  get logs(): LogsStorage { return getStorage(logsStorage); }
  get entityMetadataAdmin(): EntityMetadataAdminStorage { return getStorage(entityMetadataAdminStorage); }
  get entityMetadataSeed(): EntityMetadataSeedStorage { return getStorage(entityMetadataSeedStorage); }
  get workerWsh(): WorkerWshStorage { return getStorage(workerWshStorage); }
  get workerMsh(): WorkerMshStorage { return getStorage(workerMshStorage); }
  get workerHours(): WorkerHoursStorage { return getStorage(workerHoursStorage); }
  get policies(): PolicyStorage { return getStorage(policyStorage); }
  get bargainingUnits(): BargainingUnitStorage { return getStorage(bargainingUnitStorage); }
  get employerPolicyHistory(): EmployerPolicyHistoryStorage { return getStorage(employerPolicyHistoryStorage); }
  get esigs(): EsigStorage { return getStorage(esigStorage); }
  get sessions(): SessionStorage { return getStorage(sessionStorage); }
  get flood(): FloodStorage { return getStorage(floodStorage); }
  get events(): EventStorage { return getStorage(eventStorage); }
  get eventOccurrences(): EventOccurrenceStorage { return getStorage(eventOccurrenceStorage); }
  get eventParticipants(): EventParticipantStorage { return getStorage(eventParticipantStorage); }
  get dispatchJobs(): DispatchJobStorage { return getStorage(dispatchJobStorage); }
  get dispatchJobGroups(): DispatchJobGroupStorage { return getStorage(dispatchJobGroupStorage); }
  get dispatches(): DispatchStorage { return getStorage(dispatchStorage); }
  get workerDispatchStatus(): WorkerDispatchStatusStorage { return getStorage(workerDispatchStatusStorage); }
  get dispatchJobFacility(): DispatchJobFacilityStorage { return getStorage(dispatchJobFacilityStorage); }
  get dispatchJobEmployerContacts(): DispatchJobEmployerContactsStorage { return getStorage(dispatchJobEmployerContactsStorage); }
  get btuCsg(): BtuCsgStorage { return getStorage(btuCsgStorage); }
  get btuEmployerMap(): BtuEmployerMapStorage { return getStorage(btuEmployerMapStorage); }
  get btuTerritories(): BtuTerritoriesStorage { return getStorage(btuTerritoriesStorage); }
  get btuSchoolTypes(): BtuSchoolTypesStorage { return getStorage(btuSchoolTypesStorage); }
  get btuRegions(): BtuRegionsStorage { return getStorage(btuRegionsStorage); }
  get btuSchoolAttributes(): BtuSchoolAttributesStorage { return getStorage(btuSchoolAttributesStorage); }
  get workerBans(): WorkerBanStorage { return getStorage(workerBanStorage); }
  get entityNotes(): EntityNotesStorage { return getStorage(entityNotesStorage); }
  get snapshots(): SnapshotsStorage { return getStorage(snapshotsStorage); }
  get authIdentities(): AuthIdentitiesStorage { return getStorage(authIdentitiesStorage); }
  get workerDispatchEligDenorm(): WorkerDispatchEligDenormStorage { return getStorage(workerDispatchEligDenormStorage); }
  get rawSql(): RawSqlStorage { return getStorage(rawSqlStorage); }
  get advisoryLock(): AdvisoryLockStorage { return getStorage(advisoryLockStorage); }
  get readOnly(): ReadOnlyStorage { return getStorage(readOnlyStorage); }
  get wsClients(): WsClientStorage { return getStorage(wsClientStorage); }
  get wsClientGrants(): WsClientGrantStorage { return getStorage(wsClientGrantStorage); }
  get wsClientCredentials(): WsClientCredentialStorage { return getStorage(wsClientCredentialStorage); }
  get wsClientIpRules(): WsClientIpRuleStorage { return getStorage(wsClientIpRuleStorage); }
  get wcCache(): WcCacheStorage { return getStorage(wcCacheStorageDef); }
  get wcStats(): WcStatsStorage { return getStorage(wcStatsStorageDef); }
  get wsStats(): WsStatsStorage { return getStorage(wsStatsStorage); }
  get btuPolitical(): BtuPoliticalStorage { return getStorage(btuPoliticalStorage); }
  get companies(): CompanyStorage { return getStorage(companyStorage); }
  get employerCompanies(): EmployerCompanyStorage { return getStorage(employerCompanyStorage); }
  get businessCalendars(): BusinessCalendarStorage { return getStorage(businessCalendarStorage); }
  get helps(): HelpStorage { return getStorage(helpStorage); }
  get tokenEntities(): TokenEntitiesStorage { return getStorage(tokenEntitiesStorage); }
  get facilities(): FacilityStorage { return getStorage(facilityStorage); }
  get contactLinks(): ContactLinkStorage { return getStorage(contactLinkStorage); }
  get commTags(): CommTagsStorage { return getStorage(commTagsStorage); }
  get comm(): CommStorage { return getStorage(commStorage); }
  get commSms(): CommSmsStorage { return getStorage(commSmsStorage); }
  get commSmsOptin(): CommSmsOptinStorage { return getStorage(commSmsOptinStorage); }
  get commEmail(): CommEmailStorage { return getStorage(commEmailStorage); }
  get commEmailOptin(): CommEmailOptinStorage { return getStorage(commEmailOptinStorage); }
  get commPostal(): CommPostalStorage { return getStorage(commPostalStorage); }
  get commPostalOptin(): CommPostalOptinStorage { return getStorage(commPostalOptinStorage); }
  get commInapp(): CommInappStorage { return getStorage(commInappStorage); }
  get letterTemplates(): LetterTemplateStorage { return getStorage(letterTemplateStorage); }
  get options(): UnifiedOptionsStorage { return getStorage(unifiedOptionsStorage); }

  constructor() {
    Object.defineProperties(this, Object.getOwnPropertyDescriptors(createComponentStorage()));
    // Last: every field above is reachable, so the legacy accessors in
    // ./composed can hand out any of them while components migrate.
    publishComposedStorage(this);
  }
}

export const storage = new DatabaseStorage();
