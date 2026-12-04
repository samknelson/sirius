import {
  getContainerFacts
} from "./chunk-QWNFATDL.js";
import {
  getLocalProcessReporter
} from "./chunk-2JVR6DWH.js";
import {
  SEMAPHORE_STATUS_LIMIT,
  init_semaphores,
  semaphoreStorage
} from "./chunk-TQVA6LMP.js";
import {
  getPublicBaseUrl,
  init_url_builder
} from "./chunk-CQURKYEQ.js";
import {
  getSystemMode,
  init_system_mode
} from "./chunk-YLBNOKLY.js";
import {
  PluginRegistry,
  init_registry as init_registry2
} from "./chunk-ZCCRDS4B.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createProcessesStorage,
  init_processes,
  init_processes2,
  processReportingStatus
} from "./chunk-23KCD6S2.js";
import {
  init_utils
} from "./chunk-VFQKRVXE.js";
import {
  init_kinds,
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  getFileSystemProvider,
  init_registry,
  listFileSystemConfigs
} from "./chunk-VFJF2TO2.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getBootIdentity,
  init_boot_identity
} from "./chunk-I4TRMMGS.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  addDaysYmd,
  formatDurationMs,
  getTodayYmd,
  init_date
} from "./chunk-FJFQW5GF.js";

// server/plugins/system/status/registry.ts
init_registry2();
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden,
    needsReadOnlyDb: p.needsReadOnlyDb
  };
}
function pluginToManifestEntry(p) {
  return {
    ...pluginToMetadata(p),
    scanMode: p.scanMode ?? "scan-and-cache"
  };
}
var systemStatusPluginRegistry = new PluginRegistry({
  kind: "system-status",
  getMetadata: pluginToMetadata,
  toManifestEntry: pluginToManifestEntry
});
function registerSystemStatusPlugin(plugin) {
  systemStatusPluginRegistry.register(plugin);
}

// server/plugins/system/status/collector.ts
init_logger();

// server/plugins/system/status/types.ts
var STATUS_PRIORITIES = ["info", "notice", "warning", "error"];
var DEFAULT_SCAN_TIMEOUT_MS = 1e4;

