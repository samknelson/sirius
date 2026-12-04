import {
  init_sample_sets,
  sampleSetValue
} from "./chunk-6V6GCQTT.js";
import {
  TOKEN_PATTERN,
  init_tokens,
  normalizeFieldName,
  parseTokenChain,
  validateChain
} from "./chunk-YZ7A4MSR.js";
import {
  findRegisteredSegmentPlugin,
  findSegmentPlugin,
  init_registry,
  tokenPluginRegistry,
  tokenRegistryVersion
} from "./chunk-HVS4O6WW.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/tabRegistry.ts
function flattenTabTree(tree, parentId) {
  const result = [];
  for (const tab of tree) {
    const { children, ...tabWithoutChildren } = tab;
    result.push({
      ...tabWithoutChildren,
      parent: parentId
    });
    if (children && children.length > 0) {
      result.push(...flattenTabTree(children, tab.id));
    }
  }
  return result;
}
function getTabsForEntity(entityType) {
  const tree = tabTreeRegistry[entityType] || [];
  return flattenTabTree(tree);
}
function getTabTreeForEntity(entityType) {
  return tabTreeRegistry[entityType] || [];
}
function buildTabHref(template, entityId) {
  return template.replace("{id}", entityId);
}
var workerTabTree, workerCertificationTabTree, employerTabTree, companyTabTree, providerTabTree, policyTabTree, eventTabTree, bargainingUnitTabTree, btuCsgTabTree, cronJobTabTree, dispatchTabTree, dispatchJobTabTree, dispatchJobTypeTabTree, facilityTabTree, dispatchJobGroupTabTree, edlsSheetTabTree, ledgerAccountTabTree, ledgerPaymentTabTree, trustElectionTabTree, commTabTree, grievanceTabTree, grievanceTimelineTemplateTabTree, contractTabTree, trustBenefitTabTree, workerHoursTabTree, employerContactTabTree, providerContactTabTree, userTabTree, wsClientTabTree, sftpClientDestinationTabTree, ledgerPaymentBatchTabTree, bulkMessageTabTree, businessCalendarTabTree, optionsTabTree, wsTabTree, wcTabTree, denormTabTree, recordMetadataTabTree, userRolesTabTree, tabTreeRegistry;
var init_tabRegistry = __esm({
  "shared/tabRegistry.ts"() {
    "use strict";
    workerTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/workers/{id}", policyId: "worker.view" },
      {
        id: "identity",
        label: "Identity",
        hrefTemplate: "/workers/{id}/name",
        policyId: "worker.view",
        children: [
          { id: "name", label: "Name", hrefTemplate: "/workers/{id}/name", policyId: "worker.view" },
          { id: "ids", label: "IDs", hrefTemplate: "/workers/{id}/ids", permission: "staff" },
          { id: "birth-date", label: "Birth Date", hrefTemplate: "/workers/{id}/birth-date", policyId: "worker.view" },
          { id: "gender", label: "Gender", hrefTemplate: "/workers/{id}/gender", policyId: "worker.view" },
          { id: "work-status", label: "Work Status", hrefTemplate: "/workers/{id}/work-status", permission: "staff" },
          { id: "member-status", label: "Member Status", hrefTemplate: "/workers/{id}/member-status", permission: "staff" },
          { id: "user", label: "User", hrefTemplate: "/workers/{id}/user", permission: "staff" },
          { id: "dashboard", label: "Dashboard", hrefTemplate: "/workers/{id}/dashboard", permission: "staff" },
          { id: "skills", label: "Skills", hrefTemplate: "/workers/{id}/skills", policyId: "worker.view", component: "worker.skills" },
          { id: "badges", label: "Badges", hrefTemplate: "/workers/{id}/badges", policyId: "worker.view", component: "worker.badges" },
          { id: "certifications", label: "Certifications", hrefTemplate: "/workers/{id}/certifications", policyId: "worker.view", component: "worker.certifications" },
          { id: "ratings", label: "Ratings", hrefTemplate: "/workers/{id}/ratings", permission: "staff", component: "worker.ratings" },
          { id: "bans", label: "Bans", hrefTemplate: "/workers/{id}/bans", policyId: "worker.view", component: "dispatch" },
          { id: "aat", label: "Access Tokens", hrefTemplate: "/workers/{id}/aat", policyId: "worker.mine", component: "worker.aat" }
        ]
      },
      {
        id: "contact",
        label: "Contact",
        hrefTemplate: "/workers/{id}/addresses",
        policyId: "worker.view",
        children: [
          { id: "email", label: "Email", hrefTemplate: "/workers/{id}/email", permission: "staff" },
          { id: "addresses", label: "Addresses", hrefTemplate: "/workers/{id}/addresses", policyId: "worker.view" },
          { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/workers/{id}/phone-numbers", policyId: "worker.view" },
          { id: "relations", label: "Relations", hrefTemplate: "/workers/{id}/relations", policyId: "worker.view", component: "worker.relations" }
        ]
      },
      {
        id: "comm",
        label: "Comm",
        hrefTemplate: "/workers/{id}/comm/history",
        permission: "staff",
        children: [
          { id: "comm-history", label: "History", hrefTemplate: "/workers/{id}/comm/history", permission: "staff" },
          { id: "send-sms", label: "Send SMS", hrefTemplate: "/workers/{id}/comm/send-sms", permission: "staff" },
          { id: "send-email", label: "Send Email", hrefTemplate: "/workers/{id}/comm/send-email", permission: "staff" },
          { id: "send-postal", label: "Send Postal", hrefTemplate: "/workers/{id}/comm/send-postal", permission: "staff" },
          { id: "send-inapp", label: "Send In-App", hrefTemplate: "/workers/{id}/comm/send-inapp", permission: "staff" }
        ]
      },
      {
        id: "employment",
        label: "Employment",
        hrefTemplate: "/workers/{id}/employment/current",
        policyId: "worker.view",
        children: [
          { id: "current", label: "Current", hrefTemplate: "/workers/{id}/employment/current", policyId: "worker.view" },
          { id: "history", label: "History", hrefTemplate: "/workers/{id}/employment/history", policyId: "worker.view" },
          { id: "monthly", label: "Monthly", hrefTemplate: "/workers/{id}/employment/monthly", policyId: "worker.view" },
          { id: "daily", label: "Daily", hrefTemplate: "/workers/{id}/employment/daily", policyId: "worker.view" },
          { id: "tos", label: "Time Off Sick", hrefTemplate: "/workers/{id}/employment/tos", permission: "staff", component: "worker.tos" }
        ]
      },
      {
        id: "benefits",
        label: "Benefits",
        hrefTemplate: "/workers/{id}/benefits/history",
        policyId: "worker.view",
        children: [
          { id: "benefits-history", label: "History", hrefTemplate: "/workers/{id}/benefits/history", policyId: "worker.view" },
          { id: "benefits-eligibility", label: "Eligibility", hrefTemplate: "/workers/{id}/benefits/eligibility", policyId: "worker.view" },
          { id: "benefits-scan", label: "Scan", hrefTemplate: "/workers/{id}/benefits/scan", permission: "staff" },
          { id: "benefits-exemptions", label: "Exemptions", hrefTemplate: "/workers/{id}/benefits/exemptions", permission: "staff", component: "trust.benefits.eligibility.exemptions" }
        ]
      },
      {
        id: "elections",
        label: "Elections",
        hrefTemplate: "/workers/{id}/elections/current",
        policyId: "worker.view",
        component: "trust.elections",
        children: [
          { id: "elections-current", label: "Current", hrefTemplate: "/workers/{id}/elections/current", policyId: "worker.view", component: "trust.elections" },
          { id: "elections-list", label: "List", hrefTemplate: "/workers/{id}/elections/list", permission: "staff", component: "trust.elections" }
        ]
      },
      {
        id: "union",
        label: "Union",
        hrefTemplate: "/workers/{id}/union/cardchecks",
        policyId: "worker.view",
        component: "cardcheck|bargainingunits|worker.steward",
        children: [
          { id: "cardchecks", label: "Cardchecks", hrefTemplate: "/workers/{id}/union/cardchecks", policyId: "worker.view", component: "cardcheck" },
          { id: "bargaining-unit", label: "Bargaining Unit", hrefTemplate: "/workers/{id}/union/bargaining-unit", permission: "staff", component: "bargainingunits" },
          { id: "steward", label: "Steward", hrefTemplate: "/workers/{id}/union/steward", permission: "staff", component: "worker.steward", termKey: "steward" }
        ]
      },
      {
        id: "dispatch",
        label: "Dispatch",
        hrefTemplate: "/workers/{id}/dispatch/status",
        policyId: "worker.view",
        component: "dispatch",
        children: [
          { id: "dispatch-status", label: "Status", hrefTemplate: "/workers/{id}/dispatch/status", policyId: "worker.view", component: "dispatch" },
          { id: "dispatch-list", label: "List", hrefTemplate: "/workers/{id}/dispatch/list", policyId: "worker.view", component: "dispatch" },
          { id: "dispatch-dnc", label: "Do Not Call", hrefTemplate: "/workers/{id}/dispatch/do-not-call", policyId: "worker.view", component: "dispatch.dnc" },
          { id: "dispatch-departments", label: "Departments", hrefTemplate: "/workers/{id}/dispatch/departments", policyId: "worker.view", component: "dispatch.department" },
          { id: "dispatch-hfe", label: "Employer Priority", hrefTemplate: "/workers/{id}/dispatch/hold-for-employer", policyId: "worker.view", component: "dispatch.hfe" },
          { id: "dispatch-eba", label: "Availability Dates", hrefTemplate: "/workers/{id}/dispatch/eba", policyId: "worker.mine", component: "dispatch.eba" },
          { id: "dispatch-asi", label: "Auto Sign-In", hrefTemplate: "/workers/{id}/dispatch/asi", policyId: "worker.dispatch.asi", component: "dispatch.asi" },
          { id: "dispatch-t631-interviews", label: "Interviews", hrefTemplate: "/workers/{id}/dispatch/sitespecific_t631_interviews", policyId: "worker.view", component: "sitespecific.t631.interviews" }
        ]
      },
      { id: "political", label: "Political", hrefTemplate: "/workers/{id}/political", permission: "staff", component: "sitespecific.btu.political" },
      {
        id: "edls",
        label: "EDLS",
        hrefTemplate: "/workers/{id}/edls",
        policyId: "edls.coordinator",
        component: "edls",
        children: [
          // Keeps the pre-split URL, so existing links and bookmarks still land on
          // the switch rather than on the new list.
          { id: "edls-status", label: "Status", hrefTemplate: "/workers/{id}/edls", policyId: "edls.coordinator", component: "edls" },
          { id: "edls-assignments", label: "Assignments", hrefTemplate: "/workers/{id}/edls/assignments", policyId: "edls.coordinator", component: "edls" }
        ]
      },
      { id: "sitespecific-freeman-2shift", label: "Second Shift", hrefTemplate: "/workers/{id}/sitespecific-freeman-2shift", policyId: "edls.any", component: "sitespecific.freeman" },
      { id: "sitespecific-bao-beneficiaries", label: "Beneficiaries", hrefTemplate: "/workers/{id}/sitespecific/bao/beneficiaries", policyId: "worker.view", component: "sitespecific.bao" },
      {
        id: "accounting",
        label: "Accounting",
        hrefTemplate: "/workers/{id}/ledger/accounts",
        policyId: "worker.mine",
        component: "ledger|sitespecific.bao",
        navigateToFirstAccessibleChild: true,
        children: [
          { id: "accounts", label: "Accounts", hrefTemplate: "/workers/{id}/ledger/accounts", policyId: "worker.ledger", component: "ledger" },
          { id: "sitespecific-bao-echp", label: "Event Center Hours Purchase", hrefTemplate: "/workers/{id}/ledger/sitespecific/bao/echp", policyId: "worker.mine", component: "sitespecific.bao" }
        ]
      },
      { id: "vdb-pension", label: "VDB Pension", hrefTemplate: "/workers/{id}/vdb-pension", permission: "staff", component: "sitespecific.gbhet.pension" },
      { id: "grievances", label: "Grievances", hrefTemplate: "/workers/{id}/grievances", permission: "staff", component: "grievance" },
      { id: "notes", label: "Notes", hrefTemplate: "/workers/{id}/notes", permission: "staff", entityContext: { framework: "entity-notes", contextId: "worker" } },
      { id: "files", label: "Files", hrefTemplate: "/workers/{id}/files", permission: "staff", entityContext: { framework: "entity-files", contextId: "worker" } },
      { id: "logs", label: "Logs", hrefTemplate: "/workers/{id}/logs", permission: "staff" },
      { id: "delete", label: "Delete", hrefTemplate: "/workers/{id}/delete", permission: "worker.delete", adminBypass: true }
    ];
    workerCertificationTabTree = [
      { id: "view", label: "View", hrefTemplate: "/worker-certification/{id}", component: "worker.certifications" },
      { id: "edit", label: "Edit", hrefTemplate: "/worker-certification/{id}/edit", permission: "staff", component: "worker.certifications" }
    ];
    employerTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/employers/{id}", policyId: "employer.steward.view" },
      { id: "edit", label: "Edit", hrefTemplate: "/employers/{id}/edit", permission: "staff" },
      { id: "workers", label: "Workers", hrefTemplate: "/employers/{id}/workers", policyId: "employer.steward.view" },
      { id: "contacts", label: "Contacts", hrefTemplate: "/employers/{id}/contacts", policyId: "employer.steward.view" },
      { id: "policy-history", label: "Policy History", hrefTemplate: "/employers/{id}/policy-history", permission: "staff" },
      { id: "wizards", label: "Wizards", hrefTemplate: "/employers/{id}/wizards", policyId: "employer.mine" },
      { id: "notes", label: "Notes", hrefTemplate: "/employers/{id}/notes", permission: "staff", entityContext: { framework: "entity-notes", contextId: "employer" } },
      { id: "files", label: "Files", hrefTemplate: "/employers/{id}/files", permission: "staff", entityContext: { framework: "entity-files", contextId: "employer" } },
      { id: "logs", label: "Logs", hrefTemplate: "/employers/{id}/logs", permission: "staff" },
      {
        id: "accounting",
        label: "Accounting",
        hrefTemplate: "/employers/{id}/ledger/accounts",
        policyId: "employer.ledger",
        component: "ledger",
        children: [
          { id: "accounts", label: "Accounts", hrefTemplate: "/employers/{id}/ledger/accounts", policyId: "employer.ledger" },
          { id: "payment-methods", label: "Payment Methods", hrefTemplate: "/employers/{id}/ledger/payment_methods", policyId: "employer.ledger" },
          { id: "customer", label: "Customer", hrefTemplate: "/employers/{id}/ledger/customer", policyId: "employer.ledger" }
        ]
      },
      {
        id: "union",
        label: "Union",
        hrefTemplate: "/employers/{id}/union/stewards",
        policyId: "employer.steward.view",
        component: "worker.steward",
        children: [
          { id: "stewards", label: "Stewards", hrefTemplate: "/employers/{id}/union/stewards", policyId: "employer.steward.view", component: "worker.steward", termKey: "steward", termPlural: true }
        ]
      },
      { id: "dispatch", label: "Dispatch", hrefTemplate: "/employers/{id}/dispatch", permission: "staff", component: "dispatch" },
      { id: "grievances", label: "Grievances", hrefTemplate: "/employers/{id}/grievances", permission: "staff", component: "grievance" },
      { id: "school-attributes", label: "School Attributes", hrefTemplate: "/employers/{id}/school-attributes", policyId: "employer.steward.view", component: "sitespecific.btu" },
      { id: "sitespecific-bao-immediate-eligibility", label: "Immediate Eligibility", hrefTemplate: "/employers/{id}/sitespecific-bao-immediate-eligibility", permission: "staff", component: "sitespecific.bao" }
    ];
    companyTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/companies/{id}", permission: "staff", component: "employer.company" },
      { id: "edit", label: "Edit", hrefTemplate: "/companies/{id}/edit", permission: "staff", component: "employer.company" },
      { id: "logs", label: "Logs", hrefTemplate: "/companies/{id}/logs", permission: "staff", component: "employer.company" }
    ];
    providerTabTree = [
      { id: "view", label: "View", hrefTemplate: "/trust/provider/{id}", policyId: "trust.provider.mine" },
      { id: "edit", label: "Edit", hrefTemplate: "/trust/provider/{id}/edit", permission: "staff" },
      { id: "contacts", label: "Contacts", hrefTemplate: "/trust/provider/{id}/contacts", policyId: "trust.provider.mine" },
      { id: "notes", label: "Notes", hrefTemplate: "/trust/provider/{id}/notes", permission: "staff", component: "trust.providers", entityContext: { framework: "entity-notes", contextId: "trust_provider" } },
      { id: "files", label: "Files", hrefTemplate: "/trust/provider/{id}/files", permission: "staff", component: "trust.providers", entityContext: { framework: "entity-files", contextId: "trust_provider" } },
      { id: "logs", label: "Logs", hrefTemplate: "/trust/provider/{id}/logs", permission: "staff" }
    ];
    policyTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/policies/{id}", permission: "staff" },
      { id: "edit", label: "Edit", hrefTemplate: "/policies/{id}/edit", permission: "policies.edit" },
      { id: "benefits", label: "Benefits", hrefTemplate: "/policies/{id}/benefits", permission: "staff" }
    ];
    eventTabTree = [
      { id: "view", label: "View", hrefTemplate: "/events/{id}", permission: "staff" },
      { id: "edit", label: "Edit", hrefTemplate: "/events/{id}/edit", permission: "staff" },
      { id: "register", label: "Register", hrefTemplate: "/events/{id}/register", permission: "staff" },
      { id: "roster", label: "Roster", hrefTemplate: "/events/{id}/roster", permission: "staff" },
      { id: "self-register", label: "Self-Register", hrefTemplate: "/events/{id}/self-register", permission: "staff" },
      { id: "scan-checkin", label: "Scan Check-in", hrefTemplate: "/events/{id}/scan-checkin", permission: "admin" },
      { id: "delete", label: "Delete", hrefTemplate: "/events/{id}/delete", permission: "admin" }
    ];
    bargainingUnitTabTree = [
      { id: "view", label: "View", hrefTemplate: "/bargaining-units/{id}", permission: "staff" },
      { id: "edit", label: "Edit", hrefTemplate: "/bargaining-units/{id}/edit", permission: "staff" },
      { id: "delete", label: "Delete", hrefTemplate: "/bargaining-units/{id}/delete", permission: "staff" }
    ];
    btuCsgTabTree = [
      { id: "view", label: "View", hrefTemplate: "/sitespecific/btu/csg/{id}", permission: "sitespecific.btu.csg.view" },
      { id: "edit", label: "Edit", hrefTemplate: "/sitespecific/btu/csg/{id}/edit", permission: "sitespecific.btu.csg.edit" }
    ];
    cronJobTabTree = [
      { id: "view", label: "View", hrefTemplate: "/cron-jobs/{id}/view", permission: "cron.view" },
      { id: "run", label: "Run", hrefTemplate: "/cron-jobs/{id}/run", permission: "cron.edit" },
      { id: "history", label: "History", hrefTemplate: "/cron-jobs/{id}/history", permission: "cron.view" }
    ];
    dispatchTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/dispatch/{id}", permission: "staff", component: "dispatch" },
      { id: "edit", label: "Edit", hrefTemplate: "/dispatch/{id}/edit", permission: "staff", component: "dispatch" },
      { id: "manage", label: "Manage", hrefTemplate: "/dispatch/{id}/manage", policyId: "dispatch.manage", component: "dispatch" }
    ];
    dispatchJobTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/dispatch/job/{id}", permission: "staff", component: "dispatch" },
      {
        id: "run",
        label: "Run",
        hrefTemplate: "/dispatch/job/{id}/run/control",
        component: "dispatch",
        children: [
          { id: "run-control", label: "Run", hrefTemplate: "/dispatch/job/{id}/run/control", permission: "staff", component: "dispatch" },
          { id: "run-batch", label: "Batch", hrefTemplate: "/dispatch/job/{id}/run/batch", permission: "staff", component: "dispatch" },
          { id: "run-settings", label: "Settings", hrefTemplate: "/dispatch/job/{id}/run/settings", permission: "staff", component: "dispatch" }
        ]
      },
      {
        id: "dispatches",
        label: "Dispatches",
        hrefTemplate: "/dispatch/job/{id}/dispatches/list",
        permission: "staff",
        component: "dispatch",
        children: [
          { id: "dispatches-list", label: "List", hrefTemplate: "/dispatch/job/{id}/dispatches/list", permission: "staff", component: "dispatch" },
          { id: "dispatches-cbn", label: "Call by Name", hrefTemplate: "/dispatch/job/{id}/dispatches/cbn", permission: "staff", component: "dispatch" }
        ]
      },
      {
        id: "eligible-workers",
        label: "Eligible Workers",
        hrefTemplate: "/dispatch/job/{id}/eligible-workers/list",
        permission: "staff",
        component: "dispatch",
        children: [
          { id: "eligible-workers-list", label: "List", hrefTemplate: "/dispatch/job/{id}/eligible-workers/list", permission: "staff", component: "dispatch" },
          { id: "eligible-workers-check", label: "Check", hrefTemplate: "/dispatch/job/{id}/eligible-workers/check", permission: "staff", component: "dispatch" }
        ]
      },
      { id: "foreperson", label: "Foreperson", hrefTemplate: "/dispatch/job/{id}/foreperson", permission: "staff", component: "dispatch.fore" },
      {
        id: "sitespecific-t631-interviews",
        label: "Interviews",
        hrefTemplate: "/dispatch/job/{id}/sitespecific_t631_interviews",
        policyId: "sitespecific.t631.job.interviews",
        component: "sitespecific.t631.interviews",
        children: [
          // List = the pre-existing interviews page; same relevance policy as the parent.
          { id: "sitespecific-t631-interviews-list", label: "List", hrefTemplate: "/dispatch/job/{id}/sitespecific_t631_interviews", policyId: "sitespecific.t631.job.interviews", component: "sitespecific.t631.interviews" },
          // Offers is staff-only (the parent policy also grants linked employers,
          // so the child must gate on permission, not the policy).
          { id: "sitespecific-t631-interviews-offers", label: "Offers", hrefTemplate: "/dispatch/job/{id}/sitespecific_t631_interviews/offers", permission: "staff", component: "sitespecific.t631.interviews" }
        ]
      },
      // Staff AND employer users linked to the job's employer (policy, not a
      // staff permission — the policy delegates to employer.mine).
      { id: "dispatch-job-employer-contacts", label: "Employer Contacts", hrefTemplate: "/dispatch/job/{id}/employer_contacts", policyId: "dispatch.job.employer.contacts", component: "dispatch" },
      { id: "edit", label: "Edit", hrefTemplate: "/dispatch/job/{id}/edit", permission: "staff", component: "dispatch" }
    ];
    dispatchJobTypeTabTree = [
      { id: "view", label: "View", hrefTemplate: "/config/dispatch-job-type/{id}", permission: "staff", component: "dispatch" },
      { id: "edit", label: "Edit", hrefTemplate: "/config/dispatch-job-type/{id}/edit", permission: "staff", component: "dispatch" },
      { id: "notifications", label: "Notifications", hrefTemplate: "/config/dispatch-job-type/{id}/notifications", permission: "staff", component: "dispatch" },
      // Admin-gated (not staff) because the embedded generic plugin-configs page
      // hits the dispatch-eligibility config APIs, which require the admin policy.
      { id: "eligibility-plugins", label: "Eligibility Plugins", hrefTemplate: "/config/dispatch-job-type/{id}/eligibility-plugins", permission: "admin", component: "dispatch" },
      { id: "run-settings", label: "Run Settings", hrefTemplate: "/config/dispatch-job-type/{id}/run-settings", permission: "staff", component: "dispatch" },
      { id: "delete", label: "Delete", hrefTemplate: "/config/dispatch-job-type/{id}/delete", permission: "staff", component: "dispatch" }
    ];
    facilityTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/facility/{id}", policyId: "facility.view", component: "facility" },
      { id: "edit", label: "Edit", hrefTemplate: "/facility/{id}/edit", policyId: "facility.edit", component: "facility" },
      {
        id: "contact",
        label: "Contact",
        hrefTemplate: "/facility/{id}/email",
        policyId: "facility.view",
        component: "facility",
        children: [
          { id: "email", label: "Email", hrefTemplate: "/facility/{id}/email", policyId: "facility.view", component: "facility" },
          { id: "addresses", label: "Addresses", hrefTemplate: "/facility/{id}/addresses", policyId: "facility.view", component: "facility" },
          { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/facility/{id}/phone-numbers", policyId: "facility.view", component: "facility" }
        ]
      },
      { id: "logs", label: "Logs", hrefTemplate: "/facility/{id}/logs", policyId: "facility.view", component: "facility" }
    ];
    dispatchJobGroupTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/dispatch/job_group/{id}", permission: "staff", component: "dispatch.job_group" },
      { id: "edit", label: "Edit", hrefTemplate: "/dispatch/job_group/{id}/edit", permission: "staff", component: "dispatch.job_group" },
      { id: "logs", label: "Logs", hrefTemplate: "/dispatch/job_group/{id}/logs", permission: "staff", component: "dispatch.job_group" }
    ];
    edlsSheetTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/edls/sheet/{id}", policyId: "edls.sheet.view", component: "edls", children: [
        { id: "overview", label: "Overview", hrefTemplate: "/edls/sheet/{id}", policyId: "edls.sheet.view", component: "edls" },
        { id: "next-assignments", label: "Next Assignments", hrefTemplate: "/edls/sheet/{id}/next-assignments", policyId: "edls.sheet.view", component: "edls" }
      ] },
      { id: "edit", label: "Edit", hrefTemplate: "/edls/sheet/{id}/edit", policyId: "edls.sheet.edit", component: "edls" },
      { id: "manage", label: "Manage", hrefTemplate: "/edls/sheet/{id}/manage", policyId: "edls.sheet.manage_view", component: "edls" },
      { id: "assignments", label: "Assign Workers", hrefTemplate: "/edls/sheet/{id}/assignments", policyId: "edls.sheet.assign", component: "edls" },
      { id: "logs", label: "Logs", hrefTemplate: "/edls/sheet/{id}/logs", policyId: "edls.any", component: "edls", children: [
        { id: "activity", label: "Activity", hrefTemplate: "/edls/sheet/{id}/logs", policyId: "edls.any", component: "edls" },
        { id: "snapshots", label: "Snapshots", hrefTemplate: "/edls/sheet/{id}/logs/snapshots", policyId: "edls.sheet.view", component: "edls" }
      ] }
    ];
    ledgerAccountTabTree = [
      { id: "view", label: "View", hrefTemplate: "/ledger/accounts/{id}", policyId: "staff", component: "ledger" },
      { id: "edit", label: "Edit", hrefTemplate: "/ledger/accounts/{id}/edit", policyId: "staff", component: "ledger" },
      { id: "payments", label: "Payments", hrefTemplate: "/ledger/accounts/{id}/payments", policyId: "staff", component: "ledger" },
      { id: "batches", label: "Batches", hrefTemplate: "/ledger/accounts/{id}/batches", policyId: "staff", component: "ledger.payment.batch" },
      { id: "transactions", label: "Transactions", hrefTemplate: "/ledger/accounts/{id}/transactions", policyId: "staff", component: "ledger" },
      { id: "summary", label: "Summary", hrefTemplate: "/ledger/accounts/{id}/summary", policyId: "staff", component: "ledger" },
      { id: "participants", label: "Participants", hrefTemplate: "/ledger/accounts/{id}/participants", policyId: "staff", component: "ledger" },
      { id: "settings", label: "Settings", hrefTemplate: "/ledger/accounts/{id}/settings", policyId: "staff", component: "ledger" }
    ];
    ledgerPaymentTabTree = [
      { id: "view", label: "View", hrefTemplate: "/ledger/payment/{id}", policyId: "staff", component: "ledger" },
      { id: "edit", label: "Edit", hrefTemplate: "/ledger/payment/{id}/edit", policyId: "staff", component: "ledger" },
      { id: "logs", label: "Logs", hrefTemplate: "/ledger/payment/{id}/logs", policyId: "staff", component: "ledger" }
    ];
    trustElectionTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/trust/election/{id}", permission: "staff", component: "trust.elections" },
      { id: "edit", label: "Edit", hrefTemplate: "/trust/election/{id}/edit", permission: "staff", component: "trust.elections" }
    ];
    commTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/comm/{id}", policyId: "comm.view" },
      { id: "edit", label: "Edit", hrefTemplate: "/comm/{id}/edit", permission: "staff" }
    ];
    grievanceTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/grievance/{id}", permission: "staff", component: "grievance" },
      { id: "edit", label: "Edit", hrefTemplate: "/grievance/{id}/edit", permission: "staff", component: "grievance" },
      {
        id: "timeline",
        label: "Timeline",
        hrefTemplate: "/grievance/{id}/timeline",
        permission: "staff",
        component: "grievance",
        children: [
          { id: "timeline-view", label: "View", hrefTemplate: "/grievance/{id}/timeline", permission: "staff", component: "grievance" },
          { id: "status-history", label: "Edit", hrefTemplate: "/grievance/{id}/status-history", permission: "staff", component: "grievance" }
        ]
      },
      { id: "settlements", label: "Settlements", hrefTemplate: "/grievance/{id}/settlements", permission: "staff", component: "grievance.settlement" },
      { id: "files", label: "Files", hrefTemplate: "/grievance/{id}/files", permission: "staff", component: "grievance", entityContext: { framework: "entity-files", contextId: "grievance" } },
      { id: "notes", label: "Notes", hrefTemplate: "/grievance/{id}/notes", permission: "staff", component: "grievance", entityContext: { framework: "entity-notes", contextId: "grievance" } },
      { id: "logs", label: "Logs", hrefTemplate: "/grievance/{id}/logs", permission: "staff", component: "grievance" }
    ];
    grievanceTimelineTemplateTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/grievance-timeline-template/{id}", permission: "admin", component: "grievance" },
      { id: "edit", label: "Edit", hrefTemplate: "/grievance-timeline-template/{id}/edit", permission: "admin", component: "grievance" },
      { id: "items", label: "Steps", hrefTemplate: "/grievance-timeline-template/{id}/items", permission: "admin", component: "grievance" },
      { id: "logs", label: "Logs", hrefTemplate: "/grievance-timeline-template/{id}/logs", permission: "admin", component: "grievance" }
    ];
    contractTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/contract/{id}", permission: "staff", component: "contract" },
      { id: "edit", label: "Edit", hrefTemplate: "/contract/{id}/edit", permission: "staff", component: "contract" },
      {
        id: "articles",
        label: "Articles",
        hrefTemplate: "/contract/{id}/articles",
        permission: "staff",
        component: "contract",
        children: [
          { id: "articles-overview", label: "Overview", hrefTemplate: "/contract/{id}/articles", permission: "staff", component: "contract" },
          { id: "articles-outline", label: "Outline", hrefTemplate: "/contract/{id}/articles/outline", permission: "staff", component: "contract" },
          { id: "articles-edit", label: "Edit", hrefTemplate: "/contract/{id}/articles/edit", permission: "staff", component: "contract" }
        ]
      },
      { id: "outline", label: "Outline", hrefTemplate: "/contract/{id}/outline", permission: "staff", component: "contract" },
      { id: "fulltext", label: "Full text", hrefTemplate: "/contract/{id}/full-text", permission: "staff", component: "contract" },
      { id: "logs", label: "Logs", hrefTemplate: "/contract/{id}/logs", permission: "staff", component: "contract" }
    ];
    trustBenefitTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/trust-benefits/{id}", permission: "staff" },
      { id: "edit", label: "Edit", hrefTemplate: "/trust-benefits/{id}/edit", permission: "staff" }
    ];
    workerHoursTabTree = [
      { id: "view", label: "View", hrefTemplate: "/hours/{id}", permission: "staff" },
      { id: "edit", label: "Edit", hrefTemplate: "/hours/{id}/edit", permission: "workers.edit" },
      { id: "delete", label: "Delete", hrefTemplate: "/hours/{id}/delete", permission: "workers.delete" }
    ];
    employerContactTabTree = [
      { id: "view", label: "View", hrefTemplate: "/employer-contacts/{id}", policyId: "employer.manage" },
      { id: "edit", label: "Edit", hrefTemplate: "/employer-contacts/{id}/edit", policyId: "employer.manage" },
      { id: "name", label: "Name", hrefTemplate: "/employer-contacts/{id}/name", policyId: "employer.manage" },
      { id: "email", label: "Email", hrefTemplate: "/employer-contacts/{id}/email", policyId: "employer.manage" },
      { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/employer-contacts/{id}/phone-numbers", policyId: "employer.manage" },
      { id: "addresses", label: "Addresses", hrefTemplate: "/employer-contacts/{id}/addresses", policyId: "employer.manage" },
      { id: "employers", label: "Employers", hrefTemplate: "/employer-contacts/{id}/employers", permission: "staff" },
      {
        id: "comm",
        label: "Comm",
        hrefTemplate: "/employer-contacts/{id}/comm/history",
        permission: "staff",
        children: [
          { id: "comm-history", label: "History", hrefTemplate: "/employer-contacts/{id}/comm/history", permission: "staff" },
          { id: "send-sms", label: "Send SMS", hrefTemplate: "/employer-contacts/{id}/comm/send-sms", permission: "staff" },
          { id: "send-email", label: "Send Email", hrefTemplate: "/employer-contacts/{id}/comm/send-email", permission: "staff" },
          { id: "send-postal", label: "Send Postal", hrefTemplate: "/employer-contacts/{id}/comm/send-postal", permission: "staff" },
          { id: "send-inapp", label: "Send In-App", hrefTemplate: "/employer-contacts/{id}/comm/send-inapp", permission: "staff" }
        ]
      },
      { id: "user", label: "User", hrefTemplate: "/employer-contacts/{id}/user", policyId: "employer.manage" }
    ];
    providerContactTabTree = [
      { id: "view", label: "View", hrefTemplate: "/trust-provider-contacts/{id}", permission: "providers.view" },
      { id: "edit", label: "Edit", hrefTemplate: "/trust-provider-contacts/{id}/edit", permission: "providers.edit" },
      { id: "name", label: "Name", hrefTemplate: "/trust-provider-contacts/{id}/name", permission: "providers.edit" },
      { id: "email", label: "Email", hrefTemplate: "/trust-provider-contacts/{id}/email", permission: "providers.edit" },
      { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/trust-provider-contacts/{id}/phone-numbers", permission: "providers.edit" },
      { id: "addresses", label: "Addresses", hrefTemplate: "/trust-provider-contacts/{id}/addresses", permission: "providers.edit" },
      { id: "providers", label: "Providers", hrefTemplate: "/trust-provider-contacts/{id}/providers", permission: "staff" },
      {
        id: "comm",
        label: "Comm",
        hrefTemplate: "/trust-provider-contacts/{id}/comm/history",
        permission: "staff",
        children: [
          { id: "comm-history", label: "History", hrefTemplate: "/trust-provider-contacts/{id}/comm/history", permission: "staff" },
          { id: "send-sms", label: "Send SMS", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-sms", permission: "staff" },
          { id: "send-email", label: "Send Email", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-email", permission: "staff" },
          { id: "send-postal", label: "Send Postal", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-postal", permission: "staff" },
          { id: "send-inapp", label: "Send In-App", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-inapp", permission: "staff" }
        ]
      },
      { id: "user", label: "User", hrefTemplate: "/trust-provider-contacts/{id}/user", permission: "admin" }
    ];
    userTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/users/{id}", permission: "admin" },
      {
        id: "contact",
        label: "Contact",
        hrefTemplate: "/users/{id}/contact/email",
        permission: "admin",
        children: [
          { id: "email", label: "Email", hrefTemplate: "/users/{id}/contact/email", permission: "admin" },
          { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/users/{id}/contact/phone-numbers", permission: "admin" },
          { id: "addresses", label: "Addresses", hrefTemplate: "/users/{id}/contact/addresses", permission: "admin" }
        ]
      },
      {
        id: "comm",
        label: "Comm",
        hrefTemplate: "/users/{id}/comm/history",
        permission: "staff",
        children: [
          { id: "comm-history", label: "History", hrefTemplate: "/users/{id}/comm/history", permission: "staff" },
          { id: "send-sms", label: "Send SMS", hrefTemplate: "/users/{id}/comm/send-sms", permission: "staff" },
          { id: "send-email", label: "Send Email", hrefTemplate: "/users/{id}/comm/send-email", permission: "staff" },
          { id: "send-postal", label: "Send Postal", hrefTemplate: "/users/{id}/comm/send-postal", permission: "staff" },
          { id: "send-inapp", label: "Send In-App", hrefTemplate: "/users/{id}/comm/send-inapp", permission: "staff" }
        ]
      },
      { id: "dashboard", label: "Dashboard", hrefTemplate: "/users/{id}/dashboard", permission: "staff" },
      { id: "logs", label: "Logs", hrefTemplate: "/users/{id}/logs", permission: "admin" },
      { id: "session_history", label: "Session History", hrefTemplate: "/users/{id}/session_history", permission: "admin", component: "system.session_history" }
    ];
    wsClientTabTree = [
      { id: "settings", label: "Settings", hrefTemplate: "/admin/ws/clients/{id}", permission: "admin" },
      { id: "credentials", label: "Credentials", hrefTemplate: "/admin/ws/clients/{id}/credentials", permission: "admin" },
      { id: "ip-rules", label: "IP Rules", hrefTemplate: "/admin/ws/clients/{id}/ip-rules", permission: "admin" },
      {
        id: "freeman-bearer-authorization",
        label: "Freeman Bearer Authorization",
        hrefTemplate: "/admin/ws/clients/{id}/freeman-bearer-authorization",
        permission: "admin",
        component: "sitespecific.freeman.authorization"
      },
      { id: "test", label: "Test", hrefTemplate: "/admin/ws/clients/{id}/test", permission: "admin" },
      { id: "swagger", label: "Swagger", hrefTemplate: "/admin/ws/clients/{id}/swagger", permission: "admin" },
      { id: "logs", label: "Logs", hrefTemplate: "/admin/ws/clients/{id}/logs", permission: "admin" }
    ];
    sftpClientDestinationTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/config/sftp/client/{id}", permission: "admin", component: "system.sftp.client" },
      { id: "connection", label: "Connection", hrefTemplate: "/config/sftp/client/{id}/connection", permission: "admin", component: "system.sftp.client" },
      { id: "test", label: "Test", hrefTemplate: "/config/sftp/client/{id}/test", permission: "admin", component: "system.sftp.client" },
      { id: "logs", label: "Logs", hrefTemplate: "/config/sftp/client/{id}/logs", permission: "admin", component: "system.sftp.client" },
      { id: "edit", label: "Edit", hrefTemplate: "/config/sftp/client/{id}/edit", permission: "admin", component: "system.sftp.client" }
    ];
    ledgerPaymentBatchTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/ledger/payment-batch/{id}", policyId: "staff", component: "ledger.payment.batch" },
      { id: "edit", label: "Edit", hrefTemplate: "/ledger/payment-batch/{id}/edit", policyId: "staff", component: "ledger.payment.batch" },
      { id: "payments", label: "Payments", hrefTemplate: "/ledger/payment-batch/{id}/payments", policyId: "staff", component: "ledger.payment.batch" },
      { id: "logs", label: "Logs", hrefTemplate: "/ledger/payment-batch/{id}/logs", policyId: "staff", component: "ledger.payment.batch" }
    ];
    bulkMessageTabTree = [
      { id: "details", label: "Details", hrefTemplate: "/bulk/{id}", policyId: "bulk.edit" },
      { id: "edit", label: "Edit", hrefTemplate: "/bulk/{id}/edit", policyId: "bulk.edit" },
      { id: "message", label: "Message", hrefTemplate: "/bulk/{id}/message", policyId: "bulk.edit" },
      {
        id: "recipients",
        label: "Recipients",
        hrefTemplate: "/bulk/{id}/recipients/list",
        policyId: "bulk.edit",
        children: [
          { id: "recipients-list", label: "List", hrefTemplate: "/bulk/{id}/recipients/list", policyId: "bulk.edit" },
          { id: "recipients-add", label: "Add", hrefTemplate: "/bulk/{id}/recipients/add", policyId: "bulk.edit" }
        ]
      },
      { id: "deliver", label: "Deliver", hrefTemplate: "/bulk/{id}/deliver", policyId: "bulk.edit" },
      { id: "test", label: "Test", hrefTemplate: "/bulk/{id}/test", policyId: "bulk.edit" },
      { id: "logs", label: "Logs", hrefTemplate: "/bulk/{id}/logs", policyId: "bulk.edit" }
    ];
    businessCalendarTabTree = [
      { id: "settings", label: "Settings", hrefTemplate: "/config/business-calendars/{id}", permission: "admin" },
      { id: "closed-days", label: "Closed Days", hrefTemplate: "/config/business-calendars/{id}/closed-days", permission: "admin" },
      { id: "vacations", label: "Vacations", hrefTemplate: "/config/business-calendars/{id}/vacations", permission: "admin" },
      { id: "open-days", label: "Forced-Open Days", hrefTemplate: "/config/business-calendars/{id}/open-days", permission: "admin" },
      { id: "test", label: "Test", hrefTemplate: "/config/business-calendars/{id}/test", permission: "admin" }
    ];
    optionsTabTree = [
      { id: "list", label: "List", hrefTemplate: "/config/options/{id}/list", permission: "admin" },
      { id: "export", label: "Export", hrefTemplate: "/config/options/{id}/export", permission: "admin" },
      { id: "import", label: "Import", hrefTemplate: "/config/options/{id}/import", permission: "admin" }
    ];
    wsTabTree = [
      { id: "ws-services", label: "Services", hrefTemplate: "/admin/ws/services", permission: "admin" },
      { id: "ws-clients", label: "Clients", hrefTemplate: "/admin/ws/clients", permission: "admin" },
      { id: "ws-stats", label: "Stats", hrefTemplate: "/admin/ws/stats", permission: "admin" }
    ];
    wcTabTree = [
      { id: "wc-status", label: "Status", hrefTemplate: "/admin/wc/status", permission: "admin" },
      { id: "wc-overview", label: "Overview", hrefTemplate: "/admin/wc/overview", permission: "admin" },
      { id: "wc-cache", label: "Cache", hrefTemplate: "/admin/wc/cache", permission: "admin" },
      { id: "wc-stats", label: "Stats", hrefTemplate: "/admin/wc/stats", permission: "admin" },
      { id: "wc-info", label: "Info", hrefTemplate: "/admin/wc/info", permission: "admin" }
    ];
    denormTabTree = [
      { id: "denorm-status", label: "Status", hrefTemplate: "/admin/denorm", permission: "admin" },
      { id: "denorm-relationships", label: "Relationships", hrefTemplate: "/admin/denorm/relationships", permission: "admin" }
    ];
    recordMetadataTabTree = [
      { id: "record-metadata-list", label: "History", hrefTemplate: "/admin/metadata/list", permission: "admin" },
      { id: "record-metadata-backfill", label: "Fill In", hrefTemplate: "/admin/metadata/backfill", permission: "admin" }
    ];
    userRolesTabTree = [
      { id: "roles", label: "Roles", hrefTemplate: "/admin/users/roles", permission: "admin" },
      { id: "worker-users", label: "Worker Users", hrefTemplate: "/admin/users/roles/workers", permission: "admin" },
      { id: "employer-users", label: "Employer Users", hrefTemplate: "/admin/users/roles/employers", permission: "admin" },
      { id: "provider-users", label: "Provider Users", hrefTemplate: "/admin/users/roles/providers", permission: "admin" }
    ];
    tabTreeRegistry = {
      worker: workerTabTree,
      worker_certification: workerCertificationTabTree,
      employer: employerTabTree,
      employer_contact: employerContactTabTree,
      company: companyTabTree,
      provider: providerTabTree,
      provider_contact: providerContactTabTree,
      policy: policyTabTree,
      event: eventTabTree,
      bargaining_unit: bargainingUnitTabTree,
      btu_csg: btuCsgTabTree,
      cron_job: cronJobTabTree,
      dispatch: dispatchTabTree,
      dispatch_job: dispatchJobTabTree,
      dispatch_job_type: dispatchJobTypeTabTree,
      dispatch_job_group: dispatchJobGroupTabTree,
      edls_sheet: edlsSheetTabTree,
      ledger_account: ledgerAccountTabTree,
      ledger_payment: ledgerPaymentTabTree,
      trust_benefit: trustBenefitTabTree,
      worker_hours: workerHoursTabTree,
      user: userTabTree,
      ws_client: wsClientTabTree,
      sftp_client_destination: sftpClientDestinationTabTree,
      bulk_message: bulkMessageTabTree,
      ledger_payment_batch: ledgerPaymentBatchTabTree,
      facility: facilityTabTree,
      trust_election: trustElectionTabTree,
      comm: commTabTree,
      grievance: grievanceTabTree,
      grievanceTimelineTemplate: grievanceTimelineTemplateTabTree,
      contract: contractTabTree,
      business_calendar: businessCalendarTabTree,
      options: optionsTabTree,
      ws: wsTabTree,
      wc: wcTabTree,
      denorm: denormTabTree,
      record_metadata: recordMetadataTabTree,
      user_roles: userRolesTabTree
    };
  }
});

// server/plugins/tokens/row-key.ts
import { getTableColumns } from "drizzle-orm";
function resolveRowKey(entity, name) {
  const wanted = normalizeFieldName(name);
  for (const key of Object.keys(entity.row)) {
    if (normalizeFieldName(key) === wanted) return key;
  }
  if (entity.table) {
    for (const [prop, col] of Object.entries(getTableColumns(entity.table))) {
      if (normalizeFieldName(col.name) === wanted) return prop;
    }
  }
  return null;
}
var init_row_key = __esm({
  "server/plugins/tokens/row-key.ts"() {
    "use strict";
    init_tokens();
  }
});

// server/plugins/tokens/entity-location.ts
import { getTableColumns as getTableColumns2 } from "drizzle-orm";
function hrefTakesOnlyId(template) {
  if (!template.includes("{id}")) return false;
  return !/\{[^}]*\}/.test(template.replace(/\{id\}/g, ""));
}
function tabLabel(tab, all) {
  if (!tab.parent) return tab.label;
  const parent = all.find((t) => t.id === tab.parent);
  return parent ? `${parent.label} \u203A ${tab.label}` : tab.label;
}
function columnNamesOf(plugin) {
  const table = plugin.metadata.entityTable;
  if (!table) return [];
  const out = [];
  for (const [prop, col] of Object.entries(getTableColumns2(table))) {
    out.push(prop, col.name);
  }
  return out;
}
function fieldNamesOf(plugin) {
  return [...columnNamesOf(plugin), ...plugin.metadata.entityFields ?? []];
}
function problemsWith(plugin, declaration, tabs, allTabs) {
  const problems = [];
  if (allTabs.length === 0) {
    problems.push(`tab entity "${declaration.tabEntity}" has no tabs`);
    return problems;
  }
  if (!tabs.some((t) => t.id === declaration.defaultTab)) {
    const known = allTabs.find((t) => t.id === declaration.defaultTab);
    problems.push(
      known ? `default tab "${declaration.defaultTab}" has an href template ("${known.hrefTemplate}") that needs more than {id}` : `default tab "${declaration.defaultTab}" is not a tab of "${declaration.tabEntity}"`
    );
  }
  const columns = columnNamesOf(plugin);
  const fields = fieldNamesOf(plugin);
  if (fields.length === 0) {
    problems.push(
      `the kind declares neither an entityTable nor any entityFields, so id field "${declaration.idField}" cannot be checked against anything its rows carry`
    );
  } else {
    const wanted = normalizeFieldName(declaration.idField);
    if (!fields.some((c) => normalizeFieldName(c) === wanted)) {
      problems.push(
        `id field "${declaration.idField}" is neither a column of the kind's table nor one of its declared fields`
      );
    }
  }
  if (columns.some((c) => normalizeFieldName(c) === ENTITY_PATH_FIELD)) {
    problems.push(
      `the kind's table already has a real "path" column, which a derived path field would shadow`
    );
  }
  if ((plugin.metadata.entityFields ?? []).some(
    (f) => normalizeFieldName(f) === ENTITY_PATH_FIELD
  )) {
    problems.push(`the kind already advertises a "path" field of its own`);
  }
  return problems;
}
function entityLocations() {
  const version = tokenRegistryVersion();
  if (!locationsCache || locationsVersion !== version) {
    locationsCache = collectEntityLocations();
    locationsVersion = version;
  }
  return locationsCache;
}
function collectEntityLocations() {
  const map = /* @__PURE__ */ new Map();
  const failures = [];
  for (const plugin of tokenPluginRegistry.list()) {
    const declaration = plugin.metadata.entityLocation;
    if (!declaration) continue;
    const kind = plugin.metadata.outputType;
    const existing = map.get(kind);
    if (existing) {
      failures.push(
        `Two token plugins declare where records of kind "${kind}" live (${existing.pluginId} and ${plugin.metadata.id}) \u2014 declare it once, on the plugin that owns the kind.`
      );
      continue;
    }
    const allTabs = flattenTabTree(getTabTreeForEntity(declaration.tabEntity));
    const tabs = allTabs.filter((t) => hrefTakesOnlyId(t.hrefTemplate));
    const dropped = allTabs.filter((t) => !hrefTakesOnlyId(t.hrefTemplate));
    if (dropped.length > 0) {
      logger.warn(
        `Token entity "${kind}" cannot offer ${dropped.length} tab(s) of "${declaration.tabEntity}": their href templates need more than {id}.`,
        { service: "tokens", tabs: dropped.map((t) => t.id) }
      );
    }
    const problems = problemsWith(plugin, declaration, tabs, allTabs);
    if (problems.length > 0) {
      failures.push(
        `Token plugin ${plugin.metadata.id} declares a location for kind "${kind}" that cannot be honoured: ${problems.join("; ")}.`
      );
      continue;
    }
    map.set(kind, {
      kind,
      pluginId: plugin.metadata.id,
      kindLabel: plugin.metadata.name,
      declaration,
      requiredComponent: plugin.metadata.requiredComponent,
      tabs,
      defaultTab: tabs.find((t) => t.id === declaration.defaultTab),
      borrowed: normalizeFieldName(declaration.idField) !== "id"
    });
  }
  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
  return map;
}
function validateTokenEntityLocations() {
  return entityLocations().size;
}
function entityDeclaresLocation(kind) {
  return entityLocations().has(kind);
}
function listEntityLocationKinds() {
  return [...entityLocations().keys()].sort();
}
function resolveEntityPath(entity, tabId) {
  const location = entityLocations().get(entity.kind);
  if (!location) return null;
  const key = resolveRowKey(entity, location.declaration.idField);
  if (!key) return null;
  const raw = entity.row[key];
  const id = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (!id) return null;
  const tab = (tabId ? location.tabs.find((t) => t.id === tabId) : void 0) ?? location.defaultTab;
  return buildTabHref(tab.hrefTemplate, encodeURIComponent(id));
}
function sampleEntityPath(kind, tabId) {
  const location = entityLocations().get(kind);
  if (!location) return null;
  const tab = (tabId ? location.tabs.find((t) => t.id === tabId) : void 0) ?? location.defaultTab;
  return buildTabHref(tab.hrefTemplate, SAMPLE_RECORD_ID);
}
function tabChoicesForKind(kind) {
  const location = entityLocations().get(kind);
  if (!location) return [];
  return location.tabs.map((tab) => ({
    value: tab.id,
    label: tabLabel(tab, location.tabs),
    ...tab.component ? { component: tab.component } : {}
  }));
}
var ENTITY_PATH_FIELD, ENTITY_PATH_SEGMENT, ENTITY_URL_SEGMENT, SAMPLE_RECORD_ID, locationsCache, locationsVersion;
var init_entity_location = __esm({
  "server/plugins/tokens/entity-location.ts"() {
    "use strict";
    init_tokens();
    init_tabRegistry();
    init_logger();
    init_registry();
    init_row_key();
    ENTITY_PATH_FIELD = "path";
    ENTITY_PATH_SEGMENT = "path";
    ENTITY_URL_SEGMENT = "url";
    SAMPLE_RECORD_ID = "12345678";
    locationsCache = null;
    locationsVersion = -1;
  }
});

