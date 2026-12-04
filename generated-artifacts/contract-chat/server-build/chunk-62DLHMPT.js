import {
  freshTimestamp,
  init_address,
  init_verification,
  isTerminalDeliverabilityStatus,
  mapVerificationToDeliverabilityStatus,
  verificationConfig,
  webhookSecret
} from "./chunk-YZUDPJSS.js";
import {
  init_shape
} from "./chunk-HOO2WCLB.js";
import {
  init_inapp,
  markAllInappAsRead,
  markInappAsRead,
  sendInapp
} from "./chunk-YS7V2ESZ.js";
import {
  init_sms,
  sendSms
} from "./chunk-U4XMMCA4.js";
import {
  init_email,
  sendEmail
} from "./chunk-UMLUWLC2.js";
import {
  init_address_verification,
  init_postal,
  sendPostal,
  verifyPostalAddress
} from "./chunk-DLORD4YL.js";
import {
  broadcastAlertUpdate,
  init_websocket
} from "./chunk-ENTGFA32.js";
import {
  init_wc_vendor_context
} from "./chunk-T7VPYAYP.js";
import {
  getEffectiveUser,
  init_masquerade
} from "./chunk-NF2H36KS.js";
import {
  COMM_STATUSES,
  init_commStatus,
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommEmailOptinStorage,
  createCommEmailStorage,
  createCommInappStorage,
  createCommPostalOptinStorage,
  createCommPostalStorage,
  createCommSmsOptinStorage,
  createCommSmsStorage,
  createCommStorage,
  createCommTagsStorage,
  init_comm,
  init_comm_tags
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  WcVendorError
} from "./chunk-5NW7UXUA.js";
import {
  init_maintenance_flag,
  sendIfMaintenanceRefusal
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  registerEnvironmentVariable
} from "./chunk-LZMCWIKB.js";
import {
  deriveEmailPlainText,
  isSafeRelativePath
} from "./chunk-YNIAVKDD.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/callback-handlers/twilio.ts
import twilio from "twilio";
var TwilioStatusHandler;
var init_twilio = __esm({
  "server/services/comm/callback-handlers/twilio.ts"() {
    "use strict";
    init_env_registry();
    TwilioStatusHandler = class {
      constructor() {
        this.providerId = "twilio";
        this.medium = "sms";
      }
      async validateRequest(req) {
        try {
          const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
          const accountSid = typeof req.body?.AccountSid === "string" ? req.body.AccountSid.trim() : "";
          if (!accountSid) {
            return { valid: false, error: "Twilio callback account does not match configuration" };
          }
          const configs = await storage2.pluginConfigs.getByKindAndPlugin("wc-vendors", "twilio");
          const matchingConfigs = configs.filter((config) => {
            if (!config.data || typeof config.data !== "object") return false;
            const values2 = config.data;
            return typeof values2.accountSid === "string" && values2.accountSid.trim() === accountSid;
          });
          if (matchingConfigs.length !== 1) {
            return {
              valid: false,
              error: matchingConfigs.length === 0 ? "No Twilio SMS configuration matches callback account" : "Ambiguous Twilio SMS configuration for callback account"
            };
          }
          const matchingConfig = matchingConfigs[0];
          const values = matchingConfig.data;
          const secretName = typeof values.secretName === "string" ? values.secretName.trim() : "";
          if (!secretName) {
            return { valid: false, error: "Twilio callback secret is not configured" };
          }
          registerEnvironmentVariable({
            name: secretName,
            description: `Twilio SMS auth token named by vendor configuration '${matchingConfig.siriusId ?? matchingConfig.id}'.`,
            secret: true,
            category: "webclient",
            changeTakesEffect: "immediate"
          });
          const authToken = getEnvironmentVariable(secretName);
          if (!authToken) {
            return { valid: false, error: "Twilio callback secret is unavailable" };
          }
          const twilioSignature = req.headers["x-twilio-signature"];
          if (typeof twilioSignature !== "string" || !twilioSignature) {
            return { valid: false, error: "Missing X-Twilio-Signature header" };
          }
          const protocol = req.headers["x-forwarded-proto"] || req.protocol;
          const host = req.headers.host;
          if (typeof protocol !== "string" || typeof host !== "string" || !host) {
            return { valid: false, error: "Twilio callback URL is incomplete" };
          }
          const url = `${protocol}://${host}${req.originalUrl}`;
          const isValid = twilio.validateRequest(
            authToken,
            twilioSignature,
            url,
            req.body || {}
          );
          return isValid ? { valid: true } : { valid: false, error: "Invalid Twilio signature" };
        } catch (error) {
          return {
            valid: false,
            error: `Twilio callback validation failed: ${error instanceof Error ? error.message : "configuration or secret error"}`
          };
        }
      }
      parseStatusUpdate(req) {
        const {
          MessageStatus,
          ErrorCode,
          ErrorMessage,
          MessageSid,
          To,
          From,
          AccountSid,
          ApiVersion,
          SmsSid,
          SmsStatus
        } = req.body;
        const statusMap = {
          "queued": "queued",
          "sending": "sending",
          "sent": "sent",
          "delivered": "delivered",
          "undelivered": "undelivered",
          "failed": "failed"
        };
        const normalizedStatus = statusMap[MessageStatus] || "unknown";
        return {
          status: normalizedStatus,
          providerStatus: MessageStatus,
          errorCode: ErrorCode,
          errorMessage: ErrorMessage,
          timestamp: /* @__PURE__ */ new Date(),
          rawPayload: {
            MessageSid,
            MessageStatus,
            ErrorCode,
            ErrorMessage,
            To,
            From,
            AccountSid,
            ApiVersion,
            SmsSid,
            SmsStatus
          }
        };
      }
      getProviderMessageId(req) {
        return req.body?.MessageSid;
      }
    };
  }
});

