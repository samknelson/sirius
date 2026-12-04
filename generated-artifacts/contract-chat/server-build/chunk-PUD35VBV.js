import {
  T631_ACTIONS,
  T631_PLUGIN_ID,
  init_sitespecific_t631
} from "./chunk-NT46623M.js";
import {
  init_components,
  requireComponent
} from "./chunk-MDAB2VDS.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  WcVendorError,
  init_errors
} from "./chunk-5NW7UXUA.js";
import {
  init_maintenance_flag,
  sendIfMaintenanceRefusal
} from "./chunk-467LYBH2.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/modules/sitespecific/t631/client/fetch.ts
import { z } from "zod";
async function t631Fetch(action) {
  const result = await wcRequest({
    vendor: { pluginId: T631_PLUGIN_ID },
    operation: action,
    args: void 0
  });
  if (result.outcome === "success") return result.value;
  if (result.cause !== void 0) throw result.cause;
  throw new WcVendorError(503, result.error ?? "T631 was not asked.");
}
function isT631ConfigurationError(error) {
  return error instanceof WcVendorError;
}
function registerT631ClientFetchRoutes(app, requireAuth, requirePermission) {
  const edlsComponent = requireComponent("edls");
  const t631Component = requireComponent("sitespecific.t631.client");
  app.post(
    "/api/sitespecific/t631/client/fetch",
    requireAuth,
    requirePermission("admin"),
    edlsComponent,
    t631Component,
    async (req, res) => {
      try {
        const parsed = fetchRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            message: `Invalid request: ${parsed.error.errors.map((e) => e.message).join(", ")}`,
            validActions: [...VALID_ACTIONS]
          });
        }
        const { action } = parsed.data;
        const result = await t631Fetch(action);
        res.json(result);
      } catch (error) {
        if (sendIfMaintenanceRefusal(res, error)) return;
        if (isT631ConfigurationError(error)) {
          return res.status(error.status).json({ message: error.message });
        }
        const message = error instanceof Error ? error.message : "Failed to execute T631 fetch";
        res.status(500).json({ message });
      }
    }
  );
}
var VALID_ACTIONS, fetchRequestSchema;
var init_fetch = __esm({
  "server/modules/sitespecific/t631/client/fetch.ts"() {
    init_components();
    init_maintenance_flag();
    init_webclient();
    init_errors();
    init_sitespecific_t631();
    VALID_ACTIONS = T631_ACTIONS;
    fetchRequestSchema = z.object({
      action: z.enum(VALID_ACTIONS)
    });
  }
});

export {
  t631Fetch,
  isT631ConfigurationError,
  registerT631ClientFetchRoutes,
  init_fetch
};
