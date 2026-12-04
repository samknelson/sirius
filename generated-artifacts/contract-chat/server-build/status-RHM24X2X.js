import {
  collectStatus,
  getPluginDetails,
  rescanAll,
  rescanPlugin,
  systemStatusPluginRegistry
} from "./chunk-KQLD4NIS.js";
import "./chunk-QWNFATDL.js";
import "./chunk-2JVR6DWH.js";
import "./chunk-TQVA6LMP.js";
import "./chunk-CQURKYEQ.js";
import "./chunk-YLBNOKLY.js";
import {
  enforceKindGating,
  init_gating
} from "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import {
  getPluginKind,
  init_kinds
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
import "./chunk-I4TRMMGS.js";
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

// server/modules/system/status.ts
init_kinds();
init_gating();
function registerSystemStatusRoutes(app, requireAuth) {
  const gate = async (req, res) => {
    const registration = getPluginKind("system-status");
    if (!registration) {
      res.status(500).json({ message: "System status plugin kind not registered" });
      return false;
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
      return false;
    }
    return true;
  };
  app.get("/api/system-status", requireAuth, async (req, res) => {
    try {
      if (!await gate(req, res)) return;
      const visible = await systemStatusPluginRegistry.listVisibleTo(req);
      const entries = await collectStatus(visible);
      res.setHeader("Cache-Control", "no-store");
      res.json(entries);
    } catch (error) {
      console.error("Failed to collect system status:", error);
      res.status(500).json({ message: "Failed to collect system status" });
    }
  });
  app.post("/api/system-status/rescan", requireAuth, async (req, res) => {
    try {
      if (!await gate(req, res)) return;
      const visible = await systemStatusPluginRegistry.listVisibleTo(req);
      const entries = await rescanAll(visible);
      res.setHeader("Cache-Control", "no-store");
      res.json(entries);
    } catch (error) {
      console.error("Failed to rescan system status:", error);
      res.status(500).json({ message: "Failed to rescan system status" });
    }
  });
  app.get("/api/system-status/:id", requireAuth, async (req, res) => {
    try {
      if (!await gate(req, res)) return;
      const visible = await systemStatusPluginRegistry.listVisibleTo(req);
      const plugin = visible.find((p) => p.id === req.params.id);
      if (!plugin) {
        res.status(404).json({ message: "Unknown system status plugin" });
        return;
      }
      const [entry] = await collectStatus([plugin]);
      res.setHeader("Cache-Control", "no-store");
      res.json(entry);
    } catch (error) {
      console.error("Failed to collect system status entry:", error);
      res.status(500).json({ message: "Failed to collect system status" });
    }
  });
  app.get("/api/system-status/:id/details", requireAuth, async (req, res) => {
    try {
      if (!await gate(req, res)) return;
      const visible = await systemStatusPluginRegistry.listVisibleTo(req);
      const plugin = visible.find((p) => p.id === req.params.id);
      if (!plugin) {
        res.status(404).json({ message: "Unknown system status plugin" });
        return;
      }
      if (typeof plugin.details !== "function") {
        res.status(404).json({ message: "This plugin does not provide details" });
        return;
      }
      const details = await getPluginDetails(plugin);
      res.setHeader("Cache-Control", "no-store");
      res.json(details);
    } catch (error) {
      console.error(
        "Failed to load system status details:",
        error instanceof Error ? error.message : "unknown error"
      );
      res.status(500).json({ message: "Failed to load details" });
    }
  });
  app.post("/api/system-status/:id/rescan", requireAuth, async (req, res) => {
    try {
      if (!await gate(req, res)) return;
      const visible = await systemStatusPluginRegistry.listVisibleTo(req);
      const plugin = visible.find((p) => p.id === req.params.id);
      if (!plugin) {
        res.status(404).json({ message: "Unknown system status plugin" });
        return;
      }
      const entry = await rescanPlugin(plugin);
      res.setHeader("Cache-Control", "no-store");
      res.json(entry);
    } catch (error) {
      console.error("Failed to rescan system status plugin:", error);
      res.status(500).json({ message: "Failed to rescan system status plugin" });
    }
  });
}
export {
  registerSystemStatusRoutes
};
