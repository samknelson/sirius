import {
  eventNotifierRegistry,
  init_registry
} from "./chunk-PW6KWREC.js";
import {
  broadcastNotificationSummary,
  init_websocket,
  onNotificationSummaryAck,
  onUserConnected
} from "./chunk-ENTGFA32.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  NOTIFICATION_FLOOD_EVENTS,
  init_constants
} from "./chunk-QITYKK2B.js";
import {
  checkFlood,
  init_service,
  recordFloodEvent
} from "./chunk-6IQHZ5RZ.js";
import {
  isPluginComponentEnabledSync
} from "./chunk-ZCCRDS4B.js";
import {
  getEnabledConfigsForKind,
  init_plugin_config_cache
} from "./chunk-OG3LKGEB.js";
import {
  areNotificationsSuppressed,
  getRequestContext,
  init_request_context
} from "./chunk-7WLAAWRF.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";

// server/plugins/event-notifier/dispatcher.ts
init_event_bus();
init_logger();
init_core();
init_registry();
init_plugin_config_cache();
init_service();
init_constants();
init_request_context();

// server/plugins/event-notifier/flash-summary.ts
init_logger();
init_websocket();
import { randomUUID } from "crypto";
var SERVICE = "event-notifier-flash-summary";
var DEBOUNCE_MS = 1e3;
var UNACKED_TTL_MS = 3e4;
var pendingByUser = /* @__PURE__ */ new Map();
var outboxByUser = /* @__PURE__ */ new Map();
function recordSentNotification(userId, medium) {
  let pending = pendingByUser.get(userId);
  if (!pending) {
    pending = { counts: {}, timer: setTimeout(() => flush(userId), DEBOUNCE_MS) };
    pendingByUser.set(userId, pending);
  } else {
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => flush(userId), DEBOUNCE_MS);
  }
  pending.counts[medium] = (pending.counts[medium] ?? 0) + 1;
}
function flush(userId) {
  const pending = pendingByUser.get(userId);
  if (!pending) return;
  pendingByUser.delete(userId);
  const counts = pending.counts;
  const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
  if (total === 0) return;
  enqueueAndSend(userId, counts);
}
function enqueueAndSend(userId, counts) {
  const id = randomUUID();
  let byId = outboxByUser.get(userId);
  if (!byId) {
    byId = /* @__PURE__ */ new Map();
    outboxByUser.set(userId, byId);
  }
  const entry = {
    id,
    counts,
    timer: setTimeout(() => dropOutboxEntry(userId, id), UNACKED_TTL_MS)
  };
  byId.set(id, entry);
  sendEntry(userId, entry);
}
function sendEntry(userId, entry) {
  void broadcastNotificationSummary(userId, entry.id, entry.counts).catch((error) => {
    logger.warn("Failed to push notification summary", {
      service: SERVICE,
      userId,
      error: error instanceof Error ? error.message : String(error)
    });
  });
}
function dropOutboxEntry(userId, id) {
  const byId = outboxByUser.get(userId);
  if (!byId) return;
  const entry = byId.get(id);
  if (entry) {
    clearTimeout(entry.timer);
    byId.delete(id);
  }
  if (byId.size === 0) outboxByUser.delete(userId);
}
onNotificationSummaryAck((userId, id) => {
  dropOutboxEntry(userId, id);
});
onUserConnected((userId) => {
  const byId = outboxByUser.get(userId);
  if (!byId) return;
  byId.forEach((entry) => {
    sendEntry(userId, entry);
  });
});

