import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  defaultHydrate,
  getPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  enforceKindGating,
  enforcePluginGating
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
import {
  SingletonViolationError,
  getPluginKind,
  init_plugin_configs
} from "./chunk-BZPZVCX3.js";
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
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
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

// server/modules/system/plugins-config.ts
init_core();
init_storage();
init_plugin_configs();
init_transaction_context();
function formatZodIssues(error) {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path} \u2014 ${issue.message}` : issue.message;
  });
}
function summarizeErrors(prefix, details) {
  if (details.length === 0) return prefix;
  if (details.length === 1) return `${prefix}: ${details[0]}`;
  return `${prefix}: ${details[0]} (+${details.length - 1} more)`;
}
var LEGACY_OWNED_KINDS = /* @__PURE__ */ new Set([]);
function registerPluginsConfigRoutes(app, requireAuth) {
  async function resolve(req, res) {
    const { kind } = req.params;
    if (LEGACY_OWNED_KINDS.has(kind)) {
      res.status(404).json({ message: `Kind '${kind}' is not served by the unified config endpoints` });
      return null;
    }
    const registration = getPluginKind(kind);
    if (!registration) {
      res.status(404).json({ message: `Unknown plugin kind: ${kind}` });
      return null;
    }
    const gate = await enforceKindGating(
      {
        requiredComponent: registration.requiredComponent,
        requiredPolicy: registration.requiredPolicy
      },
      req
    );
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return null;
    }
    const adapter = getPluginConfigAdapter(kind);
    if (!adapter) {
      res.status(404).json({ message: `Kind '${kind}' has no config adapter` });
      return null;
    }
    return { kind, adapter, registration };
  }
  const hydrate = (adapter, envelope) => adapter?.hydrate ? adapter.hydrate(envelope) : defaultHydrate(envelope);
  async function pluginGate(registration, pluginId, req) {
    if (!pluginId) return { ok: true };
    const plugin = registration.registry.get(pluginId);
    if (!plugin) return { ok: true };
    return enforcePluginGating(registration.registry.getMetadata(plugin), req);
  }
  async function rejectIfDuplicate(kind, adapter, config, selfId, res) {
    if (!adapter.uniqueKey) return false;
    const key = adapter.uniqueKey(config);
    if (!key) return false;
    const matches = await storage.pluginConfigs.search(kind, key);
    const conflict = matches.find((m) => m.config.id !== selfId);
    if (conflict) {
      res.status(409).json({
        message: "A configuration with this key already exists"
      });
      return true;
    }
    return false;
  }
  async function ensureValidPlugin(registration, pluginId, data, res) {
    const plugin = registration.registry.get(pluginId);
    if (!plugin) {
      res.status(400).json({ message: `Plugin '${pluginId}' not found in '${registration.kind}' registry` });
      return false;
    }
    const configFields = plugin.configFields;
    if (Array.isArray(configFields)) {
      const dataObj = data ?? {};
      for (const field of configFields) {
        if (!field.required) continue;
        const value = dataObj[field.name];
        const empty = value === void 0 || value === null || typeof value === "string" && value.trim() === "";
        if (empty) {
          res.status(400).json({ message: `${field.label} is required` });
          return false;
        }
      }
    }
    if (registration.validateConfig) {
      const result = await registration.validateConfig(plugin, data ?? {});
      if (!result.valid) {
        const details = result.errors ?? [];
        res.status(400).json({
          message: summarizeErrors("Invalid plugin configuration", details),
          errors: details
        });
        return false;
      }
    }
    return true;
  }
  app.get("/api/plugins/:kind/configs", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, adapter, registration } = resolved;
      const configs = await storage.pluginConfigs.getByKind(kind);
      const out = await Promise.all(
        configs.map(async (config) => {
          if (!(await pluginGate(registration, config.pluginId, req)).ok) return null;
          const envelope = await storage.pluginConfigs.getWithSubsidiary(config.id);
          return envelope ? hydrate(adapter, envelope) : null;
        })
      );
      res.json(out.filter(Boolean));
    } catch (error) {
      console.error("Failed to list plugin configs:", error);
      res.status(500).json({ message: "Failed to list plugin configs" });
    }
  });
  app.post("/api/plugins/:kind/configs/search", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, adapter, registration } = resolved;
      const parsed = adapter.searchParamsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ message: "Invalid search parameters", errors: parsed.error.errors });
        return;
      }
      const results = await storage.pluginConfigs.search(kind, parsed.data);
      const out = [];
      for (const envelope of results) {
        if (!(await pluginGate(registration, envelope.config.pluginId, req)).ok) continue;
        out.push(hydrate(adapter, envelope));
      }
      res.json(out);
    } catch (error) {
      console.error("Failed to search plugin configs:", error);
      res.status(500).json({ message: "Failed to search plugin configs" });
    }
  });
  app.get("/api/plugins/:kind/configs/meta", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { adapter, registration } = resolved;
      const pluginFields = {};
      const pluginEnvelopeFields = {};
      for (const plugin of registration.registry.list()) {
        const meta = registration.registry.getMetadata(plugin);
        if (!(await enforcePluginGating(meta, req)).ok) continue;
        const fields = plugin.configFields;
        if (Array.isArray(fields) && fields.length > 0) {
          pluginFields[meta.id] = fields;
        }
        const perPlugin = adapter.envelopeFieldsForPlugin?.(plugin);
        if (Array.isArray(perPlugin)) {
          pluginEnvelopeFields[meta.id] = perPlugin;
        }
      }
      res.json({
        envelopeFields: adapter.envelopeFields ?? [],
        pluginFields,
        pluginEnvelopeFields
      });
    } catch (error) {
      console.error("Failed to fetch plugin config meta:", error);
      res.status(500).json({ message: "Failed to fetch plugin config meta" });
    }
  });
  app.post("/api/plugins/:kind/configs", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, adapter, registration } = resolved;
      const parsed = adapter.configSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const details = formatZodIssues(parsed.error);
        res.status(400).json({
          message: summarizeErrors("Invalid configuration", details),
          errors: details
        });
        return;
      }
      const createGate = await pluginGate(registration, parsed.data.pluginId, req);
      if (!createGate.ok) {
        res.status(createGate.status).json({ message: createGate.message });
        return;
      }
      const { base, subsidiary } = adapter.toRows(parsed.data);
      base.siriusId = parsed.data.siriusId ?? null;
      if (!await ensureValidPlugin(registration, parsed.data.pluginId, base.data, res)) return;
      if (await rejectIfDuplicate(kind, adapter, parsed.data, null, res)) return;
      const created = await runInTransaction(async () => {
        const row = await storage.pluginConfigs.create(base);
        if (subsidiary) {
          await storage.pluginConfigs.upsertSubsidiary(kind, { id: row.id, ...subsidiary });
        }
        return row;
      });
      const envelope = await storage.pluginConfigs.getWithSubsidiary(created.id);
      res.status(201).json(envelope ? hydrate(adapter, envelope) : { id: created.id });
    } catch (error) {
      if (error instanceof SingletonViolationError) {
        res.status(409).json({ message: error.message });
        return;
      }
      console.error("Failed to create plugin config:", error);
      res.status(500).json({ message: "Failed to create plugin config" });
    }
  });
  app.get("/api/plugins/:kind/configs/:id", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, adapter, registration } = resolved;
      const envelope = await storage.pluginConfigs.getWithSubsidiary(req.params.id);
      if (!envelope || envelope.config.pluginKind !== kind) {
        res.status(404).json({ message: "Plugin config not found" });
        return;
      }
      const gate = await pluginGate(registration, envelope.config.pluginId, req);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
      res.json(hydrate(adapter, envelope));
    } catch (error) {
      console.error("Failed to fetch plugin config:", error);
      res.status(500).json({ message: "Failed to fetch plugin config" });
    }
  });
  app.patch("/api/plugins/:kind/configs/:id", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, adapter, registration } = resolved;
      const existingEnvelope = await storage.pluginConfigs.getWithSubsidiary(req.params.id);
      if (!existingEnvelope || existingEnvelope.config.pluginKind !== kind) {
        res.status(404).json({ message: "Plugin config not found" });
        return;
      }
      const existingGate = await pluginGate(registration, existingEnvelope.config.pluginId, req);
      if (!existingGate.ok) {
        res.status(existingGate.status).json({ message: existingGate.message });
        return;
      }
      const merged = { ...hydrate(adapter, existingEnvelope), ...req.body ?? {} };
      const parsed = adapter.configSchema.safeParse(merged);
      if (!parsed.success) {
        const details = formatZodIssues(parsed.error);
        res.status(400).json({
          message: summarizeErrors("Invalid configuration", details),
          errors: details
        });
        return;
      }
      const targetGate = await pluginGate(registration, parsed.data.pluginId, req);
      if (!targetGate.ok) {
        res.status(targetGate.status).json({ message: targetGate.message });
        return;
      }
      const { base, subsidiary } = adapter.toRows(parsed.data);
      base.siriusId = parsed.data.siriusId ?? null;
      if (!await ensureValidPlugin(registration, parsed.data.pluginId, base.data, res)) return;
      if (await rejectIfDuplicate(kind, adapter, parsed.data, req.params.id, res)) return;
      await runInTransaction(async () => {
        await storage.pluginConfigs.update(req.params.id, base);
        if (subsidiary) {
          await storage.pluginConfigs.upsertSubsidiary(kind, { id: req.params.id, ...subsidiary });
        }
      });
      const envelope = await storage.pluginConfigs.getWithSubsidiary(req.params.id);
      res.json(envelope ? hydrate(adapter, envelope) : { id: req.params.id });
    } catch (error) {
      console.error("Failed to update plugin config:", error);
      res.status(500).json({ message: "Failed to update plugin config" });
    }
  });
  app.delete("/api/plugins/:kind/configs/:id", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { kind, registration } = resolved;
      const existing = await storage.pluginConfigs.get(req.params.id);
      if (!existing || existing.pluginKind !== kind) {
        res.status(404).json({ message: "Plugin config not found" });
        return;
      }
      const gate = await pluginGate(registration, existing.pluginId, req);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
      const ok = await storage.pluginConfigs.delete(req.params.id);
      res.json({ success: ok });
    } catch (error) {
      if (error instanceof SingletonViolationError) {
        res.status(409).json({ message: error.message });
        return;
      }
      console.error("Failed to delete plugin config:", error);
      res.status(500).json({ message: "Failed to delete plugin config" });
    }
  });
}
export {
  registerPluginsConfigRoutes
};
