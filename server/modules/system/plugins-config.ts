import type { Express, Request, Response, NextFunction } from "express";
import { getPluginKind, enforceKindGating, enforcePluginGating, getPluginConfigAdapter, defaultHydrate, type PluginConfigEnvelopeField } from "../../plugins/_core";
import { storage } from "../../storage";
import { SingletonViolationError } from "../../storage/system/plugin-configs";
import { PluginConfigOperationError, type PluginConfigAdapter } from "../../plugins/_core/config-adapter";
import { runInTransaction } from "../../storage/transaction-context";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

/**
 * Turn a Zod failure into the readable, field-addressed lines the admin UI
 * shows ("media — Expected string, received number"). The raw Zod issue
 * objects used to be returned verbatim, which rendered as nothing useful in
 * the save dialog's toast.
 */
function formatZodIssues(error: { issues: { path: (string | number)[]; message: string }[] }): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path} — ${issue.message}` : issue.message;
  });
}

/**
 * Build the single-line `message` for a rejected save from its detail lines.
 * The message is what generic error handling surfaces, so it must name the
 * actual problem rather than a generic phrase; the full list still rides in
 * `errors` for callers (and the admin dialog) that render every reason.
 */
function summarizeErrors(prefix: string, details: string[]): string {
  if (details.length === 0) return prefix;
  if (details.length === 1) return `${prefix}: ${details[0]}`;
  return `${prefix}: ${details[0]} (+${details.length - 1} more)`;
}

/**
 * Kinds that still own dedicated, authoritative config routes + legacy
 * storage tables and have NOT been cut over to the unified plugin_configs
 * tables yet. The generic routes refuse to operate on these so there is
 * exactly one authoritative config surface per kind. Remove a kind from this
 * set in the same task that cuts it over. (Charge was cut over in Task #355;
 * the set is now empty but kept for the remaining legacy kinds' migrations.)
 */
const LEGACY_OWNED_KINDS = new Set<string>([]);

/**
 * Generic plugin configuration CRUD + search endpoints (Task #353 — additive
 * foundation). Every config-bearing kind shares these URLs; all kind-specific
 * behavior is delegated to the per-kind adapter (see
 * `server/plugins/_core/config-adapter.ts`). No kind has been cut over to
 * this storage yet, so these endpoints operate purely on the new
 * `plugin_configs` tables and do not affect any existing feature.
 *
 * Auth/gating mirrors the unified manifest/admin endpoints: the route
 * requires authentication and the kind's `requiredComponent` /
 * `requiredPolicy` are enforced before any work.
 *
 * Endpoints:
 *   GET    /api/plugins/:kind/configs           list (hydrated)
 *   POST   /api/plugins/:kind/configs           create
 *   POST   /api/plugins/:kind/configs/search    search (filters in body)
 *   GET    /api/plugins/:kind/configs/:id       read one (hydrated)
 *   PATCH  /api/plugins/:kind/configs/:id       update
 *   DELETE /api/plugins/:kind/configs/:id       delete
 */
export function registerPluginsConfigRoutes(app: Express, requireAuth: AuthMiddleware) {
  // Resolve the kind registration (for gating) + its config adapter, after
  // enforcing kind-level gating. Returns null after sending an error.
  async function resolve(req: Request, res: Response) {
    const { kind } = req.params;
    if (LEGACY_OWNED_KINDS.has(kind)) {
      // Not yet cut over — its dedicated routes remain authoritative.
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
        requiredPolicy: registration.requiredPolicy,
      },
      req,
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

  const hydrate = (adapter: ReturnType<typeof getPluginConfigAdapter>, envelope: any) =>
    adapter?.hydrate ? adapter.hydrate(envelope) : defaultHydrate(envelope);

  /**
   * Per-plugin component + access-policy gate. `resolve()` only enforces
   * the kind-level gate, which covers kinds that declare a kind-wide
   * `requiredComponent` (e.g. charge → ledger). It does NOT cover the
   * common cases that leak through these generic config routes:
   *
   *   - Kinds with NO kind-level component whose individual plugins are
   *     component-owned (dashboard widgets, trust-eligibility plugins).
   *   - Component-gated kinds whose sub-plugins belong to finer-grained
   *     optional components (e.g. charge's `sitespecific.btu` plugins,
   *     dispatch-eligibility's `dispatch.eba` plugins) — the kind gate
   *     passes but the plugin's own component is disabled.
   *
   * Without this, an authenticated admin could read or mutate a disabled
   * feature's config rows directly even though the manifest + admin
   * endpoints already hide them via the same gate. Mirrors
   * `plugins-admin.ts` (single-plugin endpoints) exactly.
   *
   * Unknown plugin ids fall through (`ok`) so the existing 400/404 paths
   * (`ensureValidPlugin`, kind/id mismatch checks) handle them.
   */
  async function pluginGate(
    registration: NonNullable<ReturnType<typeof getPluginKind>>,
    pluginId: string | null | undefined,
    req: Request,
  ): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
    if (!pluginId) return { ok: true };
    const plugin = registration.registry.get(pluginId);
    if (!plugin) return { ok: true };
    return enforcePluginGating(registration.registry.getMetadata(plugin), req);
  }

  /**
   * Enforce a kind's uniqueness key (if it declares one). Returns true when a
   * conflicting row exists (excluding `selfId`, the row being updated) and has
   * already sent a 409; the caller must stop. Returns false to proceed.
   */
  async function rejectIfDuplicate(
    kind: string,
    adapter: NonNullable<ReturnType<typeof getPluginConfigAdapter>>,
    config: any,
    selfId: string | null,
    res: Response,
  ): Promise<boolean> {
    if (!adapter.uniqueKey) return false;
    const key = adapter.uniqueKey(config);
    if (!key) return false;
    const matches = await storage.pluginConfigs.search(kind, key as any);
    const conflict = matches.find((m) => m.config.id !== selfId);
    if (conflict) {
      res.status(409).json({
        message: "A configuration with this key already exists",
      });
      return true;
    }
    return false;
  }

  /**
   * Resolve the target plugin from the kind's registry and validate the
   * config payload against that plugin's own schema/validator (the same
   * `validateConfig` that backs POST /api/plugins/:kind/:id/validate-config).
   * Returns true when the request may proceed; otherwise sends a 4xx and
   * returns false. This is what stops the unified routes from storing
   * arbitrary `data` against an unknown or mis-configured plugin.
   */
  async function ensureValidPlugin(
    registration: NonNullable<ReturnType<typeof getPluginKind>>,
    pluginId: string,
    data: unknown,
    res: Response,
  ): Promise<boolean> {
    const plugin = registration.registry.get(pluginId);
    if (!plugin) {
      res.status(400).json({ message: `Plugin '${pluginId}' not found in '${registration.kind}' registry` });
      return false;
    }
    // Enforce required per-plugin config fields (declared by the plugin and
    // stored in `data`). This is the authoritative check behind the client-side
    // mirror in the generic admin form. Runs for any kind whose plugins declare
    // `configFields`; kinds/plugins without them are unaffected.
    const configFields = (plugin as { configFields?: PluginConfigEnvelopeField[] }).configFields;
    if (Array.isArray(configFields)) {
      const dataObj = (data ?? {}) as Record<string, unknown>;
      for (const field of configFields) {
        if (!field.required) continue;
        const value = dataObj[field.name];
        const empty =
          value === undefined ||
          value === null ||
          (typeof value === "string" && value.trim() === "");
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
          errors: details,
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
          // Hide configs whose plugin's component is disabled (or which the
          // user may not access) so a disabled feature's rows never leak.
          if (!(await pluginGate(registration, config.pluginId, req)).ok) return null;
          const envelope = await storage.pluginConfigs.getWithSubsidiary(config.id);
          return envelope ? hydrate(adapter, envelope) : null;
        }),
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
      const results = await storage.pluginConfigs.search(kind, parsed.data as any);
      const out: any[] = [];
      for (const envelope of results) {
        // Drop disabled-component (or inaccessible) plugins' rows from results.
        if (!(await pluginGate(registration, envelope.config.pluginId, req)).ok) continue;
        out.push(hydrate(adapter, envelope));
      }
      res.json(out);
    } catch (error) {
      console.error("Failed to search plugin configs:", error);
      res.status(500).json({ message: "Failed to search plugin configs" });
    }
  });

  // Per-kind config metadata for the generic admin UI: the relational
  // (subsidiary) fields this kind carries beyond the base envelope. The UI
  // renders one input per field and includes them in create/update payloads.
  // Registered before `/configs/:id` so "meta" is not captured as an id.
  app.get("/api/plugins/:kind/configs/meta", requireAuth, async (req, res) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const { adapter, registration } = resolved;
      // Per-plugin config fields, keyed by plugin id. The generic admin form
      // renders these (in addition to the per-kind envelope fields) once a
      // plugin is selected. Values are stored inside the config's `data` json.
      const pluginFields: Record<string, PluginConfigEnvelopeField[]> = {};
      // Per-plugin *envelope* field overrides (distinct from `pluginFields`,
      // which are the plugin's own `data` fields). A kind uses these to narrow
      // a shared envelope field to what the selected plugin actually accepts —
      // e.g. an event notifier's media — so the dialog can't offer a value the
      // save route is certain to reject.
      const pluginEnvelopeFields: Record<string, PluginConfigEnvelopeField[]> = {};
      for (const plugin of registration.registry.list()) {
        const meta = registration.registry.getMetadata(plugin);
        // Skip field metadata for plugins whose component is disabled (or
        // which the user may not access) so disabled features stay hidden.
        if (!(await enforcePluginGating(meta, req)).ok) continue;
        const fields = (plugin as { configFields?: PluginConfigEnvelopeField[] }).configFields;
        if (Array.isArray(fields) && fields.length > 0) {
          pluginFields[meta.id] = fields;
        }
        const perPlugin = adapter.envelopeFieldsForPlugin?.(plugin);
        // An empty list is an explicit override: this plugin accepts NONE of
        // the kind-wide fields. Omitting it would make the client fall back to
        // adapter.envelopeFields and render fields the plugin rejected.
        if (Array.isArray(perPlugin)) {
          pluginEnvelopeFields[meta.id] = perPlugin;
        }
      }
      res.json({
        envelopeFields: adapter.envelopeFields ?? [],
        pluginFields,
        pluginEnvelopeFields,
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
          errors: details,
        });
        return;
      }
      // Refuse to create a config for a plugin whose component is disabled
      // (or which the user may not access) before doing any work.
      const createGate = await pluginGate(registration, parsed.data.pluginId, req);
      if (!createGate.ok) {
        res.status(createGate.status).json({ message: createGate.message });
        return;
      }
      // Run toRows first so plugin validation sees the data that will actually
      // be stored. Some adapters (e.g. trust-eligibility) move authoritative
      // fields into `data` here — for example `data.appliesTo`, which RJSF
      // strips on the generic admin form and re-supplies via a top-level
      // envelope field. Validating `base.data` keeps both save paths valid.
      const { base, subsidiary } = adapter.toRows(parsed.data);
      // `siriusId` is a base-table dimension common to every kind, so the
      // generic route threads it through rather than each adapter's `toRows`.
      base.siriusId = (parsed.data as any).siriusId ?? null;
      if (!(await ensureValidPlugin(registration, parsed.data.pluginId, base.data, res))) return;
      if (await rejectIfDuplicate(kind, adapter, parsed.data, null, res)) return;
      const { row: created, survivorMap: createSurvivorMap } = await runInTransaction(async () => {
        await adapter.beforeWrite?.({ kind, adapter, base, subsidiary });
        // Singleton enforcement is decided by the storage layer from the plugin
        // type's manifest; the route no longer computes/passes it.
        const row = await storage.pluginConfigs.create(base as any);
        if (subsidiary) {
          await storage.pluginConfigs.upsertSubsidiary(kind, { id: row.id, ...subsidiary });
        }
        const survivorMap = await adapter.afterWrite?.({ kind, adapter, base, subsidiary }) ?? {};
        return { row, survivorMap };
      });
      // If the auto-merge folded the new row into an existing survivor,
      // respond with the surviving combined row, not the deleted id.
      const createdId = createSurvivorMap[created.id] ?? created.id;
      const envelope = await storage.pluginConfigs.getWithSubsidiary(createdId);
      res.status(201).json(envelope ? hydrate(adapter, envelope) : { id: createdId });
    } catch (error) {
      if (error instanceof SingletonViolationError) {
        res.status(409).json({ message: error.message });
        return;
      }
      if (error instanceof PluginConfigOperationError) {
        res.status(error.status).json(error.body);
        return;
      }
      console.error("Failed to create plugin config:", error);
      res.status(500).json({ message: "Failed to create plugin config" });
    }
  });

  // Historical bulk URLs are retained; their schemas and behavior belong to
  // the kind's existing adapter. Resolve authorization once, before delegation.
  const operation = (
    action: keyof NonNullable<PluginConfigAdapter["operations"]>,
    unsupported: string,
    failure: string,
  ) => async (req: Request, res: Response) => {
    try {
      const resolved = await resolve(req, res);
      if (!resolved) return;
      const handler = resolved.adapter.operations?.[action];
      if (!handler) {
        res.status(400).json({ message: `${unsupported} ${action === "merge" ? "is" : "are"} not supported for kind '${resolved.kind}'` });
        return;
      }
      await handler({ ...resolved, req, res, pluginGate, ensureValidPlugin, hydrate });
    } catch (error) {
      console.error(failure, error);
      res.status(500).json({ message: failure });
    }
  };
  app.post("/api/plugins/:kind/configs/bulk", requireAuth,
    operation("bulkCreate", "Bulk operations", "Failed to bulk-create plugin configs"));
  app.post("/api/plugins/:kind/configs/merge-phases", requireAuth,
    operation("merge", "Merge", "Failed to merge plugin configs"));
  app.post("/api/plugins/:kind/configs/bulk-settings", requireAuth,
    operation("bulkSettings", "Bulk operations", "Failed to bulk-update plugin config settings"));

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
      // Don't serve a config whose plugin's component is disabled.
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
      // Don't let a disabled feature's config be mutated through this generic
      // route. Gate the resource's plugin before reading/merging anything.
      const existingGate = await pluginGate(registration, existingEnvelope.config.pluginId, req);
      if (!existingGate.ok) {
        res.status(existingGate.status).json({ message: existingGate.message });
        return;
      }
      // Hydrate the FULL existing row (base + subsidiary) and overlay the
      // patch body, so a partial update preserves subsidiary fields the
      // caller didn't send and still satisfies the adapter's config contract.
      const merged = { ...hydrate(adapter, existingEnvelope), ...(req.body ?? {}) };
      const parsed = adapter.configSchema.safeParse(merged);
      if (!parsed.success) {
        const details = formatZodIssues(parsed.error);
        res.status(400).json({
          message: summarizeErrors("Invalid configuration", details),
          errors: details,
        });
        return;
      }
      // Also refuse to retarget a config onto a disabled feature's plugin.
      const targetGate = await pluginGate(registration, parsed.data.pluginId, req);
      if (!targetGate.ok) {
        res.status(targetGate.status).json({ message: targetGate.message });
        return;
      }
      // See POST: validate the post-toRows `data` (what actually gets stored)
      // so adapters that relocate authoritative fields into `data` stay valid.
      const { base, subsidiary } = adapter.toRows(parsed.data);
      // See POST: `siriusId` is a shared base dimension threaded by the route.
      base.siriusId = (parsed.data as any).siriusId ?? null;
      if (!(await ensureValidPlugin(registration, parsed.data.pluginId, base.data, res))) return;
      if (await rejectIfDuplicate(kind, adapter, parsed.data, req.params.id, res)) return;
      const patchSurvivorMap = await runInTransaction(async () => {
        await adapter.beforeWrite?.({ kind, adapter, base, subsidiary, selfId: req.params.id });
        await storage.pluginConfigs.update(req.params.id, base as any);
        if (subsidiary) {
          await storage.pluginConfigs.upsertSubsidiary(kind, { id: req.params.id, ...subsidiary });
        }
        return await adapter.afterWrite?.({ kind, adapter, base, subsidiary, selfId: req.params.id }) ?? {};
      });
      // If the auto-merge folded the edited row into a sibling survivor,
      // respond with the surviving combined row, not the deleted id.
      const patchedId = patchSurvivorMap[req.params.id] ?? req.params.id;
      const envelope = await storage.pluginConfigs.getWithSubsidiary(patchedId);
      res.json(envelope ? hydrate(adapter, envelope) : { id: patchedId });
    } catch (error) {
      if (error instanceof PluginConfigOperationError) {
        res.status(error.status).json(error.body);
        return;
      }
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
      // Don't let a disabled feature's config be deleted through this route.
      const gate = await pluginGate(registration, existing.pluginId, req);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
      // Singleton deletion-refusal is decided by the storage layer from the
      // plugin type's manifest; the route no longer computes/passes it.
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