// server/plugins/event-notifier/dispatcher.ts
init_env_registry();
var SERVICE2 = "event-notifier-dispatcher";
var reportedUncoveredRoots = /* @__PURE__ */ new Set();
async function warnOnUncoveredRoot(pluginId, rootName, entity) {
  if (getEnvironmentVariable("NODE_ENV") !== "development") return;
  const key = `${pluginId}:${rootName}`;
  if (reportedUncoveredRoots.has(key)) return;
  reportedUncoveredRoots.add(key);
  try {
    const { missingIndexedFields } = await import("./root-coverage-IV5KVMQW.js");
    const missing = missingIndexedFields(entity);
    if (missing.length === 0) return;
    logger.warn(
      "Event-notifier root offers fields its record cannot supply; they render blank in delivered messages",
      {
        service: SERVICE2,
        pluginId,
        root: rootName,
        kind: entity.kind,
        missingFields: missing
      }
    );
  } catch {
  }
}
async function passesNotificationFlood(medium, contactId, pluginId) {
  const eventName = NOTIFICATION_FLOOD_EVENTS[medium];
  if (!eventName) return true;
  try {
    const result = await checkFlood(eventName, { contactId, pluginId });
    if (!result.allowed) {
      logger.warn("Event-notifier send throttled by flood limit", {
        service: SERVICE2,
        pluginId,
        medium,
        contactId,
        count: result.count,
        threshold: result.threshold,
        windowSeconds: result.windowSeconds
      });
      return false;
    }
    await recordFloodEvent(eventName, { contactId, pluginId });
    return true;
  } catch (error) {
    logger.warn("Event-notifier flood check failed; sending anyway (fail open)", {
      service: SERVICE2,
      pluginId,
      medium,
      contactId,
      error: error instanceof Error ? error.message : String(error)
    });
    return true;
  }
}
var NOT_SENT = { sent: false };
async function deliver(medium, recipient, content, pluginId, tagIds) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  try {
    if (content.sendKey) {
      try {
        const { hasSentWithKey } = await import("./send-key-KXUKRIOL.js");
        if (await hasSentWithKey({
          medium,
          contactId: recipient.contactId,
          sendKey: content.sendKey
        })) {
          return NOT_SENT;
        }
      } catch (error) {
        logger.warn("Event-notifier send-once check failed; sending anyway (fail open)", {
          service: SERVICE2,
          pluginId,
          medium,
          contactId: recipient.contactId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    if (medium === "email") {
      if (!content.subject) return NOT_SENT;
      const contact = await storage.contacts.getContact(recipient.contactId);
      if (!contact?.email) return NOT_SENT;
      if (!await passesNotificationFlood(medium, recipient.contactId, pluginId)) return NOT_SENT;
      const { sendEmail } = await import("./email-DS77JADQ.js");
      const result = await sendEmail({
        contactId: recipient.contactId,
        toEmail: contact.email,
        subject: content.subject,
        bodyText: content.bodyText,
        bodyHtml: content.bodyHtml,
        userId: recipient.userId ?? void 0,
        tagIds,
        sendKey: content.sendKey
      });
      if (result.alreadySent) return NOT_SENT;
      return { sent: true, comm: result.comm };
    }
    if (medium === "sms") {
      if (!content.body) return NOT_SENT;
      const phones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(
        recipient.contactId
      );
      const active = phones.filter((p) => p.isActive);
      const chosen = active.find((p) => p.isPrimary) ?? active[0];
      if (!chosen) return NOT_SENT;
      if (!await passesNotificationFlood(medium, recipient.contactId, pluginId)) return NOT_SENT;
      const { sendSms } = await import("./sms-XVPZ3TKA.js");
      const result = await sendSms({
        contactId: recipient.contactId,
        toPhoneNumber: chosen.phoneNumber,
        // The send layer names the outbound text `message`; the authored
        // field it comes from is the medium's `body` (see
        // `shared/delivery-fields.ts`). This is the one crossing point.
        message: content.body,
        userId: recipient.userId ?? void 0,
        tagIds,
        sendKey: content.sendKey
      });
      if (result.alreadySent) return NOT_SENT;
      return { sent: true, comm: result.comm };
    }
    if (medium === "inapp") {
      if (!content.title || !content.body) return NOT_SENT;
      let userId = recipient.userId ?? void 0;
      if (!userId) {
        const contact = await storage.contacts.getContact(recipient.contactId);
        if (contact?.email) {
          const user = await storage.users.getUserByEmail(contact.email);
          userId = user?.id;
        }
      }
      if (!userId) return NOT_SENT;
      if (!await passesNotificationFlood(medium, recipient.contactId, pluginId)) return NOT_SENT;
      const { sendInapp } = await import("./inapp-6XCFRWXC.js");
      const result = await sendInapp({
        contactId: recipient.contactId,
        userId,
        title: content.title,
        body: content.body,
        linkUrl: content.linkUrl,
        linkLabel: content.linkLabel,
        initiatedBy: SERVICE2,
        tagIds,
        sendKey: content.sendKey
      });
      if (result.alreadySent) return NOT_SENT;
      return { sent: true, comm: result.comm };
    }
    if (medium === "postal") {
      if (!content.file && !content.templateId) return NOT_SENT;
      const addresses = await storage.contacts.addresses.getContactPostalByContact(
        recipient.contactId
      );
      const active = addresses.filter((a) => a.isActive);
      const chosen = active.find((a) => a.isPrimary) ?? active[0];
      if (!chosen) return NOT_SENT;
      if (!await passesNotificationFlood(medium, recipient.contactId, pluginId)) return NOT_SENT;
      const { sendPostal } = await import("./postal-FLL6HV6L.js");
      const result = await sendPostal({
        contactId: recipient.contactId,
        toAddress: {
          addressLine1: chosen.street,
          city: chosen.city,
          state: chosen.state,
          zip: chosen.postalCode,
          country: chosen.country
        },
        file: content.file,
        templateId: content.templateId,
        description: content.description,
        mergeVariables: content.mergeVariables,
        userId: recipient.userId ?? void 0,
        tagIds,
        sendKey: content.sendKey
      });
      if (result.alreadySent) return NOT_SENT;
      return { sent: true, comm: result.comm };
    }
  } catch (error) {
    logger.warn(`Event-notifier send failed (${medium})`, {
      service: SERVICE2,
      pluginId,
      medium,
      contactId: recipient.contactId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
  return NOT_SENT;
}
async function resolveTagIds(pluginId, pluginName) {
  const wanted = [
    { siriusId: "event-notifier", name: "Event Notifier" },
    { siriusId: `event-notifier:${pluginId}`, name: pluginName }
  ];
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const ids = [];
  for (const { siriusId, name } of wanted) {
    const cached = tagIdCache.get(siriusId);
    if (cached) {
      ids.push(cached);
      continue;
    }
    try {
      const tag = await storage.commTags.getOrCreateBySiriusId(siriusId, name);
      if (tag?.id) {
        tagIdCache.set(siriusId, tag.id);
        ids.push(tag.id);
      }
    } catch (error) {
      logger.warn("Event-notifier tag resolution failed", {
        service: SERVICE2,
        pluginId,
        siriusId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return ids;
}
var tagIdCache = /* @__PURE__ */ new Map();
async function resolveStaffRecipients(userIds, pluginId) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const recipients = [];
  for (const userId of userIds) {
    try {
      const user = await storage.users.getUser(userId);
      if (!user?.email) {
        logger.warn("Event-notifier staff recipient unreachable", {
          service: SERVICE2,
          pluginId,
          userId,
          reason: user ? "user has no email" : "user not found"
        });
        continue;
      }
      const contact = await storage.contacts.getContactByEmail(user.email);
      if (!contact) {
        logger.warn("Event-notifier staff recipient unreachable", {
          service: SERVICE2,
          pluginId,
          userId,
          reason: "no contact matches user email"
        });
        continue;
      }
      recipients.push({ contactId: contact.id, userId: user.id });
    } catch (error) {
      logger.warn("Event-notifier staff recipient resolution failed", {
        service: SERVICE2,
        pluginId,
        userId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return recipients;
}
function staffRecipientUserIds(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const ids = data.staffRecipientUserIds;
  if (!Array.isArray(ids)) return [];
  return ids.filter((v) => typeof v === "string");
}
async function dispatchForConfig(pluginId, mediaSelection, ctx, configData) {
  const plugin = eventNotifierRegistry.get(pluginId);
  if (!plugin) return;
  if (!plugin.subscribedEvents.includes(ctx.event)) return;
  if (!isPluginComponentEnabledSync(plugin)) {
    return;
  }
  if (plugin.shouldDispatch) {
    const ok = await plugin.shouldDispatch(ctx, configData);
    if (!ok) return;
  }
  const supported = new Set(plugin.supportedMedia);
  const active = mediaSelection.filter((m) => supported.has(m));
  if (active.length === 0) return;
  const resolved = plugin.staffNotification ? await resolveStaffRecipients(staffRecipientUserIds(configData), plugin.id) : plugin.getRecipients ? await plugin.getRecipients(ctx, configData) : [];
  if (resolved.length === 0) return;
  const actingUserId = getRequestContext()?.userId;
  const suppressionUserId = plugin.notifySelf ? void 0 : actingUserId;
  const recipients = suppressionUserId ? resolved.filter((r) => {
    const isSelf = r.userId === suppressionUserId;
    if (isSelf) {
      logger.debug("Skipping self-notification for acting user", {
        service: SERVICE2,
        pluginId: plugin.id,
        event: ctx.event,
        contactId: r.contactId
      });
    }
    return !isSelf;
  }) : resolved;
  if (recipients.length === 0) return;
  const tagIds = await resolveTagIds(plugin.id, plugin.name);
  let seeds = null;
  let templates = null;
  let renderCache = null;
  if (plugin.tokenTemplates) {
    const { resolveTemplates } = await import("./token-templates-2LB2JD52.js");
    const built = [];
    for (const root of plugin.tokenTemplates.roots) {
      if (root.scope === "recipient") continue;
      const entity = await root.build(ctx);
      if (!entity) {
        if (root.optional) continue;
        logger.warn("Event-notifier could not load a template record; skipping", {
          service: SERVICE2,
          pluginId: plugin.id,
          event: ctx.event,
          root: root.name
        });
        return;
      }
      await warnOnUncoveredRoot(plugin.id, root.name, entity);
      built.push({ name: root.name, entity });
    }
    built.push({
      name: "event",
      entity: { kind: "event", row: { type: ctx.event, firedAt: /* @__PURE__ */ new Date() } }
    });
    seeds = built;
    templates = resolveTemplates(plugin, configData);
    renderCache = /* @__PURE__ */ new Map();
  }
  for (const recipient of recipients) {
    let recipientContext = seeds && templates && renderCache ? { seeds, templates, cache: renderCache } : null;
    if (plugin.tokenTemplates && recipientContext) {
      const { buildRecipientTemplateContext } = await import("./token-templates-2LB2JD52.js");
      recipientContext = await buildRecipientTemplateContext(
        plugin,
        ctx,
        recipient,
        configData,
        recipientContext
      );
      if (!recipientContext) {
        logger.warn("Event-notifier could not load a recipient template record; skipping recipient", {
          service: SERVICE2,
          pluginId,
          contactId: recipient.contactId
        });
        continue;
      }
    }
    for (const medium of active) {
      if (plugin.shouldSendToRecipient && !await plugin.shouldSendToRecipient(medium, recipient, ctx, configData)) continue;
      let content = null;
      if (plugin.tokenTemplates && recipientContext) {
        const { composeFromTemplates } = await import("./token-templates-2LB2JD52.js");
        const composed = await composeFromTemplates(
          plugin,
          medium,
          recipient,
          recipientContext.seeds,
          recipientContext.templates,
          recipientContext.cache
        );
        content = composed.content;
        if (!content && composed.blankRequired.length > 0) {
          const { recordUndeliverableMessage } = await import("./undeliverable-LR2WCAUF.js");
          const { undeliverableReason } = await import("./shape-JJQ56GIJ.js");
          await recordUndeliverableMessage({
            medium,
            contactId: recipient.contactId,
            reason: undeliverableReason(medium, composed.blankRequired),
            blankFields: composed.blankRequired,
            source: `event-notifier:${plugin.id}`,
            tagIds
          });
        }
      } else if (plugin.getMessage) {
        content = await plugin.getMessage(medium, recipient, ctx, configData);
      }
      if (!content) continue;
      const sendKey = plugin.getSendKey?.(ctx, recipient, medium);
      if (sendKey) content = { ...content, sendKey };
      const { sent, comm } = await deliver(medium, recipient, content, pluginId, tagIds);
      if (sent && actingUserId) {
        recordSentNotification(actingUserId, medium);
      }
      if (comm && plugin.onCommCreated) {
        try {
          await plugin.onCommCreated(medium, recipient, comm, ctx, configData);
        } catch (error) {
          logger.warn("Event-notifier onCommCreated hook failed", {
            service: SERVICE2,
            pluginId,
            medium,
            commId: comm.id,
            contactId: recipient.contactId,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }
    }
  }
}
var KIND = "event-notifier";
function parseMedia(value) {
  if (typeof value !== "string" || value.length === 0) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}
function makeHandler(event) {
  return async (payload) => {
    if (areNotificationsSuppressed()) {
      logger.debug("Notifications suppressed for scope; skipping dispatch", {
        service: SERVICE2,
        event
      });
      return;
    }
    const envelopes = await getEnabledConfigsForKind(KIND);
    for (const envelope of envelopes) {
      const plugin = eventNotifierRegistry.get(envelope.config.pluginId);
      if (!plugin || !plugin.subscribedEvents.includes(event)) continue;
      const subsidiary = envelope.subsidiary;
      const media = parseMedia(subsidiary?.media);
      if (media.length === 0) continue;
      const ctx = {
        event,
        payload,
        configId: envelope.config.id,
        configName: envelope.config.name
      };
      try {
        await dispatchForConfig(
          envelope.config.pluginId,
          media,
          ctx,
          envelope.config.data
        );
      } catch (error) {
        logger.error("Event-notifier dispatch failed for config", {
          service: SERVICE2,
          configId: envelope.config.id,
          pluginId: envelope.config.pluginId,
          event,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  };
}
var initialized = false;
function initializeEventNotifierDispatcher() {
  if (initialized) return;
  const events = /* @__PURE__ */ new Set();
  for (const id of eventNotifierRegistry.listIds()) {
    const plugin = eventNotifierRegistry.get(id);
    plugin?.subscribedEvents.forEach((e) => events.add(e));
  }
  for (const event of Array.from(events)) {
    eventBus.on({
      name: `event-notifier:${event}`,
      description: `Fan out ${event} to enabled event-notifier configs.`,
      event,
      handler: makeHandler(event)
    });
  }
  initialized = true;
  logger.info("Event-notifier dispatcher initialized", {
    service: SERVICE2,
    events: Array.from(events)
  });
}

export {
  resolveStaffRecipients,
  initializeEventNotifierDispatcher
};
