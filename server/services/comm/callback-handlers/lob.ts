import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CommStatusHandler, CommStatusUpdate } from './index';
import { freshTimestamp, verificationConfig, webhookSecret, type CallbackRequest } from "./verification";

const MAILING_CONFIRMED_EVENTS = new Set([
  'letter.mailed',
  'letter.in_transit',
  'letter.in_local_area',
  'letter.processed_for_delivery',
  'letter.delivered',
  'letter.re-routed',
  'letter.certified.mailed',
  'letter.certified.in_transit',
  'letter.certified.in_local_area',
  'letter.certified.processed_for_delivery',
  'letter.certified.delivered',
  'letter.certified.re-routed',
  'letter.certified.pickup_available',
]);

export function isLobMailingConfirmedEvent(providerStatus: string): boolean {
  return MAILING_CONFIRMED_EVENTS.has(providerStatus);
}

function validDate(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export class LobStatusHandler implements CommStatusHandler {
  readonly providerId = 'lob';
  readonly medium = 'postal' as const;

  async validateRequest(req: Request, vendorConfigId?: string): Promise<{ valid: boolean; error?: string }> {
    try {
      const signature = req.headers["lob-signature"];
      const timestamp = req.headers["lob-signature-timestamp"];
      const raw = (req as CallbackRequest).rawCallbackBody;
      if (typeof signature !== "string" || !/^[a-fA-F0-9]{64}$/.test(signature) ||
          !freshTimestamp(timestamp) || !Buffer.isBuffer(raw)) {
        return { valid: false, error: "Missing or invalid Lob signature, timestamp, or raw body" };
      }
      const config = await verificationConfig("lob", vendorConfigId);
      const secret = webhookSecret(config.webhookSecretName);
      // Protocol reference: Lob's "Using webhooks / Webhook signatures".
      const expected = createHmac("sha256", secret).update(timestamp).update(".").update(raw).digest();
      const valid = timingSafeEqual(expected, Buffer.from(signature, "hex"));
      return valid ? { valid: true } : { valid: false, error: "Invalid Lob signature" };
    } catch {
      return { valid: false, error: "Lob callback verification unavailable or invalid" };
    }
  }

  parseStatusUpdate(req: Request): CommStatusUpdate {
    const body = req.body || {};
    
    const { 
      id,
      event_type,
      date_created,
      date_modified,
      body: eventBody,
    } = body;

    const eventData = eventBody || {};
    const { 
      id: letterId,
      tracking_events,
      expected_delivery_date,
      carrier,
      tracking_number,
      mail_type,
      send_date,
    } = eventData;

    const latestTrackingEvent = tracking_events?.[tracking_events.length - 1];

    const statusMap: Record<string, CommStatusUpdate['status']> = {
      'letter.created': 'queued',
      'letter.rendered': 'queued',
      'letter.rendered_pdf': 'queued',
      'letter.rendered_thumbnails': 'queued',
      'letter.deleted': 'failed',
      'letter.mailed': 'sent',
      'letter.in_transit': 'sent',
      'letter.in_local_area': 'sent',
      'letter.processed_for_delivery': 'sent',
      'letter.delivered': 'delivered',
      'letter.re-routed': 'sent',
      'letter.returned_to_sender': 'undelivered',
      'letter.certified.mailed': 'sent',
      'letter.certified.in_transit': 'sent',
      'letter.certified.in_local_area': 'sent',
      'letter.certified.processed_for_delivery': 'sent',
      'letter.certified.delivered': 'delivered',
      'letter.certified.re-routed': 'sent',
      'letter.certified.returned_to_sender': 'undelivered',
      'letter.certified.pickup_available': 'sent',
      'letter.certified.issue': 'failed',
    };

    const eventTypeId = event_type?.id || event_type?.name || (typeof event_type === 'string' ? event_type : undefined);
    const normalizedStatus = statusMap[eventTypeId] || 'unknown';

    const eventTypeName = eventTypeId;
    let errorMessage: string | undefined;
    if (eventTypeName === 'letter.deleted' || 
        eventTypeName === 'letter.returned_to_sender' || 
        eventTypeName === 'letter.certified.returned_to_sender' ||
        eventTypeName === 'letter.certified.issue') {
      errorMessage = `Letter ${eventTypeName?.replace('letter.', '')}`;
    }

    return {
      status: normalizedStatus,
      providerStatus: eventTypeId || 'unknown',
      errorCode: undefined,
      errorMessage,
      timestamp: validDate(date_created) ?? validDate(date_modified) ?? new Date(),
      rawPayload: body,
    };
  }

  getProviderMessageId(req: Request): string | undefined {
    const body = req.body || {};
    return body.body?.id || body.reference_id;
  }
}

const LOB_STATUS_STAGE: Record<string, number> = {
  sending: 0,
  queued: 1,
  sent: 2,
  delivered: 3,
  undelivered: 3,
  failed: 3,
};

/**
 * Lob callbacks can be duplicated or arrive out of order. Earlier lifecycle
 * events may enrich provider details, but must not move the displayed status
 * backward. Terminal outcomes are only replaced by a newer terminal event.
 */
export function resolveLobCallbackStatus(
  currentStatus: string,
  incomingStatus: CommStatusUpdate['status'],
  currentTimestamp?: string,
  incomingTimestamp?: Date,
): string {
  if (incomingStatus === 'unknown') return currentStatus;

  const currentStage = LOB_STATUS_STAGE[currentStatus] ?? -1;
  const incomingStage = LOB_STATUS_STAGE[incomingStatus] ?? -1;
  if (incomingStage < currentStage) return currentStatus;
  if (incomingStage > currentStage) return incomingStatus;
  if (incomingStatus === currentStatus) return currentStatus;

  const previousTime = currentTimestamp ? new Date(currentTimestamp).getTime() : Number.NEGATIVE_INFINITY;
  const nextTime = incomingTimestamp?.getTime() ?? Number.POSITIVE_INFINITY;
  return nextTime >= previousTime ? incomingStatus : currentStatus;
}