// server/services/comm/callback-handlers/sendgrid.ts
import { createPublicKey, verify } from "node:crypto";
var SendGridStatusHandler;
var init_sendgrid = __esm({
  "server/services/comm/callback-handlers/sendgrid.ts"() {
    "use strict";
    init_verification();
    SendGridStatusHandler = class {
      constructor() {
        this.providerId = "sendgrid";
        this.medium = "email";
      }
      async validateRequest(req, vendorConfigId) {
        try {
          const signature = req.headers["x-twilio-email-event-webhook-signature"];
          const timestamp = req.headers["x-twilio-email-event-webhook-timestamp"];
          const raw = req.rawCallbackBody;
          if (typeof signature !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature) || !freshTimestamp(timestamp) || !Buffer.isBuffer(raw)) {
            return { valid: false, error: "Missing or invalid SendGrid signature, timestamp, or raw body" };
          }
          const config = await verificationConfig("sendgrid", vendorConfigId);
          const publicKey = config.webhookPublicKey;
          if (typeof publicKey !== "string" || !publicKey.trim()) {
            return { valid: false, error: "SendGrid webhook public key is not configured" };
          }
          const key = createPublicKey({
            key: Buffer.from(publicKey.trim(), "base64"),
            format: "der",
            type: "spki"
          });
          const valid = key.asymmetricKeyType === "ec" && verify(
            "sha256",
            Buffer.concat([Buffer.from(timestamp), raw]),
            key,
            Buffer.from(signature, "base64")
          );
          return valid ? { valid: true } : { valid: false, error: "Invalid SendGrid signature" };
        } catch {
          return { valid: false, error: "SendGrid callback verification unavailable or invalid" };
        }
      }
      parseStatusUpdate(req) {
        const events = Array.isArray(req.body) ? req.body : [req.body];
        const event = events[0] || {};
        const {
          event: eventType,
          sg_event_id,
          sg_message_id,
          timestamp,
          email,
          reason,
          status,
          type,
          bounce_classification
        } = event;
        const statusMap = {
          "processed": "queued",
          "deferred": "sending",
          "delivered": "delivered",
          "open": "delivered",
          "click": "delivered",
          "bounce": "failed",
          "dropped": "failed",
          "spamreport": "failed",
          "unsubscribe": "delivered",
          "group_unsubscribe": "delivered",
          "group_resubscribe": "delivered"
        };
        const normalizedStatus = statusMap[eventType] || "unknown";
        let errorMessage;
        if (eventType === "bounce" || eventType === "dropped") {
          errorMessage = reason || bounce_classification || `Email ${eventType}`;
        }
        return {
          status: normalizedStatus,
          providerStatus: eventType || "unknown",
          errorCode: type,
          errorMessage,
          timestamp: timestamp ? new Date(timestamp * 1e3) : /* @__PURE__ */ new Date(),
          rawPayload: event
        };
      }
      getProviderMessageId(req) {
        const events = Array.isArray(req.body) ? req.body : [req.body];
        const event = events[0] || {};
        return event.sg_message_id;
      }
    };
  }
});

// server/services/comm/callback-handlers/lob.ts
import { createHmac, timingSafeEqual } from "node:crypto";
var LobStatusHandler;
var init_lob = __esm({
  "server/services/comm/callback-handlers/lob.ts"() {
    "use strict";
    init_verification();
    LobStatusHandler = class {
      constructor() {
        this.providerId = "lob";
        this.medium = "postal";
      }
      async validateRequest(req, vendorConfigId) {
        try {
          const signature = req.headers["lob-signature"];
          const timestamp = req.headers["lob-signature-timestamp"];
          const raw = req.rawCallbackBody;
          if (typeof signature !== "string" || !/^[a-fA-F0-9]{64}$/.test(signature) || !freshTimestamp(timestamp) || !Buffer.isBuffer(raw)) {
            return { valid: false, error: "Missing or invalid Lob signature, timestamp, or raw body" };
          }
          const config = await verificationConfig("lob", vendorConfigId);
          const secret = webhookSecret(config.webhookSecretName);
          const expected = createHmac("sha256", secret).update(timestamp).update(".").update(raw).digest();
          const valid = timingSafeEqual(expected, Buffer.from(signature, "hex"));
          return valid ? { valid: true } : { valid: false, error: "Invalid Lob signature" };
        } catch {
          return { valid: false, error: "Lob callback verification unavailable or invalid" };
        }
      }
      parseStatusUpdate(req) {
        const body = req.body || {};
        const {
          id,
          event_type,
          date_created,
          date_modified,
          body: eventBody
        } = body;
        const eventData = eventBody || {};
        const {
          id: letterId,
          tracking_events,
          expected_delivery_date,
          carrier,
          tracking_number,
          mail_type,
          send_date
        } = eventData;
        const latestTrackingEvent = tracking_events?.[tracking_events.length - 1];
        const statusMap = {
          "letter.created": "queued",
          "letter.rendered": "queued",
          "letter.rendered_pdf": "queued",
          "letter.rendered_thumbnails": "queued",
          "letter.deleted": "failed",
          "letter.mailed": "sent",
          "letter.in_transit": "sent",
          "letter.in_local_area": "sent",
          "letter.processed_for_delivery": "sent",
          "letter.delivered": "delivered",
          "letter.re-routed": "sent",
          "letter.returned_to_sender": "undelivered",
          "letter.certified.mailed": "sent",
          "letter.certified.in_transit": "sent",
          "letter.certified.in_local_area": "sent",
          "letter.certified.processed_for_delivery": "sent",
          "letter.certified.delivered": "delivered",
          "letter.certified.re-routed": "sent",
          "letter.certified.returned_to_sender": "undelivered",
          "letter.certified.pickup_available": "sent",
          "letter.certified.issue": "failed"
        };
        const eventTypeId = event_type?.id || event_type?.name || (typeof event_type === "string" ? event_type : void 0);
        const normalizedStatus = statusMap[eventTypeId] || "unknown";
        const eventTypeName = eventTypeId;
        let errorMessage;
        if (eventTypeName === "letter.deleted" || eventTypeName === "letter.returned_to_sender" || eventTypeName === "letter.certified.returned_to_sender" || eventTypeName === "letter.certified.issue") {
          errorMessage = `Letter ${eventTypeName?.replace("letter.", "")}`;
        }
        return {
          status: normalizedStatus,
          providerStatus: eventTypeId || "unknown",
          errorCode: void 0,
          errorMessage,
          timestamp: date_modified ? new Date(date_modified) : /* @__PURE__ */ new Date(),
          rawPayload: body
        };
      }
      getProviderMessageId(req) {
        const body = req.body || {};
        return body.body?.id || body.reference_id;
      }
    };
  }
});

