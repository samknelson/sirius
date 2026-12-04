import {
  EMPLOYER_VISIBLE_STATUSES,
  projectWorkerAssignments
} from "./chunk-GXITTHOB.js";
import {
  resolveStaffRecipients
} from "./chunk-XZU6L257.js";
import {
  webServiceRegistry
} from "./chunk-QPM34KYR.js";
import {
  init_dispatch_status_notifier
} from "./chunk-YPNTDAGM.js";
import {
  init_edls_sheet_status_notifier
} from "./chunk-XSULRLQP.js";
import {
  init_grievance_settlement_notifier
} from "./chunk-IIEREIBR.js";
import {
  eventNotifierRegistry,
  init_registry,
  registerEventNotifier
} from "./chunk-PW6KWREC.js";
import {
  init_template_schema,
  templatesSchemaBlock
} from "./chunk-ULCNOTWH.js";
import {
  T631_INTERVIEW_ENTITY_KIND,
  init_edls_worker_assignment,
  init_sitespecific_t631_interview,
  renderWorkerAssignmentSms
} from "./chunk-HPZVPUKN.js";
import {
  absoluteUrl,
  init_base_url
} from "./chunk-FMPDHK2B.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  init_component_cache,
  init_session_ip,
  init_storage,
  isComponentEnabledSync,
  normalizeSessionIp,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  init_session_device,
  suppliedSessionUserAgent
} from "./chunk-7WLAAWRF.js";
import {
  init_event_bus,
  init_logger,
  logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  formatYmd,
  getTodayYmd,
  init_date,
  init_schema11 as init_schema,
  isValidYmd,
  isYmdBefore,
  optionsGrievanceRoles
} from "./chunk-FJFQW5GF.js";
import {
  escapeHtml,
  init_escape
} from "./chunk-HX3DTMN4.js";

// server/plugins/event-notifier/index.ts
init_logger();
init_core();
init_registry();
import { z } from "zod";

// server/plugins/event-notifier/types.ts
var ALL_NOTIFICATION_MEDIA = [
  "email",
  "sms",
  "inapp",
  "postal"
];

// server/plugins/event-notifier/index.ts
init_registry();

// server/plugins/event-notifier/plugins/steward-assignment-notifier.ts
init_event_bus();
init_registry();
function bodyFor(operation) {
  switch (operation) {
    case "created":
      return "You have a new steward assignment.";
    case "deleted":
      return "A steward assignment has been removed.";
    case "updated":
    default:
      return "Your steward assignment has been updated.";
  }
}
function payloadOf(ctx) {
  return ctx.payload;
}
var stewardAssignmentNotifier = {
  id: "steward-assignment-notifier",
  name: "Steward Assignment Notifier",
  description: "Notifies a worker when their steward assignment is created, updated, or removed.",
  order: 100,
  requiredComponent: "worker.steward",
  subscribedEvents: ["steward.assignment.saved" /* STEWARD_ASSIGNMENT_SAVED */],
  supportedMedia: ["email", "sms", "inapp", "postal"],
  async getRecipients(ctx) {
    const { workerId } = payloadOf(ctx);
    if (!workerId) return [];
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const worker = await storage2.workers.getWorker(workerId);
    if (!worker?.contactId) return [];
    return [{ contactId: worker.contactId }];
  },
  async getMessage(medium, recipient, ctx) {
    const { workerId, operation } = payloadOf(ctx);
    const title = "Steward - assignment";
    const body = bodyFor(operation);
    const linkUrl = `/workers/${workerId}/union/steward`;
    switch (medium) {
      case "inapp":
        return {
          title,
          body,
          linkUrl,
          linkLabel: "View Stewards"
        };
      case "email":
        return {
          subject: title,
          bodyText: body
        };
      case "sms":
        return {
          body
        };
      case "postal": {
        const greeting = await greetingFor(recipient.contactId);
        return {
          file: postalLetterHtml(greeting, body),
          description: title
        };
      }
      default:
        return null;
    }
  }
};
async function greetingFor(contactId) {
  try {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const contact = await storage2.contacts.getContact(contactId);
    const name = contact?.displayName?.trim();
    return name ? `Dear ${name},` : "Dear Member,";
  } catch {
    return "Dear Member,";
  }
}
function postalLetterHtml(greeting, body) {
  return [
    '<html><body style="font-family: Arial, sans-serif; font-size: 12pt; line-height: 1.5;">',
    `<p>${greeting}</p>`,
    `<p>${body}</p>`,
    "<p>Please contact your union representative if you have any questions about your steward assignment.</p>",
    "<p>Sincerely,<br/>Your Union</p>",
    "</body></html>"
  ].join("");
}
registerEventNotifier(stewardAssignmentNotifier);

// server/plugins/event-notifier/plugins/trust-wmb-scan.ts
init_event_bus();
init_registry();
var MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
function payloadOf2(ctx) {
  return ctx.payload;
}
function periodLabel(p) {
  const monthName = MONTH_NAMES[p.month - 1] || `Month ${p.month}`;
  return `${monthName} ${p.year}`;
}
var trustWmbScanNotifier = {
  id: "trust-wmb-scan",
  name: "WMB Scan Completion Notifier",
  description: "Notifies selected staff when a monthly Worker Monthly Benefits scan completes.",
  order: 100,
  requiredComponent: "trust.benefits.scan",
  staffNotification: true,
  subscribedEvents: ["trust.wmb.scan.completed" /* TRUST_WMB_SCAN_COMPLETED */],
  supportedMedia: ["email", "sms", "inapp"],
  configSchema: {
    type: "object",
    properties: {
      staffRecipientUserIds: {
        type: "array",
        title: "Recipients",
        description: "Staff or admin users who receive a notification when a scan completes.",
        items: { type: "string" },
        "x-widget": "staff-recipients"
      }
    }
  },
  async getMessage(medium, _recipient, ctx) {
    const p = payloadOf2(ctx);
    const label = periodLabel(p);
    const {
      totalProcessed,
      successCount,
      failedCount,
      benefitsStarted,
      benefitsContinued,
      benefitsTerminated
    } = p;
    switch (medium) {
      case "sms":
        return {
          body: `WMB Scan for ${label} completed. ${totalProcessed} workers processed (${successCount} success, ${failedCount} failed). Benefits: ${benefitsStarted} started, ${benefitsContinued} continued, ${benefitsTerminated} terminated.`
        };
      case "email":
        return {
          subject: `WMB - scan completed - ${label}`,
          bodyText: `The Worker Monthly Benefits scan for ${label} has completed.

Summary:
- Total workers processed: ${totalProcessed}
- Successful: ${successCount}
- Failed: ${failedCount}

Benefit Changes:
- Benefits Started: ${benefitsStarted}
- Benefits Continued: ${benefitsContinued}
- Benefits Terminated: ${benefitsTerminated}

You can view the full report in the WMB Scan Queue page.`,
          bodyHtml: `<h2>WMB Scan Completed: ${label}</h2><p>The Worker Monthly Benefits scan for ${label} has completed.</p><h3>Summary</h3><ul><li><strong>Total workers processed:</strong> ${totalProcessed}</li><li><strong>Successful:</strong> ${successCount}</li><li><strong>Failed:</strong> ${failedCount}</li></ul><h3>Benefit Changes</h3><ul><li><strong>Benefits Started:</strong> ${benefitsStarted}</li><li><strong>Benefits Continued:</strong> ${benefitsContinued}</li><li><strong>Benefits Terminated:</strong> ${benefitsTerminated}</li></ul><p>You can view the full report in the WMB Scan Queue page.</p>`
        };
      case "inapp":
        return {
          title: `WMB - scan completed - ${label}`,
          body: `Processed ${totalProcessed} workers (${successCount} success, ${failedCount} failed). Benefits: ${benefitsStarted} started, ${benefitsContinued} continued, ${benefitsTerminated} terminated.`,
          linkUrl: `/admin/wmb-scan/${p.statusId}`,
          linkLabel: "View Scan Details"
        };
      default:
        return null;
    }
  }
};
registerEventNotifier(trustWmbScanNotifier);

