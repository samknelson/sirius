import {
  getLoggedTableNames,
  getModulesNamingTablesAtRuntime,
  init_entity_metadata_policy,
  init_logging,
  isMetadataTableEligible
} from "./chunk-75MDI2AZ.js";
import {
  init_interviews_schema,
  sitespecificT631JobInterviews
} from "./chunk-MGMNK4CV.js";
import {
  bargainingUnits,
  bookmarks,
  bulkMessages,
  bulkMessagesEmail,
  bulkMessagesInapp,
  bulkMessagesPostal,
  bulkMessagesSms,
  cardcheckDefinitions,
  cardchecks,
  companies,
  contactPostal,
  contacts,
  contractArticles,
  contractSections,
  contracts,
  dispatchJobEmployerContacts,
  dispatchJobFacility,
  dispatchJobFore,
  dispatchJobGroups,
  dispatchJobs,
  dispatches,
  edlsAssignments,
  edlsCrews,
  edlsSheets,
  employerCompanies,
  employerContacts,
  employerPolicyHistory,
  employers,
  entityFiles,
  entityNotes,
  events,
  facilities,
  files,
  grievanceComplaints,
  grievanceContracts,
  grievanceEmployers,
  grievanceRemedies,
  grievanceSettlements,
  grievanceTimelineTemplateSteps,
  grievanceTimelineTemplates,
  grievanceUsers,
  grievanceWorkers,
  grievances,
  init_schema11 as init_schema2,
  ledgerAccounts,
  ledgerPaymentBatches,
  ledgerPaymentMethods,
  ledgerPayments,
  letterTemplates,
  phoneNumbers,
  pluginConfigs,
  policies,
  rolePermissions,
  roles,
  sitespecificBaoEmployerImmediateEligibility,
  sitespecificBtuCsg,
  sitespecificBtuEmployerMap,
  sitespecificBtuPoliticalOfficials,
  trustBenefitEligibilityExemptions,
  trustBenefits,
  trustProviderContacts,
  trustProviders,
  userRoles,
  users,
  variables,
  wizardEmploymentStatusMappings,
  wizardFeedMappings,
  wizards,
  workerBans,
  workerCertifications,
  workerEdls,
  workerHours,
  workerIds,
  workerRatings,
  workerRelations,
  workerSkills,
  workerStewardAssignments,
  workerTos,
  workerTrustElections,
  workers,
  wsClientCredentials,
  wsClientGrants,
  wsClientIpRules,
  wsClients
} from "./chunk-FJFQW5GF.js";
import {
  sftpClientDestinations
} from "./chunk-Z2MP52HR.js";
import {
  init_schema,
  sitespecificFreemanCrewleads
} from "./chunk-PQQP2OFH.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// components/freeman/server/metadata.ts
var metadataContexts;
var init_metadata = __esm({
  "components/freeman/server/metadata.ts"() {
    "use strict";
    init_schema();
    metadataContexts = {
      sitespecific_freeman_crewleads: {
        table: sitespecificFreemanCrewleads,
        label: "Freeman Crew Leads",
        hrefTemplate: null
      }
    };
  }
});

// server/generated/package-metadata.ts
var packageMetadataContexts;
var init_package_metadata = __esm({
  "server/generated/package-metadata.ts"() {
    "use strict";
    init_metadata();
    packageMetadataContexts = { ...metadataContexts };
  }
});