// server/services/comm/callback-handlers/handler.ts
function getHandler(medium, providerId) {
  const key = `${medium}:${providerId}`;
  return handlersByMediumProvider[key];
}
function inferProviderFromComm(comm) {
  const data = comm.data;
  if (data?.messageId && typeof data.messageId === "string") {
    if (data.messageId.startsWith("SM") || data.messageId.startsWith("MM")) {
      return "twilio";
    }
  }
  if (data?.letterId && typeof data.letterId === "string") {
    if (data.letterId.startsWith("ltr_")) {
      return "lob";
    }
  }
  if (comm.medium === "sms") {
    return "twilio";
  }
  if (comm.medium === "email") {
    return "sendgrid";
  }
  if (comm.medium === "postal") {
    return "lob";
  }
  return "unknown";
}
async function handleStatusCallback(req, res, commId) {
  try {
    const comm = await commStorage.getCommWithDetails(commId);
    if (!comm) {
      console.warn(`Status callback received for unknown comm: ${commId}`);
      res.status(404).send("Comm record not found");
      return;
    }
    const providerId = inferProviderFromComm(comm);
    const handler = getHandler(comm.medium, providerId);
    if (!handler) {
      console.warn(`No handler found for ${comm.medium}:${providerId}`);
      res.status(200).send("OK");
      return;
    }
    const commData = comm.data ?? {};
    const vendorConfigId = typeof commData.callbackVendorConfigId === "string" ? commData.callbackVendorConfigId : void 0;
    const validationResult = await handler.validateRequest(req, vendorConfigId);
    if (!validationResult.valid) {
      console.warn(`Invalid ${providerId} callback for comm ${commId}: ${validationResult.error}`);
      storageLogger.warn(`Status callback validation failed for comm ${commId}`, {
        module: "comm-status",
        operation: "validateCallback",
        entity_id: commId,
        host_entity_id: comm.contactId,
        description: `${providerId} callback validation failed: ${validationResult.error}`,
        meta: {
          medium: comm.medium,
          providerId,
          error: validationResult.error
        }
      });
      res.status(403).send("Forbidden");
      return;
    }
    const savedData = comm.data ?? {};
    if (providerId === "sendgrid") {
      const messageId = savedData.messageId;
      const events = Array.isArray(req.body) ? req.body : [req.body];
      const matching = typeof messageId === "string" && messageId ? events.filter((event) => typeof event?.sg_message_id === "string" && (event.sg_message_id === messageId || event.sg_message_id.startsWith(`${messageId}.`))) : [];
      if (!matching.length) {
        res.status(403).send("Forbidden");
        return;
      }
      req.body = matching;
    } else if (providerId === "lob") {
      if (!savedData.letterId || handler.getProviderMessageId(req) !== savedData.letterId) {
        res.status(403).send("Forbidden");
        return;
      }
    }
    const statusUpdate = handler.parseStatusUpdate(req);
    const providerMessageId = handler.getProviderMessageId(req);
    const previousStatus = comm.status;
    const existingData = comm.data || {};
    await commStorage.updateComm(commId, {
      status: statusUpdate.status,
      data: {
        ...existingData,
        lastProviderStatus: statusUpdate.providerStatus,
        lastStatusUpdate: statusUpdate.timestamp.toISOString(),
        ...statusUpdate.errorCode && { lastErrorCode: statusUpdate.errorCode },
        ...statusUpdate.errorMessage && { lastErrorMessage: statusUpdate.errorMessage }
      }
    });
    if (comm.smsDetails) {
      const smsData = comm.smsDetails.data || {};
      await commSmsStorage.updateCommSms(comm.smsDetails.id, {
        data: {
          ...smsData,
          providerStatus: statusUpdate.providerStatus,
          lastWebhookAt: statusUpdate.timestamp.toISOString(),
          ...providerMessageId && { messageId: providerMessageId },
          ...statusUpdate.errorCode && { errorCode: statusUpdate.errorCode },
          ...statusUpdate.errorMessage && { errorMessage: statusUpdate.errorMessage }
        }
      });
    }
    if (comm.emailDetails) {
      const emailData = comm.emailDetails.data || {};
      await commEmailStorage.updateCommEmail(comm.emailDetails.id, {
        data: {
          ...emailData,
          providerStatus: statusUpdate.providerStatus,
          lastWebhookAt: statusUpdate.timestamp.toISOString(),
          ...providerMessageId && { messageId: providerMessageId },
          ...statusUpdate.errorCode && { errorCode: statusUpdate.errorCode },
          ...statusUpdate.errorMessage && { errorMessage: statusUpdate.errorMessage }
        }
      });
    }
    if (comm.postalDetails) {
      const postalData = comm.postalDetails.data || {};
      const rawPayload = statusUpdate.rawPayload || {};
      const eventBody = rawPayload.body || {};
      const updatedPostalData = {
        ...postalData,
        providerStatus: statusUpdate.providerStatus,
        lastWebhookAt: statusUpdate.timestamp.toISOString()
      };
      if (providerMessageId) updatedPostalData.letterId = providerMessageId;
      if (statusUpdate.errorCode) updatedPostalData.errorCode = statusUpdate.errorCode;
      if (statusUpdate.errorMessage) updatedPostalData.errorMessage = statusUpdate.errorMessage;
      if (eventBody.tracking_events) updatedPostalData.trackingEvents = eventBody.tracking_events;
      if (eventBody.expected_delivery_date) updatedPostalData.expectedDeliveryDate = eventBody.expected_delivery_date;
      if (eventBody.carrier) updatedPostalData.carrier = eventBody.carrier;
      if (eventBody.tracking_number) updatedPostalData.trackingNumber = eventBody.tracking_number;
      await commPostalStorage.updateCommPostal(comm.postalDetails.id, {
        data: updatedPostalData
      });
    }
    storageLogger.info(`Comm status updated: ${commId}`, {
      module: "comm-status",
      operation: "statusCallback",
      entity_id: commId,
      host_entity_id: comm.contactId,
      description: `Status changed from "${previousStatus}" to "${statusUpdate.status}" (${providerId}: ${statusUpdate.providerStatus})`,
      meta: {
        medium: comm.medium,
        providerId,
        previousStatus,
        newStatus: statusUpdate.status,
        providerStatus: statusUpdate.providerStatus,
        providerMessageId,
        ...statusUpdate.errorCode && { errorCode: statusUpdate.errorCode },
        ...statusUpdate.errorMessage && { errorMessage: statusUpdate.errorMessage }
      }
    });
    res.status(200).send("OK");
  } catch (error) {
    console.error(`Error handling status callback for comm ${commId}:`, error);
    storageLogger.error(`Status callback error for comm ${commId}`, {
      module: "comm-status",
      operation: "statusCallback",
      entity_id: commId,
      description: `Error processing status callback: ${error?.message || "Unknown error"}`,
      meta: {
        error: error?.message,
        stack: error?.stack
      }
    });
    res.status(500).send("Internal error");
  }
}
var commStorage, commSmsStorage, commEmailStorage, commPostalStorage, twilioHandler, sendgridHandler, lobHandler, handlersByMediumProvider;
var init_handler = __esm({
  "server/services/comm/callback-handlers/handler.ts"() {
    "use strict";
    init_twilio();
    init_sendgrid();
    init_lob();
    init_comm();
    init_logger();
    commStorage = createCommStorage();
    commSmsStorage = createCommSmsStorage();
    commEmailStorage = createCommEmailStorage();
    commPostalStorage = createCommPostalStorage();
    twilioHandler = new TwilioStatusHandler();
    sendgridHandler = new SendGridStatusHandler();
    lobHandler = new LobStatusHandler();
    handlersByMediumProvider = {
      "sms:twilio": twilioHandler,
      "email:sendgrid": sendgridHandler,
      "postal:lob": lobHandler
    };
  }
});

