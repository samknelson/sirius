import type { Request, Response } from "express";
import { logger } from "../../logger";
import { storage } from "../../storage";
import { runInTransaction } from "../../storage/transaction-context";
import { withFrameworkWrite } from "../../middleware/request-context";
import { getEffectiveUser } from "../../modules/masquerade";
import { checkAccess } from "../../services/access-policy-evaluator";
import { isComponentEnabled } from "../../modules/components";
import type { User } from "@shared/schema";
import { validateAgainstSchema } from "../../utils/json-schema-validator";
import type { JsonSchema } from "@shared/json-schema-form";
import { normalizeDashboardRefresh, type DashboardRefreshSettings } from "@shared/dashboard-refresh";
import type { PluginConfig } from "@shared/schema";
import { PluginRegistry, enforcePluginGating } from "../_core";
import type { BasePluginMetadata } from "../_core";
import type {
  DashboardPlugin,
  DashboardContentContext,
  DashboardContentResolver,
  DashboardPluginUiSchema,
} from "./types";

const SERVICE = "dashboard-plugin-registry";

/**
 * Manifest entry shape for dashboard plugins. Matches the legacy
 * `/api/dashboard-plugins/manifest` response shape so the dashboard /
 * config UIs need no payload changes — only the URL changes.
 */
export interface DashboardManifestEntry {
  id: string;
  name: string;
  description: string;
  componentId: string;
  componentProps: Record<string, unknown> | null;
  order: number;
  fullWidth: boolean;
  requiredPermissions: string[];
  requiredPolicy?: string;
  requiredComponent?: string;
  hasSettings: boolean;
  enabledByDefault: boolean;
  enabled: boolean;
  hidden?: boolean;
  needsReadOnlyDb?: boolean;
  /**
   * Resolved JSON Schema for the plugin's settings, populated in
   * `decorateEntries`. The generic plugin-config admin UI reads this to
   * render the settings form for a dashboard config row.
   */
  configSchema?: JsonSchema;
  /** Resolved RJSF uiSchema companion to `configSchema`. */
  uiSchema?: DashboardPluginUiSchema;
}

/**
 * One rendered dashboard item, derived from a single `plugin_configs` row
 * joined with its owning plugin's display metadata. The dashboard renders
 * one widget per item (in `ordering` order), so a plugin with several config
 * rows produces several items — each scoped to its own config via `configId`.
 */
export interface DashboardConfigItem extends DashboardManifestEntry, DashboardRefreshSettings {
  /** The owning `plugin_configs` row id. Used to scope `/content` reads. */
  configId: string;
  /** Per-config display name (admin-set), or null to fall back to plugin name. */
  configName: string | null;
  /** The config row's ordering (primary sort key for items). */
  ordering: number;
}

/**
 * Resolve the optional `?targetUserId=` override for staff viewing another
 * user's dashboard (Task: staff view of another user's dashboard).
 *
 * - No `targetUserId` in the query → `{ ok: true, target: null }` (normal
 *   self-view; behavior unchanged).
 * - With a target: the CALLER must pass the `staff` access policy (evaluated
 *   against the effective session user — masquerade included), and the target
 *   must exist. Otherwise a 403/404 result is returned for the route to relay.
 */
export async function resolveDashboardTargetUser(
  req: Request,
  sessionDbUser: User,
): Promise<
  | { ok: true; target: User | null }
  | { ok: false; status: number; message: string }
> {
  const raw = req.query.targetUserId;
  const targetUserId = typeof raw === "string" && raw ? raw : undefined;
  if (!targetUserId) return { ok: true, target: null };
  const staff = await checkAccess("staff", sessionDbUser);
  if (!staff.granted) {
    return {
      ok: false,
      status: 403,
      message: "Staff access required to view another user's dashboard",
    };
  }
  const target = await storage.users.getUser(targetUserId);
  if (!target) {
    return { ok: false, status: 404, message: "Target user not found" };
  }
  return { ok: true, target };
}

/**
 * Target-mode gating: evaluate a dashboard plugin's component, access-policy,
 * and client `requiredPermissions` (any-of) gates against the TARGET user, so
 * a staff target view exposes exactly — and only — what the target could see.
 * Shared by the items pre-filter and the `/content` front-door.
 */
