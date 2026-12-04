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

// server/plugins/event-notifier/plugins/dispatch-status-notifier.ts
function payloadOf(ctx) {
  return ctx.payload;
}
function dispatchStatusLabel(status) {
  switch (status) {
    case "available":
      return "Available";
    case "not_available":
      return "Not Available";
    default:
      return status;
  }
}
function defaultTemplates() {
  return {
    email: {
      subject: TITLE,
      bodyHtml: `<p>${SENTENCE}<br><br>View your dispatch page: <a href="${LINK_URL}">${LINK_URL}</a></p>`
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
var ROOT, TITLE, SENTENCE, LINK_URL, LINK_PATH, LINK_LABEL, dispatchStatusNotifier;
var init_dispatch_status_notifier = __esm({
  "server/plugins/event-notifier/plugins/dispatch-status-notifier.ts"() {
    init_event_bus();
    init_registry();
    init_template_schema();
    ROOT = "dispatch_worker_status";
    TITLE = `Dispatch - status change - {{${ROOT}}}`;
    SENTENCE = `Your dispatch status is now {{${ROOT}}}.`;
    LINK_URL = `{{${ROOT}.url}}`;
    LINK_PATH = `{{${ROOT}.path}}`;
    LINK_LABEL = "View Dispatch";
    dispatchStatusNotifier = {
      id: "dispatch-status-notifier",
      name: "Dispatch Status Change Notifier",
      description: "Notifies the worker when their dispatch availability changes (Available / Not Available), including automatic changes such as auto sign-in.",
      order: 100,
      requiredComponent: "dispatch",
      notifySelf: true,
      subscribedEvents: ["dispatch.status.saved" /* DISPATCH_STATUS_SAVED */],
      supportedMedia: ["inapp", "email", "sms"],
      configSchema: {
        type: "object",
        properties: {
          templates: templatesSchemaBlock({
            exampleTokens: [
              `{{${ROOT}.field(name="status")}}`,
              `{{${ROOT}.worker.contact.field(name="display_name")}}`
            ]
          })
        }
      },
      tokenTemplates: {
        roots: [
          {
            name: ROOT,
            kind: "dispatch_worker_status",
            label: "Dispatch status",
            description: "The worker's dispatch availability row this event changed",
            async build(ctx) {
              const { row } = payloadOf(ctx);
              if (!row) return null;
              const { workerDispatchStatus } = await import("./schema-ENUSV3BM.js");
              return {
                kind: "dispatch_worker_status",
                row: {
                  ...row,
                  statusLabel: dispatchStatusLabel(row.status)
                },
                table: workerDispatchStatus
              };
            }
          }
        ],
        defaultTemplates
      },
      shouldDispatch(ctx) {
        const { status, previousStatus, isDeleted } = payloadOf(ctx);
        if (isDeleted) return false;
        if (previousStatus === void 0) return false;
        return previousStatus !== status;
      },
      async getRecipients(ctx) {
        const { workerId } = payloadOf(ctx);
        if (!workerId) return [];
        const { storage } = await import("./storage-MCQFE7ZS.js");
        const worker = await storage.workers.getWorker(workerId);
        const contactId = worker?.contactId;
        if (!contactId) return [];
        return [{ contactId }];
      }
    };
    registerEventNotifier(dispatchStatusNotifier);
  }
});

export {
  dispatchStatusLabel,
  dispatchStatusNotifier,
  init_dispatch_status_notifier
};
