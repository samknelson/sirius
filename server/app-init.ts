import type { Request, Response, NextFunction, Express } from "express";
import { componentStartups } from "./generated/component-startups";
// Core hook declarations must precede closure even when no optional component
// imports them. The route module invoking this hook loads later in boot.
import "@shared/tab-visibility";
import "./modules/employers/count-extensions";
import "./services/steward-contacts";
import "./modules/workers/export-extensions";
import "./services/worker-comms-extensions";
import "./modules/employer-compliance";
import "./auth/sign-in-events";
import "./auth/saml-observation";
import "./services/request-effective-date";
import "./help/system";
import "./services/entity-notes/extensions";
import "./plugins/wizards/enrollment/worker-refusal";
import "./plugins/wizards/employer-onboarding-extensions";
import "./storage/ledger/payment-extensions";
import "./services/record-go";
import "./services/participant-worker-facts";
import "./plugins/dashboard/plugins/my-shops";
import type { Server } from "http";
import { serveStatic } from "./vite";
import { initializePermissions } from "@shared/permissions";
import { addressValidationService } from "./services/comm/validators/address";
import { logger } from "./logger";
import { initAccessControl, registerEntityLoader, clearAccessCache } from "./services/access-policy-evaluator";
import { storage } from "./storage";
import { captureRequestContext } from "./middleware/request-context";
import { installWebServiceMaintenanceGate } from "./modules/webservices/maintenance";
import { cronScheduler } from "./plugins/system/cron/scheduler";
import { installCronShutdownHooks } from "./plugins/system/cron/shutdown";
import { initializeCronPluginSystem } from "./plugins/system/cron";
import { initializeDenormPluginSystem } from "./plugins/system/denorm";
import { initializeDataRetentionPluginSystem } from "./plugins/system/data-retention";
import { initializeSystemStatusPluginSystem } from "./plugins/system/status";
import { bootstrapSingletonPluginConfigs } from "./plugins/_core";
import { initDispatchSeniorityReset } from "./services/dispatch/seniority-reset";
import { runSchemaBringUp } from "./services/boot/bringup";
import { syncComponentPermissions } from "./services/component/permissions";
import { onComponentCacheChange } from "./services/component/cache";
import { refreshComponentStateForApi } from "./middleware/component-state";
import { initializeWebSocket } from "./services/websocket";
import { registerWebServiceDispatcher } from "./modules/webservices";
import type { ResolvedServiceRoles } from "./services/service-roles";
import { redactSensitiveUrlQuery } from "./utils/redact-url-query";
import { observeSamlCallback, getMountedSamlCallbackPath } from "./auth/saml-roundtrip";
import { createBrowserRequestProtection } from "./middleware/browser-request-protection";
import { createGlobalBodyParser } from "./middleware/bounded-body";
import { alterHooks } from "@shared/alter";
import { registerAlterCatalog } from "@shared/alter/catalog";
import { getComponentById } from "@shared/components";
import { closeSnapshotCaptureRegistration } from "./services/snapshots/capture";
// Declare endpoint-owned hooks before closure even when no installed component
// imports their host. Route registration itself remains on the normal lazy path.
import "./modules/access-policies";
import "./modules/system/log-extensions";
import "./modules/employers/count-extensions";
import "./modules/workers/export-extensions";
import "./plugins/wizards/employer-onboarding-extensions";
import "./services/comm-compose-scope";
import "./services/contact-link-contributions";
import "./services/worker-comms-extensions";
import "./storage/ledger-entity-names";
import { closeSnapshotEntityRegistration } from "./modules/snapshots";
import { wireCommViewAccess } from "./services/comm/view-access";
import { setMetadataComponentGate } from "./storage/entity-metadata-component-gate";
import { registerBtuPoliticalCommsCompliance } from "./storage/sitespecific/btu/political/comms-compliance";

// Side-effect imports: trigger plugin / provider / access-policy registration.
import "./plugins/ledger/charge";
// BTU remains centrally composed; its charge registers unconditionally and
// relies on the shared registry's component gates, not startup conditions.
import "./plugins/sitespecific/btu/charge/btuDuesAllocation";
import "./plugins/sitespecific/btu/charge/btuStewardAttendance";
import "./plugins/wc-vendors";

