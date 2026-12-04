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

// server/plugins/event-notifier/plugins/grievance-settlement-notifier.ts
function payloadOf(ctx) {
  return ctx.payload;
}
function configuredRoleIds(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const ids = data.roleIds;
  if (!Array.isArray(ids)) return [];
  return ids.filter((v) => typeof v === "string");
}
function formatAmount(amount) {
  if (amount == null) return null;
  const num = Number(amount);
  if (!Number.isFinite(num)) return null;
  const hasCents = Math.round(num * 100) % 100 !== 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2
  }).format(num);
}
function settlementSummary(operation, grievanceTitle, amount) {
  const money = formatAmount(amount);
  const settlement = money ? `A settlement of ${money}` : `A settlement`;
  switch (operation) {
    case "created":
      return `${settlement} was added to the grievance ${grievanceTitle}.`;
    case "deleted":
      return `${settlement} was removed from the grievance ${grievanceTitle}.`;
    case "updated":
    default:
      return `${settlement} on the grievance ${grievanceTitle} was updated.`;
  }
}
function defaultTemplates() {
  return {
    email: {
      subject: TITLE,
      bodyHtml: `<p>${SENTENCE}<br><br>View the settlement: <a href="${LINK_URL}">${LINK_URL}</a></p>`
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
var TITLE, SENTENCE, LINK_URL, LINK_PATH, LINK_LABEL, grievanceSettlementNotifier;
var init_grievance_settlement_notifier = __esm({
  "server/plugins/event-notifier/plugins/grievance-settlement-notifier.ts"() {
    init_event_bus();
    init_registry();
    init_template_schema();
    TITLE = "Grievance - settlement - {{grievance}}";
    SENTENCE = '{{grievance_settlement.field(name="summary")}}';
    LINK_URL = '{{grievance.url(tab="settlements")}}';
    LINK_PATH = '{{grievance.path(tab="settlements")}}';
    LINK_LABEL = "View Settlements";
    grievanceSettlementNotifier = {
      id: "grievance-settlement",
      name: "Grievance Settlement Notifier",
      description: "Notifies grievance-associated users (by selected role) when a settlement is added, updated, or removed.",
      order: 100,
      requiredComponent: "grievance.settlement",
      subscribedEvents: ["grievance.settlement.saved" /* GRIEVANCE_SETTLEMENT_SAVED */],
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
          },
          templates: templatesSchemaBlock({
            exampleTokens: [
              '{{grievance.field(name="name")}}',
              '{{grievance_settlement.field(name="amount")}}',
              '{{grievance_settlement.field(name="operation")}}'
            ]
          })
        }
      },
      tokenTemplates: {
        roots: [
          {
            name: "grievance_settlement",
            kind: "grievance_settlement",
            label: "Settlement",
            description: "The settlement this event added, updated or removed",
            async build(ctx) {
              const { grievanceId, operation, row, grievanceTitleParts } = payloadOf(ctx);
              if (!row) return null;
              const { grievanceSettlements } = await import("./settlement-schema-FAEE2N7E.js");
              const { composeGrievanceDisplayTitle } = await import("./grievance-CK64YLCR.js");
              const grievanceTitle = composeGrievanceDisplayTitle(
                grievanceId,
                grievanceTitleParts ?? void 0
              );
              return {
                kind: "grievance_settlement",
                row: {
                  ...row,
                  operation,
                  // The whole legacy sentence, not the grievance's title: its
                  // three operation wordings differ in word order and drop the
                  // amount clause entirely, which no template can express. The
                  // title itself belongs to (and is read from) the grievance.
                  summary: settlementSummary(operation, grievanceTitle, row.amount)
                },
                table: grievanceSettlements
              };
            }
          },
          {
            name: "grievance",
            kind: "grievance",
            label: "Grievance",
            description: "The grievance this settlement is on",
            // A grievance record, gated on the component that owns grievances —
            // the same gate the grievance-status notifier's `grievance` root
            // uses. Two surfaces sharing a root name must agree on it.
            requiredComponent: "grievance",
            async build(ctx) {
              const { grievance, grievanceTitleParts } = payloadOf(ctx);
              if (!grievance) return null;
              const { composeGrievanceEntity } = await import("./grievance-CK64YLCR.js");
              return composeGrievanceEntity(
                grievance,
                grievanceTitleParts ?? void 0
              );
            }
          }
        ],
        defaultTemplates
      },
      async getRecipients(ctx, configData) {
        const allowed = new Set(configuredRoleIds(configData));
        if (allowed.size === 0) return [];
        const { grievanceId } = payloadOf(ctx);
        const { storage } = await import("./storage-MCQFE7ZS.js");
        const users = await storage.grievances.listUsers(grievanceId);
        const matched = users.filter(
          (u) => u.roleId != null && allowed.has(u.roleId) && !!u.email
        );
        if (matched.length === 0) return [];
        const resolved = await Promise.all(
          matched.map(async (u) => {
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
    registerEventNotifier(grievanceSettlementNotifier);
  }
});

export {
  formatAmount,
  settlementSummary,
  grievanceSettlementNotifier,
  init_grievance_settlement_notifier
};