export async function checkTargetPluginGating(
  plugin: DashboardPlugin,
  target: User,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (plugin.requiredComponent && !(await isComponentEnabled(plugin.requiredComponent))) {
    return {
      ok: false,
      status: 403,
      message: `Component '${plugin.requiredComponent}' not enabled`,
    };
  }
  if (plugin.requiredPolicy) {
    const policyResult = await checkAccess(plugin.requiredPolicy, target);
    if (!policyResult.granted) {
      return {
        ok: false,
        status: 403,
        message: policyResult.reason || "Access denied",
      };
    }
  }
  const requiredPermissions = plugin.client?.requiredPermissions ?? [];
  if (requiredPermissions.length > 0) {
    let holdsAny = false;
    for (const perm of requiredPermissions) {
      if (await storage.users.userHasPermission(target.id, perm)) {
        holdsAny = true;
        break;
      }
    }
    if (!holdsAny) {
      return {
        ok: false,
        status: 403,
        message: "Target user is not permitted to view this dashboard widget",
      };
    }
  }
  return { ok: true };
}

/** Authorize the dashboard coverage action that addresses a staff-selected worker. */
export async function checkStaffWorkerCoverageAccess(
  plugin: DashboardPlugin,
  req: Request,
  user: User,
): Promise<{ ok: true; workerId: string } | { ok: false; status: number; message: string }> {
  const workerId = req.query.workerId;
  if (typeof workerId !== "string" || !workerId.trim() || req.query.targetUserId) {
    return { ok: false, status: 400, message: "A workerId is required without targetUserId" };
  }
  const staff = await checkAccess("staff", user);
  const workerAccess = staff.granted
    ? await checkAccess("worker.view", user, workerId)
    : { granted: false };
  if (!staff.granted || !workerAccess.granted) {
    return { ok: false, status: 403, message: "Staff access to this worker is required" };
  }
  const gating = await enforcePluginGating(pluginToMetadata(plugin), req);
  if (!gating.ok) return gating;
  return { ok: true, workerId };
}

function pluginToMetadata(p: DashboardPlugin): BasePluginMetadata {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: !p.client, // headless plugins never appear on the manifest
    needsReadOnlyDb: p.needsReadOnlyDb,
  };
}

function pluginToManifestEntry(p: DashboardPlugin): DashboardManifestEntry {
  const client = p.client;
  if (!client) {
    // Headless plugins are filtered out by `hidden: true` from
    // pluginToMetadata, but TS still needs a value. Return a stub.
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      componentId: "",
      componentProps: null,
      order: 0,
      fullWidth: false,
      requiredPermissions: [],
      requiredPolicy: p.requiredPolicy,
      requiredComponent: p.requiredComponent,
      hasSettings: !!p.settingsSchema,
      enabledByDefault: false,
      enabled: false,
      hidden: true,
      needsReadOnlyDb: p.needsReadOnlyDb,
    };
  }
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    componentId: client.component,
    componentProps: client.componentProps ?? null,
    order: client.order,
    fullWidth: client.fullWidth === true,
    requiredPermissions: client.requiredPermissions ?? [],
    requiredPolicy: p.requiredPolicy,
    requiredComponent: p.requiredComponent,
    hasSettings: !!p.settingsSchema,
    enabledByDefault: client.enabledByDefault !== false,
    enabled: client.enabledByDefault !== false, // overridden in decorateEntries
    needsReadOnlyDb: p.needsReadOnlyDb,
  };
}

class DashboardPluginRegistry extends PluginRegistry<DashboardPlugin, DashboardManifestEntry> {
  constructor() {
    super({
      kind: "dashboard",
      getMetadata: pluginToMetadata,
      toManifestEntry: pluginToManifestEntry,
      allowOverwrite: true,
    });
  }

  // Backwards-compatible aliases for legacy call sites.
  getAll(): DashboardPlugin[] {
    return this.list();
  }

  async resolveSchema(plugin: DashboardPlugin): Promise<JsonSchema | undefined> {
    if (!plugin.settingsSchema) return undefined;
    return typeof plugin.settingsSchema === "function"
      ? await plugin.settingsSchema()
      : plugin.settingsSchema;
  }