import { initializeFloodPluginSystem } from "./plugins/system/flood";
import { migrateLegacyFloodConfigs } from "./plugins/system/flood/migrate-legacy";
import { initializeDispatchEligSystem } from "./plugins/dispatch/eligibility";
import {
  reconcileDashboardPluginSystem,
  registerDashboardPluginSystem,
} from "./plugins/dashboard";
import { initializeQuicksearchPluginSystem } from "./plugins/quicksearch";
import { initializeClientInjectionPluginSystem } from "./plugins/client-injection";
import { initializeEventNotifierPluginSystem } from "./plugins/event-notifier";
import { initializeWizardPluginSystem } from "./plugins/wizards";
import { initializeMenuPluginSystem } from "./plugins/menu";
import { initializeTokenPluginSystem } from "./plugins/tokens";
import { initDispatchNotifications } from "./services/dispatch/notifications";
import "@shared/access-policies/loader";
import { registerEntityAccessModule } from "./modules/entity-access";
import { isComponentEnabled } from "./modules/components";
import {
  createAppWriteFenceMiddleware,
  installAppWriteFenceHandlerTracking,
} from "./middleware/app-write-fence";
import {
  closeCatalogRegistration,
  setCatalogComponentSource,
} from "@shared/catalog";
import {
  getComponentCacheRevision,
  isComponentEnabledSync,
} from "./services/component/cache";
import { runOrDeferStartupOperation } from "./services/boot/startup-deferrals";
import { registerPluginCatalogs } from "./plugins/_core/catalogs";
import { captureHttpPrivacy, isHttpBodyPrivate } from "./services/http-response-privacy";

// Helper function to redact sensitive data from responses before logging.
// Exported so the redaction list can be asserted directly — the fields it
// covers are a security boundary, not an implementation detail.
import { redactSensitiveData } from "./utils/response-redaction";
export { redactSensitiveData } from "./utils/response-redaction";

const MAX_RESPONSE_PREVIEW_BYTES = 64 * 1024;

function getApiLogLevel(statusCode: number): "error" | "warn" | "http" {
  if (statusCode >= 500) return "error";
  if (statusCode >= 400) return "warn";
  return "http";
}

function parseContentLength(
  header: number | string | string[] | undefined,
): number | undefined {
  if (typeof header === "number") {
    return Number.isFinite(header) && header >= 0 ? header : undefined;
  }
  if (typeof header === "string") {
    const parsed = Number.parseInt(header, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }
  return undefined;
}

function formatOmittedResponsePreview(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `[omitted: ${(bytes / (1024 * 1024)).toFixed(1)} MB response]`;
  }
  return `[omitted: ${Math.round(bytes / 1024)} KB response]`;
}

/**
 * Install the base Express middleware shared by every entry point:
 * JSON/urlencoded body parsing and the API request-logging middleware
 * (with response redaction). Registered before the heavy init sequence so
 * requests that arrive during startup are parsed/logged consistently.
 */
