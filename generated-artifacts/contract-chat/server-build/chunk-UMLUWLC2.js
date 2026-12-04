import {
  buildStatusCallbackUrl,
  init_url_builder
} from "./chunk-CQURKYEQ.js";
import {
  ALREADY_SENT,
  findSentWithKey,
  init_send_key
} from "./chunk-M5DYBTHO.js";
import {
  getSystemMode,
  init_system_mode
} from "./chunk-YLBNOKLY.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommEmailOptinStorage,
  createCommEmailStorage,
  createCommStorage,
  init_comm
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/senders/email.ts
async function alreadySent(contactId, sendKey) {
  const existing = await findSentWithKey({ medium: "email", contactId, sendKey });
  return {
    success: false,
    alreadySent: true,
    comm: existing,
    error: "An email with this send key has already been sent to this contact",
    errorCode: ALREADY_SENT
  };
}
async function sendEmail(request) {
  const { contactId, toEmail, toName, subject, bodyText, bodyHtml, fromEmail, fromName, replyTo, userId, tagIds, sendOffline, sendKey } = request;
  if (sendOffline) {
    try {
      const claimed = await runInTransaction(async () => {
        const comm2 = await commStorage.createComm({
          medium: "email",
          contactId,
          status: "offline",
          sent: /* @__PURE__ */ new Date(),
          data: { initiatedBy: userId || "system", offline: true },
          sendKey: sendKey ?? null
        });
        if (!comm2) return null;
        const commEmail2 = await commEmailStorage.createCommEmail({
          commId: comm2.id,
          to: toEmail,
          toName: toName || null,
          from: fromEmail || null,
          fromName: fromName || null,
          replyTo: replyTo || null,
          subject,
          bodyText: bodyText || null,
          bodyHtml: bodyHtml || null,
          data: {}
        });
        if (tagIds && tagIds.length > 0) {
          await storage.commTags.setTags(comm2.id, tagIds);
        }
        return { comm: comm2, commEmail: commEmail2 };
      });
      if (!claimed) return await alreadySent(contactId, sendKey);
      const { comm, commEmail } = claimed;
      return { success: true, comm, commEmail };
    } catch (error) {
      logger.error("Email offline record failed", {
        service: "email-sender",
        error: error?.message || String(error)
      });
      return {
        success: false,
        error: error?.message || "Unknown error occurred while recording offline email",
        errorCode: "UNKNOWN_ERROR"
      };
    }
  }
  try {
    const { hasWcVendorOperation } = await import("./wc-vendor-context-2Y4CIWJJ.js");
    if (!await hasWcVendorOperation("communications.email.send")) {
      return {
        success: false,
        error: "Email sending is not supported by the current provider. Configure a provider with email delivery capability (e.g., SendGrid).",
        errorCode: "EMAIL_NOT_SUPPORTED"
      };
    }
    const validation = await wcRequest({
      vendor: { any: true },
      operation: "communications.email.validate",
      args: { email: toEmail }
    });
    const validationResult = validation.value;
    if (!validationResult?.valid || !validationResult.formatted) {
      return {
        success: false,
        error: `Invalid email address: ${validationResult?.error || validation.error || "Unknown validation error"}`,
        errorCode: "VALIDATION_ERROR"
      };
    }
    const normalizedEmail = validationResult.formatted;
    const toRecipient = {
      email: normalizedEmail,
      name: toName
    };
    let fromRecipient;
    if (fromEmail) {
      fromRecipient = { email: fromEmail, name: fromName };
    } else {
      const defaultFrom = await wcRequest({
        vendor: { any: true },
        operation: "communications.email.sender.default",
        args: void 0
      });
      fromRecipient = defaultFrom.value;
    }
    const claimed = await runInTransaction(async () => {
      const comm2 = await commStorage.createComm({
        medium: "email",
        contactId,
        status: "sending",
        sent: /* @__PURE__ */ new Date(),
        data: { initiatedBy: userId || "system" },
        sendKey: sendKey ?? null
      });
      if (!comm2) return null;
      const commEmail2 = await commEmailStorage.createCommEmail({
        commId: comm2.id,
        to: normalizedEmail,
        toName: toName || null,
        from: fromRecipient?.email || null,
        fromName: fromRecipient?.name || null,
        replyTo: replyTo || null,
        subject,
        bodyText: bodyText || null,
        bodyHtml: bodyHtml || null,
        data: {}
      });
      if (tagIds && tagIds.length > 0) {
        await storage.commTags.setTags(comm2.id, tagIds);
      }
      return { comm: comm2, commEmail: commEmail2 };
    });
    if (!claimed) return await alreadySent(contactId, sendKey);
    const { comm, commEmail } = claimed;
    const optinRecord = await emailOptinStorage.getEmailOptinByEmail(normalizedEmail);
    if (!optinRecord || !optinRecord.optin) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "NOT_OPTED_IN",
          errorMessage: "Email address has not opted in to receive emails"
        }
      });
      logger.warn("Email not sent - not opted in", {
        service: "email-sender",
        commId: comm.id,
        to: normalizedEmail
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commEmail,
        error: "Email address has not opted in to receive emails",
        errorCode: "NOT_OPTED_IN"
      };
    }
    const systemMode = await getSystemMode();
    if (systemMode !== "live" && !optinRecord.allowlist) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "NOT_ALLOWLISTED",
          errorMessage: `Email address is not allowlisted. System mode is "${systemMode}" - only allowlisted emails can receive messages in non-live modes.`,
          systemMode
        }
      });
      logger.warn("Email not sent - not allowlisted", {
        service: "email-sender",
        commId: comm.id,
        to: normalizedEmail,
        systemMode
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commEmail,
        error: `Email address is not allowlisted. System mode is "${systemMode}" - only allowlisted emails can receive messages in non-live modes.`,
        errorCode: "NOT_ALLOWLISTED"
      };
    }
    logger.info("Sending email", {
      service: "email-sender",
      commId: comm.id,
      to: normalizedEmail,
      from: fromRecipient?.email,
      subject,
      systemMode
    });
    const statusCallbackUrl = buildStatusCallbackUrl(comm.id);
    try {
      const sendArgs = {
        to: toRecipient,
        from: fromRecipient,
        replyTo: replyTo ? { email: replyTo } : void 0,
        subject,
        text: bodyText,
        html: bodyHtml,
        statusCallbackUrl
      };
      const vendorResult = await wcRequest({
        vendor: { any: true },
        operation: "communications.email.send",
        args: sendArgs
      });
      const sendResult = vendorResult.value ?? {
        success: false,
        error: vendorResult.error || "Email provider did not return a result"
      };
      if (!sendResult.success) {
        await commStorage.updateComm(comm.id, {
          status: "failed",
          data: {
            ...comm.data,
            errorCode: "PROVIDER_ERROR",
            errorMessage: sendResult.error
          }
        });
        logger.error("Email send failed", {
          service: "email-sender",
          commId: comm.id,
          error: sendResult.error
        });
        return {
          success: false,
          comm: { ...comm, status: "failed" },
          commEmail,
          error: sendResult.error,
          errorCode: "PROVIDER_ERROR"
        };
      }
      await commStorage.updateComm(comm.id, {
        status: "sent",
        data: {
          ...comm.data,
          messageId: sendResult.messageId,
          callbackVendorConfigId: sendResult.details?.vendorConfigId
        }
      });
      await commEmailStorage.updateCommEmail(commEmail.id, {
        data: {
          ...commEmail.data,
          messageId: sendResult.messageId
        }
      });
      logger.info("Email sent successfully", {
        service: "email-sender",
        commId: comm.id,
        messageId: sendResult.messageId
      });
      return {
        success: true,
        comm: { ...comm, status: "sent" },
        commEmail,
        messageId: sendResult.messageId
      };
    } catch (error) {
      if (isMaintenanceModeError(error)) throw error;
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "PROVIDER_ERROR",
          errorMessage: error?.message || "Provider error"
        }
      });
      logger.error("Email provider error", {
        service: "email-sender",
        commId: comm.id,
        error: error?.message
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commEmail,
        error: error?.message || "Email provider error",
        errorCode: "PROVIDER_ERROR"
      };
    }
  } catch (error) {
    if (isMaintenanceModeError(error)) throw error;
    logger.error("Email sending failed", {
      service: "email-sender",
      error: error?.message || String(error)
    });
    return {
      success: false,
      error: error?.message || "Unknown error occurred while sending email",
      errorCode: "UNKNOWN_ERROR"
    };
  }
}
var commStorage, commEmailStorage, emailOptinStorage;
var init_email = __esm({
  "server/services/comm/senders/email.ts"() {
    init_system_mode();
    init_comm();
    init_storage();
    init_transaction_context();
    init_logger();
    init_url_builder();
    init_maintenance_flag();
    init_send_key();
    init_webclient();
    commStorage = createCommStorage();
    commEmailStorage = createCommEmailStorage();
    emailOptinStorage = createCommEmailOptinStorage();
  }
});

export {
  sendEmail,
  init_email
};
