import type { IStorage } from "../../../../../server/storage";
import { sendEmail, type SendEmailResult } from "../../../../../server/services/comm/senders/email";
import type { DeliverContactResult } from "./deliver";
import { renderTokens, createTokenEvalContext } from "../../../../../server/plugins/tokens";
import type { TokenRootSeed } from "../../../../../server/plugins/tokens/types";
import {
  deriveEmailPlainText,
  mediumField,
  shapeRenderedValue,
  prepareAuthoredValue,
  tokenCleanerFor,
} from "../../../../../server/delivery/shape";
import { recordBulkUndeliverable } from "./undeliverable";

// By key, never by position: the medium's declaration is shared, and a
// field added or reordered there must not silently rebind these.
const SUBJECT_SPEC = mediumField("email", "subject");
const BODY_HTML_SPEC = mediumField("email", "bodyHtml");

/**
 * Shape one bulk email body for delivery: render its tokens with the
 * cleaning an HTML body declares (values are escaped, so a substituted
 * value can never inject markup), then apply the declared shaping for
 * the field — the same calls the template studio's preview makes, so
 * what an author previews is what the recipient receives.
 */
export async function renderEmailBodyHtmlForDelivery(
  bodyHtml: string,
  ctx: Parameters<typeof renderTokens>[1],
): Promise<string> {
  if (!bodyHtml) return "";
  const rendered = (
    await renderTokens(prepareAuthoredValue(BODY_HTML_SPEC, bodyHtml), ctx, {
      clean: tokenCleanerFor(BODY_HTML_SPEC) ?? undefined,
      strictUnknown: true,
    })
  ).output;
  return shapeRenderedValue(BODY_HTML_SPEC, rendered);
}

/**
 * Subject shaping for delivery.
 *
 * A subject can be built entirely out of tokens, so whether it is blank
 * is only knowable here, per recipient — which is why the authoring
 * form requiring one is not the whole check.
 */
export async function renderEmailSubjectForDelivery(
  subject: string,
  ctx: Parameters<typeof renderTokens>[1],
): Promise<string> {
  const rendered = (
    await renderTokens(subject || "", ctx, {
      clean: tokenCleanerFor(SUBJECT_SPEC) ?? undefined,
      strictUnknown: true,
    })
  ).output;
  return shapeRenderedValue(SUBJECT_SPEC, rendered);
}

export async function resolveEmailAddress(storage: IStorage, contactId: string): Promise<{ address: string; name?: string } | null> {
  const contact = await storage.contacts.getContact(contactId);
  if (!contact?.email) return null;
  return { address: contact.email, name: contact.displayName || undefined };
}

export async function deliverEmail(
  storage: IStorage,
  messageId: string,
  contactId: string,
  seeds: TokenRootSeed[],
  userId?: string,
  tagIds?: string[],
  offline?: boolean,
): Promise<DeliverContactResult> {
  const emailContent = await storage.bulkMessagesEmail.getByBulkId(messageId);
  if (!emailContent) {
    return { success: false, error: "No email content configured for this message", errorCode: "NO_CONTENT" };
  }
  const resolved = await resolveEmailAddress(storage, contactId);
  if (!resolved) {
    return { success: false, error: "Contact has no email address", errorCode: "NO_ADDRESS" };
  }
  const ctx = createTokenEvalContext(storage, contactId, { seeds });
  const renderedSubject = await renderEmailSubjectForDelivery(emailContent.subject || "", ctx);
  if (!renderedSubject) {
    // A blank subject is never substituted with a stand-in: this
    // recipient's copy could not be composed, and that is recorded
    // against them as the failed communication it is.
    return recordBulkUndeliverable("email", messageId, contactId, ["subject"], tagIds);
  }
  const renderedHtml = emailContent.bodyHtml
    ? await renderEmailBodyHtmlForDelivery(emailContent.bodyHtml, ctx)
    : undefined;
  const result: SendEmailResult = await sendEmail({
    contactId,
    toEmail: resolved.address,
    toName: resolved.name,
    subject: renderedSubject,
    // Derived from this recipient's rendered HTML, never authored — the
    // two parts of the email cannot disagree.
    bodyText: renderedHtml ? deriveEmailPlainText(renderedHtml) : undefined,
    bodyHtml: renderedHtml,
    fromEmail: emailContent.fromAddress || undefined,
    fromName: emailContent.fromName || undefined,
    replyTo: emailContent.replyTo || undefined,
    userId,
    tagIds,
    sendOffline: offline,
  });
  return {
    success: result.success,
    commId: result.comm?.id,
    comm: result.comm,
    error: result.error,
    errorCode: result.errorCode,
    resolvedAddress: resolved.address,
  };
}
