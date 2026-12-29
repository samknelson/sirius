import type { Express, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { storage } from "../../../../server/storage";
import { requireAccess, checkAccessInline } from "../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../server/modules/components";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { getDatabaseError } from "../../../../shared/utils/database-error";
import {
  type MonitorIncident, type MonitorSite,
  endsBeforeStart, insertMonitorSiteSchema, monitorIncidentFieldsSchema, monitorSubscriptionFieldsSchema,
} from "../../shared/schema/monitor/schema";
import { serverInstant, serverTimestamp } from "../../shared/server-time";
import { wcVendorRegistry } from "../../../../server/plugins/wc-vendors/registry";
import { MONITOR_POLL } from "../plugins/wc-vendors/poll-operation";
import { pollConnection, PollRefused } from "../services/poll";
import { minutesBetweenPolls } from "../services/poll-interval";

const fields = { name: true, siriusId: true, enabled: true } as const;
const createSchema = insertMonitorSiteSchema.pick(fields).strict();
const updateSchema = insertMonitorSiteSchema.pick(fields).partial().strict();
const addConnectionSchema = z.object({ configId: z.string().min(1) }).strict();
const toggleSchema = z.object({ enabled: z.boolean() }).strict();
const createIncidentSchema = monitorIncidentFieldsSchema.extend({ active: z.boolean().default(true) });
const updateIncidentSchema = monitorIncidentFieldsSchema.partial();
const createSubscriptionSchema = monitorSubscriptionFieldsSchema.omit({ enabled: true })
  .extend({ contactId: z.string({ required_error: "Choose a contact" }).min(1, "Choose a contact") });
const updateSubscriptionSchema = monitorSubscriptionFieldsSchema.partial();
const CONTACT_CHOICES = 20;

/** `data` belongs to code and is never sent to the pages. */
const view = ({ data: _data, ...site }: MonitorSite) => site;

/** Any available webclient vendor that offers "monitor.poll" can monitor a site. */
async function monitorVendors() {
  return (await wcVendorRegistry.listEnabledAsync()).filter((vendor) => MONITOR_POLL in vendor.operations);
}

/** Every saved monitoring connection, assigned to a site or not. */
export async function monitorConnections() {
  const vendors = await monitorVendors();
  const names = new Map(vendors.map((v) => [v.id, v.name]));
  const configs = (await Promise.all(
    vendors.map((v) => storage.pluginConfigs.getByKindAndPlugin("wc-vendors", v.id)),
  )).flat();
  return configs.map((config) => ({
    id: config.id,
    name: config.name || `${names.get(config.pluginId)} (${(config.data as { url?: string } | null)?.url ?? "no URL"})`,
    enabled: config.enabled,
    minutesBetweenPolls: minutesBetweenPolls(config) ?? null,
  }));
}

const POLL_PAGE = 50;
const INCIDENT_PAGE = 50;
/** How many closed incidents the Details page shows. */
const RECENT_CLOSED = 5;
/** Looks up the id and status of the polls incidents refer to; the rest is read one poll at a time. */
async function pollRefs(ids: (string | null)[]) {
  const rows = await storage.monitorPolls.listStatuses(ids.filter((id): id is string => id !== null));
  const refs = new Map(rows.map((row) => [row.id, row]));
  return (id: string | null) => (id === null ? null : refs.get(id) ?? null);
}

/** Incidents as the pages receive them: connection named, start and end polls identified. */
async function showIncidents(incidents: MonitorIncident[], configs: { id: string; name: string }[]) {
  const names = new Map(configs.map((c) => [c.id, c.name]));
  const poll = await pollRefs(incidents.flatMap((i) => [i.startPollId, i.endPollId]));
  return incidents.map(({ data: _data, ...incident }) => ({
    ...incident,
    connection: incident.configId ? names.get(incident.configId) ?? "Unknown connection" : null,
    startPoll: poll(incident.startPollId),
    endPoll: poll(incident.endPollId),
  }));
}

type IncidentValues = Pick<MonitorIncident, "startDate"> &
  Partial<Pick<MonitorIncident, "configId" | "startPollId" | "endPollId" | "endDate">>;

/**
 * Why an incident may not be saved, if it may not. A reference already stored
 * on it is kept even if it would no longer be offered.
 */
async function incidentRefusal(siteId: string, next: IncidentValues, stored?: MonitorIncident) {
  if (endsBeforeStart(next.startDate, next.endDate ?? null)) return "End date may not be earlier than start date";
  const configIds = new Set((await storage.monitorSites.listConnections(siteId)).map((link) => link.configId));
  if (next.configId && next.configId !== stored?.configId && !configIds.has(next.configId)) {
    return "That connection does not belong to this site";
  }
  for (const key of ["startPollId", "endPollId"] as const) {
    const pollId = next[key];
    if (!pollId || pollId === stored?.[key]) continue;
    const poll = await storage.monitorPolls.get(pollId);
    if (!poll || !configIds.has(poll.configId)) return "That poll does not belong to this site";
  }
}

function fail(res: Response, error: unknown, action: string) {
  const db = getDatabaseError(error);
  if (db?.code === "23503" && db.constraint?.startsWith("monitor_incidents_")) {
    return res.status(409).json({ message: "Something this incident refers to was just deleted. Please try again." });
  }
  if (db?.code === "23503" && db.constraint?.startsWith("monitor_subscriptions_")) {
    return res.status(409).json({ message: "The site or contact was just deleted. Please try again." });
  }
  if (db?.code === "23505") {
    const message = db.constraint === "monitor_sites_sirius_id_unique"
      ? "Another site already uses that Sirius ID."
      : db.constraint === "monitor_site_wcs_config_unique"
        ? "That connection is already in use. A connection can belong to only one site."
        : db.constraint === "monitor_subscriptions_site_contact_unique"
          ? "That contact already has a subscription for this site."
          : undefined;
    if (message) return res.status(409).json({ message });
  }
  console.error(`Error: failed to ${action}:`, error);
  return res.status(500).json({ message: `Failed to ${action}` });
}

export function registerMonitorSiteRoutes(app: Express, requireAuth: any) {
  const gate = (policy: string) => [
    requireComponent("monitor.client"),
    requireAuth,
    requireAccess(`monitor.site.${policy}`, (req: any) => req.params.id),
  ] as const;

  /** Editing a site needs to read it, so "manage" can read a record as well as "view". */
  const readGate = [
    requireComponent("monitor.client"),
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        for (const policy of ["monitor.site.view", "monitor.site.manage"]) {
          if ((await checkAccessInline(req, policy, req.params.id)).granted) return next();
        }
        res.status(403).json({ message: "Access denied" });
      } catch (error) { fail(res, error, "check access"); }
    },
  ] as const;

  app.get("/api/monitor/sites", ...gate("list"), async (_req, res) => {
    try {
      const [sites, open] = await Promise.all([
        storage.monitorSites.list(), storage.monitorIncidents.listOpen(),
      ]);
      const poll = await pollRefs(open.map((incident) => incident.startPollId));
      const bySite = new Map<string, { status: MonitorIncident["status"]; startedAt: string; startPoll: ReturnType<typeof poll> }[]>();
      for (const { siteId, status, startDate, startPollId } of open) {
        const incidents = bySite.get(siteId) ?? [];
        incidents.push({ status, startedAt: serverInstant(startDate), startPoll: poll(startPollId) });
        bySite.set(siteId, incidents);
      }
      res.json(sites.map((site) => ({ ...view(site), openIncidents: bySite.get(site.id) ?? [] })));
    } catch (error) { fail(res, error, "list monitor sites"); }
  });

  app.post("/api/monitor/sites", ...gate("manage"), async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
    try {
      res.status(201).json(view(await storage.monitorSites.create(parsed.data)));
    } catch (error) { fail(res, error, "create the monitor site"); }
  });

  app.get("/api/monitor/sites/:id", ...readGate, async (req, res) => {
    try {
      const site = await storage.monitorSites.get(req.params.id);
      if (!site) return res.status(404).json({ message: "Monitor site not found" });
      res.json(view(site));
    } catch (error) { fail(res, error, "load the monitor site"); }
  });

  app.patch("/api/monitor/sites/:id", ...gate("manage"), async (req, res) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ message: parsed.error?.issues[0].message ?? "Nothing to change" });
    }
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      const site = await storage.monitorSites.update(req.params.id, parsed.data);
      res.json(view(site!));
    } catch (error) { fail(res, error, "update the monitor site"); }
  });

  /** Also deletes the site's saved connections, which only an admin may destroy. */
  app.delete("/api/monitor/sites/:id", ...gate("manage"), async (req, res) => {
    try {
      const isAdmin = (await checkAccessInline(req, "admin")).granted;
      const status = await runInTransaction(async () => {
        if (!(await storage.monitorSites.lock(req.params.id))) return 404;
        const links = await storage.monitorSites.listConnections(req.params.id);
        if (links.length && !isAdmin) return 403;
        // Deleting a saved connection removes its link with it.
        for (const link of links) await storage.pluginConfigs.delete(link.configId);
        // Removed one by one, not by cascade, so their record history goes too.
        for (const { id } of await storage.monitorSubscriptions.listBySite(req.params.id)) {
          await storage.monitorSubscriptions.delete(id);
        }
        for (const { id } of await storage.monitorIncidents.listBySite(req.params.id, 2147483647, 0)) {
          await storage.monitorIncidents.delete(id);
        }
        await storage.monitorSites.delete(req.params.id);
        return 204;
      });
      if (status === 404) return res.status(404).json({ message: "Monitor site not found" });
      if (status === 403) return res.status(403).json({ message: "Access denied" });
      res.status(204).end();
    } catch (error) { fail(res, error, "delete the monitor site"); }
  });

  /** A site's connections, named. */
  app.get("/api/monitor/sites/:id/connections", ...readGate, async (req, res) => {
    try {
      const [links, configs] = await Promise.all([
        storage.monitorSites.listConnections(req.params.id), monitorConnections(),
      ]);
      const names = new Map(configs.map((c) => [c.id, c]));
      res.json(links.map((link) => ({
        ...link,
        name: names.get(link.configId)?.name ?? "Unknown connection",
        connectionEnabled: names.get(link.configId)?.enabled ?? false,
        minutesBetweenPolls: names.get(link.configId)?.minutesBetweenPolls ?? null,
      })));
    } catch (error) { fail(res, error, "load the site's connections"); }
  });

  /** The kinds of connection that can be created for a site. */
  app.get("/api/monitor/sites/:id/connection-types", ...gate("manage"), async (_req, res) => {
    try {
      res.json((await monitorVendors()).map((v) => v.id));
    } catch (error) { fail(res, error, "load the connection types"); }
  });

  /** The saved connections that no site is using. */
  app.get("/api/monitor/sites/:id/available-connections", ...gate("manage"), async (_req, res) => {
    try {
      const [links, configs] = await Promise.all([
        storage.monitorSites.listAllConnections(), monitorConnections(),
      ]);
      const used = new Set(links.map((link) => link.configId));
      res.json(configs.filter((c) => !used.has(c.id)));
    } catch (error) { fail(res, error, "load the saved connections"); }
  });

  app.post("/api/monitor/sites/:id/connections", ...gate("manage"), async (req, res) => {
    const parsed = addConnectionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Choose a connection" });
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      if (!(await monitorConnections()).some((c) => c.id === parsed.data.configId)) {
        return res.status(400).json({ message: "That is not a monitoring connection" });
      }
      res.status(201).json(await storage.monitorSites.createConnection({
        siteId: req.params.id, configId: parsed.data.configId,
      }));
    } catch (error) { fail(res, error, "add the connection"); }
  });

  /** The link must belong to the site named in the URL. */
  const ownLink = async (siteId: string, linkId: string) =>
    (await storage.monitorSites.getConnection(linkId))?.siteId === siteId;

  /** Running a poll stays admin-only, like running any webclient operation by hand. */
  app.post("/api/monitor/sites/:id/connections/:linkId/poll",
    requireComponent("monitor.client"), requireAuth, requireAccess("admin"), async (req, res) => {
      try {
        const link = await storage.monitorSites.getConnection(req.params.linkId);
        if (link?.siteId !== req.params.id) {
          return res.status(404).json({ message: "Connection not found on this site" });
        }
        res.status(201).json(await pollConnection(link.configId));
      } catch (error) {
        if (error instanceof PollRefused) return res.status(error.status).json({ message: error.message });
        fail(res, error, "poll the connection");
      }
    });

  app.get("/api/monitor/sites/:id/polls", ...gate("view"), async (req, res) => {
    const page = z.coerce.number().int().min(1).max(100000).catch(1).parse(req.query.page);
    try {
      const [rows, configs] = await Promise.all([
        storage.monitorPolls.listBySite(req.params.id, POLL_PAGE + 1, (page - 1) * POLL_PAGE),
        monitorConnections(),
      ]);
      const names = new Map(configs.map((c) => [c.id, c.name]));
      res.json({
        hasMore: rows.length > POLL_PAGE,
        polls: rows.slice(0, POLL_PAGE).map(({ data: _data, ...poll }) => ({
          ...poll,
          connection: names.get(poll.configId) ?? "Unknown connection",
        })),
      });
    } catch (error) { fail(res, error, "load the polls"); }
  });

  /** Each connection's newest poll. */
  app.get("/api/monitor/sites/:id/polls/latest", ...gate("view"), async (req, res) => {
    try {
      const rows = await storage.monitorPolls.latestBySite(req.params.id);
      res.json(rows.map(({ data: _data, ...poll }) => poll));
    } catch (error) { fail(res, error, "load the latest polls"); }
  });

  /**
   * One poll in full: of one of the site's connections, or one its incidents
   * refer to. The reply data can hold headers and cookies, so only admins receive it.
   */
  app.get("/api/monitor/sites/:id/polls/:pollId", ...gate("view"), async (req, res) => {
    try {
      const { id: siteId, pollId } = req.params;
      const [found, links] = await Promise.all([
        storage.monitorPolls.get(pollId), storage.monitorSites.listConnections(siteId),
      ]);
      const allowed = found && (links.some((link) => link.configId === found.configId)
        || await storage.monitorIncidents.referencesPoll(siteId, pollId));
      if (!allowed) return res.status(404).json({ message: "Poll not found on this site" });
      const [isAdmin, configs] = await Promise.all([
        checkAccessInline(req, "admin").then((r) => r.granted), monitorConnections(),
      ]);
      const { data, ...poll } = found;
      res.json({
        ...poll,
        connection: configs.find((c) => c.id === poll.configId)?.name ?? "Unknown connection",
        ...(isAdmin ? { data } : {}),
      });
    } catch (error) { fail(res, error, "load the poll"); }
  });

  app.patch("/api/monitor/sites/:id/connections/:linkId", ...gate("manage"), async (req, res) => {
    const parsed = toggleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid request" });
    try {
      if (!(await ownLink(req.params.id, req.params.linkId))) {
        return res.status(404).json({ message: "Connection not found on this site" });
      }
      res.json(await storage.monitorSites.updateConnection(req.params.linkId, parsed.data));
    } catch (error) { fail(res, error, "change the connection"); }
  });

  app.get("/api/monitor/sites/:id/incidents", ...gate("view"), async (req, res) => {
    const page = z.coerce.number().int().min(1).max(100000).catch(1).parse(req.query.page);
    try {
      const [rows, configs] = await Promise.all([
        storage.monitorIncidents.listBySite(req.params.id, INCIDENT_PAGE + 1, (page - 1) * INCIDENT_PAGE),
        monitorConnections(),
      ]);
      res.json({
        hasMore: rows.length > INCIDENT_PAGE,
        incidents: await showIncidents(rows.slice(0, INCIDENT_PAGE), configs),
      });
    } catch (error) { fail(res, error, "load the incidents"); }
  });

  /** For the Details page: every open incident and the newest closed ones. */
  app.get("/api/monitor/sites/:id/incidents/summary", ...gate("view"), async (req, res) => {
    try {
      const [open, closed, configs] = await Promise.all([
        storage.monitorIncidents.listBySiteAndActive(req.params.id, true),
        storage.monitorIncidents.listBySiteAndActive(req.params.id, false, RECENT_CLOSED),
        monitorConnections(),
      ]);
      // Shown together so their polls are looked up once.
      const shown = await showIncidents([...open, ...closed], configs);
      res.json({ open: shown.slice(0, open.length), closed: shown.slice(open.length) });
    } catch (error) { fail(res, error, "load the incidents"); }
  });

  /** What the incident form offers, and the server's current time for a new one. */
  app.get("/api/monitor/sites/:id/incident-choices", ...gate("manage"), async (req, res) => {
    try {
      const [links, configs] = await Promise.all([
        storage.monitorSites.listConnections(req.params.id),
        monitorConnections(),
      ]);
      const names = new Map(configs.map((c) => [c.id, c.name]));
      res.json({
        now: serverTimestamp(),
        connections: links.map(({ configId }) => ({ configId, name: names.get(configId) ?? "Unknown connection" })),
      });
    } catch (error) { fail(res, error, "load the incident choices"); }
  });

  app.post("/api/monitor/sites/:id/incidents", ...gate("manage"), async (req, res) => {
    const parsed = createIncidentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      const refusal = await incidentRefusal(req.params.id, parsed.data);
      if (refusal) return res.status(400).json({ message: refusal });
      const { data: _data, ...incident } =
        await storage.monitorIncidents.create({ ...parsed.data, siteId: req.params.id });
      res.status(201).json(incident);
    } catch (error) { fail(res, error, "create the incident"); }
  });

  app.patch("/api/monitor/sites/:id/incidents/:incidentId", ...gate("manage"), async (req, res) => {
    const parsed = updateIncidentSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ message: parsed.error?.issues[0].message ?? "Nothing to change" });
    }
    try {
      const { status, body } = await runInTransaction(async () => {
        const stored = await storage.monitorIncidents.lock(req.params.incidentId);
        if (stored?.siteId !== req.params.id) return { status: 404, body: { message: "Incident not found on this site" } };
        const refusal = await incidentRefusal(req.params.id, { ...stored, ...parsed.data }, stored);
        if (refusal) return { status: 400, body: { message: refusal } };
        const { data: _data, ...incident } = (await storage.monitorIncidents.update(stored.id, parsed.data))!;
        return { status: 200, body: incident };
      });
      res.status(status).json(body);
    } catch (error) { fail(res, error, "update the incident"); }
  });

  app.delete("/api/monitor/sites/:id/incidents/:incidentId", ...gate("manage"), async (req, res) => {
    try {
      if ((await storage.monitorIncidents.get(req.params.incidentId))?.siteId !== req.params.id) {
        return res.status(404).json({ message: "Incident not found on this site" });
      }
      await storage.monitorIncidents.delete(req.params.incidentId);
      res.status(204).end();
    } catch (error) { fail(res, error, "delete the incident"); }
  });

  app.get("/api/monitor/sites/:id/subscriptions", ...gate("manage"), async (req, res) => {
    try {
      res.json(await storage.monitorSubscriptions.listBySite(req.params.id));
    } catch (error) { fail(res, error, "load the subscriptions"); }
  });

  /** Contacts to subscribe: a few matches, with only what identifies each. */
  app.get("/api/monitor/sites/:id/contact-choices", ...gate("manage"), async (req, res) => {
    const q = z.string().trim().min(2).max(100).safeParse(req.query.q);
    if (!q.success) return res.status(400).json({ message: "Enter at least 2 characters" });
    try {
      const found = await storage.contacts.searchWithPrimaryContactInfo(q.data, CONTACT_CHOICES);
      res.json(found.map((c) => ({ id: c.id, name: c.displayName, email: c.email })));
    } catch (error) { fail(res, error, "search the contacts"); }
  });

  app.post("/api/monitor/sites/:id/subscriptions", ...gate("manage"), async (req, res) => {
    const parsed = createSubscriptionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      if (!(await storage.contacts.getContact(parsed.data.contactId))) {
        return res.status(400).json({ message: "Contact not found" });
      }
      res.status(201).json(await storage.monitorSubscriptions.create({ ...parsed.data, siteId: req.params.id }));
    } catch (error) { fail(res, error, "add the subscription"); }
  });

  /** The subscription must belong to the site named in the URL. */
  const ownSubscription = async (siteId: string, id: string) =>
    (await storage.monitorSubscriptions.get(id))?.siteId === siteId;
  const noSubscription = { message: "Subscription not found on this site" };

  app.patch("/api/monitor/sites/:id/subscriptions/:subscriptionId", ...gate("manage"), async (req, res) => {
    const parsed = updateSubscriptionSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ message: parsed.error?.issues[0].message ?? "Nothing to change" });
    }
    try {
      if (!(await ownSubscription(req.params.id, req.params.subscriptionId))) return res.status(404).json(noSubscription);
      const subscription = await storage.monitorSubscriptions.update(req.params.subscriptionId, parsed.data);
      if (!subscription) return res.status(404).json(noSubscription);
      res.json(subscription);
    } catch (error) { fail(res, error, "update the subscription"); }
  });

  app.delete("/api/monitor/sites/:id/subscriptions/:subscriptionId", ...gate("manage"), async (req, res) => {
    try {
      if (!(await ownSubscription(req.params.id, req.params.subscriptionId))) return res.status(404).json(noSubscription);
      await storage.monitorSubscriptions.delete(req.params.subscriptionId);
      res.status(204).end();
    } catch (error) { fail(res, error, "delete the subscription"); }
  });
}