// server/plugins/event-notifier/plugins/grievance-assignment-notifier.ts
init_event_bus();
init_registry();
init_schema();
init_base_url();
import { eq } from "drizzle-orm";
function payloadOf3(ctx) {
  return ctx.payload;
}
function configuredRoleIds(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const ids = data.roleIds;
  if (!Array.isArray(ids)) return [];
  return ids.filter((v) => typeof v === "string");
}
function composeTitle(grievanceId, info) {
  if (info?.name && info.name.trim()) return info.name;
  if (info?.categoryName) return `${info.categoryName} Grievance`;
  return `Grievance ${grievanceId.slice(0, 8)}`;
}
function bodyFor2(operation, grievanceTitle, roleName) {
  const role = roleName && roleName.trim() ? roleName : "a grievance role";
  switch (operation) {
    case "created":
      return `You have been assigned to the grievance "${grievanceTitle}" as ${role}.`;
    case "deleted":
      return `You have been unassigned from the grievance "${grievanceTitle}" (previously ${role}).`;
    case "updated":
    default:
      return `Your role on the grievance "${grievanceTitle}" has been changed to ${role}.`;
  }
}
function absoluteGrievanceUrl(grievanceId) {
  return absoluteUrl(`/grievance/${grievanceId}`);
}
var grievanceAssignmentNotifier = {
  id: "grievance-assignment-notifier",
  name: "Grievance Assignment Notifier",
  description: "Notifies a user when they are assigned to, unassigned from, or have their role changed on a grievance.",
  order: 100,
  requiredComponent: "grievance",
  needsReadOnlyDb: true,
  subscribedEvents: ["grievance.assignment.saved" /* GRIEVANCE_ASSIGNMENT_SAVED */],
  supportedMedia: ["inapp", "email", "sms"],
  configSchema: {
    type: "object",
    properties: {
      roleIds: {
        type: "array",
        title: "Restrict to roles",
        description: "Only notify when the affected assignment uses one of these grievance roles. Leave empty to notify for every role.",
        items: { type: "string" },
        "x-options-resource": "grievance-role"
      }
    }
  },
  shouldDispatch(ctx, configData) {
    const allowed = configuredRoleIds(configData);
    if (allowed.length === 0) return true;
    return allowed.includes(payloadOf3(ctx).roleId);
  },
  async getRecipients(ctx) {
    const { userId } = payloadOf3(ctx);
    if (!userId) return [];
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const user = await storage2.users.getUser(userId);
    if (!user?.email) return [];
    const contact = await storage2.contacts.getContactByEmail(user.email);
    if (!contact) return [];
    return [{ contactId: contact.id, userId: user.id }];
  },
  async getMessage(medium, _recipient, ctx) {
    const { grievanceId, roleId, operation } = payloadOf3(ctx);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const [info, roleName] = await Promise.all([
      storage2.grievances.getAssignmentTitleInfo(grievanceId),
      storage2.readOnly.query(async (client) => {
        const [row] = await client.select({ name: optionsGrievanceRoles.name }).from(optionsGrievanceRoles).where(eq(optionsGrievanceRoles.id, roleId));
        return row?.name ?? null;
      })
    ]);
    const grievanceTitle = composeTitle(grievanceId, info);
    const body = bodyFor2(operation, grievanceTitle, roleName);
    const hasLink = operation !== "deleted";
    const linkUrl = hasLink ? `/grievance/${grievanceId}` : void 0;
    const absoluteUrl2 = hasLink ? absoluteGrievanceUrl(grievanceId) : void 0;
    const title = `Grievance - assignment - ${grievanceTitle}`;
    switch (medium) {
      case "inapp":
        return {
          title,
          body,
          linkUrl,
          linkLabel: linkUrl ? "View Grievance" : void 0
        };
      case "email":
        return {
          subject: title,
          bodyText: absoluteUrl2 ? `${body}

View the grievance: ${absoluteUrl2}` : body
        };
      case "sms":
        return {
          body: absoluteUrl2 ? `${body} View: ${absoluteUrl2}` : body
        };
      default:
        return null;
    }
  }
};
registerEventNotifier(grievanceAssignmentNotifier);

// server/plugins/event-notifier/index.ts
init_grievance_settlement_notifier();

// server/plugins/event-notifier/plugins/grievance-status-notifier.ts
init_event_bus();
init_registry();
init_template_schema();
function payloadOf4(ctx) {
  return ctx.payload;
}
function configuredIds(configData, key) {
  const data = configData && typeof configData === "object" ? configData : {};
  const ids = data[key];
  if (!Array.isArray(ids)) return [];
  return ids.filter((v) => typeof v === "string");
}
var TITLE = "Grievance - status change - {{grievance}}";
var SENTENCE = 'The grievance "{{grievance}}" has reached the status "{{grievance_status_history}}".';
var LINK_URL = "{{grievance.url}}";
var LINK_PATH = "{{grievance.path}}";
var LINK_LABEL = "View Grievance";
function defaultTemplates() {
  return {
    email: {
      subject: TITLE,
      bodyHtml: `<p>${SENTENCE}<br><br>View the grievance: <a href="${LINK_URL}">${LINK_URL}</a></p>`
    },
    sms: {
      body: `${SENTENCE} View: ${LINK_URL}`
    },
    inapp: {
      title: TITLE,
      body: SENTENCE,
      linkUrl: LINK_PATH,
      linkLabel: LINK_LABEL
    }
  };
}
var grievanceStatusNotifier = {
  id: "grievance-status-notifier",
  name: "Grievance Status Notifier",
  description: "Notifies grievance-associated users (by selected role) when a grievance's current status changes into one of the selected statuses.",
  order: 100,
  requiredComponent: "grievance",
  subscribedEvents: ["grievance.status-history.saved" /* GRIEVANCE_STATUS_HISTORY_SAVED */],
  supportedMedia: ["inapp", "email", "sms"],
  configSchema: {
    type: "object",
    required: ["statusIds", "roleIds"],
    properties: {
      statusIds: {
        type: "array",
        title: "Trigger statuses",
        description: "Notify when the grievance's current status changes into one of these statuses. At least one status is required.",
        minItems: 1,
        items: { type: "string" },
        "x-options-resource": "grievance-status"
      },
      roleIds: {
        type: "array",
        title: "Notify roles",
        description: "Notify grievance-associated users who hold one of these roles. At least one role is required \u2014 with none selected, nobody is notified.",
        minItems: 1,
        items: { type: "string" },
        "x-options-resource": "grievance-role"
      },
      templates: templatesSchemaBlock({
        exampleTokens: [
          '{{grievance.field(name="sirius_id")}}',
          '{{grievance_status_history.field(name="status_id")}}'
        ]
      })
    }
  },
  tokenTemplates: {
    // Declaration order is what the editor shows: the message is about a
    // grievance, so the grievance leads and the entry it just reached
    // follows.
    roots: [
      {
        name: "grievance",
        kind: "grievance",
        label: "Grievance",
        description: "The grievance whose status changed",
        async build(ctx) {
          const { grievanceId } = payloadOf4(ctx);
          const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
          const { buildGrievanceEntity } = await import("./grievance-CK64YLCR.js");
          return buildGrievanceEntity(storage2, grievanceId);
        }
      },
      {
        name: "grievance_status_history",
        kind: "grievance_status_history",
        label: "Grievance status entry",
        description: "The status entry the grievance has just reached",
        async build(ctx) {
          const { grievanceId, newStatusHistoryId } = payloadOf4(ctx);
          if (!newStatusHistoryId) return null;
          const { grievanceStatusHistory } = await import("./schema-KPQNDKER.js");
          const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
          const row = await storage2.grievanceStatusHistory.get(
            grievanceId,
            newStatusHistoryId
          );
          if (!row) return null;
          return {
            kind: "grievance_status_history",
            row,
            table: grievanceStatusHistory
          };
        }
      }
    ],
    defaultTemplates
  },
  shouldDispatch(ctx, configData) {
    const { previousStatusId, newStatusId } = payloadOf4(ctx);
    if (!newStatusId) return false;
    if (newStatusId === previousStatusId) return false;
    const triggers = new Set(configuredIds(configData, "statusIds"));
    if (triggers.size === 0) return false;
    return triggers.has(newStatusId);
  },
  async getRecipients(ctx, configData) {
    const allowed = new Set(configuredIds(configData, "roleIds"));
    if (allowed.size === 0) return [];
    const { grievanceId } = payloadOf4(ctx);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const users = await storage2.grievances.listUsers(grievanceId);
    const matched = users.filter(
      (u) => u.roleId != null && allowed.has(u.roleId) && !!u.email
    );
    if (matched.length === 0) return [];
    const resolved = await Promise.all(
      matched.map(async (u) => {
        const contact = await storage2.contacts.getContactByEmail(u.email);
        return contact ? { contactId: contact.id, userId: u.userId } : null;
      })
    );
    const byContact = /* @__PURE__ */ new Map();
    for (const r of resolved) {
      if (r && !byContact.has(r.contactId)) byContact.set(r.contactId, r);
    }
    return Array.from(byContact.values());
  }
};
registerEventNotifier(grievanceStatusNotifier);

// server/plugins/event-notifier/plugins/grievance-deadline-notifier.ts
init_event_bus();
init_registry();
init_base_url();
function payloadOf5(ctx) {
  return ctx.payload;
}
function configuredIds2(configData, key) {
  const data = configData && typeof configData === "object" ? configData : {};
  const ids = data[key];
  if (!Array.isArray(ids)) return [];
  return ids.filter((v) => typeof v === "string");
}
function composeTitle2(grievanceId, info) {
  if (info?.name && info.name.trim()) return info.name;
  if (info?.categoryName) return `${info.categoryName} Grievance`;
  return `Grievance ${grievanceId.slice(0, 8)}`;
}
function absoluteGrievanceUrl2(grievanceId) {
  return absoluteUrl(`/grievance/${grievanceId}`);
}
var grievanceDeadlineNotifier = {
  id: "grievance-deadline-notifier",
  name: "Grievance Deadline Reminder Notifier",
  description: "Notifies grievance-associated users (by selected role) a configurable number of days before a grievance step's due date.",
  order: 100,
  requiredComponent: "grievance",
  // Scheduled deadline reminder: notify the associated user even if they are
  // the one who created / last touched the grievance (and don't suppress the
  // operator on a manual pump run).
  notifySelf: true,
  subscribedEvents: ["grievance.deadline.reminder" /* GRIEVANCE_DEADLINE_REMINDER */],
  supportedMedia: ["inapp", "email", "sms"],
  configSchema: {
    type: "object",
    required: ["roleIds"],
    properties: {
      roleIds: {
        type: "array",
        title: "Notify roles",
        description: "Notify grievance-associated users who hold one of these roles. At least one role is required \u2014 with none selected, nobody is notified.",
        minItems: 1,
        items: { type: "string" },
        "x-options-resource": "grievance-role"
      }
    }
  },
  async getRecipients(ctx, configData) {
    const allowed = new Set(configuredIds2(configData, "roleIds"));
    if (allowed.size === 0) return [];
    const { grievanceId } = payloadOf5(ctx);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const users = await storage2.grievances.listUsers(grievanceId);
    const matched = users.filter(
      (u) => u.roleId != null && allowed.has(u.roleId) && !!u.email
    );
    if (matched.length === 0) return [];
    const resolved = await Promise.all(
      matched.map(async (u) => {
        const contact = await storage2.contacts.getContactByEmail(u.email);
        return contact ? { contactId: contact.id, userId: u.userId } : null;
      })
    );
    const byContact = /* @__PURE__ */ new Map();
    for (const r of resolved) {
      if (r && !byContact.has(r.contactId)) byContact.set(r.contactId, r);
    }
    return Array.from(byContact.values());
  },
  async getMessage(medium, _recipient, ctx) {
    const { grievanceId, stepName, dueDate, offset } = payloadOf5(ctx);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const info = await storage2.grievances.getAssignmentTitleInfo(grievanceId);
    const grievanceTitle = composeTitle2(grievanceId, info);
    const step = stepName && stepName.trim() ? stepName : "a step";
    const dayWord = offset === 1 ? "day" : "days";
    const body = `The grievance "${grievanceTitle}" has ${step} due on ${dueDate} \u2014 ${offset} ${dayWord} from now.`;
    const linkUrl = `/grievance/${grievanceId}`;
    const absoluteUrl2 = absoluteGrievanceUrl2(grievanceId);
    const title = `Grievance - deadline - ${grievanceTitle}`;
    switch (medium) {
      case "inapp":
        return {
          title,
          body,
          linkUrl,
          linkLabel: "View Grievance"
        };
      case "email":
        return {
          subject: title,
          bodyText: `${body}

View the grievance: ${absoluteUrl2}`
        };
      case "sms":
        return {
          body: `${body} View: ${absoluteUrl2}`
        };
      default:
        return null;
    }
  }
};
registerEventNotifier(grievanceDeadlineNotifier);