// server/modules/contact-links.ts
async function resolveContactLinks(contactId) {
  const map = await resolveContactLinksForMany([contactId]);
  return map.get(contactId) ?? { contactId, links: [], mainLink: null };
}
function pickMainLink(links) {
  if (links.length === 0) return null;
  const byType = (t) => links.filter((l) => l.type === t);
  const workerLinks = byType("worker");
  if (workerLinks.length > 0) return workerLinks[0];
  const providerLinks = byType("trust_provider_contact");
  if (providerLinks.length > 0) return providerLinks[0];
  const employerLinks = byType("employer_contact");
  if (employerLinks.length > 0) return employerLinks[0];
  return links[0];
}
async function resolveContactLinksForMany(contactIds) {
  if (contactIds.length === 0) return /* @__PURE__ */ new Map();
  const resultMap = /* @__PURE__ */ new Map();
  for (const cid of contactIds) {
    resultMap.set(cid, { contactId: cid, links: [], mainLink: null });
  }
  const [contactNames, workerRows, ecRows, tpcRows] = await Promise.all([
    storage.contactLinks.getContactNames(contactIds),
    storage.contactLinks.getWorkersByContactIds(contactIds),
    storage.contactLinks.getEmployerContactsByContactIds(contactIds),
    storage.contactLinks.getTrustProviderContactsByContactIds(contactIds)
  ]);
  const nameMap = new Map(contactNames.map((c) => [c.id, c.displayName]));
  for (const w of workerRows) {
    const entry = resultMap.get(w.contactId);
    entry.links.push({
      type: "worker",
      url: `/workers/${w.id}`,
      label: `Worker: ${nameMap.get(w.contactId) || "Unknown"}`,
      entityName: nameMap.get(w.contactId) || ""
    });
  }
  for (const ec of ecRows) {
    const entry = resultMap.get(ec.contactId);
    entry.links.push({
      type: "employer_contact",
      url: `/employer-contacts/${ec.id}`,
      label: `Employer: ${ec.employerName}`,
      entityName: ec.employerName
    });
  }
  for (const tpc of tpcRows) {
    const entry = resultMap.get(tpc.contactId);
    entry.links.push({
      type: "trust_provider_contact",
      url: `/trust-provider-contacts/${tpc.id}`,
      label: `Provider: ${tpc.providerName}`,
      entityName: tpc.providerName
    });
  }
  for (const entry of resultMap.values()) {
    entry.mainLink = pickMainLink(entry.links);
  }
  return resultMap;
}
var init_contact_links = __esm({
  "server/modules/contact-links.ts"() {
    "use strict";
    init_storage();
  }
});