function installBaseMiddleware(app: Express, roles: ResolvedServiceRoles): void {
  // Fence before body parsing so a wet sync rejects large mutating requests
  // without spending time or memory decoding payloads that cannot be handled.
  app.use(createAppWriteFenceMiddleware());
  // Before the parsers, deliberately: while the site is in maintenance mode
  // every web service call is refused outright, and a malformed or oversized
  // body must not be answered "your request is bad" when the real answer is
  // "the site is down". Scoped to the web service mount; the site itself stays
  // browsable during maintenance.
  if (roles.has("api-ws") || roles.has("api-user")) {
    installWebServiceMaintenanceGate(app);
  }

  app.use(observeSamlCallback);
  app.use(captureHttpPrivacy);
  app.use(createBrowserRequestProtection(getMountedSamlCallbackPath));
  app.use(createGlobalBodyParser(getMountedSamlCallbackPath));

  app.use((req, res, next) => {
    const path = req.path;
    if (!path.startsWith("/api")) {
      next();
      return;
    }

    const start = Date.now();
    // Manual WC runs intentionally return the complete WcResult to the
    // administrator.  Do not copy that result into the generic HTTP log:
    // provider responses can contain arbitrary payloads, and a request's
    // arguments may contain identifiers or other sensitive input.  Keep
    // the normal request metadata below (method, path, status, timing and
    // IP) so the endpoint remains observable without persisting its body.
    const isWcManualRun =
      /^\/api\/admin\/wc-overview\/[^/]+\/[^/]+\/run$/.test(path);
    // Oneoff preflight responses carry a single-use confirmation credential.
    // Neither that credential nor plugin-produced run data belongs in logs.
    const previewExcludedByPath = isWcManualRun || path.startsWith("/api/oneoff/");

    let capturedJsonResponse: Record<string, any> | undefined = undefined;
    let omittedResponseBytes: number | undefined = undefined;

    const originalResJson = res.json;
    res.json = function (bodyJson, ...args) {
      const level = getApiLogLevel(res.statusCode);
      const shouldCapture =
        !previewExcludedByPath &&
        !isHttpBodyPrivate(res) &&
        logger.isLevelEnabled(level);
      if (shouldCapture) {
        capturedJsonResponse = bodyJson;
      }
      const result = originalResJson.apply(res, [bodyJson, ...args]);
      if (shouldCapture) {
        const contentLength = parseContentLength(res.getHeader("content-length"));
        if (contentLength !== undefined && contentLength > MAX_RESPONSE_PREVIEW_BYTES) {
          omittedResponseBytes = contentLength;
          capturedJsonResponse = undefined;
        }
      }
      return result;
    };

    res.on("finish", () => {
      const level = getApiLogLevel(res.statusCode);
      if (!logger.isLevelEnabled(level)) {
        capturedJsonResponse = undefined;
        return;
      }

      const duration = Date.now() - start;
      const logMessage = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      const meta: Record<string, any> = {
        source: "express",
        method: req.method,
        path,
        statusCode: res.statusCode,
        duration,
        ip: req.ip,
      };

      if (!previewExcludedByPath && !isHttpBodyPrivate(res)) {
        const contentLength =
          omittedResponseBytes ?? parseContentLength(res.getHeader("content-length"));
        if (contentLength !== undefined && contentLength > MAX_RESPONSE_PREVIEW_BYTES) {
          meta.responsePreview = formatOmittedResponsePreview(contentLength);
        } else if (capturedJsonResponse) {
          // Redact sensitive data and create a preview string.
          // Important: Only store the string, never the object, to prevent PII leaks.
          try {
            const redactedResponse = redactSensitiveData(capturedJsonResponse);
            const fullRedactedString = JSON.stringify(redactedResponse);
            const preview = fullRedactedString.length > 100
              ? fullRedactedString.slice(0, 99) + "…"
              : fullRedactedString;
            meta.responsePreview = preview;
          } catch (err) {
            meta.responsePreview = "[Response serialization failed]";
          }
        }
      }
      capturedJsonResponse = undefined;

      // PII triage (accepted): request meta may include the client IP.
      // IPs are retained in request logs for abuse investigation and
      // security auditing; response bodies are redacted above.
      logger[level](logMessage, meta);
    });

    next();
  });
}

/**
 * Run the complete, ordered application initialization sequence shared by
 * BOTH entry points:
 *   - dev:  `server/index.ts` (tsx, `npm run dev`)
 *   - prod: `server/production-entry.ts` -> `startApp()` (`npm run start`)
 *
 * This is the single source of truth for boot-time wiring. Add any new
 * startup step (plugin-kind registration, reconcile/materialization loop,
 * registry init, cron handler, event listener, etc.) HERE so it runs
 * identically in both environments. Adding it to only one entry point makes
 * a feature silently work in one environment and not the other.
 *
 * Covers everything from base middleware through the error-handling
 * middleware. The frontend-serving step (Vite in dev vs static in prod) and
 * the "ready" signal are intentionally left to each entry point.
 */
