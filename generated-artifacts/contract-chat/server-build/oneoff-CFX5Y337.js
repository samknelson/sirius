import {
  OneoffRefusal,
  cancelOneoff,
  oneoffActiveRun,
  preflightOneoff,
  startOneoff
} from "./chunk-NV4267TY.js";
import {
  oneoffPluginRegistry
} from "./chunk-WQPAU56H.js";
import "./chunk-DNYWIE5L.js";
import {
  getEffectiveUser,
  init_masquerade
} from "./chunk-NF2H36KS.js";
import "./chunk-DA4NP7OA.js";
import "./chunk-PQGL4OB5.js";
import {
  enforceKindGating,
  enforcePluginGating,
  init_gating
} from "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import {
  db,
  init_db
} from "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/modules/system/oneoff.ts
init_db();
init_storage();
init_gating();
import { z } from "zod";
init_masquerade();
var actionBody = z.object({
  action: z.string().min(1).max(100),
  input: z.unknown().optional(),
  confirmationToken: z.string().optional()
});
function publicRun(run) {
  const { confirmationHash: _secret, ...safe } = run;
  return safe;
}
function fail(res, error) {
  if (error instanceof OneoffRefusal) {
    res.status(error.statusCode).json({ message: error.message });
  } else {
    res.status(500).json({ message: "Oneoff operation failed" });
  }
}
function registerOneoffRoutes(app, requireAuth) {
  async function resolveKind(req, res) {
    const gate = await enforceKindGating({ requiredPolicy: "admin" }, req);
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return false;
    }
    return true;
  }
  async function resolve(req, res) {
    if (!await resolveKind(req, res)) return null;
    const config = await storage.pluginConfigs.get(req.params.id);
    if (!config || config.pluginKind !== "oneoff") {
      res.status(404).json({ message: "Oneoff configuration not found" });
      return null;
    }
    const plugin = oneoffPluginRegistry.get(config.pluginId);
    if (!plugin) {
      res.status(404).json({ message: "Oneoff plugin not registered" });
      return null;
    }
    const gate = await enforcePluginGating(plugin.metadata, req);
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return null;
    }
    if (!config.enabled) {
      res.status(409).json({ message: "Enable this Oneoff configuration before using it" });
      return null;
    }
    return { config, plugin };
  }
  app.get("/api/oneoff/configs/:id/actions", requireAuth, async (req, res) => {
    try {
      const target = await resolve(req, res);
      if (!target) return;
      res.setHeader("Cache-Control", "private, no-store");
      res.json(target.plugin.actions.map(({ id, label, description, destructive, background }) => ({ id, label, description, destructive: !!destructive, background: !!background })));
    } catch (error) {
      fail(res, error);
    }
  });
  app.get("/api/oneoff/configs/:id/status", requireAuth, async (req, res) => {
    try {
      const target = await resolve(req, res);
      if (!target) return;
      const [status, activeRun] = await Promise.all([
        target.plugin.status({ config: target.config, db }),
        oneoffActiveRun(target.plugin.metadata.id)
      ]);
      res.setHeader("Cache-Control", "private, no-store");
      res.json({
        ...status,
        activeRun: activeRun?.configurationId === target.config.id ? publicRun(activeRun) : null,
        blockedByOtherConfiguration: !!activeRun && activeRun.configurationId !== target.config.id
      });
    } catch (error) {
      fail(res, error);
    }
  });
  app.get("/api/oneoff/configs/:id/runs", requireAuth, async (req, res) => {
    try {
      const target = await resolve(req, res);
      if (!target) return;
      res.setHeader("Cache-Control", "private, no-store");
      const runs = await storage.jobRuns.list({ configurationId: target.config.id, pluginKind: "oneoff" });
      res.json(runs.map(publicRun));
    } catch (error) {
      fail(res, error);
    }
  });
  app.get("/api/oneoff/runs/:runId", requireAuth, async (req, res) => {
    try {
      if (!await resolveKind(req, res)) return;
      const run = await storage.jobRuns.getById(req.params.runId);
      if (!run || run.pluginKind !== "oneoff") {
        res.status(404).json({ message: "Run not found" });
        return;
      }
      const plugin = oneoffPluginRegistry.get(run.pluginId);
      if (!plugin) {
        res.status(404).json({ message: "Plugin not registered" });
        return;
      }
      const gate = await enforcePluginGating(plugin.metadata, req);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
      res.setHeader("Cache-Control", "private, no-store");
      res.json(publicRun(run));
    } catch (error) {
      fail(res, error);
    }
  });
  app.post("/api/oneoff/configs/:id/preflight", requireAuth, async (req, res) => {
    try {
      const target = await resolve(req, res);
      if (!target) return;
      const body = actionBody.safeParse(req.body);
      if (!body.success) {
        res.status(400).json({ message: "Invalid action or input" });
        return;
      }
      const { dbUser } = await getEffectiveUser(req.session, req.user);
      if (!dbUser) {
        res.status(401).json({ message: "User not found" });
        return;
      }
      const result = await preflightOneoff(target.config, target.plugin, body.data.action, body.data.input, dbUser.id);
      res.setHeader("Cache-Control", "private, no-store");
      res.json(result);
    } catch (error) {
      fail(res, error);
    }
  });
  app.post("/api/oneoff/configs/:id/run", requireAuth, async (req, res) => {
    try {
      const target = await resolve(req, res);
      if (!target) return;
      const body = actionBody.safeParse(req.body);
      if (!body.success) {
        res.status(400).json({ message: "Invalid action or input" });
        return;
      }
      const { dbUser } = await getEffectiveUser(req.session, req.user);
      if (!dbUser) {
        res.status(401).json({ message: "User not found" });
        return;
      }
      const run = await startOneoff(target.config, target.plugin, body.data.action, body.data.input, body.data.confirmationToken ?? "", dbUser.id);
      res.status(202).json({ runId: run.id });
    } catch (error) {
      fail(res, error);
    }
  });
  app.post("/api/oneoff/runs/:runId/cancel", requireAuth, async (req, res) => {
    try {
      if (!await resolveKind(req, res)) return;
      const run = await storage.jobRuns.getById(req.params.runId);
      if (!run || run.pluginKind !== "oneoff" || !run.configurationId) {
        res.status(404).json({ message: "Active run not found" });
        return;
      }
      req.params.id = run.configurationId;
      const target = await resolve(req, res);
      if (!target || target.plugin.metadata.id !== run.pluginId) return;
      await cancelOneoff(run);
      res.json({ status: "cancellation-requested" });
    } catch (error) {
      fail(res, error);
    }
  });
}
export {
  registerOneoffRoutes
};
