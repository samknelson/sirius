import type {
  EventNotifierPlugin, NotifierChannelTemplates, NotifierRecipient, NotifierRecordRoot,
} from "../../../../../server/plugins/event-notifier/types";
import { templatesSchemaBlock } from "../../../../../server/plugins/event-notifier/template-schema";
import { storage } from "../../../../../server/storage";
import { monitorSites, type MonitorSubscription } from "../../../shared/schema/monitor/schema";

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

export const siteRoot = (siteId: (payload: unknown) => string): NotifierRecordRoot => ({
  name: "monitor_site",
  kind: "monitor_site",
  label: "Monitor site",
  description: "The monitored site",
  async build(ctx) {
    const site = await storage.monitorSites.get(siteId(ctx.payload));
    return site ? { kind: "monitor_site", row: { ...site }, table: monitorSites } : null;
  },
});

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

export const configSchema = (exampleTokens: string[]) => ({
  type: "object" as const,
  properties: { templates: templatesSchemaBlock({ exampleTokens }) },
});

/** The same sentence on every medium, with a link to the site. */
export function templates(title: string, sentence: string): NotifierChannelTemplates {
  const url = "{{monitor_site.url}}";
  return {
    email: { subject: title, bodyHtml: `<p>${sentence}<br><br>View the site: <a href="${url}">${url}</a></p>` },
    sms: { body: `${sentence} View: ${url}` },
    inapp: { title, body: sentence, linkUrl: "{{monitor_site.path}}", linkLabel: "View Site" },
  };
}