  async resolveUiSchema(plugin: DashboardPlugin): Promise<DashboardPluginUiSchema | undefined> {
    if (!plugin.uiSchema) return undefined;
    return typeof plugin.uiSchema === "function" ? await plugin.uiSchema() : plugin.uiSchema;
  }

  /**
   * The canonical config row for a plugin: the first by `(ordering, id)`.
   * Under the unified multi-config model an operator may create several rows
   * for one dashboard plugin; the runtime resolves to a single deterministic
   * one. Returns undefined when the plugin has no config row at all.
   */
  async getCanonicalConfig(plugin: DashboardPlugin): Promise<PluginConfig | undefined> {
    const rows = await storage.pluginConfigs.getByKindAndPlugin("dashboard", plugin.id);
    return rows[0];
  }

  /** Enabled state to assume when a plugin has no explicit config row. */
  defaultEnabled(plugin: DashboardPlugin): boolean {
    return plugin.client ? plugin.client.enabledByDefault !== false : false;
  }


  /**
   * One dashboard item per dashboard config row, joined with its owning
   * plugin's display metadata. Headless plugins (no `client` block) and rows
   * whose plugin is no longer registered are skipped. Sorted by the config
   * row's `ordering`, then the plugin's default order, then config id — so the
   * default ordering (all rows at ordering 0) follows each plugin's declared
   * order until an admin overrides it.
   */
  async getConfigItems(roleIds: string[]): Promise<DashboardConfigItem[]> {
    // Role-filtered: the unified search inner-joins the dashboard subsidiary and
    // returns only configs whose required role is one of the viewer's roles.
    // A viewer with no roles sees no widgets (empty `roleIn` matches nothing).
    const envelopes = await storage.pluginConfigs.search("dashboard", {
      roleIn: roleIds,
    });
    const items: DashboardConfigItem[] = [];
    for (const { config: cfg, subsidiary } of envelopes) {
      const plugin = this.get(cfg.pluginId);
      if (!plugin || !plugin.client) continue;
      const entry = pluginToManifestEntry(plugin);
      items.push({
        ...entry,
        enabled: cfg.enabled,
        configId: cfg.id,
        configName: cfg.name ?? null,
        ordering: cfg.ordering,
        ...normalizeDashboardRefresh(subsidiary),
      });
    }
    items.sort(
      (a, b) =>
        a.ordering - b.ordering ||
        a.order - b.order ||
        a.configId.localeCompare(b.configId),
    );
    return items;
  }