// server/plugins/system/status/collector.ts
var SERVICE = "system-status";
var results = /* @__PURE__ */ new Map();
var inFlight = /* @__PURE__ */ new Map();
function worstPriority(messages) {
  let worst = 0;
  for (const m of messages) {
    const rank = STATUS_PRIORITIES.indexOf(m.priority);
    if (rank > worst) worst = rank;
  }
  return STATUS_PRIORITIES[worst];
}
function isImmediate(plugin) {
  return plugin.scanMode === "immediate";
}
async function runScan(plugin) {
  const started = Date.now();
  const timeoutMs = plugin.timeoutMs ?? DEFAULT_SCAN_TIMEOUT_MS;
  let messages;
  try {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Scan timed out after ${timeoutMs}ms`)),
        timeoutMs
      );
    });
    try {
      const scanned = await Promise.race([plugin.scan(), timeout]);
      messages = Array.isArray(scanned) ? scanned : [];
      if (messages.length === 0) {
        messages = [
          {
            priority: "warning",
            title: "Scan returned no messages",
            details: `Plugin '${plugin.id}' completed but reported nothing.`
          }
        ];
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logger.warn(`System status scan failed for '${plugin.id}': ${msg}`, {
      service: SERVICE,
      pluginId: plugin.id
    });
    messages = [
      {
        priority: "error",
        title: "Scan failed",
        details: msg
      }
    ];
  }
  const result = {
    pluginId: plugin.id,
    messages,
    scannedAt: (/* @__PURE__ */ new Date()).toISOString(),
    durationMs: Date.now() - started
  };
  if (!isImmediate(plugin)) {
    results.set(plugin.id, result);
  }
  return result;
}
function scanShared(plugin) {
  const existing = inFlight.get(plugin.id);
  if (existing) return existing;
  const promise = runScan(plugin).finally(() => {
    inFlight.delete(plugin.id);
  });
  inFlight.set(plugin.id, promise);
  return promise;
}
function toEntry(plugin, result) {
  return {
    id: plugin.id,
    name: plugin.name,
    description: plugin.description,
    canRescan: !isImmediate(plugin),
    hasDetails: typeof plugin.details === "function",
    worstPriority: worstPriority(result.messages),
    result
  };
}
async function collectStatus(plugins) {
  const entries = await Promise.all(
    plugins.map(async (plugin) => {
      const cached = isImmediate(plugin) ? void 0 : results.get(plugin.id);
      const result = cached ?? await scanShared(plugin);
      return toEntry(plugin, result);
    })
  );
  return entries;
}
async function rescanPlugin(plugin) {
  const result = await scanShared(plugin);
  return toEntry(plugin, result);
}
async function rescanAll(plugins) {
  const entries = await Promise.all(
    plugins.map(async (plugin) => {
      const result = await scanShared(plugin);
      return toEntry(plugin, result);
    })
  );
  return entries;
}
async function getPluginDetails(plugin) {
  if (typeof plugin.details !== "function") {
    throw new Error(`Plugin '${plugin.id}' does not support details`);
  }
  const timeoutMs = plugin.timeoutMs ?? DEFAULT_SCAN_TIMEOUT_MS;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Details timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  try {
    return await Promise.race([plugin.details(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// server/plugins/system/status/index.ts
init_logger();
init_kinds();

// server/plugins/system/status/plugins/uptime.ts
init_utils();
var bootedAt = new Date(Date.now() - process.uptime() * 1e3);
registerSystemStatusPlugin({
  id: "uptime",
  name: "Uptime",
  description: "When this server process started.",
  // Cheap to compute and its answer changes every minute — recompute on
  // every collect instead of caching a stale "Up 0m".
  scanMode: "immediate",
  async scan() {
    return [
      {
        priority: "info",
        title: `Up ${formatDurationMs(Date.now() - bootedAt.getTime())}`,
        details: `Server process started at ${bootedAt.toISOString()}.`
      }
    ];
  }
});

// server/plugins/system/status/plugins/process.ts
init_boot_identity();
init_processes2();
init_processes();
registerSystemStatusPlugin({
  id: "process",
  name: "Responding process",
  description: "Local process observations, not fleet health or service readiness.",
  scanMode: "immediate",
  async scan() {
    const boot = getBootIdentity();
    const local = getLocalProcessReporter();
    const messages = [{
      priority: "info",
      title: `Process ${boot.bootId}`,
      details: `Name: ${local?.identity.name ?? "(unnamed)"}. Roles: ${local?.identity.roles.join(", ") ?? "unavailable"}. Started: ${boot.startedAt}. Heartbeat freshness is not readiness or fleet health.`,
      link: { href: "/config/processes", label: "View processes" }
    }];
    try {
      const row = await createProcessesStorage().get(boot.bootId);
      messages.push(row ? {
        priority: "info",
        title: row.endedTs ? "End recorded" : processReportingStatus(row.updatedTs),
        details: `Registered startup: ${row.startedTs.toISOString()}. Last heartbeat: ${row.updatedTs.toISOString()}.`
      } : {
        priority: "notice",
        title: "Registration absent",
        details: "This process has no registry row. Registration may be pending, failed, or retention-purged; reporting retries automatically."
      });
    } catch {
      messages.push({ priority: "notice", title: "Registration unavailable", details: "The registry could not be read. This does not establish process or service health." });
    }
    if (local?.writeFailed) messages.push({
      priority: "notice",
      title: "Last lifecycle write failed",
      details: `Last successful local heartbeat: ${local.lastSuccess?.toISOString() ?? "none"}. Retrying while this process runs.`
    });
    return messages;
  }
});

// server/plugins/system/status/plugins/semaphores.ts
init_semaphores();
function describe(entry) {
  const owner = entry.ownerProcessId ? `Owner boot identity: ${entry.ownerProcessId}. Name: ${entry.ownerName ?? "(unavailable)"}. Process telemetry: ${entry.ownerTelemetry}.` : "No owner.";
  return `${owner} Lease expiry (database clock, UTC): ${entry.expiresAt?.toISOString() ?? "none"}.`;
}
function notes(snapshot2) {
  const messages = [{
    priority: "info",
    title: `Database observation: ${snapshot2.observedAt.toISOString()}`,
    details: "Read-only snapshot, not a live guarantee. Lease state uses the database clock, not process heartbeats. Missing, stale, ended, or purged process telemetry does not revoke a lease. An expired lease does not prove old work stopped.",
    link: { href: "/config/processes", label: "View process telemetry" }
  }];
  if (snapshot2.truncated) messages.push({
    priority: "notice",
    title: `Showing the first ${SEMAPHORE_STATUS_LIMIT} resources`,
    details: "More semaphore resources exist. The scheduler resource is shown first; remaining resources are ordered by key."
  });
  if (!snapshot2.entries.length) messages.push({
    priority: "info",
    title: "No semaphore resources recorded",
    details: "No ownership is recorded in this snapshot. This does not establish whether processes or jobs are running."
  });
  return messages;
}
var semaphoreStatusPlugin = {
  id: "semaphores",
  name: "Cron scheduling and job ownership",
  description: "Current semaphore leases: cron:scheduler owns automatic scheduling; cron:execution:<job> owns a job's execution lease.",
  scanMode: "immediate",
  async scan() {
    const snapshot2 = await semaphoreStorage.status();
    return [
      ...notes(snapshot2),
      ...snapshot2.entries.map((entry) => ({
        priority: entry.state === "expired" ? "notice" : "info",
        title: `${entry.key}: ${entry.state}`,
        details: describe(entry)
      }))
    ];
  },
  async details() {
    const snapshot2 = await semaphoreStorage.status();
    return {
      groups: [
        { title: "Snapshot", rows: notes(snapshot2).map((message) => ({
          label: message.title,
          description: message.details,
          priority: message.priority
        })) },
        { title: "Semaphore resources", rows: snapshot2.entries.map((entry) => ({
          label: entry.key,
          badges: [entry.state],
          value: describe(entry),
          priority: entry.state === "expired" ? "notice" : "info"
        })) }
      ]
    };
  }
};
registerSystemStatusPlugin(semaphoreStatusPlugin);

// server/plugins/system/status/plugins/user-activity.ts
var DAY_MS = 24 * 60 * 60 * 1e3;
registerSystemStatusPlugin({
  id: "user.activity",
  name: "User Activity",
  description: "Total users, users who logged in recently, and currently active sessions.",
  // Three cheap COUNT queries whose answers drift constantly — recompute on
  // every collect instead of caching.
  scanMode: "immediate",
  async scan() {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const now = Date.now();
    const [totalUsers, loggedIn24h, loggedIn48h, activeSessions] = await Promise.all([
      storage2.users.countUsers(),
      storage2.users.countUsersLoggedInSince(new Date(now - DAY_MS)),
      storage2.users.countUsersLoggedInSince(new Date(now - 2 * DAY_MS)),
      storage2.sessions.countActiveSessions()
    ]);
    const messages = [
      {
        priority: "info",
        title: `${totalUsers} active user${totalUsers === 1 ? "" : "s"}, ${loggedIn24h} logged in within 24h`,
        details: `Active user accounts: ${totalUsers}. Distinct users who logged in within the last 24 hours: ${loggedIn24h}. Active (unexpired) sessions: ${activeSessions} \u2014 note sessions last up to a week, so this counts anyone with a live cookie, not just recent logins.`
      }
    ];
    if (loggedIn48h === 0) {
      messages.push({
        priority: "notice",
        title: "No user logins in the last 48 hours",
        details: "No user account has a recorded login within the last 48 hours."
      });
    }
    return messages;
  }
});

// server/plugins/system/status/plugins/instance.ts
init_storage();
init_url_builder();
registerSystemStatusPlugin({
  id: "instance",
  name: "Instance",
  description: "Basic information about this instance: site name and public URL.",
  // Thin wrapper over existing lookups — cheap, always informational, no
  // point caching or offering a rescan button.
  scanMode: "immediate",
  async scan() {
    const siteNameVar = await storage.variables.getByName("site_name");
    const siteName = siteNameVar && typeof siteNameVar.value === "string" && siteNameVar.value.trim() !== "" ? siteNameVar.value : void 0;
    const url = getPublicBaseUrl();
    return [
      {
        priority: "info",
        title: `Site name: ${siteName ?? "not set"}`,
        details: siteName ? void 0 : 'The "site_name" variable is not set.'
      },
      {
        priority: "info",
        title: `URL: ${url ?? "not available"}`,
        details: url ? void 0 : "No public URL is configured (set PUBLIC_URL; on Replit the platform domains are used automatically)."
      }
    ];
  }
});

// server/plugins/system/status/plugins/container.ts
function obfuscateArn(arn) {
  const parts = arn.split(":");
  if (parts.length < 6) return arn;
  parts[4] = "\u2022".repeat(6);
  return parts.join(":");
}
function supervisionMessage(facts) {
  if (facts.supervised === true) {
    return {
      priority: "info",
      title: "Supervised: a replacement process would be started",
      details: facts.supervisionReason
    };
  }
  return {
    priority: "notice",
    title: "Supervision could not be established",
    details: facts.supervisionReason
  };
}
registerSystemStatusPlugin({
  id: "container",
  name: "Container Information",
  description: "What this process can determine about where it is running: platform, container evidence, process identity, and task metadata where one is available.",
  scanMode: "scan-and-cache",
  timeoutMs: 5e3,
  async scan() {
    const facts = await getContainerFacts();
    const messages = [];
    if (facts.platform === "unknown") {
      messages.push({
        priority: "notice",
        title: "Platform: could not be determined",
        details: "No container marker, control-group entry or platform environment variable identified where this process is running."
      });
    } else {
      messages.push({
        priority: "info",
        title: `Platform: ${facts.platformLabel}`,
        details: facts.confidence === "high" ? "Identified from a platform-injected environment variable." : "Inferred from container evidence; no orchestrator identified itself."
      });
    }
    messages.push({
      priority: "info",
      title: facts.isPid1 ? "This process is the container's entry process" : `This process is not the entry process (process ${facts.pid})`,
      details: facts.isPid1 ? "Ending this process ends the container." : "Ending this process may not end the container, so a supervisor may never notice."
    });
    messages.push(supervisionMessage(facts));
    if (facts.ecs) {
      if (facts.ecs.reachable && facts.ecs.metadata) {
        const { cluster, family, revision } = facts.ecs.metadata;
        messages.push({
          priority: "info",
          title: `Task: ${family ?? "unknown family"}:${revision ?? "?"}`,
          details: `Cluster ${cluster ?? "unknown"}.`
        });
      } else {
        messages.push({
          priority: "info",
          title: "Task metadata: could not be determined",
          details: facts.ecs.reason ?? "The task metadata service could not be reached."
        });
      }
    }
    if (facts.siblingInstancesPossible === true) {
      messages.push({
        priority: "notice",
        title: "Other instances may be serving alongside this one",
        details: facts.siblingReason
      });
    }
    return messages;
  },
  async details() {
    const facts = await getContainerFacts();
    const platformRows = [
      {
        label: "Platform",
        description: "Where this process appears to be running.",
        value: facts.platformLabel,
        badges: [`${facts.confidence} confidence`],
        priority: facts.platform === "unknown" ? "notice" : "info"
      },
      {
        label: "In a container",
        description: "Whether container evidence was found on this filesystem.",
        value: facts.inContainer === null ? "could not be determined" : facts.inContainer ? "yes" : "no"
      },
      {
        label: "Container runtime",
        description: "Runtime named by this process's control-group membership.",
        value: facts.containerRuntimeHint ?? "none identified"
      },
      {
        label: "Supervision",
        description: "Whether anything would start a replacement if this process exited.",
        value: facts.supervised === null ? "could not be determined" : facts.supervised ? "yes" : "no",
        priority: facts.supervised === true ? "info" : "notice"
      },
      {
        label: "Reason",
        value: facts.supervisionReason
      },
      {
        label: "Other instances possible",
        description: "Whether this application may be served by more than one process.",
        value: facts.siblingInstancesPossible === null ? "could not be determined" : facts.siblingInstancesPossible ? "yes" : "no"
      },
      {
        label: "Reason",
        value: facts.siblingReason
      }
    ];
    const processRows = [
      {
        label: "Process id",
        description: "1 means this process is the container's entry process.",
        value: String(facts.pid)
      },
      { label: "Node version", value: facts.nodeVersion },
      {
        label: "Operating system",
        value: `${facts.osPlatform} ${facts.osRelease}`
      },
      {
        label: "Host name",
        description: "Obfuscated \u2014 under most orchestrators this is a fragment of the task or pod id.",
        // The host name is the container id under Docker and ECS: not a
        // secret, but not something to publish in full either.
        value: facts.hostname.length > 4 ? `${facts.hostname.slice(0, 4)}${"\u2022".repeat(Math.min(8, facts.hostname.length - 4))}` : facts.hostname
      }
    ];
    const evidenceRows = facts.evidence.map((item) => ({
      label: item.label,
      description: item.supports,
      value: item.finding
    }));
    const groups = [
      { title: "Platform", rows: platformRows },
      { title: "Evidence", rows: evidenceRows },
      { title: "This process", rows: processRows }
    ];
    if (facts.ecs) {
      const ecsRows = [];
      if (facts.ecs.reachable && facts.ecs.metadata) {
        const meta = facts.ecs.metadata;
        ecsRows.push(
          { label: "Cluster", value: meta.cluster ?? "not reported" },
          { label: "Task family", value: meta.family ?? "not reported" },
          { label: "Task revision", value: meta.revision ?? "not reported" },
          {
            label: "Task ARN",
            description: "Obfuscated \u2014 the AWS account id is hidden.",
            value: meta.taskArn ? obfuscateArn(meta.taskArn) : "not reported"
          },
          { label: "Launch type", value: meta.launchType ?? "not reported" },
          { label: "Availability zone", value: meta.availabilityZone ?? "not reported" },
          {
            label: "Status",
            value: `${meta.knownStatus ?? "unknown"} (desired ${meta.desiredStatus ?? "unknown"})`
          }
        );
      } else {
        ecsRows.push({
          label: "Task metadata",
          description: facts.ecs.reason,
          value: "could not be determined",
          priority: "notice"
        });
      }
      groups.push({ title: "ECS task", rows: ecsRows });
    }
    groups.push({
      title: "Gathered",
      rows: [
        {
          label: "At",
          description: "When these facts were collected.",
          value: facts.gatheredAt
        }
      ]
    });
    return { groups };
  }
});

// server/plugins/system/status/plugins/system-mode.ts
init_system_mode();
registerSystemStatusPlugin({
  id: "system.mode",
  name: "System Mode",
  description: "The current system mode (dev, test, live, or maintenance).",
  // Thin wrapper over the existing system-mode lookup — cheap and always
  // informational, so recompute on every collect.
  scanMode: "immediate",
  async scan() {
    const mode = await getSystemMode();
    return [
      {
        // Maintenance mode locks all database writes — surface it loudly.
        priority: mode === "maintenance" ? "warning" : "info",
        title: `System mode: ${mode}`
      }
    ];
  }
});

// server/plugins/system/status/plugins/database-connection.ts
import { sql } from "drizzle-orm";
init_env_registry();
function describeConnection() {
  const url = getEnvironmentVariable("DATABASE_URL");
  if (!url) return "DATABASE_URL is not set";
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const override = getEnvironmentVariable("DATABASE_DRIVER");
    const driver = override === "neon" || override === "pg" ? override : host.endsWith(".neon.tech") || host.includes(".neon.") ? "neon" : "pg";
    const dbName = parsed.pathname.replace(/^\//, "") || "(unnamed)";
    const port = parsed.port ? `:${parsed.port}` : "";
    return `driver=${driver}, host=${host}${port}, database=${dbName}`;
  } catch {
    return "DATABASE_URL is set but could not be parsed";
  }
}
registerSystemStatusPlugin({
  id: "database.connection",
  name: "Database Connection",
  description: "Verifies the database is reachable and reports driver and host info.",
  needsReadOnlyDb: true,
  async scan() {
    const info = describeConnection();
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    try {
      await storage2.readOnly.query(async (client) => {
        await client.execute(sql`SELECT 1`);
      });
      return [
        {
          priority: "info",
          title: "Connected",
          details: info
        }
      ];
    } catch (error) {
      return [
        {
          priority: "error",
          title: "Database connection failed",
          details: `${info} \u2014 ${error instanceof Error ? error.message : String(error)}`
        }
      ];
    }
  }
});

// server/plugins/system/status/plugins/core-migrations.ts
var WATERMARK_NOTE = "The database version is a watermark, not per-script execution history. Covered scripts may have been bypassed by fresh-schema initialization or operator recovery; individual execution times and success/failure history are not recorded.";
var BUILD_NOTE = "Only core scripts registered in this running build are known. An older deployment cannot detect scripts that were never deployed. Component-specific migrations are not included.";
async function snapshot() {
  const [{ storage: storage2 }, { getMigrations }] = await Promise.all([
    import("./storage-MCQFE7ZS.js"),
    import("./migration-runner-4A4T5YQ2.js")
  ]);
  const variable = await storage2.variables.getByName("migrations_version");
  const migrations = getMigrations().sort((a, b) => b.version - a.version);
  const raw = variable?.value;
  const version = typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
  const databaseLabel = !variable ? "Missing migrations_version" : version === null ? "Invalid migrations_version (expected a non-negative integer)" : String(version);
  const highest = migrations[0]?.version ?? null;
  const pending = version === null ? null : migrations.filter((m) => m.version > version);
  return { migrations, version, databaseLabel, highest, pending };
}
function summary(state) {
  const { version, databaseLabel, highest, pending } = state;
  const messages = [{
    priority: version === null || highest === null || version !== highest ? "warning" : "info",
    title: version === null ? databaseLabel : highest === null ? "No core migration scripts registered in this build" : version < highest ? "Database migration version is behind this running build" : version > highest ? "Database migration version is ahead of this running build" : "Database migration version matches this running build",
    details: `Database version: ${databaseLabel}. Latest registered core version in this build: ${highest ?? "none"}. Pending core migrations: ${pending?.length ?? "unknown"}.`
  }];
  if (pending?.length) {
    messages.push({
      priority: "warning",
      title: `${pending.length} pending core migration(s)`,
      details: pending.map((m) => `${m.version}: ${m.name}`).join("\n")
    });
  }
  if (highest === null && version === null) {
    messages.push({ priority: "warning", title: "No core migration scripts registered in this build" });
  }
  messages.push({ priority: "info", title: "How to interpret this report", details: `${WATERMARK_NOTE}
${BUILD_NOTE}` });
  return messages;
}
var coreMigrationStatusPlugin = {
  id: "database.core-migrations",
  name: "Core Migrations",
  description: "Compares the recorded database migration version with core scripts registered in this running build.",
  scanMode: "immediate",
  needsReadOnlyDb: true,
  async scan() {
    return summary(await snapshot());
  },
  async details() {
    const state = await snapshot();
    return {
      groups: [
        {
          title: "Core migration status",
          rows: summary(state).map((message) => ({
            label: message.title,
            description: message.details,
            priority: message.priority
          }))
        },
        {
          title: "Five highest-numbered registered core scripts",
          rows: state.migrations.slice(0, 5).map((migration) => ({
            label: `${migration.version}: ${migration.name}`,
            description: migration.description,
            value: state.version === null ? "Unknown \u2014 database version unavailable" : migration.version <= state.version ? "Covered by database version" : "Pending",
            priority: state.version === null || migration.version > state.version ? "warning" : "info"
          }))
        }
      ]
    };
  }
};
registerSystemStatusPlugin(coreMigrationStatusPlugin);

// server/plugins/system/status/plugins/database-disk.ts
import { sql as sql2 } from "drizzle-orm";
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
registerSystemStatusPlugin({
  id: "database.disk",
  name: "Database Storage",
  description: "Table count and total database storage usage.",
  needsReadOnlyDb: true,
  async scan() {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const { tableCount, sizeBytes } = await storage2.readOnly.query(
      async (client) => {
        const tables = await client.execute(
          sql2`SELECT count(*)::int AS table_count
              FROM information_schema.tables
              WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
        );
        const size = await client.execute(
          sql2`SELECT pg_database_size(current_database())::bigint AS size_bytes`
        );
        const tableRow = tables.rows?.[0];
        const sizeRow = size.rows?.[0];
        return {
          tableCount: Number(tableRow?.table_count ?? NaN),
          sizeBytes: Number(sizeRow?.size_bytes ?? NaN)
        };
      }
    );
    return [
      {
        priority: "info",
        title: `${Number.isFinite(tableCount) ? tableCount : "?"} tables, ${formatBytes(sizeBytes)} used`,
        details: `The database contains ${Number.isFinite(tableCount) ? tableCount : "an unknown number of"} tables using ${formatBytes(sizeBytes)} of storage.`
      }
    ];
  }
});