// server/plugins/event-notifier/plugins/tos-absence-notifier.ts
init_event_bus();
init_registry();
init_base_url();
function payloadOf6(ctx) {
  return ctx.payload;
}
function absoluteWorkerUrl(workerId) {
  return absoluteUrl(`/workers/${workerId}`);
}
var tosAbsenceNotifier = {
  id: "tos-absence-notifier",
  name: "TOS Absence Reminder Notifier",
  description: "Notifies the worker's contact when a scheduled absence reminder falls due (a configurable number of days after the absence start).",
  order: 100,
  requiredComponent: "worker.tos",
  // Scheduled absence reminder: deliver even if the acting/operator user is the
  // resolved recipient (and don't suppress the operator on a manual pump run).
  notifySelf: true,
  subscribedEvents: ["tos.absence.reminder" /* TOS_ABSENCE_REMINDER */],
  supportedMedia: ["inapp", "email", "sms"],
  async getRecipients(ctx) {
    const { contactId } = payloadOf6(ctx);
    if (!contactId) return [];
    return [{ contactId }];
  },
  async getMessage(medium, _recipient, ctx) {
    const { workerId, offset, absenceStartDate } = payloadOf6(ctx);
    const dayWord = offset === 1 ? "day" : "days";
    const body = `It has been ${offset} ${dayWord} since an absence beginning ${absenceStartDate}.`;
    const title = "TOS - absence reminder";
    const linkUrl = `/workers/${workerId}`;
    const absoluteUrl2 = absoluteWorkerUrl(workerId);
    switch (medium) {
      case "inapp":
        return {
          title,
          body,
          linkUrl,
          linkLabel: "View Worker"
        };
      case "email":
        return {
          subject: title,
          bodyText: `${body}

View the worker: ${absoluteUrl2}`
        };
      case "sms":
        return {
          body: `${body} View: ${absoluteUrl2}`
        };
      default:
        return null;
    }
  }
};
registerEventNotifier(tosAbsenceNotifier);

// server/plugins/event-notifier/index.ts
init_edls_sheet_status_notifier();

