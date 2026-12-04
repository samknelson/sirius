import {
  init_core
} from "./chunk-DNYWIE5L.js";
import "./chunk-PQGL4OB5.js";
import {
  enforceKindGating,
  enforcePluginGating
} from "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import {
  getPluginKind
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
import "./chunk-HVPAGSF3.js";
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

// server/modules/system/plugins-admin.ts
init_core();
function registerPluginsAdminRoutes(app, requireAuth) {
  async function resolveKind(req, res) {
    const { kind } = req.params;
    const registration = getPluginKind(kind);
    if (!registration) {
      res.status(404).json({ message: `Unknown plugin kind: ${kind}` });
      return null;
    }
    const kindGate = await enforceKindGating(
      {
        requiredComponent: registration.requiredComponent,
        requiredPolicy: registration.requiredPolicy
      },
      req
    );
    if (!kindGate.ok) {
      res.status(kindGate.status).json({ message: kindGate.message });
      return null;
    }
    return registration;
  }
  async function resolvePlugin(req, res) {
    const registration = await resolveKind(req, res);
    if (!registration) return null;
    const plugin = registration.registry.get(req.params.id);
    if (!plugin) {
      res.status(404).json({ message: `Plugin '${req.params.id}' not found` });
      return null;
    }
    const meta = registration.registry.getMetadata(plugin);
    const gate = await enforcePluginGating(meta, req);
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return null;
    }
    return { registration, plugin };
  }
  app.post("/api/plugins/:kind/:id/validate-config", requireAuth, async (req, res) => {
    try {
      const resolved = await resolvePlugin(req, res);
      if (!resolved) return;
      const { registration, plugin } = resolved;
      if (!registration.validateConfig) {
        res.status(404).json({ message: `Kind '${req.params.kind}' does not support validate-config` });
        return;
      }
      const result = await registration.validateConfig(plugin, req.body?.config);
      res.json(result);
    } catch (error) {
      console.error("Failed to validate plugin config:", error);
      res.status(500).json({ message: "Failed to validate plugin configuration" });
    }
  });
  app.get("/api/plugins/:kind/:id/settings", requireAuth, async (req, res) => {
    try {
      const resolved = await resolvePlugin(req, res);
      if (!resolved) return;
      const { registration, plugin } = resolved;
      if (!registration.getSettings) {
        res.status(404).json({ message: `Kind '${req.params.kind}' does not expose settings` });
        return;
      }
      const payload = await registration.getSettings(plugin);
      if (!payload) {
        res.status(404).json({ message: "Plugin has no settings schema" });
        return;
      }
      res.json(payload);
    } catch (error) {
      console.error("Failed to fetch plugin settings:", error);
      res.status(500).json({ message: "Failed to fetch plugin settings" });
    }
  });
  app.put("/api/plugins/:kind/:id/settings", requireAuth, async (req, res) => {
    try {
      const resolved = await resolvePlugin(req, res);
      if (!resolved) return;
      const { registration, plugin } = resolved;
      if (!registration.saveSettings) {
        res.status(404).json({ message: `Kind '${req.params.kind}' does not support saving settings` });
        return;
      }
      const result = await registration.saveSettings(plugin, req.body);
      if (result && typeof result === "object" && "valid" in result && result.valid === false) {
        res.status(400).json({ message: "Invalid settings format", errors: result.errors ?? [] });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Failed to save plugin settings:", error);
      res.status(500).json({ message: "Failed to save plugin settings" });
    }
  });
}
export {
  registerPluginsAdminRoutes
};