// server/plugins/tokens/evaluate.ts
import { getTableColumns as getTableColumns3 } from "drizzle-orm";
function specOf(p) {
  return {
    name: p.metadata.segmentName,
    inputTypes: p.metadata.inputTypes,
    outputType: p.metadata.outputType,
    args: p.metadata.args,
    label: p.metadata.name,
    description: p.metadata.description,
    defaultLeaf: p.metadata.defaultLeaf
  };
}
function getDefaultLeafForKind(kind) {
  return tokenPluginRegistry.list().find((p) => p.metadata.outputType === kind && p.metadata.defaultLeaf !== void 0)?.metadata.defaultLeaf;
}
function buildSegmentSpecsForRoots(rootNames) {
  const named = new Set(rootNames);
  return tokenPluginRegistry.list().filter(
    (p) => !p.metadata.inputTypes.includes("root") || named.has(p.metadata.segmentName)
  ).map(specOf);
}
function getTokenFieldIndex() {
  const version = `${tokenRegistryVersion()}`;
  if (!fieldIndexCache || fieldIndexVersion !== version) {
    fieldIndexCache = buildTokenFieldIndex();
    fieldIndexVersion = version;
  }
  return fieldIndexCache;
}
function buildTokenFieldIndex() {
  const index = {};
  for (const p of tokenPluginRegistry.list()) {
    const type = p.metadata.outputType;
    if (type === "value") continue;
    const entry = index[type] ??= { names: [] };
    if (p.metadata.entityTable) {
      for (const col of Object.values(getTableColumns3(p.metadata.entityTable))) {
        if (!entry.names.includes(col.name)) entry.names.push(col.name);
      }
    }
    for (const name of p.metadata.entityFields ?? []) {
      if (!entry.names.includes(name)) entry.names.push(name);
    }
    if (p.metadata.entityLocation && !entry.names.includes(ENTITY_PATH_FIELD)) {
      entry.names.push(ENTITY_PATH_FIELD);
    }
    if (p.metadata.entityFieldsOpen || !p.metadata.entityTable && !p.metadata.entityFields) {
      entry.open = true;
    }
  }
  return index;
}
function createTokenEvalContext(storage, contactId, options) {
  const roots = {};
  for (const seed of options?.seeds ?? []) roots[seed.name] = seed.entity;
  return {
    storage,
    contactId,
    now: /* @__PURE__ */ new Date(),
    sample: options?.sample,
    sampleSetIds: options?.sampleSetIds,
    roots,
    cache: options?.cache ?? /* @__PURE__ */ new Map(),
    vars: {}
  };
}
function rootIsSeeded(ctx, plugin) {
  if (ctx.roots[plugin.metadata.segmentName]) return true;
  if (plugin.metadata.recipientRooted && ctx.contactId) return true;
  if (plugin.metadata.seedless) return true;
  return false;
}
function sampleLeafValue(sampleSetId, entityKind, plugin, args) {
  const key = plugin.metadata.segmentName === "field" && args.name ? args.name : plugin.metadata.segmentName;
  return sampleSetValue(entityKind, sampleSetId, key) ?? plugin.sampleValue?.(args) ?? plugin.metadata.example ?? plugin.metadata.defaultValue ?? "";
}
function applyArgDefaults(plugin, args) {
  const out = { ...args };
  for (const [key, spec] of Object.entries(plugin.metadata.args || {})) {
    if (out[key] === void 0 && spec.default !== void 0) {
      out[key] = spec.default;
    }
  }
  return out;
}
async function evaluateChain(segments, ctx) {
  let currentType = "root";
  let entity = null;
  let leaf;
  let sample = Boolean(ctx.sample);
  let sampleSetId;
  for (const seg of segments) {
    const plugin = findSegmentPlugin(seg.name, currentType);
    if (!plugin) {
      if (findRegisteredSegmentPlugin(seg.name, currentType)) {
        return { status: "missing", defaultValue: leafDefault(segments) };
      }
      return {
        status: "invalid",
        error: `unknown segment '${seg.name}' for type '${currentType}'`
      };
    }
    if (currentType === "root") {
      sample = Boolean(ctx.sample) && !rootIsSeeded(ctx, plugin);
      sampleSetId = ctx.sampleSetIds?.[plugin.metadata.segmentName];
    }
    leaf = plugin;
    const declaredArgs = plugin.metadata.args || {};
    for (const key of Object.keys(seg.args)) {
      if (!declaredArgs[key]) {
        return {
          status: "invalid",
          error: `unknown argument '${key}' on '${seg.name}'`
        };
      }
    }
    const args = applyArgDefaults(plugin, seg.args);
    for (const [key, spec] of Object.entries(declaredArgs)) {
      if (spec.required && args[key] === void 0) {
        return {
          status: "invalid",
          error: `missing required argument '${key}' on '${seg.name}'`
        };
      }
    }
    if (seg.name === "field" && args.name !== void 0) {
      const known = getTokenFieldIndex()[currentType];
      if (known && !known.open) {
        const wanted = normalizeFieldName(args.name);
        if (!known.names.some((n) => normalizeFieldName(n) === wanted)) {
          return {
            status: "invalid",
            error: `'${args.name}' is not a field of ${currentType}`
          };
        }
      }
    }
    if (sample && plugin.metadata.outputType === "value") {
      return {
        status: "ok",
        value: sampleLeafValue(sampleSetId, currentType, plugin, args)
      };
    }
    if (!sample && entity === null && currentType !== "root") {
      return { status: "missing", defaultValue: leafDefault(segments) };
    }
    entity = sample ? {} : await plugin.resolve(entity, args, ctx);
    ctx.vars.entity = entity;
    currentType = plugin.metadata.outputType;
  }
  if (currentType !== "value") {
    const defaultLeafName = getDefaultLeafForKind(currentType);
    if (defaultLeafName !== void 0) {
      const fieldPlugin = findSegmentPlugin("field", currentType);
      if (fieldPlugin) {
        const args = applyArgDefaults(fieldPlugin, { name: defaultLeafName });
        if (sample) {
          return {
            status: "ok",
            value: sampleLeafValue(sampleSetId, currentType, fieldPlugin, args)
          };
        }
        if (entity === null) {
          return { status: "missing", defaultValue: fieldPlugin.metadata.defaultValue ?? "" };
        }
        const resolved = await fieldPlugin.resolve(entity, args, ctx);
        const defaultValue2 = fieldPlugin.metadata.defaultValue ?? "";
        if (resolved === null || resolved === void 0 || resolved === "") {
          return { status: "missing", defaultValue: defaultValue2 };
        }
        return { status: "ok", value: String(resolved) };
      }
    }
    return { status: "invalid", error: "chain does not end in a value" };
  }
  const defaultValue = leaf?.metadata.defaultValue ?? "";
  if (entity === null || entity === void 0 || entity === "") {
    return { status: "missing", defaultValue };
  }
  return { status: "ok", value: String(entity) };
}
function leafDefault(segments) {
  let currentType = "root";
  let def = "";
  for (const seg of segments) {
    const plugin = findRegisteredSegmentPlugin(seg.name, currentType);
    if (!plugin) break;
    def = plugin.metadata.defaultValue ?? "";
    currentType = plugin.metadata.outputType;
  }
  if (currentType !== "value") {
    const defaultLeafName = getDefaultLeafForKind(currentType);
    if (defaultLeafName !== void 0) {
      const fieldPlugin = findSegmentPlugin("field", currentType);
      if (fieldPlugin) return fieldPlugin.metadata.defaultValue ?? def;
    }
  }
  return def;
}
async function renderTokens(template, ctx, options = {}) {
  const unknownTokens = [];
  const missingValues = [];
  const emptyValues = [];
  const matches = Array.from(template.matchAll(TOKEN_PATTERN));
  if (matches.length === 0) {
    return { output: template, unknownTokens, missingValues, emptyValues };
  }
  let output = "";
  let cursor = 0;
  for (const m of matches) {
    output += template.slice(cursor, m.index);
    cursor = (m.index ?? 0) + m[0].length;
    const expr = m[1];
    const parsed = parseTokenChain(expr);
    let replacement;
    if (!parsed.ok) {
      unknownTokens.push(expr);
      replacement = options.strictUnknown ? `[unknown token: ${expr}]` : m[0];
    } else {
      const result = await evaluateChain(parsed.segments, ctx);
      if (result.status === "invalid") {
        unknownTokens.push(expr);
        replacement = options.strictUnknown ? `[unknown token: ${expr}]` : m[0];
      } else {
        let value;
        if (result.status === "missing") {
          missingValues.push(expr);
          value = result.defaultValue;
        } else {
          value = result.value;
        }
        if (value === "") emptyValues.push(expr);
        const leaf = leafPluginFor(parsed.segments);
        replacement = options.clean ? options.clean(value, {
          id: leaf?.metadata.id ?? null,
          emitsHtml: leaf?.metadata.emitsHtml === true
        }) : value;
      }
    }
    output += replacement;
  }
  output += template.slice(cursor);
  return { output, unknownTokens, missingValues, emptyValues };
}
function leafPluginFor(segments) {
  let currentType = "root";
  let leaf;
  for (const seg of segments) {
    const plugin = findSegmentPlugin(seg.name, currentType);
    if (!plugin) return void 0;
    leaf = plugin;
    currentType = plugin.metadata.outputType;
  }
  if (currentType !== "value" && getDefaultLeafForKind(currentType) !== void 0) {
    return findSegmentPlugin("field", currentType) ?? leaf;
  }
  return leaf;
}
function validateTokenExpressionForRoots(expr, rootNames) {
  const parsed = parseTokenChain(expr);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const v = validateChain(
    parsed.segments,
    buildSegmentSpecsForRoots(rootNames),
    buildTokenFieldIndex()
  );
  if (!v.ok) return { ok: false, error: v.error };
  return { ok: true };
}
function describeChain(expr) {
  const parsed = parseTokenChain(expr);
  if (!parsed.ok) return null;
  const leaf = leafPluginFor(parsed.segments);
  if (!leaf) return null;
  const last = parsed.segments[parsed.segments.length - 1];
  let lastOutputType = "root";
  for (const seg of parsed.segments) {
    const p = findSegmentPlugin(seg.name, lastOutputType);
    if (!p) break;
    lastOutputType = p.metadata.outputType;
  }
  let label;
  if (last?.name === "field" && last.args.name) {
    label = `${last.args.name} field`;
  } else {
    const dl = getDefaultLeafForKind(lastOutputType);
    label = dl !== void 0 ? `${dl} field` : leaf.metadata.name;
  }
  return {
    label,
    defaultValue: last?.args.default ?? leaf.metadata.defaultValue ?? "",
    example: leaf.metadata.example ?? "",
    scope: parsed.segments[0]?.name ?? "system"
  };
}
function buildTokenPickerEntries(rootNames) {
  return buildPickerEntries(rootNames);
}
function buildPickerEntries(rootNames) {
  const all = tokenPluginRegistry.listEnabledSync();
  const enabled = all.filter((p) => !p.metadata.hiddenFromPicker);
  const fieldCatalog = buildTokenFieldIndex();
  const entries = [];
  const emitEntityEntry = (prefix, scope, label, type) => {
    const fields = fieldCatalog[type];
    const names = fields?.names ?? [];
    const description = names.length ? `Any field of this record (${names.slice(0, 3).join(", ")}${names.length > 3 ? ", \u2026" : ""})` : "Any field of this record";
    const dl = getDefaultLeafForKind(type);
    if (dl !== void 0) {
      entries.push({
        id: prefix,
        label: `${label} (${dl})`,
        description: `${dl} \u2014 default field (insert as {{${prefix}}})`,
        scope,
        insertText: `{{${prefix}}}`,
        defaultValue: "",
        example: ""
      });
    }
    const id = `${prefix}.field(name="")`;
    entries.push({
      id,
      label: `${label} field\u2026`,
      description,
      scope,
      insertText: `{{${prefix}.field(name="")}}`,
      defaultValue: "",
      example: ""
    });
  };
  const walk = (prefix, scope, rootLabel, type, depth, pool = enabled) => {
    if (type !== "value" && type !== "system") {
      emitEntityEntry(prefix, scope, rootLabel, type);
    }
    for (const p of pool) {
      if (!p.metadata.inputTypes.includes(type)) continue;
      if (p.metadata.outputType === "value") {
        const hasRequired = Object.values(p.metadata.args || {}).some(
          (a) => a.required && a.default === void 0
        );
        if (hasRequired) continue;
        const id = `${prefix}.${p.metadata.segmentName}`;
        entries.push({
          id,
          label: `${rootLabel} ${p.metadata.shortLabel ?? p.metadata.name}`,
          description: p.metadata.description ?? "",
          scope,
          insertText: `{{${id}}}`,
          defaultValue: p.metadata.defaultValue ?? "",
          example: p.metadata.example ?? ""
        });
      } else if (depth < 2 && !p.metadata.inputTypes.includes("root")) {
        walk(
          `${prefix}.${p.metadata.segmentName}`,
          scope,
          `${rootLabel} ${p.metadata.shortLabel ?? p.metadata.name.toLowerCase()}`,
          p.metadata.outputType,
          depth + 1,
          pool
        );
      }
    }
  };
  const seen = /* @__PURE__ */ new Set();
  for (const name of rootNames) {
    if (seen.has(name)) continue;
    seen.add(name);
    const root = all.find(
      (p) => p.metadata.segmentName === name && p.metadata.inputTypes.includes("root")
    );
    if (!root) continue;
    const contextRoot = Boolean(root.metadata.contextRoot);
    if (!contextRoot && root.metadata.hiddenFromPicker) continue;
    walk(
      name,
      name,
      root.metadata.name,
      root.metadata.outputType,
      0,
      contextRoot ? all : enabled
    );
  }
  return entries;
}
var fieldIndexCache, fieldIndexVersion;
var init_evaluate = __esm({
  "server/plugins/tokens/evaluate.ts"() {
    "use strict";
    init_tokens();
    init_registry();
    init_sample_sets();
    init_entity_location();
    fieldIndexCache = null;
    fieldIndexVersion = "";
  }
});