// server/plugins/system/status/plugins/filesystems.ts
init_registry();
registerSystemStatusPlugin({
  id: "filesystems",
  name: "Filesystems",
  description: "Checks every configured filesystem (from the FILESYSTEMS environment variable) is reachable.",
  async scan() {
    const configs = listFileSystemConfigs();
    if (configs.length === 0) {
      return [
        {
          priority: "notice",
          title: "No filesystems configured",
          details: "The FILESYSTEMS environment variable defines no filesystems. File features are unavailable."
        }
      ];
    }
    const messages = [];
    for (const config of configs) {
      try {
        const provider = getFileSystemProvider(config.id);
        await provider.stat(".system-status-probe");
        messages.push({
          priority: "info",
          title: `${config.id}: working`,
          details: `Provider '${config.provider}' responded to a stat probe.`
        });
      } catch (error) {
        messages.push({
          priority: "error",
          title: `${config.id}: failing`,
          details: `Provider '${config.provider}' probe failed \u2014 ${error instanceof Error ? error.message : String(error)}`
        });
      }
    }
    return messages;
  }
});

// server/plugins/system/status/plugins/wc-usage.ts
init_date();
var WINDOW_DAYS = 30;
function resolveWindow() {
  const end = getTodayYmd();
  return { start: addDaysYmd(end, -(WINDOW_DAYS - 1)), end };
}
function plural(calls) {
  return calls === 1 ? "call" : "calls";
}
function windowPhrase(start, end) {
  return `over the ${WINDOW_DAYS} days from ${start} through ${end}, inclusive`;
}
registerSystemStatusPlugin({
  id: "webclient.usage",
  name: "Web Service Usage",
  description: "Outbound calls to external web services over the last 30 days, per service.",
  // The counts only move when we call somebody, and the answer is a
  // report rather than a liveness probe — hold it until an explicit rescan.
  scanMode: "scan-and-cache",
  async scan() {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const { start, end } = resolveWindow();
    const services = await storage2.wcStats.countsByService({ start, end });
    if (services.length === 0) {
      return [
        {
          priority: "info",
          title: `No outbound web service calls (${start} to ${end})`,
          details: `No external web service was called ${windowPhrase(start, end)}.`
        }
      ];
    }
    return services.slice().sort((a, b) => b.calls - a.calls || a.service.localeCompare(b.service)).map((row) => ({
      priority: "info",
      // Self-describing on its own: a monitor reading this one line knows
      // the service, the count and the days it covers.
      title: `${row.service}: ${row.calls} outbound ${plural(row.calls)} (${start} to ${end})`,
      details: `Service '${row.service}' made ${row.calls} outbound ${plural(row.calls)} ${windowPhrase(start, end)}.`
    }));
  },
  /**
   * The per-request-type drill-down. Never invoked by the collector and never
   * cached, so nothing here is visible to a monitoring consumer — anything
   * that must be machine-visible belongs in a scan message.
   */
  async details() {
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const { start, end } = resolveWindow();
    const counts = await storage2.wcStats.countsByServiceType({ start, end });
    if (counts.length === 0) {
      return {
        groups: [
          {
            title: `${start} to ${end}`,
            rows: [
              {
                label: "No calls",
                description: `No external web service was called ${windowPhrase(start, end)}.`
              }
            ]
          }
        ]
      };
    }
    const byService = /* @__PURE__ */ new Map();
    for (const row of counts) {
      let group = byService.get(row.service);
      if (!group) {
        group = { total: 0, types: [] };
        byService.set(row.service, group);
      }
      group.total += row.calls;
      group.types.push({ requestType: row.requestType, calls: row.calls });
    }
    const groups = Array.from(byService, ([service, group]) => ({
      service,
      ...group
    })).sort((a, b) => b.total - a.total || a.service.localeCompare(b.service)).map((entry) => ({
      title: `${entry.service} \u2014 ${entry.total} ${plural(entry.total)} (${start} to ${end})`,
      rows: entry.types.sort((a, b) => b.calls - a.calls || a.requestType.localeCompare(b.requestType)).map((type) => ({
        label: type.requestType,
        value: `${type.calls} ${plural(type.calls)}`
      }))
    }));
    return { groups };
  }
});