// server/plugins/event-notifier/plugins/edls-sheet-worker-sms-notifier.ts
init_date();
init_event_bus();
init_base_url();
init_logger();
init_registry();
init_template_schema();
init_edls_worker_assignment();
function payloadOf7(ctx) {
  return ctx.payload;
}
function configuredStatuses(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const values = data.statuses;
  if (!Array.isArray(values)) return [];
  return values.filter((v) => typeof v === "string");
}
function isNotifiableSheetYmd(ymd) {
  if (!isValidYmd(ymd)) return false;
  return !isYmdBefore(ymd, getTodayYmd());
}
function workerScheduleUrl(accessUuid) {
  return absoluteUrl(`/edls-sched/${accessUuid}`);
}
var ACCESS_TOKEN_COMPONENT = "worker.aat";
async function resolveAccessToken(workerId, preview = false) {
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  try {
    if (preview) return (await storage2.workerAat.getByWorker(workerId))?.accessUuid || null;
    const { record } = await storage2.workerAat.ensureAccessUuid(workerId);
    if (record.accessUuid) return record.accessUuid;
    logger.error("EDLS worker SMS notifier got no access token for a worker", {
      service: "edls-sheet-worker-sms-notifier",
      workerId
    });
    return null;
  } catch (error) {
    logger.error("EDLS worker SMS notifier could not issue a worker access token", {
      service: "edls-sheet-worker-sms-notifier",
      workerId,
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
}
async function resolveAccessTokens(workerIds, preview = false) {
  const batchSize = 8;
  const tokens = [];
  for (let start = 0; start < workerIds.length; start += batchSize) {
    tokens.push(...await Promise.all(
      workerIds.slice(start, start + batchSize).map((workerId) => resolveAccessToken(workerId, preview))
    ));
  }
  return tokens;
}
var recipientByContact = /* @__PURE__ */ new WeakMap();
var SHEET_SNAPSHOT_ENTITY_TYPE = "edls_sheet";
var BASELINE_SNAPSHOT_PAGE = 20;
function toMillis(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  if (typeof value === "string") {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}
function capturedSheetChanged(node) {
  if (!node || typeof node !== "object") return null;
  const data = node.data;
  if (!data || typeof data !== "object") return null;
  return data.changed ?? null;
}
function capturedSheetStatus(node) {
  if (!node || typeof node !== "object") return null;
  const data = node.data;
  if (!data || typeof data !== "object") return null;
  const status = data.status;
  return typeof status === "string" ? status : null;
}
async function resolveBaselineWorkerIds(sheet, configData) {
  const triggers = new Set(configuredStatuses(configData));
  if (triggers.size === 0) return null;
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  const { decodeEdlsSheetSnapshot } = await import("./snapshot-decode-MSYPDBFY.js");
  const changed = toMillis(sheet.changed);
  if (changed === null) {
    logger.error("EDLS worker SMS notifier cannot place a save in the sheet's history", {
      service: "edls-sheet-worker-sms-notifier",
      sheetId: sheet.id,
      changed: String(sheet.changed)
    });
    return null;
  }
  const candidates = [];
  for (let offset = 0; candidates.length === 0; offset += BASELINE_SNAPSHOT_PAGE) {
    const page = await storage2.snapshots.listRecent(
      SHEET_SNAPSHOT_ENTITY_TYPE,
      sheet.id,
      BASELINE_SNAPSHOT_PAGE,
      offset
    );
    if (page.length === 0) break;
    for (const snapshot of page) {
      const savedAt = toMillis(capturedSheetChanged(snapshot.data)) ?? toMillis(snapshot.capturedAt);
      if (savedAt === null || savedAt >= changed) continue;
      const status = capturedSheetStatus(snapshot.data);
      if (status !== null && !triggers.has(status)) continue;
      candidates.push({ snapshot, savedAt });
    }
    if (page.length < BASELINE_SNAPSHOT_PAGE) break;
  }
  candidates.sort((a, b) => b.savedAt - a.savedAt);
  for (const { snapshot } of candidates) {
    let decoded;
    try {
      decoded = decodeEdlsSheetSnapshot(snapshot.data);
    } catch (error) {
      logger.error("EDLS worker SMS notifier could not decode a sheet snapshot", {
        service: "edls-sheet-worker-sms-notifier",
        sheetId: sheet.id,
        snapshotId: snapshot.id,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
    const status = decoded.sheet.status;
    if (typeof status !== "string" || !triggers.has(status)) continue;
    const workerIds = /* @__PURE__ */ new Set();
    for (const assignment of decoded.assignments) {
      const workerId = assignment.workerId;
      if (typeof workerId === "string") workerIds.add(workerId);
    }
    return workerIds;
  }
  return null;
}
async function resolveRemovedWorkers(sheet, configData) {
  const { isSnapshotCaptureActive } = await import("./capture-PNR7E66J.js");
  if (!await isSnapshotCaptureActive("edls.sheet.saved" /* EDLS_SHEET_SAVED */)) {
    logger.error(
      "EDLS worker SMS notifier cannot notify removed workers: snapshot capture for EDLS_SHEET_SAVED is disabled",
      {
        service: "edls-sheet-worker-sms-notifier",
        sheetId: sheet.id
      }
    );
    return [];
  }
  const baseline = await resolveBaselineWorkerIds(sheet, configData);
  if (!baseline || baseline.size === 0) return [];
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  const assigned = new Set(await storage2.edlsAssignments.getWorkerIdsBySheetId(sheet.id));
  const removedIds = Array.from(baseline).filter((id) => !assigned.has(id));
  if (removedIds.length === 0) return [];
  return storage2.workers.getSmsContactsByWorkerIds(removedIds);
}
var edlsSheetWorkerSmsNotifier = {
  id: "edls-sheet-worker-sms-notifier",
  name: "EDLS Sheet Worker SMS Notifier",
  description: "Texts the workers assigned to an EDLS sheet, each with a link to their own schedule, when the sheet arrives at one of the selected statuses. Only sheets with notifications enabled on their Manage Sheet page are sent; the flag is off on every sheet until somebody turns it on. Requires the Worker Access Tokens (worker.aat) component as well as EDLS: the link is keyed by the worker's access token, and with that component disabled this notifier texts nobody and fails with an error in the server log.",
  order: 110,
  requiredComponent: "edls",
  subscribedEvents: ["edls.sheet.saved" /* EDLS_SHEET_SAVED */],
  supportedMedia: ["sms"],
  tokenTemplates: {
    roots: [{
      name: "edls",
      kind: "edls",
      label: "EDLS worker notification",
      description: "The triggering sheet and this recipient's covered assignments and schedule.",
      scope: "recipient",
      async build(ctx, recipient) {
        const resolved = recipient && recipientByContact.get(ctx)?.get(recipient.contactId);
        if (!resolved) return null;
        const { sheet } = payloadOf7(ctx);
        const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
        const employer = sheet.employerId ? await storage2.employers.getEmployer(sheet.employerId) : null;
        const assignments = resolved.kind === "assigned" ? resolved.covered.map((covered) => covered.assignment) : [];
        const visible = assignments.filter(
          (a) => ["draft", "request", "lock", "reserved"].includes(a.sheetStatus)
        );
        const projected = await projectWorkerAssignments(visible);
        const renderSms = projected.map(renderWorkerAssignmentSms).join("\n") || (resolved.kind === "assigned" ? renderWorkerAssignmentSms({ ymd: sheet.ymd, sheetStatus: sheet.status }) : "");
        return {
          kind: "edls",
          row: {
            date: formatYmd(sheet.ymd, "weekday-long"),
            employer: employer ?? null,
            worker: {
              id: resolved.workerId,
              schedule: { url: workerScheduleUrl(resolved.accessUuid) },
              assignment: { render_sms: renderSms }
            }
          }
        };
      }
    }],
    defaultTemplates: () => ({
      sms: { body: "Updated work assignment from {{edls.employer}}:\n{{edls.worker.assignment.render_sms}}\n\nAccept or decline:\n{{edls.worker.schedule.url}}" }
    }),
    variants: {
      removed: {
        defaultTemplates: () => ({
          sms: { body: "You are no longer scheduled on the crew for:\n\n=== {{edls.date}} ===\n\nView your current schedule:\n{{edls.worker.schedule.url}}" }
        })
      }
    },
    selectVariant: (ctx, recipient) => recipientByContact.get(ctx)?.get(recipient.contactId)?.kind === "removed" ? "removed" : void 0
  },
  configSchema: {
    type: "object",
    required: ["statuses"],
    properties: {
      templates: templatesSchemaBlock({
        exampleTokens: ["{{edls.worker.schedule.url}}", "{{edls.worker.assignment.render_sms}}"],
        variants: [{ id: "removed", label: "Removal", channels: ["sms"] }]
      }),
      statuses: {
        type: "array",
        title: "Trigger statuses",
        description: "Text the assigned workers when a sheet arrives at one of these statuses (by status change, or by being created in one). At least one status is required.",
        minItems: 1,
        uniqueItems: true,
        items: {
          type: "string",
          enum: ["draft", "request", "lock", "trash", "reserved"],
          enumNames: ["Draft", "Request", "Locked", "Trash", "Reserved"]
        }
      }
    }
  },
  async shouldDispatch(ctx, configData) {
    const { previousStatus, newStatus, sheet } = payloadOf7(ctx);
    if (!newStatus) return false;
    if (newStatus === previousStatus) return false;
    const triggers = new Set(configuredStatuses(configData));
    if (triggers.size === 0) return false;
    if (!triggers.has(newStatus)) return false;
    if (!isNotifiableSheetYmd(sheet?.ymd)) return false;
    if (sheet?.notificationsEnabled !== true) return false;
    const { isComponentEnabled } = await import("./components-5OVL6EZ5.js");
    if (!await isComponentEnabled(ACCESS_TOKEN_COMPONENT)) {
      throw new Error(
        `EDLS worker SMS notifier cannot send: the '${ACCESS_TOKEN_COMPONENT}' component is not enabled, and the schedule link it texts is keyed by that component's worker access token. Enable Worker Access Tokens, or disable this notifier's configs.`
      );
    }
    return true;
  },
  async getRecipients(ctx, configData) {
    const { sheetId, sheet } = payloadOf7(ctx);
    const { storage: storage2, createCommSmsOptinStorage } = await import("./storage-MCQFE7ZS.js");
    const targets = await storage2.edlsAssignments.getSmsTargetsBySheetId(sheetId);
    const removed = await resolveRemovedWorkers(sheet, configData);
    if (targets.length === 0 && removed.length === 0) return [];
    const byContact = /* @__PURE__ */ new Map();
    for (const target of targets) {
      const group = byContact.get(target.contactId);
      if (group) group.push(target);
      else byContact.set(target.contactId, [target]);
    }
    const optins = await createCommSmsOptinStorage().getSmsOptinsByPhoneNumbers([
      ...Array.from(byContact.values()).map((group) => group[0].phoneNumber),
      ...removed.map((worker) => worker.phoneNumber)
    ]);
    const resolved = /* @__PURE__ */ new Map();
    const recipients = [];
    const assigned = [...byContact].filter(([, group]) => optins.get(group[0].phoneNumber)?.optin);
    const assignedTokens = await resolveAccessTokens(
      assigned.map(([, group]) => group[0].workerId),
      ctx.preview
    );
    for (const [index, [contactId, group]] of assigned.entries()) {
      const accessUuid = assignedTokens[index];
      if (!accessUuid) continue;
      resolved.set(contactId, {
        kind: "assigned",
        workerId: group[0].workerId,
        accessUuid,
        covered: group.map((t) => ({
          assignment: t.assignment,
          assignmentId: t.assignmentId,
          crewId: t.crewId,
          generationId: t.generationId,
          data: t.data
        }))
      });
      recipients.push({ contactId });
    }
    const eligibleRemoved = removed.filter(
      (worker) => !resolved.has(worker.contactId) && optins.get(worker.phoneNumber)?.optin
    );
    const removedTokens = await resolveAccessTokens(
      eligibleRemoved.map((worker) => worker.workerId),
      ctx.preview
    );
    for (const [index, worker] of eligibleRemoved.entries()) {
      if (resolved.has(worker.contactId)) continue;
      const accessUuid = removedTokens[index];
      if (!accessUuid) continue;
      resolved.set(worker.contactId, {
        kind: "removed",
        workerId: worker.workerId,
        accessUuid
      });
      recipients.push({ contactId: worker.contactId });
    }
    recipientByContact.set(ctx, resolved);
    return recipients;
  },
  /**
   * Record the text on the assignment it was about, so a sheet can show who
   * was contacted and what they were sent.
   *
   * The recorded communication is a RECEIPT, not just a link: it means this
   * worker has been told about the assignment AS IT STOOD when the message
   * went out, and holding one is what keeps them out of the next send. Any
   * change to the assignment voids it (see `updateData`), so the next arrival
   * at a trigger status texts the workers whose rows changed and nobody else.
   *
   * Reuses the same per-event contact → assignment map the message was built
   * from, which is what makes the recorded link and the link inside the text
   * necessarily the same assignment. The assignment's values are handed back
   * with it so a row edited while the text was in flight keeps its voided
   * receipt instead of being handed one for the version it no longer holds.
   *
   * EVERY assignment the text spoke for is receipted, not just the one it
   * linked to. A worker assigned twice on a sheet is deliberately texted once;
   * receipting only the linked row would leave the other still waiting to be
   * texted, and the next status arrival would text that worker again with
   * nothing changed. Each row is guarded by its own values, so a row edited
   * mid-send keeps the resend it earned while its siblings are still
   * receipted.
   *
   * Deliberately records failures too: the framework calls this whenever a
   * comm record exists, and a failed or undelivered text still counts as
   * told — there is no automatic retry, and a coordinator forces a resend by
   * editing the row like any other change. A worker whose text bounced is
   * also a more useful thing to see on a sheet than one indistinguishable
   * from a worker nobody tried to reach. Workers with no active primary
   * number and workers who never opted in are filtered out before sending, so
   * they are never recorded — they were genuinely not contacted.
   *
   * A worker TAKEN OFF the sheet has no assignment row on it, so there is
   * nothing here to record their text against and nothing that could gate a
   * later one: they are skipped, not failed. Their notice is told-once
   * because this save's snapshot becomes the next baseline and no longer
   * lists them, not because of anything written here.
   */
  async onCommCreated(medium, recipient, comm, ctx) {
    if (medium !== "sms") return;
    const resolved = recipientByContact.get(ctx)?.get(recipient.contactId);
    if (!resolved || resolved.kind !== "assigned") return;
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    for (const assignment of resolved.covered) {
      await storage2.edlsAssignments.setCommId(
        assignment.assignmentId,
        comm.id,
        assignment.data,
        assignment.crewId,
        assignment.generationId
      );
    }
  }
};
registerEventNotifier(edlsSheetWorkerSmsNotifier);

// server/plugins/event-notifier/index.ts
init_dispatch_status_notifier();

// server/plugins/event-notifier/plugins/new-ip-sign-in.ts
init_event_bus();
init_registry();
init_template_schema();
init_session_ip();
init_component_cache();
init_session_device();
var payloadOf8 = (ctx) => ctx.payload;
var TITLE2 = "[{{system.site_name}}] New login detected";
var BODY = "We detected a login to your account from an IP address or browser we haven't seen in your recent session history. IP address: {{session.ip}}. Browser / User-Agent: {{session.user_agent}}. If this was you, no action is needed. Otherwise, contact your site administrator immediately.";
function newIpSignInDefaultTemplates() {
  return {
    email: { subject: TITLE2, bodyHtml: `<p>${BODY}</p>` },
    inapp: { title: TITLE2, body: BODY },
    sms: { body: "{{system.site_name}}: New login detected from an unfamiliar IP or browser. IP: {{session.ip}}. User-Agent: {{session.user_agent}}. If this wasn't you, contact your administrator." }
  };
}
var newIpSignInNotifier = {
  id: "new-ip-sign-in",
  name: "New IP or Device Sign-in Notifier",
  description: "Notifies the signing-in account when its IP or browser identifier is new relative to retained session history. The first observed value of each is recorded silently.",
  requiredComponent: "system.session_history",
  notifySelf: true,
  subscribedEvents: ["auth.sign-in.after" /* AUTH_SIGN_IN_AFTER */],
  supportedMedia: ["inapp", "email", "sms"],
  configSchema: {
    type: "object",
    properties: { templates: templatesSchemaBlock({ exampleTokens: ["{{system.site_name}}", "{{session.ip}}", "{{session.user_agent}}"] }) }
  },
  tokenTemplates: {
    roots: [{
      name: "session",
      kind: "session",
      label: "Sign-in session",
      description: "The IP and supplied User-Agent captured when this account signed in",
      async build(ctx) {
        const payload = payloadOf8(ctx);
        return { kind: "session", row: { ip: normalizeSessionIp(payload.ip), userAgent: suppliedSessionUserAgent(payload.userAgent) } };
      }
    }],
    defaultTemplates: newIpSignInDefaultTemplates
  },
  shouldDispatch(ctx) {
    if (!isComponentEnabledSync("system.session_history")) return false;
    const payload = payloadOf8(ctx);
    if (payload.ipDecision === "restored-session" || payload.deviceDecision === "restored-session") return false;
    return payload.ipDecision === "new-ip" && !!normalizeSessionIp(payload.ip) || payload.deviceDecision === "new-device";
  },
  async getRecipients(ctx) {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const user = await storage2.users.getUser(payloadOf8(ctx).userId);
    if (!user?.isActive || !user.email) return [];
    const contact = await storage2.contacts.getContactByEmail(user.email);
    return contact ? [{ contactId: contact.id, userId: user.id }] : [];
  },
  getSendKey(ctx) {
    return `new-ip-sign-in:${ctx.configId ?? "unconfigured"}:${payloadOf8(ctx).occurrenceId}`;
  },
  async shouldSendToRecipient(medium, recipient) {
    if (medium !== "sms") return true;
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const phones = await storage2.contacts.phoneNumbers.getPhoneNumbersByContact(recipient.contactId);
    const active = phones.filter((phone2) => phone2.isActive);
    const chosen = active.find((phone2) => phone2.isPrimary) ?? active[0];
    if (!chosen) return false;
    const { parsePhoneNumberFromString } = await import("libphonenumber-js");
    const phone = parsePhoneNumberFromString(chosen.phoneNumber, "US");
    if (!phone?.isValid()) return false;
    const { createCommSmsOptinStorage } = await import("./comm-VALUIMO2.js");
    const optin = await createCommSmsOptinStorage().getSmsOptinByPhoneNumber(phone.number);
    return optin?.optin === true;
  }
};
registerEventNotifier(newIpSignInNotifier);

// server/plugins/event-notifier/plugins/dispatch-fore-notifier.ts
init_event_bus();
init_registry();
init_template_schema();
function payloadOf9(ctx) {
  return ctx.payload;
}
var TITLE3 = 'Dispatch - foreperson {{dispatch_fore.field(name="action")}} - {{dispatch_job}}';
var SENTENCE2 = 'You have been {{dispatch_fore.field(name="action")}} as a Foreperson on "{{dispatch_job}}" at {{dispatch_job.employer}}.';
var LINK_URL2 = "{{dispatch_job.url}}";
var LINK_PATH2 = "{{dispatch_job.path}}";
var LINK_LABEL2 = "View Job";
function defaultTemplates2() {
  return {
    email: {
      subject: TITLE3,
      bodyHtml: `<p>${SENTENCE2}<br><br>View the job: <a href="${LINK_URL2}">${LINK_URL2}</a></p>`
    },
    sms: {
      body: `${SENTENCE2} View: ${LINK_URL2}`
    },
    inapp: {
      title: TITLE3,
      body: SENTENCE2,
      linkUrl: LINK_PATH2,
      linkLabel: LINK_LABEL2
    }
  };
}
var dispatchForeNotifier = {
  id: "dispatch-fore-notifier",
  name: "Dispatch Foreperson Notifier",
  description: "Notifies the worker when they are added to or removed from a dispatch job's Forepersons.",
  order: 100,
  requiredComponent: "dispatch.fore",
  notifySelf: true,
  subscribedEvents: ["dispatch.fore.saved" /* DISPATCH_FORE_SAVED */],
  supportedMedia: ["inapp", "email", "sms"],
  configSchema: {
    type: "object",
    properties: {
      templates: templatesSchemaBlock({
        exampleTokens: [
          '{{dispatch_fore.field(name="action")}}',
          '{{dispatch_job.field(name="start_ymd")}}'
        ]
      })
    }
  },
  tokenTemplates: {
    roots: [
      {
        name: "dispatch_fore",
        kind: "dispatch_fore",
        label: "Foreperson membership",
        description: "The job-foreperson membership this event added or removed",
        async build(ctx) {
          const { fore, action } = payloadOf9(ctx);
          if (!fore) return null;
          const { dispatchJobFore } = await import("./fore-schema-XJ7SXPMW.js");
          return {
            kind: "dispatch_fore",
            row: {
              ...fore,
              action,
              actionLabel: action === "added" ? "Added" : "Removed"
            },
            table: dispatchJobFore
          };
        }
      },
      {
        name: "dispatch_job",
        kind: "dispatch_job",
        label: "Dispatch job",
        description: "The dispatch job this foreperson change is on",
        // A job record, gated on the component that owns jobs — the same
        // gate any other surface offering a `dispatch_job` root uses.
        requiredComponent: "dispatch",
        async build(ctx) {
          const { job } = payloadOf9(ctx);
          if (!job) return null;
          const { dispatchJobs } = await import("./schema-ENUSV3BM.js");
          return {
            kind: "dispatch_job",
            row: job,
            table: dispatchJobs
          };
        }
      }
    ],
    defaultTemplates: defaultTemplates2
  },
  async getRecipients(ctx) {
    const { workerId } = payloadOf9(ctx);
    if (!workerId) return [];
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const worker = await storage2.workers.getWorker(workerId);
    const contactId = worker?.contactId;
    if (!contactId) return [];
    return [{ contactId }];
  }
};
registerEventNotifier(dispatchForeNotifier);

// server/plugins/event-notifier/plugins/sitespecific-t631-interview.ts
init_event_bus();
init_registry();
init_sitespecific_t631_interview();
init_template_schema();
var PLUGIN_ID = "sitespecific_t631_interview";
var ROOT = "sitespecific_t631_interview";
var STATUS_VALUES = ["offered", "accepted", "declined", "passed", "failed"];
function payloadOf10(ctx) {
  return ctx.payload;
}
function statusLabel(status) {
  if (!status) return status;
  return status.charAt(0).toUpperCase() + status.slice(1);
}
function configOf(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const kind = data.recipientKind;
  return {
    targetStatus: typeof data.targetStatus === "string" ? data.targetStatus : "",
    recipientKind: kind === "worker" || kind === "employer" || kind === "staff" ? kind : "worker",
    staffRecipientUserIds: Array.isArray(data.staffRecipientUserIds) ? data.staffRecipientUserIds.filter(
      (v) => typeof v === "string"
    ) : []
  };
}
function linkPathTemplate(recipientKind) {
  if (recipientKind === "worker") {
    return {
      url: `{{${ROOT}.worker.url(tab="dispatch-t631-interviews")}}`,
      path: `{{${ROOT}.worker.path(tab="dispatch-t631-interviews")}}`,
      label: "View Interview"
    };
  }
  return {
    url: `{{${ROOT}.url}}`,
    path: `{{${ROOT}.path}}`,
    label: "View Interviews"
  };
}
var SENTENCE3 = `The interview for {{${ROOT}.worker.contact}} on the job "{{${ROOT}.dispatch_job}}" is now {{${ROOT}}}.`;
var TITLE4 = `Interview - status change - {{${ROOT}.dispatch_job}}`;
function defaultTemplates3(configData) {
  const { url, path, label } = linkPathTemplate(
    configOf(configData).recipientKind
  );
  return {
    email: {
      subject: TITLE4,
      bodyHtml: `<p>${SENTENCE3}</p><p><a href="${url}">${label}</a></p>`
    },
    sms: {
      body: `${SENTENCE3} View: ${url}`
    },
    inapp: {
      title: TITLE4,
      body: SENTENCE3,
      linkUrl: path,
      linkLabel: label
    }
  };
}
var sitespecificT631InterviewNotifier = {
  id: PLUGIN_ID,
  name: "T631 Interview Status Notifier",
  description: "Notifies the worker, the job's employer contacts, or selected staff when a job interview transitions into a chosen status.",
  order: 100,
  requiredComponent: "sitespecific.t631.interviews",
  subscribedEvents: ["sitespecific.t631.interview.saved" /* SITESPECIFIC_T631_INTERVIEW_SAVED */],
  supportedMedia: ["email", "sms", "inapp"],
  configSchema: {
    type: "object",
    required: ["targetStatus", "recipientKind"],
    properties: {
      targetStatus: {
        type: "string",
        title: "Interview status",
        description: "Send a notification when an interview transitions into this status.",
        enum: [...STATUS_VALUES],
        enumNames: STATUS_VALUES.map(statusLabel)
      },
      recipientKind: {
        type: "string",
        title: "Recipient",
        description: "Who receives the notification: the interview's worker, all employer contacts associated with the job, or specific staff users.",
        enum: ["worker", "employer", "staff"],
        enumNames: ["Worker", "Employer contacts on the job", "Staff"]
      },
      staffRecipientUserIds: {
        type: "array",
        title: "Staff recipients",
        description: 'Staff or admin users to notify. Only used when Recipient is "Staff".',
        items: { type: "string" },
        "x-widget": "staff-recipients"
      },
      // Per-channel message templates, from the shared framework builder.
      // The default link target varies with the recipient kind; the
      // editor sends the whole config with its catalog request, so the
      // defaults it shows follow that field without declaring it here.
      templates: templatesSchemaBlock({
        exampleTokens: [
          `{{${ROOT}.field(name="status")}}`,
          `{{${ROOT}.worker.contact.field(name="display_name")}}`
        ]
      })
    },
    // Employers only ever see interviews in EMPLOYER_VISIBLE_STATUSES (the
    // T631 routes hide the rest), so an employer-targeted config may not
    // reference a hidden status. Mirrored at runtime in shouldDispatch.
    allOf: [
      {
        if: { properties: { recipientKind: { enum: ["employer"] } } },
        then: {
          properties: {
            targetStatus: { enum: [...EMPLOYER_VISIBLE_STATUSES] }
          }
        }
      }
    ]
  },
  tokenTemplates: {
    roots: [
      {
        name: ROOT,
        kind: T631_INTERVIEW_ENTITY_KIND,
        label: "Interview",
        description: "The job interview whose status this event changed",
        async build(ctx) {
          const payload = payloadOf10(ctx);
          const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
          const { sitespecificT631JobInterviews } = await import("./interviews-schema-IZWTZ6LW.js");
          const row = await storage2.t631Interviews.get(payload.interviewId);
          if (!row) return null;
          return {
            kind: T631_INTERVIEW_ENTITY_KIND,
            row,
            table: sitespecificT631JobInterviews
          };
        }
      }
    ],
    defaultTemplates: defaultTemplates3
    // Real-record preview is provided by the generic token preview-entity
    // registry (registered alongside the interview token plugins).
  },
  shouldDispatch(ctx, configData) {
    const { status, previousStatus, isDeleted } = payloadOf10(ctx);
    if (isDeleted) return false;
    if (previousStatus === void 0) return false;
    const { targetStatus, recipientKind } = configOf(configData);
    if (!targetStatus) return false;
    if (recipientKind === "employer" && !EMPLOYER_VISIBLE_STATUSES.has(targetStatus)) {
      return false;
    }
    return status === targetStatus && previousStatus !== status;
  },
  async getRecipients(ctx, configData) {
    const payload = payloadOf10(ctx);
    const cfg = configOf(configData);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    if (cfg.recipientKind === "worker") {
      const worker = await storage2.workers.getWorker(payload.workerId);
      if (!worker?.contactId) return [];
      const contact = await storage2.contacts.getContact(worker.contactId);
      const user = contact?.email ? await storage2.users.getUserByEmail(contact.email) : void 0;
      return [{ contactId: worker.contactId, userId: user?.id ?? null }];
    }
    if (cfg.recipientKind === "employer") {
      const associations = await storage2.dispatchJobEmployerContacts.listByJob(
        payload.jobId
      );
      const byContact2 = /* @__PURE__ */ new Map();
      for (const assoc of associations) {
        const contactId = assoc.contact?.id;
        if (!contactId || byContact2.has(contactId)) continue;
        const email = assoc.contact?.email;
        const user = email ? await storage2.users.getUserByEmail(email) : void 0;
        byContact2.set(contactId, { contactId, userId: user?.id ?? null });
      }
      return Array.from(byContact2.values());
    }
    const staff = await resolveStaffRecipients(
      Array.from(new Set(cfg.staffRecipientUserIds)),
      PLUGIN_ID
    );
    const byContact = /* @__PURE__ */ new Map();
    for (const r of staff) {
      if (!byContact.has(r.contactId)) byContact.set(r.contactId, r);
    }
    return Array.from(byContact.values());
  }
};
registerEventNotifier(sitespecificT631InterviewNotifier);

// server/plugins/event-notifier/plugins/wc-usage-alert.ts
init_registry();

// server/plugins/event-notifier/web-usage-alert-notifier.ts
init_escape();
init_date();
init_event_bus();
init_base_url();
init_logger();

// server/services/web-usage-alerts.ts
var WC_USAGE_ALERT_NOTIFIER_ID = "wc-usage-alert";
var WS_CLIENT_USAGE_ALERT_NOTIFIER_ID = "ws-usage-client-alert";
var WS_PLUGIN_USAGE_ALERT_NOTIFIER_ID = "ws-usage-plugin-alert";
function ruleObjects(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const rules = data.rules;
  if (!Array.isArray(rules)) return [];
  return rules.filter(
    (r) => !!r && typeof r === "object"
  );
}
function text(value) {
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  return trimmed === "" ? void 0 : trimmed;
}
function threshold(value) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1) return void 0;
  return n;
}
function parseWcUsageRules(configData) {
  const rules = [];
  for (const raw of ruleObjects(configData)) {
    const service = text(raw.service);
    const count = threshold(raw.threshold);
    if (!service || count === void 0) continue;
    rules.push({ service, requestType: text(raw.requestType), threshold: count });
  }
  return rules;
}
function parseWsClientUsageRules(configData) {
  const rules = [];
  for (const raw of ruleObjects(configData)) {
    const clientId = text(raw.clientId);
    const count = threshold(raw.threshold);
    if (!clientId || count === void 0) continue;
    rules.push({ clientId, operation: text(raw.operation), threshold: count });
  }
  return rules;
}
function parseWsPluginUsageRules(configData) {
  const rules = [];
  for (const raw of ruleObjects(configData)) {
    const pluginId = text(raw.pluginId);
    const count = threshold(raw.threshold);
    if (!pluginId || count === void 0) continue;
    rules.push({ pluginId, operation: text(raw.operation), threshold: count });
  }
  return rules;
}
var ANY = "*";
function wcTargetKey(rule) {
  return `wc:${rule.service}:${rule.requestType ?? ANY}`;
}
function wsClientTargetKey(rule) {
  return `ws-client:${rule.clientId}:${rule.operation ?? ANY}`;
}
function wsPluginTargetKey(rule) {
  return `ws-plugin:${rule.pluginId}:${rule.operation ?? ANY}`;
}
function usageAlertSendKey(crossing) {
  return `usage-alert:${crossing.configId}:${crossing.ymd}:${crossing.targetKey}:${crossing.threshold}`;
}
function usageAlertMessageSendKey(message) {
  const [only] = message.crossings;
  if (message.crossings.length === 1) {
    return usageAlertSendKey({
      configId: message.configId,
      ymd: message.ymd,
      targetKey: only.targetKey,
      threshold: only.threshold
    });
  }
  const parts = message.crossings.map((crossing) => `${crossing.targetKey}@${crossing.threshold}`).sort();
  return `usage-alert:${message.configId}:${message.ymd}:set:${parts.join(",")}`;
}
var staffRecipients = {
  type: "array",
  title: "Recipients",
  description: "Staff or admin users who are notified when one of the rules below is reached.",
  items: { type: "string" },
  "x-widget": "staff-recipients"
};
var thresholdField = {
  type: "integer",
  title: "Alert when today's calls reach",
  description: "A whole number of calls, at least 1.",
  minimum: 1
};
function usageAlertUiSchema(targetFields) {
  return {
    rules: {
      items: Object.fromEntries(
        targetFields.map((field) => [field, { "ui:widget": "remoteOptions" }])
      )
    }
  };
}
function usageAlertConfigSchema(options) {
  return {
    type: "object",
    properties: {
      staffRecipientUserIds: staffRecipients,
      rules: {
        type: "array",
        title: "Alert rules",
        description: options.rulesDescription,
        items: {
          type: "object",
          title: "Rule",
          properties: {
            ...options.targetProperties,
            threshold: thresholdField
          },
          required: [...options.requiredTarget, "threshold"]
        }
      }
    }
  };
}

// server/plugins/event-notifier/web-usage-alert-notifier.ts
function createUsageAlertNotifier(spec) {
  const evaluatedByCtx = /* @__PURE__ */ new WeakMap();
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    order: 100,
    // Gated exactly like the usage dashboard card this mirrors: admin-only,
    // no component of its own.
    requiredPolicy: "admin",
    staffNotification: true,
    // The tick emitter can be run by hand from the cron admin screen. Without
    // this the operator who ran it would be dropped from their own alert.
    notifySelf: true,
    // Ten minutes is the finest heartbeat there is, and a usage alert wants to
    // be prompt. Repeats cost nothing: an unchanged crossing composes the same
    // message with the same send-once key, and the comm layer refuses it.
    subscribedEvents: ["cron.tick.10m" /* CRON_TICK_10M */],
    supportedMedia: ["email", "sms", "inapp"],
    configSchema: spec.configSchema,
    uiSchema: spec.uiSchema,
    /**
     * Read this configuration's own counters and decide whether it has
     * anything to say. Every enabled configuration of this notifier is asked
     * separately, with its own rules, on every tick.
     */
    async shouldDispatch(ctx, configData) {
      if (!ctx.configId) return false;
      const ymd = getTodayYmd();
      const crossings = await spec.findCrossings(configData, ymd);
      if (crossings.length === 0) return false;
      evaluatedByCtx.set(ctx, { ymd, crossings });
      logger.debug(
        `Usage alert ${spec.id}: ${crossings.length} threshold(s) reached for config ${ctx.configId}`
      );
      return true;
    },
    async getMessage(medium, _recipient, ctx) {
      const found = evaluatedByCtx.get(ctx);
      if (!found) {
        logger.warn(
          `Usage alert ${spec.id}: asked for a message with no evaluation on the context`
        );
        return null;
      }
      const { ymd, crossings } = found;
      const [first] = crossings;
      const single = crossings.length === 1;
      const line = (crossing) => `${spec.phrase(crossing.subject)}: ${crossing.count} (threshold ${crossing.threshold})`;
      const headline = single ? `${spec.phrase(first.subject)} reached ${first.count} today (${ymd}), at or above the alert threshold of ${first.threshold}.` : `${crossings.length} usage alert thresholds have been reached today (${ymd}).`;
      const bodyText = single ? headline : `${headline}

${crossings.map((c) => `- ${line(c)}`).join("\n")}`;
      const bodyHtml = single ? `<p>${escapeHtml(headline)}</p>` : `<p>${escapeHtml(headline)}</p><ul>${crossings.map((c) => `<li>${escapeHtml(line(c))}</li>`).join("")}</ul>`;
      const summary = single ? `${first.subject} - ${first.count} today` : `${crossings.length} thresholds reached today`;
      const sendKey = usageAlertMessageSendKey({
        configId: ctx.configId,
        ymd,
        crossings
      });
      switch (medium) {
        case "email":
          return {
            subject: `Usage alert - ${summary}`,
            bodyText: `${bodyText}

Full figures: ${absoluteUrl(spec.statsPath)}
`,
            bodyHtml: bodyHtml + `<p><a href="${escapeHtml(absoluteUrl(spec.statsPath))}">View the full figures</a></p>`,
            sendKey
          };
        case "sms":
          return {
            body: `${bodyText} ${absoluteUrl(spec.statsPath)}`,
            sendKey
          };
        case "inapp":
          return {
            title: single ? `Usage alert: ${first.subject}` : `Usage alert: ${crossings.length} thresholds reached`,
            body: bodyText,
            // In-app navigates inside the app, so the link stays relative.
            linkUrl: spec.statsPath,
            linkLabel: "View usage stats",
            sendKey
          };
        default:
          return null;
      }
    },
    /**
     * A crossing used to be traceable through the scan cron's run history.
     * Nothing records it now — a tick's run row says only that a tick was
     * emitted — so the notifier writes its own entry, and writes it here
     * rather than at evaluation time: this fires once a message was actually
     * accepted for sending, so a threshold that is still over its number ten
     * minutes later does not restate itself in the log every tick.
     *
     * `logger` is console-only; `storageLogger` is what reaches the admin log
     * viewer, which is where an operator goes looking.
     */
    async onCommCreated(medium, _recipient, comm, ctx) {
      const found = evaluatedByCtx.get(ctx);
      if (!found) return;
      const what = found.crossings.map((c) => `${c.subject} = ${c.count} (threshold ${c.threshold})`).join("; ");
      storageLogger.info(`Usage alert sent: ${what}`, {
        module: "usage-alert",
        operation: "send",
        entity_id: comm.id,
        host_entity_id: comm.id,
        description: `Usage alert "${ctx.configName ?? spec.name}" sent by ${medium}: ${what}`,
        meta: {
          medium,
          notifierId: spec.id,
          configId: ctx.configId,
          ymd: found.ymd,
          crossings: found.crossings
        }
      });
    }
  };
}

// server/plugins/event-notifier/usage-alert-crossings.ts
init_storage();
function counterCache() {
  const counts = /* @__PURE__ */ new Map();
  return async (key, read) => {
    const cached = counts.get(key);
    if (cached !== void 0) return cached;
    const value = await read();
    counts.set(key, value);
    return value;
  };
}
async function wcCount(ymd, service, requestType) {
  const rows = await storage.wcStats.countsByService({
    start: ymd,
    end: ymd,
    service,
    requestType
  });
  return rows.reduce((sum, row) => sum + row.calls, 0);
}
async function wsCount(ymd, filters) {
  const report = await storage.wsStats.report({ start: ymd, end: ymd, ...filters });
  return report.total;
}
async function clientName(clientId) {
  const client = await storage.wsClients.get(clientId);
  return client?.name ?? clientId;
}
function pluginName(pluginId) {
  return webServiceRegistry.get(pluginId)?.name ?? pluginId;
}
function narrowed(subject, part) {
  return part ? `${subject} / ${part}` : subject;
}
var findWcCrossings = async (configData, ymd) => {
  const countOnce = counterCache();
  const crossings = [];
  for (const rule of parseWcUsageRules(configData)) {
    const targetKey = wcTargetKey(rule);
    const count = await countOnce(
      targetKey,
      () => wcCount(ymd, rule.service, rule.requestType)
    );
    if (count < rule.threshold) continue;
    crossings.push({
      subject: narrowed(rule.service, rule.requestType),
      targetKey,
      count,
      threshold: rule.threshold
    });
  }
  return crossings;
};
var findWsClientCrossings = async (configData, ymd) => {
  const countOnce = counterCache();
  const crossings = [];
  for (const rule of parseWsClientUsageRules(configData)) {
    const targetKey = wsClientTargetKey(rule);
    const count = await countOnce(
      targetKey,
      () => wsCount(ymd, { clientId: rule.clientId, operation: rule.operation })
    );
    if (count < rule.threshold) continue;
    crossings.push({
      subject: narrowed(await clientName(rule.clientId), rule.operation),
      targetKey,
      count,
      threshold: rule.threshold
    });
  }
  return crossings;
};
var findWsPluginCrossings = async (configData, ymd) => {
  const countOnce = counterCache();
  const crossings = [];
  for (const rule of parseWsPluginUsageRules(configData)) {
    const targetKey = wsPluginTargetKey(rule);
    const count = await countOnce(
      targetKey,
      () => wsCount(ymd, { pluginId: rule.pluginId, operation: rule.operation })
    );
    if (count < rule.threshold) continue;
    crossings.push({
      subject: narrowed(pluginName(rule.pluginId), rule.operation),
      targetKey,
      count,
      threshold: rule.threshold
    });
  }
  return crossings;
};

// server/plugins/event-notifier/plugins/wc-usage-alert.ts
var wcUsageAlertNotifier = createUsageAlertNotifier({
  id: WC_USAGE_ALERT_NOTIFIER_ID,
  name: "Outgoing Usage Alert",
  description: "Notifies selected staff when today's outbound calls to a third-party service reach a configured number.",
  statsPath: "/admin/wc/stats",
  findCrossings: findWcCrossings,
  phrase: (subject) => `Outgoing calls to ${subject}`,
  configSchema: usageAlertConfigSchema({
    rulesDescription: "Each rule watches one outgoing service \u2014 optionally narrowed to a single request type \u2014 and alerts once a day when today's calls reach its number.",
    targetProperties: {
      service: {
        type: "string",
        title: "Outgoing service",
        description: "The third-party service whose calls are counted.",
        "x-options-resource": "wc-service"
      },
      requestType: {
        type: "string",
        title: "Request type (optional)",
        description: "Narrow the rule to one request type of that service. Leave empty to count every request type.",
        "x-options-resource": "wc-request-type"
      }
    },
    requiredTarget: ["service"]
  }),
  uiSchema: usageAlertUiSchema(["service", "requestType"])
});
registerEventNotifier(wcUsageAlertNotifier);

// server/plugins/event-notifier/plugins/ws-usage-client-alert.ts
init_registry();
var wsClientUsageAlertNotifier = createUsageAlertNotifier({
  id: WS_CLIENT_USAGE_ALERT_NOTIFIER_ID,
  name: "Incoming Usage Alert (by Client)",
  description: "Notifies selected staff when today's incoming calls from a web service client reach a configured number.",
  statsPath: "/admin/ws/stats",
  findCrossings: findWsClientCrossings,
  phrase: (subject) => `Incoming calls from ${subject}`,
  configSchema: usageAlertConfigSchema({
    rulesDescription: "Each rule watches one calling client \u2014 optionally narrowed to a single operation \u2014 and alerts once a day when today's calls reach its number.",
    targetProperties: {
      clientId: {
        type: "string",
        title: "Client",
        description: "The client whose calls to us are counted.",
        "x-options-resource": "ws-client"
      },
      operation: {
        type: "string",
        title: "Operation (optional)",
        description: "Narrow the rule to one operation. Leave empty to count every operation that client calls.",
        "x-options-resource": "ws-operation"
      }
    },
    requiredTarget: ["clientId"]
  }),
  uiSchema: usageAlertUiSchema(["clientId", "operation"])
});
registerEventNotifier(wsClientUsageAlertNotifier);

// server/plugins/event-notifier/plugins/ws-usage-plugin-alert.ts
init_registry();
var wsPluginUsageAlertNotifier = createUsageAlertNotifier({
  id: WS_PLUGIN_USAGE_ALERT_NOTIFIER_ID,
  name: "Incoming Usage Alert (by Service)",
  description: "Notifies selected staff when today's incoming calls to one of our web services reach a configured number.",
  statsPath: "/admin/ws/stats",
  findCrossings: findWsPluginCrossings,
  phrase: (subject) => `Incoming calls to ${subject}`,
  configSchema: usageAlertConfigSchema({
    rulesDescription: "Each rule watches one web service \u2014 optionally narrowed to a single operation \u2014 and alerts once a day when today's calls reach its number.",
    targetProperties: {
      pluginId: {
        type: "string",
        title: "Web service",
        description: "The service plugin whose incoming calls are counted.",
        "x-options-resource": "ws-service-plugin"
      },
      operation: {
        type: "string",
        title: "Operation (optional)",
        description: "Narrow the rule to one of that service's operations. Leave empty to count every operation.",
        "x-options-resource": "ws-operation"
      }
    },
    requiredTarget: ["pluginId"]
  }),
  uiSchema: usageAlertUiSchema(["pluginId", "operation"])
});
registerEventNotifier(wsPluginUsageAlertNotifier);

// server/plugins/event-notifier/index.ts
var MEDIA_CHOICES = [
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "inapp", label: "In-App" },
  { value: "postal", label: "Postal" }
];
var kindRegistered = false;
function registerEventNotifierKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "event-notifier",
    registry: eventNotifierRegistry,
    label: "Event Notifiers",
    description: "Listen to events on the event bus and send notifications via the comm send functions.",
    // Configuring which events fan out to which channels is admin-only
    // infrastructure, so the manifest + generic CRUD routes are gated on the
    // admin policy (mirrors client-injection / charge / trust-eligibility).
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    // Resolve the manifest's `enabled` flag and the per-impl settings form
    // schema from the unified `plugin_configs` store. A plugin may have several
    // rows; the canonical one for the manifest flag is the first by
    // (ordering, id) — matching client-injection / dashboard.
    decorateEntries: async (entries) => {
      const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
      const { hideUnsupportedTemplateChannels } = await import("./template-schema-7GJ26N72.js");
      const configs = await storage2.pluginConfigs.getByKind("event-notifier");
      const firstByPlugin = /* @__PURE__ */ new Map();
      for (const c of configs) {
        const cur = firstByPlugin.get(c.pluginId);
        if (!cur || c.ordering < cur.ordering || c.ordering === cur.ordering && c.id < cur.id) {
          firstByPlugin.set(c.pluginId, c);
        }
      }
      return entries.map((entry) => {
        const row = firstByPlugin.get(entry.id);
        const impl = eventNotifierRegistry.get(entry.id);
        return {
          ...entry,
          enabled: row ? row.enabled : false,
          // Authoring depends on the notifier's supported media, not provider
          // setup. Keep unsupported groups declared so saved overrides survive.
          configSchema: hideUnsupportedTemplateChannels(
            impl?.configSchema,
            impl?.supportedMedia ?? []
          ),
          uiSchema: impl?.uiSchema
        };
      });
    },
    // Validate a unified plugin_configs `data` payload. Two layers run here:
    //   1. The admin-selected `media` (folded into `data.media` by the adapter's
    //      `toRows`) must be a subset of the plugin's declared `supportedMedia`.
    //   2. The remaining `data` is validated against the impl's own JSON schema
    //      (when it declares one). `media` is stripped first because it is an
    //      envelope field, not part of the impl's editable settings schema.
    validateConfig: async (plugin, config) => {
      const cfg = config ?? {};
      const selected = Array.isArray(cfg.media) ? cfg.media : [];
      const supported = plugin.supportedMedia ?? [];
      const unsupported = selected.filter(
        (m) => !supported.includes(m)
      );
      if (unsupported.length > 0) {
        return {
          valid: false,
          errors: [
            `Unsupported media for "${plugin.name}": ${unsupported.join(", ")}. Supported: ${supported.join(", ") || "(none)"}.`
          ]
        };
      }
      if (plugin.staffNotification || Array.isArray(cfg.staffRecipientUserIds)) {
        const ids = Array.isArray(cfg.staffRecipientUserIds) ? cfg.staffRecipientUserIds.filter(
          (v) => typeof v === "string"
        ) : [];
        if (ids.length > 0) {
          const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
          const allowed = await storage2.users.getUsersWithAnyPermission([
            "staff",
            "admin"
          ]);
          const allowedIds = new Set(allowed.map((u) => u.id));
          const invalid = ids.filter((id) => !allowedIds.has(id));
          if (invalid.length > 0) {
            return {
              valid: false,
              errors: [
                `Recipients for "${plugin.name}" must be staff or admin users. ${invalid.length} selected user(s) are not eligible.`
              ]
            };
          }
        }
      }
      if (plugin.tokenTemplates) {
        const templates = cfg.templates;
        if (templates && typeof templates === "object") {
          const { extractTokenExpressions } = await import("./tokens-PHXF3LWX.js");
          const { validateTokenExpressionForRoots } = await import("./tokens-ADNHQDQD.js");
          const { tokenContextRootNames } = await import("./contexts-QJWCN5EN.js");
          const { notifierTokenContextId } = await import("./token-contexts-YV745QX3.js");
          const rootNames = tokenContextRootNames(
            notifierTokenContextId(plugin.id)
          );
          const errors = [];
          for (const [channel, fields] of Object.entries(
            templates
          )) {
            if (!fields || typeof fields !== "object") continue;
            for (const [field, value] of Object.entries(
              fields
            )) {
              if (typeof value !== "string") continue;
              for (const expr of extractTokenExpressions(value)) {
                const v = validateTokenExpressionForRoots(expr, rootNames);
                if (!v.ok) {
                  errors.push(`${channel}.${field}: {{${expr}}} \u2014 ${v.error}`);
                }
              }
            }
          }
          const inapp = templates.inapp;
          const linkUrl = inapp && typeof inapp === "object" ? inapp.linkUrl : void 0;
          if (typeof linkUrl === "string" && linkUrl.trim() !== "") {
            const { isSafeRelativePath } = await import("./token-templates-2LB2JD52.js");
            if (!isSafeRelativePath(linkUrl.trim())) {
              errors.push(
                'inapp.linkUrl: must be a relative path starting with "/" (not "//" or an absolute URL)'
              );
            }
          }
          if (errors.length > 0) {
            return {
              valid: false,
              errors: errors.map((e) => `Invalid template token (${e})`)
            };
          }
        }
      }
      if (!plugin.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const { media: _media, ...rest } = cfg;
      const result = validateAgainstSchema(plugin.configSchema, rest);
      return { valid: result.valid, errors: result.errors };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "event-notifier",
    configSchema: z.object({
      ...baseConfigSchemaShape,
      media: z.union([z.string(), z.array(z.string())]).nullable().optional()
    }),
    searchParamsSchema: z.object({
      ...baseSearchSchemaShape,
      media: z.string().nullable().optional()
    }),
    toRows: (input) => {
      const dataObj = input.data && typeof input.data === "object" ? input.data : {};
      const dataMedia = dataObj.media;
      const mediaArr = Array.isArray(dataMedia) ? dataMedia : typeof input.media === "string" && input.media.length > 0 ? input.media.split(",").map((s) => s.trim()).filter(Boolean) : Array.isArray(input.media) ? input.media : [];
      const media = mediaArr.length > 0 ? mediaArr.join(",") : null;
      return {
        base: {
          pluginKind: "event-notifier",
          pluginId: input.pluginId,
          enabled: input.enabled,
          name: input.name,
          ordering: input.ordering,
          data: { ...dataObj, media: mediaArr }
        },
        subsidiary: { media }
      };
    },
    // Lift the subsidiary `media` (comma-joined string) back to the top-level
    // flat shape the admin checkbox group sends, so read -> PATCH round-trips.
    hydrate: (envelope) => {
      const base = { ...envelope.config };
      const sub = envelope.subsidiary ?? {};
      const mediaStr = typeof sub.media === "string" ? sub.media : "";
      const mediaArr = mediaStr ? mediaStr.split(",").map((s) => s.trim()).filter(Boolean) : [];
      return { ...base, media: mediaArr };
    },
    envelopeFields: [
      {
        name: "media",
        label: "Media",
        type: "string",
        multiple: true,
        filterable: true,
        options: { choices: MEDIA_CHOICES }
      }
    ],
    // Every notifier shares the Media checkbox group, but each declares its
    // own `supportedMedia` and `validateConfig` rejects anything outside it.
    // Mark the rest unavailable for the selected notifier so the admin form
    // stops offering a selection that always 400s (the server check above
    // stays authoritative — this only shapes the form).
    envelopeFieldsForPlugin: (plugin) => {
      const supported = new Set(
        plugin.supportedMedia ?? []
      );
      return [
        {
          name: "media",
          label: "Media",
          type: "string",
          multiple: true,
          filterable: true,
          options: {
            choices: MEDIA_CHOICES.map(
              (choice) => supported.has(choice.value) ? choice : {
                ...choice,
                disabled: true,
                disabledReason: "This notifier has no message for it"
              }
            )
          }
        }
      ];
    }
  });
  kindRegistered = true;
}
async function backfillEventNotifierSubsidiaries() {
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  const { withFrameworkWrite } = await import("./request-context-DCGVGT6S.js");
  const configs = await storage2.pluginConfigs.getByKind("event-notifier");
  for (const cfg of configs) {
    try {
      const envelope = await storage2.pluginConfigs.getWithSubsidiary(cfg.id);
      if (!envelope || envelope.subsidiary) continue;
      const data = cfg.data ?? {};
      const legacy = Array.isArray(data.media) ? data.media.filter((m) => typeof m === "string") : [];
      await withFrameworkWrite(
        () => storage2.pluginConfigs.upsertSubsidiary("event-notifier", {
          id: cfg.id,
          media: legacy.length > 0 ? legacy.join(",") : null
        })
      );
      logger.info(`Backfilled event-notifier subsidiary for config ${cfg.id}`, {
        service: "event-notifier-plugins"
      });
    } catch (error) {
      logger.error(
        `Failed to backfill event-notifier subsidiary for config ${cfg.id}`,
        {
          service: "event-notifier-plugins",
          error: error instanceof Error ? error.message : String(error)
        }
      );
    }
  }
}
function initializeEventNotifierPluginSystem() {
  registerEventNotifierKind();
  logger.info("Event-notifier plugins registered", {
    service: "event-notifier-plugins",
    plugins: eventNotifierRegistry.listIds()
  });
}

export {
  ALL_NOTIFICATION_MEDIA,
  backfillEventNotifierSubsidiaries,
  initializeEventNotifierPluginSystem
};