// server/modules/comm.ts
import { z } from "zod";
async function validateTagIds(tagIds) {
  if (!tagIds || tagIds.length === 0) return null;
  const missing = await commTagsStorage.findMissingTagIds(tagIds);
  if (missing.length > 0) {
    return `Unknown tag id(s): ${missing.join(", ")}`;
  }
  return null;
}
async function notifyAlertCountChange(userId) {
  try {
    const count = await commInappStorage.getUnreadCountByUser(userId);
    await broadcastAlertUpdate(userId, count);
  } catch (error) {
    console.error("Failed to broadcast alert update:", error);
  }
}
function registerCommRoutes(app, requireAuth, requirePermission, requireAccess) {
  app.get("/api/contacts/:contactId/comm", requireAuth, requireAccess ? requireAccess("worker.view", async (req) => {
    const worker = await storage.workers.getWorkerByContactId(req.params.contactId);
    return worker?.id;
  }) : ((_req, _res, next) => next()), async (req, res) => {
    try {
      const { contactId } = req.params;
      const records = await commStorage2.getCommsByContactWithDetails(contactId);
      res.json(records);
    } catch (error) {
      console.error("Failed to fetch comm records:", error);
      res.status(500).json({ message: "Failed to fetch communication records" });
    }
  });
  const privateCommRead = (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.vary("Cookie");
    next();
  };
  app.get("/api/comm/:id", privateCommRead, requireAuth, requireAccess("comm.view", (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const record = await commStorage2.getCommWithDetails(id);
      if (!record) {
        return res.status(404).json({ message: "Communication record not found" });
      }
      const { mainLink } = await resolveContactLinks(record.contactId);
      res.json({ ...record, contactMainLink: mainLink });
    } catch (error) {
      console.error("Failed to fetch comm record:", error);
      res.status(500).json({ message: "Failed to fetch communication record" });
    }
  });
  app.put("/api/comm/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await commStorage2.getComm(id);
      if (!existing) {
        return res.status(404).json({ message: "Communication record not found" });
      }
      const parsed = updateCommSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.flatten()
        });
      }
      const { status, tagIds } = parsed.data;
      const tagErr = await validateTagIds(tagIds);
      if (tagErr) {
        return res.status(400).json({ message: tagErr });
      }
      const data = {};
      if (status !== void 0) data.status = status;
      const updated = await storage.comm.updateWithTags(id, data, tagIds);
      if (!updated) {
        return res.status(404).json({ message: "Communication record not found" });
      }
      const fresh = await commStorage2.getCommWithDetails(id);
      if (!fresh) {
        return res.status(404).json({ message: "Communication record not found" });
      }
      const { mainLink } = await resolveContactLinks(fresh.contactId);
      res.json({ ...fresh, contactMainLink: mainLink });
    } catch (error) {
      console.error("Failed to update comm record:", error);
      res.status(500).json({ message: "Failed to update communication record" });
    }
  });
  app.post("/api/contacts/:contactId/sms", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { contactId } = req.params;
      const parsed = sendSmsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.flatten()
        });
      }
      const { phoneNumber, message, tagIds, sendOffline } = parsed.data;
      const tagErr = await validateTagIds(tagIds);
      if (tagErr) {
        return res.status(400).json({ error: tagErr });
      }
      const user = req.user;
      const result = await sendSms({
        contactId,
        toPhoneNumber: phoneNumber,
        message,
        userId: user?.id,
        tagIds,
        sendOffline
      });
      if (!result.success) {
        const statusCode = result.errorCode === "NOT_OPTED_IN" || result.errorCode === "NOT_ALLOWLISTED" ? 403 : result.errorCode === "VALIDATION_ERROR" ? 400 : 500;
        return res.status(statusCode).json({
          message: result.error,
          errorCode: result.errorCode,
          comm: result.comm,
          commSms: result.commSms
        });
      }
      res.status(201).json({
        message: "SMS sent successfully",
        comm: result.comm,
        commSms: result.commSms,
        messageId: result.messageId
      });
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      console.error("Failed to send SMS:", error);
      res.status(500).json({ message: "Failed to send SMS" });
    }
  });
  app.post("/api/contacts/:contactId/email", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { contactId } = req.params;
      const parsed = sendEmailSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.flatten()
        });
      }
      const { email, name, subject, bodyHtml, replyTo, tagIds, sendOffline } = parsed.data;
      const plainText = deriveEmailPlainText(bodyHtml);
      const tagErr = await validateTagIds(tagIds);
      if (tagErr) {
        return res.status(400).json({ error: tagErr });
      }
      const user = req.user;
      const result = await sendEmail({
        contactId,
        toEmail: email,
        toName: name,
        subject,
        bodyText: plainText,
        bodyHtml,
        replyTo,
        userId: user?.id,
        tagIds,
        sendOffline
      });
      if (!result.success) {
        const statusCode = result.errorCode === "VALIDATION_ERROR" ? 400 : 500;
        return res.status(statusCode).json({
          message: result.error,
          errorCode: result.errorCode,
          comm: result.comm,
          commEmail: result.commEmail
        });
      }
      res.status(201).json({
        message: "Email sent successfully",
        comm: result.comm,
        commEmail: result.commEmail,
        messageId: result.messageId
      });
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      console.error("Failed to send email:", error);
      res.status(500).json({ message: "Failed to send email" });
    }
  });
  app.post("/api/contacts/:contactId/postal", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { contactId } = req.params;
      const parsed = sendPostalSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.flatten()
        });
      }
      const { toAddress, fromAddress, description, file, templateId, mergeVariables, mailType, color, doubleSided, tagIds, sendOffline } = parsed.data;
      const tagErr = await validateTagIds(tagIds);
      if (tagErr) {
        return res.status(400).json({ error: tagErr });
      }
      const user = req.user;
      const result = await sendPostal({
        contactId,
        toAddress,
        fromAddress,
        description,
        file,
        templateId,
        mergeVariables,
        mailType,
        color,
        doubleSided,
        userId: user?.id,
        tagIds,
        sendOffline
      });
      if (!result.success) {
        const statusCode = result.errorCode === "NOT_OPTED_IN" || result.errorCode === "NOT_ALLOWLISTED" ? 403 : result.errorCode === "VALIDATION_ERROR" || result.errorCode === "NO_RETURN_ADDRESS" ? 400 : 500;
        return res.status(statusCode).json({
          message: result.error,
          errorCode: result.errorCode,
          comm: result.comm,
          commPostal: result.commPostal
        });
      }
      res.status(201).json({
        message: "Postal mail sent successfully",
        comm: result.comm,
        commPostal: result.commPostal,
        letterId: result.letterId
      });
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      console.error("Failed to send postal mail:", error);
      res.status(500).json({ message: "Failed to send postal mail" });
    }
  });
  app.get("/api/contacts/:contactId/user-lookup", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { contactId } = req.params;
      const contact = await storage.contacts.getContact(contactId);
      if (!contact) {
        return res.status(404).json({ message: "Contact not found" });
      }
      if (!contact.email) {
        return res.json({
          hasEmail: false,
          hasUser: false,
          user: null,
          message: "Contact does not have an email address"
        });
      }
      const user = await storage.users.getUserByEmail(contact.email);
      res.json({
        hasEmail: true,
        hasUser: !!user,
        user: user ? {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName
        } : null,
        email: contact.email
      });
    } catch (error) {
      console.error("Failed to lookup user for contact:", error);
      res.status(500).json({ message: "Failed to lookup user for contact" });
    }
  });
  app.post("/api/contacts/:contactId/inapp", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { contactId } = req.params;
      const parsed = sendInappSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.flatten()
        });
      }
      const { userId, title, body, linkUrl, linkLabel, tagIds } = parsed.data;
      const tagErr = await validateTagIds(tagIds);
      if (tagErr) {
        return res.status(400).json({ error: tagErr });
      }
      const currentUser = req.user;
      const result = await sendInapp({
        contactId,
        userId,
        title,
        body,
        linkUrl: linkUrl || void 0,
        linkLabel: linkLabel || void 0,
        initiatedBy: currentUser?.id,
        tagIds
      });
      if (!result.success) {
        const statusCode = result.errorCode === "VALIDATION_ERROR" ? 400 : 500;
        return res.status(statusCode).json({
          message: result.error,
          errorCode: result.errorCode,
          comm: result.comm,
          commInapp: result.commInapp
        });
      }
      res.status(201).json({
        message: "In-app message sent successfully",
        comm: result.comm,
        commInapp: result.commInapp
      });
    } catch (error) {
      console.error("Failed to send in-app message:", error);
      res.status(500).json({ message: "Failed to send in-app message" });
    }
  });
  app.get("/api/phone-numbers/:phoneNumber/sms-optin", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { phoneNumber } = req.params;
      const optin = await smsOptinStorage.getSmsOptinByPhoneNumber(phoneNumber);
      if (!optin) {
        return res.json({
          exists: false,
          optin: false,
          allowlist: false,
          record: null
        });
      }
      res.json({
        exists: true,
        optin: optin.optin,
        allowlist: optin.allowlist,
        record: optin
      });
    } catch (error) {
      console.error("Failed to fetch SMS opt-in status:", error);
      res.status(500).json({ message: "Failed to fetch SMS opt-in status" });
    }
  });
  app.post("/api/comm/statuscallback/:commId", async (req, res) => {
    const { commId } = req.params;
    await handleStatusCallback(req, res, commId);
  });
  app.get("/api/comm/:id/logs", privateCommRead, requireAuth, requireAccess("comm.view", (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const { module, operation, startDate, endDate } = req.query;
      const record = await commStorage2.getCommWithDetails(id);
      if (!record) {
        return res.status(404).json({ message: "Communication record not found" });
      }
      const logs = await storage.logs.getLogsByHostEntityIds({
        hostEntityIds: [id],
        entityIds: [id],
        module: typeof module === "string" ? module : void 0,
        operation: typeof operation === "string" ? operation : void 0,
        startDate: typeof startDate === "string" ? startDate : void 0,
        endDate: typeof endDate === "string" ? endDate : void 0
      });
      res.json(logs);
    } catch (error) {
      console.error("Failed to fetch comm logs:", error);
      res.status(500).json({ message: "Failed to fetch communication logs" });
    }
  });
  const updateEmailOptinSchema = z.object({
    optin: z.boolean().optional(),
    allowlist: z.boolean().optional()
  }).refine((data) => data.optin !== void 0 || data.allowlist !== void 0, {
    message: "At least one of optin or allowlist must be provided"
  });
  app.get("/api/email-optin/:email", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { email } = req.params;
      const optin = await emailOptinStorage.getEmailOptinByEmail(email);
      if (!optin) {
        return res.json({
          exists: false,
          optin: false,
          allowlist: false,
          record: null
        });
      }
      res.json({
        exists: true,
        optin: optin.optin,
        allowlist: optin.allowlist,
        record: optin
      });
    } catch (error) {
      console.error("Failed to fetch email opt-in status:", error);
      res.status(500).json({ message: "Failed to fetch email opt-in status" });
    }
  });
  app.put("/api/email-optin/:email", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { email } = req.params;
      const parsed = updateEmailOptinSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request body", errors: parsed.error.flatten() });
      }
      const { optin, allowlist } = parsed.data;
      const user = req.user;
      const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
      const ip = clientIp.split(",")[0].trim();
      const existingOptin = await emailOptinStorage.getEmailOptinByEmail(email);
      if (existingOptin) {
        const updateData = {};
        if (optin !== void 0) {
          updateData.optin = optin;
          if (optin) {
            updateData.optinUser = user?.id || null;
            updateData.optinDate = /* @__PURE__ */ new Date();
            updateData.optinIp = ip;
          }
        }
        if (allowlist !== void 0) {
          updateData.allowlist = allowlist;
        }
        const updated = await emailOptinStorage.updateEmailOptinByEmail(email, updateData);
        if (!updated) {
          return res.status(404).json({ message: "Failed to update email opt-in" });
        }
        res.json({
          exists: true,
          optin: updated.optin,
          allowlist: updated.allowlist,
          record: updated
        });
      } else {
        const newOptin = await emailOptinStorage.createEmailOptin({
          email: email.trim().toLowerCase(),
          optin: optin ?? false,
          optinUser: optin ? user?.id || null : null,
          optinDate: optin ? /* @__PURE__ */ new Date() : null,
          optinIp: optin ? ip : null,
          allowlist: allowlist ?? false
        });
        res.status(201).json({
          exists: true,
          optin: newOptin.optin,
          allowlist: newOptin.allowlist,
          record: newOptin
        });
      }
    } catch (error) {
      console.error("Failed to update email opt-in:", error);
      res.status(500).json({ message: "Failed to update email opt-in status" });
    }
  });
  const addressVerificationSchema = z.object({
    name: z.string().optional(),
    company: z.string().optional(),
    addressLine1: z.string().min(1, "Address line 1 is required"),
    addressLine2: z.string().optional(),
    city: z.string().min(1, "City is required"),
    state: z.string().min(1, "State is required"),
    zip: z.string().min(1, "ZIP code is required"),
    country: z.string().default("US")
  });
  const updatePostalOptinSchema = z.object({
    optin: z.boolean().optional(),
    allowlist: z.boolean().optional()
  }).refine((data) => data.optin !== void 0 || data.allowlist !== void 0, {
    message: "At least one of optin or allowlist must be provided"
  });
  app.post("/api/postal/verify-address", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { addressId, ...addressBody } = req.body || {};
      const parsed = addressVerificationSchema.safeParse(addressBody);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid address data",
          errors: parsed.error.flatten()
        });
      }
      const address = parsed.data;
      const result = await verifyPostalAddress({ any: true }, address);
      if (typeof addressId === "string" && addressId && result.valid) {
        const verifiedAt = result.verifiedAt ?? /* @__PURE__ */ new Date();
        const status = mapVerificationToDeliverabilityStatus({
          valid: result.valid,
          deliverable: result.deliverable,
          deliverabilityAnalysis: result.deliverabilityAnalysis
        });
        try {
          if (isTerminalDeliverabilityStatus(status)) {
            await storage.contacts.addresses.markUndeliverable(addressId);
            await storage.contacts.addresses.updateDeliverabilityStatus(addressId, status, verifiedAt);
          } else {
            await storage.contacts.addresses.updateDeliverabilityStatus(addressId, status, verifiedAt);
          }
        } catch (sideEffectError) {
          console.error("Failed to apply verify-address side-effect:", sideEffectError);
        }
      }
      if (!result.valid) {
        return res.status(400).json({
          valid: false,
          deliverable: result.deliverable,
          error: result.error
        });
      }
      res.json({
        valid: result.valid,
        deliverable: result.deliverable,
        canonicalAddress: result.canonicalAddress,
        normalizedAddress: result.normalizedAddress,
        deliverabilityAnalysis: result.deliverabilityAnalysis
      });
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      if (error instanceof WcVendorError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("Failed to verify address:", error);
      res.status(500).json({ message: "Failed to verify address" });
    }
  });
  app.get("/api/postal-optin/:canonicalAddress", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { canonicalAddress } = req.params;
      const decodedAddress = decodeURIComponent(canonicalAddress);
      const optin = await postalOptinStorage.getPostalOptinByCanonicalAddress(decodedAddress);
      if (!optin) {
        return res.json({
          exists: false,
          optin: false,
          allowlist: false,
          deliverable: null,
          record: null
        });
      }
      res.json({
        exists: true,
        optin: optin.optin,
        allowlist: optin.allowlist,
        deliverable: optin.deliverable,
        record: optin
      });
    } catch (error) {
      console.error("Failed to fetch postal opt-in status:", error);
      res.status(500).json({ message: "Failed to fetch postal opt-in status" });
    }
  });
  app.put("/api/postal-optin/:canonicalAddress", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { canonicalAddress } = req.params;
      const decodedAddress = decodeURIComponent(canonicalAddress);
      const parsed = updatePostalOptinSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request body", errors: parsed.error.flatten() });
      }
      const { optin, allowlist } = parsed.data;
      const user = req.user;
      const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
      const ip = clientIp.split(",")[0].trim();
      const existingOptin = await postalOptinStorage.getPostalOptinByCanonicalAddress(decodedAddress);
      if (existingOptin) {
        const updateData = {};
        if (optin !== void 0) {
          updateData.optin = optin;
          if (optin) {
            updateData.optinUser = user?.id || null;
            updateData.optinDate = /* @__PURE__ */ new Date();
            updateData.optinIp = ip;
          }
        }
        if (allowlist !== void 0) {
          updateData.allowlist = allowlist;
        }
        const updated = await postalOptinStorage.updatePostalOptinByCanonicalAddress(decodedAddress, updateData);
        if (!updated) {
          return res.status(404).json({ message: "Failed to update postal opt-in" });
        }
        res.json({
          exists: true,
          optin: updated.optin,
          allowlist: updated.allowlist,
          deliverable: updated.deliverable,
          record: updated
        });
      } else {
        return res.status(404).json({
          message: "Postal address not found. Please verify the address first using /api/postal/verify-address"
        });
      }
    } catch (error) {
      console.error("Failed to update postal opt-in:", error);
      res.status(500).json({ message: "Failed to update postal opt-in status" });
    }
  });
  app.post("/api/postal/verify-and-register", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const parsed = addressVerificationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid address data",
          errors: parsed.error.flatten()
        });
      }
      const address = parsed.data;
      const result = await verifyPostalAddress({ any: true }, address);
      if (!result.valid || !result.canonicalAddress) {
        return res.status(400).json({
          valid: false,
          deliverable: result.deliverable,
          error: result.error || "Address could not be verified"
        });
      }
      const existingOptin = await postalOptinStorage.getPostalOptinByCanonicalAddress(result.canonicalAddress);
      if (existingOptin) {
        const record = result.fromNetwork || !existingOptin.validatedAt ? await postalOptinStorage.updatePostalOptinByCanonicalAddress(result.canonicalAddress, {
          deliverable: result.deliverable,
          deliverabilityAnalysis: result.deliverabilityAnalysis,
          validatedAt: result.verifiedAt ?? /* @__PURE__ */ new Date(),
          validationResponse: result
        }) : existingOptin;
        res.json({
          valid: true,
          deliverable: result.deliverable,
          canonicalAddress: result.canonicalAddress,
          normalizedAddress: result.normalizedAddress,
          deliverabilityAnalysis: result.deliverabilityAnalysis,
          optinRecord: record,
          created: false
        });
      } else {
        const normalized = result.normalizedAddress || address;
        const newOptin = await postalOptinStorage.createPostalOptin({
          canonicalAddress: result.canonicalAddress,
          addressLine1: normalized.addressLine1,
          addressLine2: normalized.addressLine2 || null,
          city: normalized.city,
          state: normalized.state,
          zip: normalized.zip,
          country: normalized.country || "US",
          optin: false,
          allowlist: false,
          deliverable: result.deliverable,
          deliverabilityAnalysis: result.deliverabilityAnalysis,
          // A brand new row carries the answer whether or not it was bought
          // just now — but stamped with when the vendor was actually asked.
          validatedAt: result.verifiedAt ?? /* @__PURE__ */ new Date(),
          validationResponse: result
        });
        res.status(201).json({
          valid: true,
          deliverable: result.deliverable,
          canonicalAddress: result.canonicalAddress,
          normalizedAddress: result.normalizedAddress,
          deliverabilityAnalysis: result.deliverabilityAnalysis,
          optinRecord: newOptin,
          created: true
        });
      }
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      if (error instanceof WcVendorError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("Failed to verify and register address:", error);
      res.status(500).json({ message: "Failed to verify and register address" });
    }
  });
  app.get("/api/postal-optins", requireAuth, requirePermission("admin.access"), async (req, res) => {
    try {
      const optins = await postalOptinStorage.getAllPostalOptins();
      res.json(optins);
    } catch (error) {
      console.error("Failed to fetch postal opt-ins:", error);
      res.status(500).json({ message: "Failed to fetch postal opt-ins" });
    }
  });
  app.get("/api/postal/templates", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const templatesResult = await wcRequest({
        vendor: { any: true },
        operation: "communications.postal.template.list",
        args: void 0
      });
      res.json({ templates: templatesResult.value ?? [] });
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      if (error instanceof WcVendorError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("Failed to fetch postal templates:", error);
      res.status(500).json({ message: "Failed to fetch postal templates" });
    }
  });
  app.get("/api/alerts/unread-count", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const session = req.session;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser?.id) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const count = await commInappStorage.getUnreadCountByUser(dbUser.id);
      res.json({ count });
    } catch (error) {
      console.error("Failed to fetch unread alert count:", error);
      res.status(500).json({ message: "Failed to fetch unread alert count" });
    }
  });
  app.get("/api/alerts", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const session = req.session;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser?.id) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const { status, limit } = req.query;
      const statusFilter = typeof status === "string" ? status : void 0;
      let alerts = await commInappStorage.getCommInappsByUser(dbUser.id, statusFilter);
      if (limit && !isNaN(Number(limit))) {
        alerts = alerts.slice(0, Number(limit));
      }
      res.json(alerts);
    } catch (error) {
      console.error("Failed to fetch alerts:", error);
      res.status(500).json({ message: "Failed to fetch alerts" });
    }
  });
  app.get("/api/alerts/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const session = req.session;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser?.id) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const { id } = req.params;
      const alert = await commInappStorage.getCommInapp(id);
      if (!alert) {
        return res.status(404).json({ message: "Alert not found" });
      }
      if (alert.userId !== dbUser.id) {
        return res.status(403).json({ message: "Access denied" });
      }
      res.json(alert);
    } catch (error) {
      console.error("Failed to fetch alert:", error);
      res.status(500).json({ message: "Failed to fetch alert" });
    }
  });
  app.patch("/api/alerts/:id/read", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const session = req.session;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser?.id) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const { id } = req.params;
      const result = await markInappAsRead(id, dbUser.id);
      if (!result.success) {
        if (result.errorCode === "NOT_FOUND") {
          return res.status(404).json({ message: result.error });
        }
        return res.status(500).json({ message: result.error });
      }
      res.json(result.commInapp);
    } catch (error) {
      console.error("Failed to mark alert as read:", error);
      res.status(500).json({ message: "Failed to mark alert as read" });
    }
  });
  app.patch("/api/alerts/mark-all-read", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const session = req.session;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser?.id) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const result = await markAllInappAsRead(dbUser.id);
      if (!result.success) {
        return res.status(500).json({ message: result.error });
      }
      res.json({
        message: "All alerts marked as read",
        count: result.count
      });
    } catch (error) {
      console.error("Failed to mark all alerts as read:", error);
      res.status(500).json({ message: "Failed to mark all alerts as read" });
    }
  });
}
var commStorage2, smsOptinStorage, emailOptinStorage, postalOptinStorage, commInappStorage, tagIdsSchema, updateCommSchema, commTagsStorage, sendSmsSchema, sendEmailSchema, postalAddressSchema, sendPostalSchema, sendInappSchema;
var init_comm2 = __esm({
  "server/modules/comm.ts"() {
    init_storage();
    init_commStatus();
    init_sms();
    init_email();
    init_postal();
    init_inapp();
    init_handler();
    init_address_verification();
    init_address();
    init_websocket();
    init_masquerade();
    init_contact_links();
    init_comm_tags();
    init_maintenance_flag();
    init_shape();
    init_webclient();
    init_wc_vendor_context();
    commStorage2 = createCommStorage();
    smsOptinStorage = createCommSmsOptinStorage();
    emailOptinStorage = createCommEmailOptinStorage();
    postalOptinStorage = createCommPostalOptinStorage();
    commInappStorage = createCommInappStorage();
    tagIdsSchema = z.array(z.string().uuid("Invalid tag id")).optional();
    updateCommSchema = z.object({
      status: z.enum(COMM_STATUSES).optional(),
      tagIds: z.array(z.string().uuid("Invalid tag id")).optional()
    }).refine(
      (val) => val.status !== void 0 || val.tagIds !== void 0,
      { message: "At least one of status or tagIds must be provided" }
    );
    commTagsStorage = createCommTagsStorage();
    sendSmsSchema = z.object({
      phoneNumber: z.string().min(1, "Phone number is required"),
      message: z.string().min(1, "Message is required").max(1600, "Message too long (max 1600 characters)"),
      tagIds: tagIdsSchema,
      sendOffline: z.boolean().optional()
    });
    sendEmailSchema = z.object({
      email: z.string().email("Invalid email address"),
      name: z.string().optional(),
      subject: z.string().trim().min(1, "Subject is required").max(500, "Subject too long"),
      bodyHtml: z.string().trim().min(1, "Message body is required"),
      replyTo: z.string().email().optional(),
      tagIds: tagIdsSchema,
      sendOffline: z.boolean().optional()
    });
    postalAddressSchema = z.object({
      name: z.string().optional(),
      company: z.string().optional(),
      addressLine1: z.string().min(1, "Address line 1 is required"),
      addressLine2: z.string().optional(),
      city: z.string().min(1, "City is required"),
      state: z.string().min(1, "State is required"),
      zip: z.string().min(1, "ZIP code is required"),
      country: z.string().min(1, "Country is required").default("US")
    });
    sendPostalSchema = z.object({
      toAddress: postalAddressSchema,
      fromAddress: postalAddressSchema.optional(),
      description: z.string().optional(),
      file: z.string().optional(),
      templateId: z.string().optional(),
      mergeVariables: z.record(z.string()).optional(),
      mailType: z.enum(["usps_first_class", "usps_standard"]).optional(),
      color: z.boolean().optional(),
      doubleSided: z.boolean().optional(),
      tagIds: tagIdsSchema,
      sendOffline: z.boolean().optional()
    }).refine((data) => data.file || data.templateId, {
      message: "Either file or templateId is required"
    });
    sendInappSchema = z.object({
      userId: z.string().uuid("Invalid user ID"),
      title: z.string().min(1, "Title is required").max(100, "Title must be 100 characters or less"),
      body: z.string().min(1, "Body is required").max(500, "Body must be 500 characters or less"),
      // The medium's own rule, not this screen's: one alerts bell opens
      // every in-app notification and hands the address to the browser, so
      // a link is a same-app path here exactly as it is in a bulk message
      // or a notifier template. An absolute URL used to be accepted here
      // alone, which is how the same link could be valid on one screen and
      // rejected on another.
      linkUrl: z.string().max(2048).refine((value) => value.trim() === "" || isSafeRelativePath(value.trim()), {
        message: 'Link URL must be a relative path starting with "/" (not "//" or an absolute URL)'
      }).optional().or(z.literal("")),
      linkLabel: z.string().max(50, "Link label must be 50 characters or less").optional(),
      tagIds: tagIdsSchema
    });
  }
});

export {
  resolveContactLinks,
  resolveContactLinksForMany,
  init_contact_links,
  notifyAlertCountChange,
  registerCommRoutes,
  init_comm2 as init_comm
};