// server/plugins/system/status/plugins/sitespecific-t631-client.ts
init_maintenance_flag();
registerSystemStatusPlugin({
  id: "sitespecific.t631.client",
  name: "T631 Client",
  description: "Connection status of the remote T631 service.",
  requiredComponent: "sitespecific.t631.client",
  async scan() {
    const { t631Fetch, isT631ConfigurationError } = await import("./fetch-CPTYGD3Q.js");
    const hostOf = (url) => {
      try {
        return new URL(url).hostname;
      } catch {
        return "(invalid URL)";
      }
    };
    try {
      const result = await t631Fetch("sitespecific.t631.service.ping");
      const host = hostOf(result.request.url);
      if (result.success) {
        return [
          {
            priority: "info",
            title: "T631 service reachable",
            details: `Ping to ${host} succeeded in ${result.durationMs}ms.`
          }
        ];
      }
      return [
        {
          priority: "error",
          title: "T631 service ping failed",
          details: `Ping to ${host} failed${result.response ? ` (HTTP ${result.response.status})` : ""}${result.error ? ` \u2014 ${result.error}` : ""}.`
        }
      ];
    } catch (error) {
      if (isMaintenanceModeError(error)) {
        return [
          {
            priority: "notice",
            title: "T631 service not contacted",
            details: error.message
          }
        ];
      }
      if (isT631ConfigurationError(error)) {
        return [
          {
            priority: "notice",
            title: "T631 client not configured",
            details: error.message
          }
        ];
      }
      return [
        {
          priority: "error",
          title: "T631 service ping failed",
          details: `Ping threw \u2014 ${error instanceof Error ? error.message : String(error)}`
        }
      ];
    }
  }
});

// server/plugins/system/status/index.ts
var kindRegistered = false;
function registerSystemStatusKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "system-status",
    registry: systemStatusPluginRegistry,
    label: "System Status",
    description: "Health checks that scan one aspect of the system each and report prioritized status messages.",
    // Inspecting system internals (database, filesystems, providers) is
    // admin-only infrastructure, like cron and wizards.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id)
  });
  kindRegistered = true;
}
function initializeSystemStatusPluginSystem() {
  registerSystemStatusKind();
  logger.info("System status plugins registered", {
    service: "system-status",
    plugins: systemStatusPluginRegistry.listIds()
  });
}

export {
  systemStatusPluginRegistry,
  collectStatus,
  rescanPlugin,
  rescanAll,
  getPluginDetails,
  initializeSystemStatusPluginSystem
};