// server/storage/entity-metadata-record-tables.ts
import { getTableName } from "drizzle-orm";
function contextInfo(contextId, declaration) {
  return { contextId, ...declaration, tableName: getTableName(declaration.table) };
}
function getMetadataRecordContext(contextId) {
  const declaration = entityMetadataContexts[contextId];
  if (!declaration || !isMetadataTableEligible(getTableName(declaration.table))) return void 0;
  return contextInfo(contextId, declaration);
}
function getMetadataContextForTable(tableName) {
  if (!isMetadataTableEligible(tableName)) return void 0;
  const matches = Object.entries(entityMetadataContexts).filter(([, declaration]) => getTableName(declaration.table) === tableName).map(([contextId, declaration]) => contextInfo(contextId, declaration));
  return matches.length === 1 ? matches[0] : void 0;
}
function isMetadataRecordContext(contextId) {
  return getMetadataRecordContext(contextId) !== void 0;
}
function metadataRecordHref(contextId, entityId) {
  const template = getMetadataRecordContext(contextId)?.hrefTemplate;
  return template ? template.replace("{id}", encodeURIComponent(entityId)) : null;
}
function listMetadataRecordContexts() {
  return Object.keys(entityMetadataContexts).map((contextId) => getMetadataRecordContext(contextId)).filter((entry) => entry !== void 0).sort((a, b) => a.label.localeCompare(b.label));
}
function assertEntityMetadataRecordTablesComplete() {
  const problems = [];
  const tableOwners = /* @__PURE__ */ new Map();
  for (const [contextId, declaration] of Object.entries(entityMetadataContexts)) {
    const tableName = getTableName(declaration.table);
    const owners = tableOwners.get(tableName) ?? [];
    owners.push(contextId);
    tableOwners.set(tableName, owners);
    if (!isMetadataTableEligible(tableName)) {
      problems.push(`context "${contextId}" claims excluded table "${tableName}"`);
    }
  }
  for (const [tableName, owners] of tableOwners) {
    if (owners.length > 1) {
      problems.push(`table "${tableName}" is claimed by multiple contexts: ${owners.join(", ")}`);
    }
  }
  const undeclared = getLoggedTableNames().filter(
    (name) => isMetadataTableEligible(name) && !getMetadataContextForTable(name)
  );
  if (undeclared.length > 0) {
    problems.push(`named by a storage logging config but not declared: ${undeclared.join(", ")}`);
  }
  if (problems.length === 0) return;
  const runtimeNamed = getModulesNamingTablesAtRuntime();
  const caveat = runtimeNamed.length > 0 ? ` (these modules name their table at call time and cannot be enumerated, so their tables must be declared by hand: ${runtimeNamed.join(", ")})` : "";
  throw new Error(
    `server/storage/entity-metadata-record-tables.ts is out of step \u2014 ${problems.join("; ")}${caveat}`
  );
}
var context, entityMetadataContexts;
var init_entity_metadata_record_tables = __esm({
  "server/storage/entity-metadata-record-tables.ts"() {
    init_package_metadata();
    init_schema2();
    init_interviews_schema();
    init_logging();
    init_entity_metadata_policy();
    context = (table, label, hrefTemplate, entityTypes) => ({ table, label, hrefTemplate, entityTypes });
    entityMetadataContexts = {
      ...packageMetadataContexts,
      bargaining_units: context(bargainingUnits, "Bargaining Units", "/bargaining-units/{id}"),
      bookmarks: context(bookmarks, "Bookmarks", null),
      bulk_messages: context(bulkMessages, "Bulk Messages", "/bulk/{id}"),
      bulk_messages_email: context(bulkMessagesEmail, "Bulk Message Email Settings", null),
      bulk_messages_inapp: context(bulkMessagesInapp, "Bulk Message In-App Settings", null),
      bulk_messages_postal: context(bulkMessagesPostal, "Bulk Message Postal Settings", null),
      bulk_messages_sms: context(bulkMessagesSms, "Bulk Message SMS Settings", null),
      cardcheck_definitions: context(cardcheckDefinitions, "Card Check Definitions", "/cardcheck-definitions/{id}"),
      cardchecks: context(cardchecks, "Card Checks", "/cardchecks/{id}"),
      companies: context(companies, "Companies", "/companies/{id}"),
      contact_phone: context(phoneNumbers, "Phone Numbers", null),
      contact_postal: context(contactPostal, "Addresses", null),
      contacts: context(contacts, "Contacts", null),
      contract_articles: context(contractArticles, "Contract Articles", null),
      contract_sections: context(contractSections, "Contract Sections", null),
      contracts: context(contracts, "Contracts", "/contract/{id}"),
      dispatch_job_employer_contacts: context(dispatchJobEmployerContacts, "Dispatch Job Employer Contacts", null),
      dispatch_job_facility: context(dispatchJobFacility, "Dispatch Job Facilities", null),
      dispatch_job_fore: context(dispatchJobFore, "Dispatch Job Foremen", null),
      dispatch_job_group: context(dispatchJobGroups, "Dispatch Job Groups", "/dispatch/job_group/{id}"),
      dispatch_jobs: context(dispatchJobs, "Dispatch Jobs", "/dispatch/job/{id}"),
      dispatches: context(dispatches, "Dispatches", "/dispatch/{id}"),
      edls_assignments: context(edlsAssignments, "EDLS Assignments", null),
      edls_crews: context(edlsCrews, "EDLS Crews", null),
      edls_sheets: context(edlsSheets, "EDLS Sheets", "/edls/sheet/{id}"),
      employer_companies: context(employerCompanies, "Employer Companies", null),
      employer_contacts: context(employerContacts, "Employer Contacts", "/employer-contacts/{id}"),
      employer_policy_history: context(employerPolicyHistory, "Employer Policy History", null),
      employers: context(employers, "Employers", "/employers/{id}", ["employer"]),
      entity_files: context(entityFiles, "Record Attachments", null),
      entity_notes: context(entityNotes, "Record Notes", null, ["entity_note"]),
      events: context(events, "Events", "/events/{id}"),
      facilities: context(facilities, "Facilities", "/facility/{id}"),
      files: context(files, "Files", null),
      grievance_complaints: context(grievanceComplaints, "Grievance Complaints", null),
      grievance_contracts: context(grievanceContracts, "Grievance Contract Citations", null),
      grievance_employers: context(grievanceEmployers, "Grievance Employers", null),
      grievance_remedies: context(grievanceRemedies, "Grievance Remedies", null),
      grievance_settlements: context(grievanceSettlements, "Grievance Settlements", null),
      grievance_timeline_template_steps: context(grievanceTimelineTemplateSteps, "Grievance Timeline Template Steps", null),
      grievance_timeline_templates: context(grievanceTimelineTemplates, "Grievance Timeline Templates", "/grievance-timeline-template/{id}"),
      grievance_users: context(grievanceUsers, "Grievance Staff", null),
      grievance_workers: context(grievanceWorkers, "Grievance Workers", null),
      grievances: context(grievances, "Grievances", "/grievance/{id}", ["grievance"]),
      ledger_accounts: context(ledgerAccounts, "Ledger Accounts", "/ledger/accounts/{id}"),
      ledger_payment_batches: context(ledgerPaymentBatches, "Ledger Payment Batches", "/ledger/payment-batch/{id}"),
      ledger_paymentmethods: context(ledgerPaymentMethods, "Ledger Payment Methods", null),
      ledger_payments: context(ledgerPayments, "Ledger Payments", "/ledger/payment/{id}"),
      letter_templates: context(letterTemplates, "Letter Templates", "/admin/letter-templates/{id}"),
      plugin_configs: context(pluginConfigs, "Plugin Configurations", null),
      policies: context(policies, "Access Policies", "/policies/{id}"),
      role_permissions: context(rolePermissions, "Role Permissions", null),
      roles: context(roles, "Roles", null),
      sftp_client_destinations: context(sftpClientDestinations, "SFTP Client Destinations", "/config/sftp/client/{id}"),
      sitespecific_bao_employer_immediate_eligibility: context(sitespecificBaoEmployerImmediateEligibility, "BAO Immediate Eligibility", null),
      sitespecific_btu_csg: context(sitespecificBtuCsg, "BTU Class Size Grievances", "/sitespecific/btu/csg/{id}"),
      sitespecific_btu_employer_map: context(sitespecificBtuEmployerMap, "BTU Employer Map", null),
      sitespecific_btu_political_officials: context(sitespecificBtuPoliticalOfficials, "BTU Political Officials", null),
      sitespecific_t631_job_interviews: context(sitespecificT631JobInterviews, "T631 Job Interviews", null),
      trust_benefit_eligibility_exemptions: context(trustBenefitEligibilityExemptions, "Benefit Eligibility Exemptions", null),
      trust_benefits: context(trustBenefits, "Trust Benefits", "/trust-benefits/{id}"),
      trust_provider_contacts: context(trustProviderContacts, "Trust Provider Contacts", "/trust-provider-contacts/{id}"),
      trust_providers: context(trustProviders, "Trust Providers", "/trust/provider/{id}"),
      user_roles: context(userRoles, "User Roles", null),
      users: context(users, "Users", "/users/{id}"),
      variables: context(variables, "Configuration Variables", null),
      wizard_employment_status_mappings: context(wizardEmploymentStatusMappings, "Wizard Employment Status Mappings", null),
      wizard_feed_mappings: context(wizardFeedMappings, "Wizard Feed Mappings", null),
      wizards: context(wizards, "Wizards", "/wizards/{id}"),
      worker_bans: context(workerBans, "Worker Bans", null),
      worker_certifications: context(workerCertifications, "Worker Certifications", null),
      worker_edls: context(workerEdls, "Worker EDLS Settings", null),
      worker_hours: context(workerHours, "Worker Hours", "/hours/{id}"),
      worker_ids: context(workerIds, "Worker Identifiers", null),
      worker_ratings: context(workerRatings, "Worker Ratings", null),
      worker_relations: context(workerRelations, "Worker Relations", null),
      worker_skills: context(workerSkills, "Worker Skills", null, ["worker_skill"]),
      worker_steward_assignments: context(workerStewardAssignments, "Worker Steward Assignments", null),
      worker_tos: context(workerTos, "Worker Terms Acceptance", null),
      worker_trust_elections: context(workerTrustElections, "Trust Elections", "/trust/election/{id}"),
      workers: context(workers, "Workers", "/workers/{id}", ["worker"]),
      ws_client_credentials: context(wsClientCredentials, "Web Service Credentials", null),
      ws_client_grants: context(wsClientGrants, "Web Service Access Grants", null),
      ws_client_ip_rules: context(wsClientIpRules, "Web Service IP Rules", null),
      ws_clients: context(wsClients, "Web Service Clients", "/admin/ws/clients/{id}")
    };
  }
});

export {
  entityMetadataContexts,
  getMetadataRecordContext,
  getMetadataContextForTable,
  isMetadataRecordContext,
  metadataRecordHref,
  listMetadataRecordContexts,
  assertEntityMetadataRecordTablesComplete,
  init_entity_metadata_record_tables
};