  /**
   * Idempotently ensure every registered, renderable (non-headless) plugin
   * has at least one config row, so no dashboard item disappears once the
   * dashboard renders per-config instead of per-plugin. Runs at boot after
   * the legacy backfill; plugins that already have a row (backfilled or
   * admin-created) are left untouched.
   */
  async seedDefaultConfigs(): Promise<void> {
    for (const plugin of this.list()) {
      if (!plugin.client) continue;
      try {
        // "None exists, so create one" cannot be made atomic here: a plugin is
        // ALLOWED to have several configs (admins add them deliberately), so
        // there is no unique key to conflict on. With two tasks booting
        // against one database (Task #1350) the unserialized version seeds the
        // same widget twice and the duplicate is permanent and user-visible.
        // A transaction-scoped advisory lock makes the pair one turn: the
        // second task's SELECT runs after the first task's INSERT commits.
        await storage.advisoryLock.withTransactionLock(
          `dashboard-config-seed:${plugin.id}`,
          async () => {
            const existing = await storage.pluginConfigs.getByKindAndPlugin(
              "dashboard",
              plugin.id,
            );
            if (existing.length > 0) return;
            // The framework's own doing (see `withFrameworkWrite`): the row
            // gets its provenance stamp with no person, and no audit entry.
            await withFrameworkWrite(() =>
              storage.pluginConfigs.create({
                pluginKind: "dashboard",
                pluginId: plugin.id,
                enabled: this.defaultEnabled(plugin),
                name: null,
                ordering: 0,
                data: plugin.defaultSettings ?? {},
              }),
            );
            logger.info(`Seeded default dashboard config for ${plugin.id}`, {
              service: SERVICE,
            });
          },
        );
      } catch (error) {
        logger.error(`Failed to seed default dashboard config for ${plugin.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * Idempotently ensure every dashboard config has a roles subsidiary row
   * with a NON-EMPTY roles array. Runs at boot AFTER the legacy/welcome
   * backfills and the default seed, so any config created by those steps also
   * gets roles. The render and search paths inner-join the subsidiary, so a
   * config without one would silently vanish — this guarantees the invariant
   * holds.
   *
   * Roles selection per config without an existing row:
   *   - welcome-messages configs adopt ALL still-valid roles from their
   *     legacy `data.roles` list, then have `roles` stripped from `data`.
   *   - everything else defaults to the first role in the roles table.
   *
   * Configs that already have a subsidiary row are left untouched, so
   * re-running is a no-op.
   */
  async backfillRoleSubsidiaries(): Promise<void> {
    const roles = await storage.users.getAllRoles();
    if (roles.length === 0) {
      logger.warn("No roles exist; skipping dashboard role backfill", {
        service: SERVICE,
      });
      return;
    }
    const validRoleIds = new Set(roles.map((r) => r.id));
    const firstRoleId = roles[0].id;
    // This new member-only card must be offered to worker roles on first boot,
    // not whichever role happens to sort first in the general dashboard seed.
    const workerRoleIds = (await storage.users.getRolesWithPermission("worker"))
      .map((role) => role.id);
    const configs = await storage.pluginConfigs.getByKind("dashboard");
    for (const cfg of configs) {
      try {
        const envelope = await storage.pluginConfigs.getWithSubsidiary(cfg.id);
        if (!envelope || envelope.subsidiary) continue; // already has roles

        let roleIds: string[] = [firstRoleId];
        let stripRoles = false;
        if (cfg.pluginId === "bao-worker-coverage") {
          roleIds = workerRoleIds;
          if (roleIds.length === 0) {
            logger.warn("Worker coverage card has no worker-permitted role to seed", {
              service: SERVICE,
            });
            continue;
          }
        }
        if (cfg.pluginId === "welcome-messages") {
          const data = (cfg.data ?? {}) as Record<string, unknown>;
          if ("roles" in data) stripRoles = true;
          const list = Array.isArray(data.roles) ? data.roles : [];
          const candidates = list.filter(
            (r): r is string => typeof r === "string" && validRoleIds.has(r),
          );
          if (candidates.length > 0) roleIds = candidates;
        }

        // Backfilling the invariant is the framework's own doing (see
        // `withFrameworkWrite`): stamped with no person, and no audit entry
        // for a row nobody edited.
        await withFrameworkWrite(() =>
          runInTransaction(async () => {
            await storage.pluginConfigs.upsertSubsidiary("dashboard", {
              id: cfg.id,
              roles: roleIds,
            });
            if (stripRoles) {
              const data = { ...((cfg.data ?? {}) as Record<string, unknown>) };
              delete data.roles;
              await storage.pluginConfigs.update(cfg.id, { data });
            }
          }),
        );
        logger.info(`Backfilled dashboard role for config ${cfg.id}`, {
          service: SERVICE,
        });
      } catch (error) {
        logger.error(`Failed to backfill dashboard role for config ${cfg.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * One-shot, idempotent backfill from the legacy `variables` store
   * (`dashboard_plugin_<id>` enabled flag + `dashboard_plugin_<id>_settings`
   * JSON) into unified `plugin_configs` rows, then retirement of the old keys.
   *
   * Runs at boot. For each registered plugin without a config row it creates
   * one from whatever legacy state exists (or, absent any, from
   * `migrateLegacySettings`), with `enabled` defaulting to the plugin's
   * enabledByDefault when no toggle was ever stored — preserving the
   * pre-migration runtime behavior. After backfilling it deletes every
   * `dashboard_plugin_*` variable for handled plugins plus any orphans
   * (variables for plugins no longer registered). Re-running is a no-op.
   */
  async backfillFromLegacyVariables(): Promise<void> {
    const plugins = this.list();
    const handled = new Set<string>();
    for (const plugin of plugins) {
      try {
        // Same turn-taking as seedDefaultConfigs, and deliberately the SAME
        // lock name: this backfill and that seeder both answer "does this
        // plugin have a config row yet?", so they must serialize against each
        // other too, not just against another copy of themselves (Task #1350).
        await storage.advisoryLock.withTransactionLock(
          `dashboard-config-seed:${plugin.id}`,
          async () => {
            const existing = await storage.pluginConfigs.getByKindAndPlugin("dashboard", plugin.id);
            if (existing.length > 0) return;
            const enabledVar = await storage.variables.getByName(`dashboard_plugin_${plugin.id}`);
            const settingsVar = await storage.variables.getByName(
              `dashboard_plugin_${plugin.id}_settings`,
            );
            let data: unknown = settingsVar ? settingsVar.value : undefined;
            const hasLegacy = !!enabledVar || !!settingsVar;
            if (!hasLegacy && plugin.migrateLegacySettings) {
              const migrated = await plugin.migrateLegacySettings();
              if (migrated && typeof migrated === "object" && Object.keys(migrated).length > 0) {
                data = migrated;
              }
            }
            if (data !== undefined || enabledVar) {
              const enabled = enabledVar ? Boolean(enabledVar.value) : this.defaultEnabled(plugin);
              // A legacy setting moving to its new home is the framework's own
              // doing, not the doing of whoever set the old variable years ago
              // (see `withFrameworkWrite`).
              await withFrameworkWrite(() =>
                storage.pluginConfigs.create({
                  pluginKind: "dashboard",
                  pluginId: plugin.id,
                  enabled,
                  name: null,
                  ordering: 0,
                  data: data ?? {},
                }),
              );
              logger.info(`Backfilled dashboard plugin config for ${plugin.id}`, { service: SERVICE });
            }
          },
        );
        handled.add(plugin.id);
      } catch (error) {
        logger.error(`Failed to backfill dashboard plugin config for ${plugin.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    // Retire legacy keys for handled plugins + orphans (unregistered plugins).
    try {
      const all = await storage.variables.getAll();
      const known = new Set(plugins.map((p) => p.id));
      for (const v of all) {
        if (!v.name.startsWith("dashboard_plugin_")) continue;
        const pid = v.name.replace(/^dashboard_plugin_/, "").replace(/_settings$/, "");
        if (handled.has(pid) || !known.has(pid)) {
          await storage.variables.delete(v.id);
        }
      }
    } catch (error) {
      logger.error("Failed to retire legacy dashboard plugin variables", {
        service: SERVICE,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Dashboard `/content` front-door. Authoritative enforcement point for
   * component + access-policy gating, expressed via the shared helpers
   * in `server/plugins/_core/gating.ts`.
   */
  async runContent(
    plugin: DashboardPlugin,
    action: string | undefined,
    req: Request,
    res: Response,
  ): Promise<void> {
    if (!plugin.content) {
      res.status(404).json({ message: `Plugin '${plugin.id}' has no content resolver` });
      return;
    }

    let resolver: DashboardContentResolver | undefined;
    if (typeof plugin.content === "function") {
      if (action) {
        res.status(404).json({ message: `Plugin '${plugin.id}' does not support action '${action}'` });
        return;
      }
      resolver = plugin.content;
    } else {
      const key = action ?? "";
      resolver = plugin.content[key];
      if (!resolver) {
        res.status(404).json({
          message: action
            ? `Plugin '${plugin.id}' has no action '${action}'`
            : `Plugin '${plugin.id}' requires an action`,
        });
        return;
      }
    }

    const user = (req as any).user;
    const session = (req as any).session;
    const { dbUser: sessionDbUser } = await getEffectiveUser(session, user);
    if (!sessionDbUser) {
      res.status(401).json({ message: "User not found" });
      return;
    }

    // Explicit staff worker-record view of the BAO dashboard's own content.
    // It must not inherit the member-dashboard identity or role-config rules:
    // the member dashboard is scoped to the linked worker, while this action
    // is scoped to a worker the administrator may inspect.
    if (plugin.id === "bao-worker-coverage" && action === "staff-worker") {
      const access = await checkStaffWorkerCoverageAccess(plugin, req, sessionDbUser);
      if (!access.ok) {
        res.status(access.status).json({ message: access.message });
        return;
      }
      res.json(await resolver({
        userId: sessionDbUser.id,
        dbUser: sessionDbUser,
        userRoles: [],
        query: { workerId: access.workerId },
        settings: {},
        req,
        storage,
      }));
      return;
    }

    // Optional staff target-view override: with `?targetUserId=` the caller
    // must be staff, and gating + identity resolve from the TARGET user so
    // the widget renders exactly what the target would see. Without it, the
    // request-based gating path is unchanged.
    const targetResult = await resolveDashboardTargetUser(req, sessionDbUser);
    if (!targetResult.ok) {
      res.status(targetResult.status).json({ message: targetResult.message });
      return;
    }
    const target = targetResult.target;

    const meta = pluginToMetadata(plugin);
    if (target) {
      const gate = await checkTargetPluginGating(plugin, target);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
    } else {
      const gating = await enforcePluginGating(meta, req);
      if (!gating.ok) {
        res.status(gating.status).json({ message: gating.message });
        return;
      }
    }

    const dbUser = target ?? sessionDbUser;
    const userRoles = await storage.users.getUserRoles(dbUser.id);
    const configIdRaw = req.query.configId;
    const configId =
      typeof configIdRaw === "string" && configIdRaw ? configIdRaw : undefined;

    // Resolve the ONE authoritative config envelope this request reads, and use
    // it for BOTH role authorization and settings — never split the two, or a
    // caller could pass a configId from another plugin (whose role they hold) to
    // clear the role check and then receive this plugin's canonical content.
    //
    // A supplied configId MUST be a dashboard config belonging to this plugin;
    // otherwise fall back to the canonical first row. A request that resolves to
    // no config (e.g. all rows deleted) is denied — there is no "show everyone".
    let envelope: Awaited<ReturnType<typeof storage.pluginConfigs.getWithSubsidiary>>;
    if (configId) {
      envelope = await storage.pluginConfigs.getWithSubsidiary(configId);
      if (
        !envelope ||
        envelope.config.pluginKind !== "dashboard" ||
        envelope.config.pluginId !== plugin.id
      ) {
        res.status(404).json({ message: "Dashboard config not found" });
        return;
      }
    } else {
      const canonical = await this.getCanonicalConfig(plugin);
      envelope = canonical
        ? await storage.pluginConfigs.getWithSubsidiary(canonical.id)
        : undefined;
    }
    if (!envelope) {
      res.status(404).json({ message: "No dashboard config for this widget" });
      return;
    }

    // Authoritative role enforcement: a widget is visible only to viewers who
    // hold ANY of its config's roles. Missing roles or no overlap with the
    // viewer's roles means the content is hidden.
    const userRoleIds = new Set(userRoles.map((r) => r.id));
    const configRoles = (envelope.subsidiary as { roles?: string[] } | null)?.roles;
    if (
      !Array.isArray(configRoles) ||
      !configRoles.some((r) => userRoleIds.has(r))
    ) {
      res.status(403).json({ message: "Not authorized to view this dashboard widget" });
      return;
    }

    const settings = envelope.config.data ?? plugin.defaultSettings ?? {};

    const ctx: DashboardContentContext = {
      userId: dbUser.id,
      dbUser,
      userRoles: userRoles.map((r) => ({ id: r.id, name: r.name })),
      query: req.query as Record<string, unknown>,
      settings,
      req,
      storage,
    };

    const content = await resolver(ctx);
    res.json(content);
  }

  async validateSettings(
    plugin: DashboardPlugin,
    payload: unknown,
  ): Promise<{ valid: true } | { valid: false; errors: string[] }> {
    const schema = await this.resolveSchema(plugin);
    if (!schema) return { valid: true };
    const result = validateAgainstSchema(schema, payload);
    if (result.valid) return { valid: true };
    return { valid: false, errors: result.errors ?? ["Invalid settings"] };
  }
}

export const dashboardPluginRegistry = new DashboardPluginRegistry();

/**
 * Convenience helper used by individual plugin files to self-register
 * at module top level. Mirrors `registerChargePlugin` / `registerEligibilityPlugin`.
 */
export function registerDashboardPlugin(plugin: DashboardPlugin): void {
  dashboardPluginRegistry.register(plugin);
}
