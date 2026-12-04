import {
  init_registry,
  registerEventNotifier
} from "./chunk-PW6KWREC.js";
import {
  init_template_schema,
  templatesSchemaBlock
} from "./chunk-ULCNOTWH.js";
import {
  init_event_bus
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/event-notifier/plugins/edls-sheet-status-notifier.ts
function payloadOf(ctx) {
  return ctx.payload;
}
function configuredValues(configData, key) {
  const data = configData && typeof configData === "object" ? configData : {};
  const values = data[key];
  if (!Array.isArray(values)) return [];
  return values.filter((v) => typeof v === "string");
}
function edlsStatusLabel(status) {
  return EDLS_STATUS_LABELS[status] ?? status;
}
function edlsSheetDisplayTitle(sheetId, title) {
  return title && title.trim() ? title : `Sheet ${sheetId.slice(0, 8)}`;
}
function edlsYmdDisplay(ymd) {
  return ymd;
}
function defaultTemplates() {
  return {
    email: {
      subject: TITLE,
      bodyHtml: `<p>${SENTENCE}<br><br>View the sheet: <a href="${LINK_URL}">${LINK_URL}</a></p>`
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
var RECIPIENT_SHEET_SUPERVISOR, RECIPIENT_SHEET_ASSIGNEE, RECIPIENT_CREW_SUPERVISORS, EDLS_STATUS_LABELS, TITLE, SENTENCE, LINK_URL, LINK_PATH, LINK_LABEL, edlsSheetStatusNotifier;
var init_edls_sheet_status_notifier = __esm({
  "server/plugins/event-notifier/plugins/edls-sheet-status-notifier.ts"() {
    init_event_bus();
    init_registry();
    init_template_schema();
    RECIPIENT_SHEET_SUPERVISOR = "sheet_supervisor";
    RECIPIENT_SHEET_ASSIGNEE = "sheet_assignee";
    RECIPIENT_CREW_SUPERVISORS = "crew_supervisors";
    EDLS_STATUS_LABELS = {
      draft: "Draft",
      request: "Request",
      lock: "Locked",
      trash: "Trash",
      reserved: "Reserved"
    };
    TITLE = "EDLS - status change - {{edls_sheet}}";
    SENTENCE = 'The EDLS sheet "{{edls_sheet}}" ({{edls_sheet.field(name="ymd_display")}}) has reached the status "{{edls_sheet.field(name="status_label")}}".';
    LINK_URL = "{{edls_sheet.url}}";
    LINK_PATH = "{{edls_sheet.path}}";
    LINK_LABEL = "View Sheet";
    edlsSheetStatusNotifier = {
      id: "edls-sheet-status-notifier",
      name: "EDLS Sheet Status Notifier",
      description: "Notifies the sheet supervisor, sheet assignee, and/or crew supervisors when an EDLS sheet arrives at one of the selected statuses (including being created in one).",
      order: 100,
      requiredComponent: "edls",
      subscribedEvents: ["edls.sheet.saved" /* EDLS_SHEET_SAVED */],
      supportedMedia: ["inapp", "email", "sms"],
      configSchema: {
        type: "object",
        required: ["statuses", "recipientTypes"],
        properties: {
          statuses: {
            type: "array",
            title: "Trigger statuses",
            description: "Notify when a sheet arrives at one of these statuses (by status change, or by being created in one). At least one status is required.",
            minItems: 1,
            uniqueItems: true,
            items: {
              type: "string",
              enum: ["draft", "request", "lock", "trash", "reserved"],
              enumNames: ["Draft", "Request", "Locked", "Trash", "Reserved"]
            }
          },
          recipientTypes: {
            type: "array",
            title: "Notify",
            description: "Which of the sheet's staff to notify. At least one is required \u2014 with none selected, nobody is notified.",
            minItems: 1,
            uniqueItems: true,
            items: {
              type: "string",
              enum: [
                RECIPIENT_SHEET_SUPERVISOR,
                RECIPIENT_SHEET_ASSIGNEE,
                RECIPIENT_CREW_SUPERVISORS
              ],
              enumNames: [
                "Sheet supervisor",
                "Sheet assignee",
                "Crew supervisors"
              ]
            }
          },
          templates: templatesSchemaBlock({
            exampleTokens: [
              '{{edls_sheet.field(name="title")}}',
              '{{edls_sheet.field(name="status")}}'
            ]
          })
        }
      },
      tokenTemplates: {
        roots: [
          {
            name: "edls_sheet",
            kind: "edls_sheet",
            label: "EDLS sheet",
            description: "The sheet whose status this event changed",
            async build(ctx) {
              const { sheet, newStatus } = payloadOf(ctx);
              if (!sheet) return null;
              const { edlsSheets } = await import("./schema-7TY6VUTG.js");
              return {
                kind: "edls_sheet",
                row: {
                  ...sheet,
                  status: newStatus,
                  statusLabel: edlsStatusLabel(newStatus),
                  displayTitle: edlsSheetDisplayTitle(sheet.id, sheet.title),
                  ymdDisplay: edlsYmdDisplay(sheet.ymd)
                },
                table: edlsSheets
              };
            }
          }
        ],
        defaultTemplates
      },
      shouldDispatch(ctx, configData) {
        const { previousStatus, newStatus } = payloadOf(ctx);
        if (!newStatus) return false;
        if (newStatus === previousStatus) return false;
        const triggers = new Set(configuredValues(configData, "statuses"));
        if (triggers.size === 0) return false;
        return triggers.has(newStatus);
      },
      async getRecipients(ctx, configData) {
        const wanted = new Set(configuredValues(configData, "recipientTypes"));
        if (wanted.size === 0) return [];
        const { sheetId } = payloadOf(ctx);
        const { storage } = await import("./storage-MCQFE7ZS.js");
        const userMap = /* @__PURE__ */ new Map();
        const addUser = (u) => {
          if (u?.id && u.email && !userMap.has(u.id)) {
            userMap.set(u.id, { userId: u.id, email: u.email });
          }
        };
        if (wanted.has(RECIPIENT_SHEET_SUPERVISOR) || wanted.has(RECIPIENT_SHEET_ASSIGNEE)) {
          const sheet = await storage.edlsSheets.getWithRelations(sheetId);
          if (sheet) {
            if (wanted.has(RECIPIENT_SHEET_SUPERVISOR)) addUser(sheet.supervisorUser);
            if (wanted.has(RECIPIENT_SHEET_ASSIGNEE)) addUser(sheet.assigneeUser);
          }
        }
        if (wanted.has(RECIPIENT_CREW_SUPERVISORS)) {
          const crews = await storage.edlsCrews.getBySheetIdWithRelations(sheetId);
          for (const crew of crews) addUser(crew.supervisorUser);
        }
        if (userMap.size === 0) return [];
        const resolved = await Promise.all(
          Array.from(userMap.values()).map(async (u) => {
            const contact = await storage.contacts.getContactByEmail(u.email);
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
    registerEventNotifier(edlsSheetStatusNotifier);
  }
});

export {
  EDLS_STATUS_LABELS,
  edlsStatusLabel,
  edlsSheetDisplayTitle,
  edlsYmdDisplay,
  edlsSheetStatusNotifier,
  init_edls_sheet_status_notifier
};