export async function bootstrapApp(
  app: Express,
  server: Server,
  roles: ResolvedServiceRoles,
): Promise<void> {
  // FIRST, before anything reads a clock or writes a row. Every naive
  // timestamp column stores a wall-clock reading in this process's zone, so
  // the zone has to be settled before the schema bring-up, the first
  // migration and the first defaulted row — not merely before the app serves
  // traffic. A zone applied afterwards cannot repair rows already written in
  // the container's zone. Throws on an unrecognised zone name rather than
  // letting Node silently ignore it and run the whole site in UTC.
  //
  // TZ may be supplied by an in-app override rather than the environment, and
  // overrides live in the database — so this reads that ONE row directly
  // instead of waiting for the override cache, which is not installed until
  // after the migrations have already written timestamps. The peek is
  // fail-soft: an unreachable or not-yet-created variables table is the schema
  // bring-up's failure to report, not this step's.
  {
    const { applySystemTimeZone } = await import("./config/system-timezone");
    let applied = applySystemTimeZone();
    if (!applied.configured) {
      const { peekEnvOverride } = await import("./services/env-overrides");
      const stored = await peekEnvOverride("TZ");
      if (stored) applied = applySystemTimeZone(() => stored);
    }
    // Report the source as well as the zone so operators can distinguish an
    // explicit deployment setting from a stored override or container default.
    const provenance =
      applied.source === "environment"
        ? "from TZ in the environment"
        : applied.source === "override"
          ? "from the in-app ENV_TZ override — the deployment sets no TZ"
          : "TZ unset — using the container default";
    logger.info(`System time zone: ${applied.zone} (${provenance})`, {
      source: "startup",
      timeZone: applied.zone,
      configured: applied.configured,
      timeZoneSource: applied.source,
    });
  }

  installBaseMiddleware(app, roles);
  // Express 4 does not await async route handlers. Track their returned
  // promises so an aborted mutation retains its fence until handler work ends.
  installAppWriteFenceHandlerTracking(app);
  logger.info(`Service roles resolved: ${roles.ids.join(", ")}`, {
    source: "startup",
    serviceRoles: roles.ids,
  });

  // Initialize the permission system
  for (const contribution of componentStartups) await contribution.register?.();
  registerBtuPoliticalCommsCompliance();
  initializePermissions();
  logger.info("Permission system initialized with core permissions", { source: "startup" });

  // Hand the shared catalog framework its view of component state. Catalogs
  // are declared in shared/, which cannot reach the component cache, so the
  // check is injected here. Until it is, every catalog read refuses rather
  // than guessing enabled or disabled.
  setCatalogComponentSource({
    isEnabled: isComponentEnabledSync,
    getRevision: getComponentCacheRevision,
  });
  setMetadataComponentGate(isComponentEnabledSync);
  logger.info("Catalog component source wired", { source: "startup" });

  // Initialize access control system with unified policy evaluator
  initAccessControl(
    // Access control storage interface
    {
      getUserPermissions: async (userId: string) => {
        const permissions = await storage.users.getUserPermissions(userId);
        return permissions.map(p => p.key);
      },
      hasPermission: async (userId: string, permissionKey: string) => {
        return storage.users.userHasPermission(userId, permissionKey);
      },
      getUser: async (userId: string) => {
        return storage.users.getUser(userId);
      },
    },
    // Full storage for entity loaders
    storage,
    // Component flag checker
    isComponentEnabled
  );
  logger.info("Access control system initialized", { source: "startup" });
  wireCommViewAccess();
  closeSnapshotCaptureRegistration();
  closeSnapshotEntityRegistration();
  alterHooks.close({
    isKnown: id => getComponentById(id) !== undefined,
    isEnabled: isComponentEnabled,
    isEnabledSync: isComponentEnabledSync,
  });
  registerAlterCatalog();

  // Register entity loaders for policies that use cacheKeyFields
  registerEntityLoader('dispatch', async (id: string, injectedStorage: any) => {
    const dispatch = await injectedStorage.dispatches?.get?.(id);
    return dispatch || null;
  });

  // Initialize dispatch seniority reset
  initDispatchSeniorityReset();
  logger.info("Dispatch seniority reset initialized", { source: "startup" });

  // Schema bring-up, as ONE phase: classify the database, bootstrap it if it
  // is empty and allowed, apply core migrations (a failure here is fatal —
  // the app must never reach the drift gate half-migrated), load the
  // component cache, apply per-component migrations, and enforce the drift
  // gate. It prints the bring-up report exactly once, on success and on
  // failure alike, and under BRINGUP_REPORT_ONLY=1 it reports and stops
  // without writing anything. See `server/services/boot/bringup.ts`.
  await runSchemaBringUp();

  // Empty-DB bootstrap stamps migrations as applied. Non-Drizzle invariants
  // must also be installed on that path, before routes/crons can write.
  {
    const { installLedgerIdentityProtection } = await import("./storage/ledger/identity-protection");
    await installLedgerIdentityProtection();
  }

  // Arm maintenance-mode enforcement (connection-level read-only lock while
  // system_mode = "maintenance"). Armed ONLY here — standalone scripts that
  // import the db module directly stay writable by design. Must run after
  // migrations/drift (needs the variables table) and before routes/crons.
  {
    const { armMaintenanceEnforcement } = await import("./services/maintenance-mode");
    await armMaintenanceEnforcement();
  }

  // This loads or creates a config row, so a database already in maintenance
  // must defer it. Schema bring-up remains ahead of maintenance enforcement by
  // design; all application-data reconciliation begins behind this boundary.
  await runOrDeferStartupOperation("address-validation-config", async () => {
    await addressValidationService.getConfig();
  });

  // Load DB-backed environment-variable overrides and install the sync
  // fallback into the env registry (real env values always win). Must run
  // after migrations (needs the variables table) and before any init step
  // that reads overridable variables (e.g. FILESYSTEMS, auth setup).
  {
    const { initEnvOverrides } = await import("./services/env-overrides");
    await initEnvOverrides();
    // Every DB-backed role reports, independently of singleton cron ownership.
    const { startProcessReporter, stopProcessReporter } = await import("./services/process-reporter");
    startProcessReporter(roles.ids);
    installCronShutdownHooks(server, async () => {
      await stopProcessReporter();
      await cronScheduler.stop();
    });

    // Safety net, normally a no-op: the stored override was already read
    // directly at the top of this function. It fires only if the peek could
    // not reach the database while the bring-up could. Still safe to move the
    // zone here — the cron scheduler has not been started and no
    // request-serving formatter exists yet — but anything written in between
    // is already in the old zone, which is why the early peek exists. Pooled
    // database sessions realign on their next checkout (server/storage/db.ts).
    {
      const { applySystemTimeZone } = await import("./config/system-timezone");
      const applied = applySystemTimeZone();
      if (applied.changed) {
        logger.warn(
          `System time zone moved to ${applied.zone} only after the schema bring-up; ` +
            `any timestamps written during bring-up are in the previous zone`,
          { source: "startup", timeZone: applied.zone },
        );
      }
    }

    // Task #1258. Refuse to boot when the reloadable-subsystem registry and
    // the per-variable change-effect classification disagree — otherwise the
    // Environment Variables page and the Restart & Reload page would tell an
    // operator different things about the same variable.
    const { assertReloadClassificationConsistency } = await import(
      "./services/reload-registry"
    );
    assertReloadClassificationConsistency();

    // Baseline the effective value of every restart-only variable, so the
    // Restart & Reload page can report which ones are genuinely WAITING on a
    // restart rather than merely capable of needing one. Must run after the
    // overrides are installed: an override present at boot is part of what
    // this process is already using.
    const { captureRestartBaseline } = await import("./services/env-restart-pending");
    captureRestartBaseline();
  }

  // Initialize environment-defined filesystems (FILESYSTEMS env var).
  // Throws on malformed config; warns for any file_system_id referenced by
  // files rows but absent from the environment.
  {
    const { initFileSystems } = await import("./services/files");
    const referencedIds = await storage.files.listDistinctFileSystemIds();
    initFileSystems(referencedIds);
    logger.info("Filesystem registry initialized", { source: "startup" });
  }

  // Register permissions from enabled components
  syncComponentPermissions();
  onComponentCacheChange(() => {
    clearAccessCache();
    syncComponentPermissions();
  });
  logger.info("Component permissions synced", { source: "startup" });

  // Initialize dispatch eligibility plugin system
  await initializeDispatchEligSystem();
  logger.info("Dispatch eligibility system initialized", { source: "startup" });

  // Initialize the worker-ban plugin framework before its best-effort legacy
  // cleanup. The literal `dispatch` remains an enforced type if live schema,
  // data, or a trigger prevents conversion; cleanup diagnostics name the
  // blocker but an optional conversion cannot take the application offline.
  {
    const { initializeWorkerBanSystem, seedWorkerBanTypes } = await import(
      "./plugins/worker-bans"
    );
    initializeWorkerBanSystem();
    await runOrDeferStartupOperation("worker-ban-seed-and-legacy-migration", async () => {
      await seedWorkerBanTypes();
    });
  }
  logger.info("Worker-ban system initialized", { source: "startup" });

  // Register in memory in every mode; database migrations are deferrable.
  registerDashboardPluginSystem();
  await runOrDeferStartupOperation("dashboard-config-reconciliation", async () => {
    await reconcileDashboardPluginSystem();
  });
  logger.info("Dashboard plugin system initialized", { source: "startup" });

  // Initialize client-injection plugin system (registration + adapter)
  await initializeClientInjectionPluginSystem();
  logger.info("Client-injection plugin system initialized", { source: "startup" });

  // Initialize event-notifier plugin system (registration + adapter)
  initializeEventNotifierPluginSystem();
  logger.info("Event-notifier plugin system initialized", { source: "startup" });

  // Initialize quicksearch plugin system (registration + adapter). No seeding:
  // a quicksearch config's roles are its access decision, so an administrator
  // has to create one before anyone gets a search box.
  initializeQuicksearchPluginSystem();
  logger.info("Quicksearch plugin system initialized", { source: "startup" });

  // Materialize component-owned plugin_configs for components that are already
  // enabled (Task #397). Idempotent: existing rows are left untouched (admin
  // edits preserved), only missing rows are created and disabled-but-present
  // rows are re-activated. Mirrors the PUT-handler reconcile for the boot path.
  await runOrDeferStartupOperation("component-plugin-config-reconciliation", async () => {
    const { getAllComponents } = await import("../shared/components");
    const { reconcileComponentPluginConfigs } = await import(
      "./services/component/lifecycle"
    );
    // Self-heal, so the writes are the framework's own: stamped with no
    // person and kept out of the audit log, unlike the same reconcile run
    // from an administrator's enable/disable request (see the components
    // module), which is genuinely that administrator's doing.
    const { withFrameworkWrite } = await import("./middleware/request-context");
    await withFrameworkWrite(async () => {
      for (const component of getAllComponents()) {
        if (!component.pluginConfigs?.length) continue;
        if (await isComponentEnabled(component.id)) {
          await reconcileComponentPluginConfigs(component.id, true);
        }
      }
    });
  });
  logger.info("Component-owned plugin configs reconciled", { source: "startup" });

  // Register charge + trust eligibility kinds with the unified
  // /api/plugins/:kind/manifest endpoint (Task #208). Dashboard +
  // dispatch eligibility register themselves inside their init fns above.
  const { registerChargePluginKind } = await import("./plugins/ledger/charge");
  const {
    registerWcVendorPluginKind,
    backfillWcVendorSubsidiaries,
    migrateLegacyCivicWcVendorConfigs,
    migrateWcVendorOperationAssignments,
  } = await import("./plugins/wc-vendors");
  const { initializeWebServiceSystem } = await import("./plugins/web-service");
  registerChargePluginKind();
  registerWcVendorPluginKind();
  initializeWebServiceSystem();
  await runOrDeferStartupOperation("webclient-vendor-config-reconciliation", async () => {
    await migrateLegacyCivicWcVendorConfigs();
    await migrateWcVendorOperationAssignments();
    // Every wc-vendors config needs a subsidiary row (the generic search
    // inner-joins it). Backfill pre-existing configs so they don't vanish.
    await backfillWcVendorSubsidiaries();
  });
  logger.info("Webclient-vendor configurations initialized", { source: "startup" });

  // Wire the shared plugin-config cache's invalidation subscription before any
  // config writes matter. The cache is generic (per-kind) and lazy; this only
  // registers its single PLUGIN_CONFIG_SAVED listener.
  {
    const { initializePluginConfigCache, invalidateAllPluginConfigCaches } = await import(
      "./plugins/_core/plugin-config-cache"
    );
    initializePluginConfigCache();
    onComponentCacheChange(invalidateAllPluginConfigCaches);
  }
  logger.info("Plugin-config cache initialized", { source: "startup" });

  // Every event-notifier config needs a subsidiary row (the generic search
  // inner-joins it). Backfill pre-existing configs, then subscribe the
  // dispatcher to the bus so fired events fan out to enabled configs.
  {
    const { backfillEventNotifierSubsidiaries } = await import(
      "./plugins/event-notifier"
    );
    const { initializeEventNotifierDispatcher } = await import(
      "./plugins/event-notifier/dispatcher"
    );
    const { migrateNotifierTemplateTokens } = await import(
      "./plugins/event-notifier/template-token-migrations"
    );
    await runOrDeferStartupOperation("event-notifier-config-reconciliation", async () => {
      await backfillEventNotifierSubsidiaries();
      // Custom templates are stored verbatim and rendered verbatim, so a
      // renamed token root has to be rewritten in the stored data too.
      await migrateNotifierTemplateTokens();
    });
    initializeEventNotifierDispatcher();
  }
  logger.info("Event-notifier dispatcher initialized", { source: "startup" });

  // Initialize dispatch notifications
  initDispatchNotifications();
  logger.info("Dispatch notifications initialized", { source: "startup" });

  // Register cron plugins (kind + adapter + self-registering plugin imports)
  initializeCronPluginSystem();
  logger.info("Cron plugins registered", { source: "startup" });

  // Oneoff registrations are available before singleton config seeding. Only
  // stale, heartbeat-less executions are marked interrupted; nothing resumes.
  const { initializeOneoffPluginSystem } = await import("./plugins/system/oneoff");
  initializeOneoffPluginSystem();
  const { interruptStaleOneoffRuns } = await import("./plugins/system/oneoff/runner");
  await runOrDeferStartupOperation("oneoff-stale-run-reconciliation", async () => {
    await interruptStaleOneoffRuns();
  });
  logger.info("Oneoff plugins registered", { source: "startup" });

  // Register denorm plugins (kind + adapter + self-registering plugin imports)
  initializeDenormPluginSystem();
  logger.info("Denorm plugins registered", { source: "startup" });

  // Register worker-list plugins (kind + adapter + self-registering plugin imports)
  {
    const { initializeWorkerListPluginSystem } = await import("./plugins/worker-list");
    initializeWorkerListPluginSystem();
  }
  logger.info("Worker-list plugins registered", { source: "startup" });

  // Register data-retention plugins (kind + adapter + self-registering plugin imports)
  initializeDataRetentionPluginSystem();
  logger.info("Data-retention plugins registered", { source: "startup" });

  // Register system-status plugins (kind + self-registering plugin imports;
  // no config adapter — results are in-memory only)
  initializeSystemStatusPluginSystem();
  logger.info("System status plugins registered", { source: "startup" });

  // Register wizards as the sixth plugin kind (self-registering plugin imports)
  initializeWizardPluginSystem();
  logger.info("Wizard plugins registered", { source: "startup" });

  // Register menu plugins (pluggable main navigation)
  initializeMenuPluginSystem();
  logger.info("Menu plugins registered", { source: "startup" });

  // Register token plugins (chained template tokens; kind + self-registering
  // plugin imports, no config adapter)
  initializeTokenPluginSystem();
  logger.info("Token plugins registered", { source: "startup" });

  // Register flood events
  initializeFloodPluginSystem();
  logger.info("Flood plugins registered", { source: "startup" });

  // Seed singleton plugin configs (e.g. cron jobs) that have no config row yet
  await runOrDeferStartupOperation("singleton-plugin-config-bootstrap", async () => {
    await migrateLegacyFloodConfigs();
    await bootstrapSingletonPluginConfigs();
  });
  logger.info("Singleton plugin configs bootstrapped", { source: "startup" });

  // Guarantee the admin account described by LOCAL_AUTH_EMAIL /
  // LOCAL_AUTH_PASSWORD_HASH exists, is active, can administer and carries
  // that password (no-op when either is unset). Must run after migrations and
  // before auth setup so the credential is usable on the very first login.
  {
    const { ensureLocalAdminAccount } = await import("./auth/local-seed");
    await runOrDeferStartupOperation("local-admin-account-reconciliation", async () => {
      const report = await ensureLocalAdminAccount();
      if (report.failure) {
        throw new Error(`Local admin account reconciliation failed: ${report.failure}`);
      }
    });
  }

  // Refresh before auth/authorization and sync-only plugin gates on either API role.
  // A stale process must not accept/refuse traffic using an old component selection.
  app.use("/api", refreshComponentStateForApi);

  // Browser sessions and the application API belong to api-user. Web-service
  // credentials use their own authentication middleware and do not need this.
  if (roles.has("api-user")) {
    const { setupAuth } = await import("./auth");
    await setupAuth(app);
    logger.info("Authentication system initialized", { source: "startup" });
  }

  // Both backend roles retain request context for audit/logging behavior.
  // Must run after setupAuth (so req.user and session are populated) and
  // before application route modules (including entity-access).
  app.use(captureRequestContext);

  if (roles.has("api-user")) {
    registerEntityAccessModule(app, storage);
    logger.info("Entity access module registered", { source: "startup" });

    const { registerRoutes } = await import("./routes");
    await registerRoutes(app, server);
  }
  // api-user also needs the dispatcher for its local-only admin test. The
  // ownership guard lets only loopback requests with this process's private
  // test token reach it when api-ws is not an assigned traffic role.
  if (roles.has("api-ws") || roles.has("api-user")) {
    registerWebServiceDispatcher(app);
  }

  // Startup is over, so the set of declared catalogs is final. Anything
  // registering after this point is a module that failed to load in the
  // startup sequence, not a late arrival to accommodate.
  registerPluginCatalogs();
  closeCatalogRegistration();
  logger.info("Catalog registration closed", { source: "startup" });

  // User API owns browser socket sessions and application background work.
  // api-ws-only containers never initialize either singleton.
  cronScheduler.setOwnership(roles.has("api-user"));
  if (roles.has("api-user")) {
    const { getSession } = await import("./auth");
    const sessionMiddleware = getSession();
    initializeWebSocket(server, sessionMiddleware);
    logger.info("WebSocket server initialized", { source: "startup" });

    await runOrDeferStartupOperation("cron-scheduler-start", async () => {
      await cronScheduler.start();
      const { getCronExecutionPolicy } = await import("./plugins/system/cron/execution-policy");
      const policy = getCronExecutionPolicy();
      logger.info(policy.allowed ? "Cron scheduler started" : "Cron scheduler suppressed", {
        source: "startup",
        cronExecutionAllowed: policy.allowed,
        cronExecutionConfiguration: policy.configuredValue,
        reason: policy.reason,
      });
    });
  }

  // One infrastructure watcher in every backend role, independent of plugin cron.
  const { initializeConfigurationCoherency } = await import("./services/configuration-cache-registry");
  await initializeConfigurationCoherency(roles.has("api-user"));

  for (const contribution of componentStartups) await contribution.start?.({ roles });

  // Register error handling middleware AFTER routes to catch route errors
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = isHttpBodyPrivate(res)
      ? "Request could not be completed"
      : err.message || "Internal Server Error";

    // Log the error with Winston
    logger.error(`Error: ${message}`, {
      source: "express",
      statusCode: status,
      ...(!isHttpBodyPrivate(res) ? { error: err.stack || err.toString() } : {}),
      url: isHttpBodyPrivate(res) ? _req.path : redactSensitiveUrlQuery(_req.url),
      method: _req.method,
      headersSent: res.headersSent,
    });

    // If headers were already sent (e.g. async Set-Cookie raced with the
    // response writer), writing a JSON body throws and falls through to
    // Express's default handler — which emits a plain-text "Internal Server
    // Error" page. End the connection cleanly instead.
    if (res.headersSent) {
      try {
        res.end();
      } catch {
        // ignore
      }
      return;
    }

    // Includes body/session parser failures before presentation admission.
    // Do not echo submitted identity data or store errors into the browser.
    res.status(status).json({ message: "Request could not be completed." });
  });
}

/**
 * Production entry helper: run the shared bootstrap sequence, serve the
 * pre-built static frontend, then signal readiness. Used by
 * `server/production-entry.ts`. Dev (`server/index.ts`) calls
 * `bootstrapApp` directly so it can wire up Vite instead.
 */
export async function startApp(
  app: Express,
  server: Server,
  roles: ResolvedServiceRoles,
  onReady: () => void,
): Promise<void> {
  if (roles.has("api-user") || roles.has("api-ws")) {
    await bootstrapApp(app, server, roles);
  }

  if (roles.has("static")) serveStatic(app);

  onReady();
  logger.info("Application fully initialized and ready", { source: "startup" });
}
