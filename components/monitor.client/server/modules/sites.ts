import type { Express, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { storage } from "../../../../server/storage";
import { requireAccess, checkAccessInline } from "../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../server/modules/components";
import { getDatabaseError } from "../../../../shared/utils/database-error";
import { insertMonitorSiteSchema, type MonitorSite } from "../../shared/schema/monitor/schema";

/** Webclient vendors that can be attached to a site as monitoring connections. */
const MONITOR_VENDOR_IDS = ["sirius-system-status"];

const fields = { name: true, siriusId: true, enabled: true } as const;
const createSchema = insertMonitorSiteSchema.pick(fields).strict();
const updateSchema = insertMonitorSiteSchema.pick(fields).partial().strict();
const addConnectionSchema = z.object({ configId: z.string().min(1) }).strict();
const toggleSchema = z.object({ enabled: z.boolean() }).strict();

/** `data` belongs to code and is never sent to the pages. */
const view = ({ data: _data, ...site }: MonitorSite) => site;

async function availableConnections() {
  const configs = (await Promise.all(
    MONITOR_VENDOR_IDS.map((id) => storage.pluginConfigs.getByKindAndPlugin("wc-vendors", id)),
  )).flat();
  return configs.map((config) => ({
    id: config.id,
    name: config.name || `Sirius System Status (${(config.data as { url?: string } | null)?.url ?? "no URL"})`,
    enabled: config.enabled,
  }));
}

function fail(res: Response, error: unknown, action: string) {
  const db = getDatabaseError(error);
  if (db?.code === "23505") {
    const message = db.constraint === "monitor_sites_sirius_id_unique"
      ? "Another site already uses that Sirius ID."
      : db.constraint === "monitor_site_wcs_site_config_unique"
        ? "That connection is already on this site."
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
      res.json((await storage.monitorSites.list()).map(view));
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

  app.delete("/api/monitor/sites/:id", ...gate("manage"), async (req, res) => {
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      await storage.monitorSites.delete(req.params.id);
      res.status(204).end();
    } catch (error) { fail(res, error, "delete the monitor site"); }
  });

  /** A site's connections, named. */
  app.get("/api/monitor/sites/:id/connections", ...readGate, async (req, res) => {
    try {
      const [links, configs] = await Promise.all([
        storage.monitorSites.listConnections(req.params.id), availableConnections(),
      ]);
      const names = new Map(configs.map((c) => [c.id, c]));
      res.json(links.map((link) => ({
        ...link,
        name: names.get(link.configId)?.name ?? "Unknown connection",
        connectionEnabled: names.get(link.configId)?.enabled ?? false,
      })));
    } catch (error) { fail(res, error, "load the site's connections"); }
  });

  /** The saved connections that can be added to a site. */
  app.get("/api/monitor/sites/:id/available-connections", ...gate("manage"), async (_req, res) => {
    try {
      res.json(await availableConnections());
    } catch (error) { fail(res, error, "load the saved connections"); }
  });

  app.post("/api/monitor/sites/:id/connections", ...gate("manage"), async (req, res) => {
    const parsed = addConnectionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Choose a connection" });
    try {
      if (!(await storage.monitorSites.get(req.params.id))) {
        return res.status(404).json({ message: "Monitor site not found" });
      }
      if (!(await availableConnections()).some((c) => c.id === parsed.data.configId)) {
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

  app.delete("/api/monitor/sites/:id/connections/:linkId", ...gate("manage"), async (req, res) => {
    try {
      if (!(await ownLink(req.params.id, req.params.linkId))) {
        return res.status(404).json({ message: "Connection not found on this site" });
      }
      await storage.monitorSites.deleteConnection(req.params.linkId);
      res.status(204).end();
    } catch (error) { fail(res, error, "remove the connection"); }
  });
}