// server/plugins/tokens/root-coverage.ts
function missingIndexedFields(entity) {
  const entry = getTokenFieldIndex()[entity.kind];
  if (!entry || entry.open) return [];
  return entry.names.filter((name) => {
    if (normalizeFieldName(name) === ENTITY_PATH_FIELD && entityDeclaresLocation(entity.kind)) {
      return resolveEntityPath(entity) === null;
    }
    const key = resolveRowKey(entity, name);
    return key === null || !Object.hasOwn(entity.row, key);
  });
}
var init_root_coverage = __esm({
  "server/plugins/tokens/root-coverage.ts"() {
    init_evaluate();
    init_entity_location();
    init_row_key();
    init_tokens();
  }
});

export {
  getTabsForEntity,
  init_tabRegistry,
  resolveRowKey,
  init_row_key,
  ENTITY_PATH_FIELD,
  ENTITY_PATH_SEGMENT,
  ENTITY_URL_SEGMENT,
  entityLocations,
  validateTokenEntityLocations,
  entityDeclaresLocation,
  listEntityLocationKinds,
  resolveEntityPath,
  sampleEntityPath,
  tabChoicesForKind,
  init_entity_location,
  buildSegmentSpecsForRoots,
  buildTokenFieldIndex,
  createTokenEvalContext,
  evaluateChain,
  renderTokens,
  validateTokenExpressionForRoots,
  describeChain,
  buildTokenPickerEntries,
  init_evaluate,
  missingIndexedFields,
  init_root_coverage
};
