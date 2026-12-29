import type {
  EventNotifierEventContext, EventNotifierPlugin, NotifierRecipient,
} from "../../../../../server/plugins/event-notifier/types";
import { storage } from "../../../../../server/storage";
import type { MonitorSubscription } from "../../../shared/schema/monitor/schema";
import type { MonitorMedium, MonitorMessages } from "./messages";

/** A subscriber, carrying the media their subscription asks for. */
type Subscriber = NotifierRecipient & Pick<MonitorSubscription, "media">;

/** The enabled subscriptions of an enabled site that pass `wanted`. */
export async function subscribers(
  siteId: string,
  wanted: (subscription: MonitorSubscription) => boolean,
): Promise<NotifierRecipient[]> {
  if (!(await storage.monitorSites.get(siteId))?.enabled) return [];
  return (await storage.monitorSubscriptions.listBySite(siteId))
    .filter((subscription) => subscription.enabled && wanted(subscription))
    .map(({ contactId, media }): Subscriber => ({ contactId, media }));
}

/**
 * Every recipient of one dispatch is told the same thing, so the details are
 * gathered once and shared.
 */
export function composeWith(
  load: (ctx: EventNotifierEventContext) => Promise<MonitorMessages | null>,
): NonNullable<EventNotifierPlugin["getMessage"]> {
  const loaded = new WeakMap<EventNotifierEventContext, Promise<MonitorMessages | null>>();
  return async (medium, _recipient, ctx) => {
    let messages = loaded.get(ctx);
    if (!messages) loaded.set(ctx, (messages = load(ctx)));
    return (await messages)?.[medium as MonitorMedium]() ?? null;
  };
}

/** What the three monitor notifiers have in common. */
export const MONITOR_NOTIFIER = {
  order: 100,
  requiredComponent: "monitor.client",
  // Subscribers asked to hear about the site, whoever made the change.
  notifySelf: true,
  supportedMedia: ["inapp", "email", "sms"],
  // A message goes only where the subscription and the configuration agree.
  async shouldSendToRecipient(medium, recipient) {
    return ((recipient as Subscriber).media as readonly string[]).includes(medium);
  },
} satisfies Partial<EventNotifierPlugin>;
