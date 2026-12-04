import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/config/env-registry.ts
function resolvePublicUrl(value) {
  const explicit = value?.trim();
  if (explicit) return canonicalHttpsOrigin(explicit, "PUBLIC_URL");
  const domain = (process.env.REPLIT_DEV_DOMAIN || process.env.REPLIT_DEPLOYMENT_DOMAIN || process.env.REPLIT_DOMAINS?.split(",")[0] || "").trim();
  if (domain) return canonicalHttpsOrigin(domain, "platform domain");
  return PUBLIC_URL_LOCAL_FALLBACK;
}
function canonicalHttpsOrigin(raw, sourceLabel) {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(
      `Invalid public base URL from ${sourceLabel}: "${raw}" cannot be parsed as a URL.`
    );
  }
  const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalhost)) {
    url.protocol = "https:";
  }
  return url.origin;
}
function setEnvironmentVariableOverrideSource(fn) {
  dbOverrideSource = fn;
}
function isEnvironmentVariableOverridable(name) {
  return registry.has(name);
}
function isReleasedValue(value) {
  return value === "" || value === ENV_RELEASE_SENTINEL;
}
function readProcessEnv(name) {
  const value = process.env[name];
  return value === void 0 || isReleasedValue(value) ? void 0 : value;
}
function isEnvironmentVariableSetInProcess(name) {
  return readProcessEnv(name) !== void 0 && !plantedFromOverride.has(name);
}
function isEnvironmentValuePlantedFromOverride(name) {
  return plantedFromOverride.has(name) && readProcessEnv(name) !== void 0;
}
function isEnvironmentVariableReleased(name) {
  const value = process.env[name];
  return value !== void 0 && isReleasedValue(value);
}
function registerEnvironmentVariable(decl) {
  if (!decl.name || typeof decl.name !== "string") {
    throw new Error("registerEnvironmentVariable: declaration requires a non-empty name");
  }
  registry.set(decl.name, { ...decl });
}
function registerEnvironmentVariables(decls) {
  for (const decl of decls) registerEnvironmentVariable(decl);
}
function isEnvironmentVariableSecret(name) {
  const decl = registry.get(name);
  return decl ? decl.secret : true;
}
function isEnvironmentVariableRegistered(name) {
  return registry.has(name);
}
function getEnvironmentVariable(name) {
  const decl = registry.get(name);
  if (!decl) {
    throw new Error(
      `Environment variable "${name}" is not registered. Declare it with registerEnvironmentVariable() (see server/config/env-registry.ts) before reading it.`
    );
  }
  let value = readProcessEnv(name);
  if (value === void 0 && dbOverrideSource && isEnvironmentVariableOverridable(name)) {
    value = dbOverrideSource(name);
  }
  if (decl.transform) value = decl.transform(value);
  const override = overrides.get(name);
  if (override) value = override(value);
  if (decl.required && (value === void 0 || value === "")) {
    throw new Error(
      `Environment variable "${name}" is required but not set (${decl.description}).`
    );
  }
  return value;
}
function getConfiguredEnvironmentValue(name) {
  const decl = registry.get(name);
  if (!decl) {
    throw new Error(
      `Environment variable "${name}" is not registered. Declare it with registerEnvironmentVariable() (see server/config/env-registry.ts) before reading it.`
    );
  }
  const storedValue = dbOverrideSource && isEnvironmentVariableOverridable(name) ? dbOverrideSource(name) : void 0;
  let value = plantedFromOverride.has(name) ? storedValue : readProcessEnv(name) ?? storedValue;
  if (decl.transform) value = decl.transform(value);
  const override = overrides.get(name);
  if (override) value = override(value);
  return value;
}
function getPlatformEnvironmentVariable(name) {
  const decl = registry.get(name);
  if (!decl) {
    throw new Error(
      `Environment variable "${name}" is not registered. Declare it with registerEnvironmentVariable() (see server/config/env-registry.ts) before reading it.`
    );
  }
  let value = readProcessEnv(name);
  if (decl.transform) value = decl.transform(value);
  const override = overrides.get(name);
  if (override) value = override(value);
  return value;
}
function setEnvironmentVariableOverride(name, fn) {
  if (!registry.has(name)) {
    throw new Error(
      `Cannot set override for unregistered environment variable "${name}".`
    );
  }
  if (fn === null) overrides.delete(name);
  else overrides.set(name, fn);
}
function setEnvironmentVariable(name, value, origin) {
  if (!registry.has(name)) {
    throw new Error(
      `Cannot set unregistered environment variable "${name}". Register it first.`
    );
  }
  process.env[name] = value;
  if (origin === "override") plantedFromOverride.add(name);
  else plantedFromOverride.delete(name);
}
function listEnvironmentVariables() {
  return Array.from(registry.values()).map((d) => {
    const envSet = isEnvironmentVariableSetInProcess(d.name);
    const overridable = isEnvironmentVariableOverridable(d.name);
    const overrideValue = !envSet && overridable && dbOverrideSource ? dbOverrideSource(d.name) : void 0;
    const source = envSet ? "environment" : overrideValue !== void 0 ? "override" : null;
    return {
      name: d.name,
      description: d.description,
      secret: d.secret,
      category: d.category,
      required: d.required === true,
      isSet: source !== null,
      source,
      overridable,
      released: isEnvironmentVariableReleased(d.name),
      changeTakesEffect: d.changeTakesEffect ?? null
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
function listPresentEnvironmentVariableNames(predicate) {
  return Object.keys(process.env).filter(predicate).sort();
}
function getRawProcessEnv() {
  return process.env;
}
var PUBLIC_URL_LOCAL_FALLBACK, registry, overrides, dbOverrideSource, ENV_RELEASE_SENTINEL, plantedFromOverride;
var init_env_registry = __esm({
  "server/config/env-registry.ts"() {
    PUBLIC_URL_LOCAL_FALLBACK = "https://localhost:5000";
    registry = /* @__PURE__ */ new Map();
    registry.set("PROCESS_NAME", {
      name: "PROCESS_NAME",
      description: "Optional non-unique process label, captured at backend startup.",
      secret: false,
      category: "core",
      changeTakesEffect: "restart"
    });
    overrides = /* @__PURE__ */ new Map();
    dbOverrideSource = null;
    ENV_RELEASE_SENTINEL = "__UNSET__";
    plantedFromOverride = /* @__PURE__ */ new Set();
    registerEnvironmentVariables([
      { name: "NODE_ENV", description: "Runtime mode: development | production.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "SERVICE_ROLE", description: "Comma-separated runtime traffic roles: static, api-ws, and api-user. Unset enables all roles for the single-process development behavior.", secret: false, category: "core", changeTakesEffect: "restart" },
      // The system time zone. "restart" is the honest classification even though
      // the runtime itself would pick up a mid-process change: cron jobs are
      // already registered against the old zone by the time anyone could edit
      // this, so applying it live would leave the app half-moved. Applied and
      // validated at boot by server/config/system-timezone.ts.
      { name: "TZ", description: "IANA time zone the server runs in (e.g. America/New_York). Determines how every stored timestamp is interpreted, when cron schedules fire, and where the day boundary falls. Unset means the container's zone, normally UTC. WARNING: changing this re-interprets every date already stored.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "PORT", description: "HTTP port the server listens on (default 5000).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DATABASE_URL", description: "PostgreSQL connection URL. Assembled from DB_* parts at boot when absent.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "DATABASE_DRIVER", description: "Force the DB driver: neon | pg (auto-detected from the URL otherwise).", secret: false, category: "core", changeTakesEffect: "restart" },
      // DATABASE_URL assembly parts (ECS/Terraform task definition injects parts,
      // not a full URL — see server/config/assemble-database-url.ts).
      { name: "DB_HOST", description: "Database host (URL assembly part).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_PORT", description: "Database port (URL assembly part).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_NAME", description: "Database name (URL assembly part).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_USER", description: "Database username (URL assembly part).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_USERNAME", description: "Database username, alternate spelling (URL assembly part).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_PASSWORD", description: "Database password (URL assembly part).", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "DB_SECRET", description: "AWS Secrets Manager DB secret: JSON blob or raw password (URL assembly part).", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "DB_SSLMODE", description: "sslmode for the assembled DATABASE_URL (default require).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "DB_IAM_AUTH", description: "Set to 1/true to authenticate to Postgres with short-lived AWS IAM tokens instead of a password (RDS Proxy + rds-db:connect). No DB_PASSWORD/DB_SECRET is required or used.", secret: false, category: "core", changeTakesEffect: "restart" },
      // Read by the RDS token signer under DB_IAM_AUTH. Both MUST be declared even
      // though nothing in this app sets them: getEnvironmentVariable() throws on an
      // unregistered name, so reading an undeclared variable is a crash, not an
      // undefined. ECS injects AWS_REGION into every task; AWS_DEFAULT_REGION is the
      // CLI/SDK fallback and is the one present when running locally.
      { name: "AWS_REGION", description: "AWS region, injected by ECS. Read by the RDS IAM token signer when DB_IAM_AUTH is on; a token cannot be signed without it.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "AWS_DEFAULT_REGION", description: "Fallback AWS region (CLI/SDK convention) used by the RDS IAM token signer when AWS_REGION is absent.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "SESSION_SECRET", description: "Express session signing secret.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "DEVICE_COOKIE_HMAC", description: "Browser identifier signing key (at least 32 UTF-8 bytes). Generated and persisted on first browser use when unset. Independent of login sessions; not a trusted-device credential. Edits, deletion, or rotation require restarting all instances and invalidate old signatures.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "SESSION_TTL", description: "Session time-to-live in milliseconds.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "ALLOW_INSECURE_SESSION_SECRET", description: "Set to 1 to permit the fixed insecure session-secret fallback in non-prod deploys.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "ALLOW_EMPTY_DB_BOOTSTRAP", description: "Set to 1 to let boot create the full schema on a completely empty database.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "ALLOW_DB_PUSH", description: "Set to 1 to permit scripts/db-push.ts to run (guarded: push is hazardous).", secret: false, category: "core" },
      { name: "SKIP_SCHEMA_DRIFT_CHECK", description: "Set to 1 to skip the startup schema-drift boot gate (dev escape hatch).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "SKIP_DIST_FRESHNESS_CHECK", description: "Set to 1 to skip the stale-dist build freshness guard in production entry.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "EXPOSE_BOOT_ERRORS", description: "Set to 1 to render init-failure details (message + stack) and the bring-up report on the boot-status addresses (/health, /boot-status, /api/health, /api/boot-status) and every not-ready response. Without it those still name the boot state and blocker.", secret: false, category: "core", changeTakesEffect: "restart" },
      // Remote diagnosis and repair for a target the operator has no shell on
      // (Task #1301): the only levers they have are environment variables and a
      // redeploy. BRINGUP_REPORT_ONLY is a read-only dry run;
      // MIGRATIONS_RESUME_FROM_VERSION is a one-shot recovery that must never be
      // inferred or left set.
      { name: "BRINGUP_REPORT_ONLY", description: "Set to 1 to boot only far enough to print the schema bring-up report, then stop without running a migration, bootstrapping a schema, or writing any variable.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "MIGRATIONS_RESUME_FROM_VERSION", description: "ONE-SHOT RECOVERY: set the stored core migrations_version to this number at boot, so every registered migration above it runs. Lowering replays them; raising declares them applied so a replay can resume past a migration that will not re-apply. Remove it after a successful boot.", secret: false, category: "core", changeTakesEffect: "restart" },
      // Boot deadlines (Task #1350). One image runs as two services against one
      // database and a rollout restarts both at once, so a booting task both
      // waits for another task's schema bring-up and can be blocked by an
      // unreachable database. Every such wait is bounded: a task that cannot
      // make progress must fail visibly instead of sitting in "initializing"
      // while the load balancer keeps routing to it.
      { name: "DB_CONNECT_TIMEOUT_MS", description: "How long a database connection checkout may take before it fails, in milliseconds (default 15000). Bounds every boot step that needs a connection.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "BRINGUP_LOCK_TIMEOUT_MS", description: "How long a booting task waits for another task's schema bring-up to finish, in milliseconds (default 300000). On expiry the boot fails with blockedOn=bringup-lock rather than waiting indefinitely. This wait cannot be disabled: any value below 1 is refused and the default is used instead \u2014 give a long migration a LARGER number.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "BRINGUP_STEP_TIMEOUT_MS", description: "Deadline for each individual schema bring-up step \u2014 classification, bootstrap, migrations, drift gate \u2014 in milliseconds (default 300000). Raise it for a legitimately long migration; 0 disables it.", secret: false, category: "core", changeTakesEffect: "restart" },
      // "reload": the filesystem registry re-parses this and drops its cached
      // providers when the "Filesystem registry" subsystem is reloaded from the
      // admin Restart & Reload page (Task #1258) — no restart needed.
      { name: "FILESYSTEMS", description: "JSON map of filesystem configs (see server/services/files/config.ts). *_secret settings name further env vars.", secret: false, category: "core", changeTakesEffect: "reload" },
      { name: "WEBCLIENT_VENDOR_ALLOWED_HOSTS", description: "JSON object mapping vendor plugin IDs to objects with required allowedHosts (exact hosts or *.subdomain patterns) and optional boolean allowPrivateAddresses (default false). Replaces manifest defaults; allowedHosts: [] blocks external calls. Private opt-in trusts those hosts on internal networks, but never permits metadata, loopback or link-local addresses. Legacy array entries are rejected; update deployments manually. A deployment value locks the map against in-app overrides.", secret: false, category: "webclient", changeTakesEffect: "immediate" },
      {
        name: "PUBLIC_URL",
        description: "Public base URL (absolute https origin) of this deployment. Explicit value wins; otherwise derived from the Replit platform domains, with a localhost last resort for local development. All base-URL consumers read this ONE variable.",
        secret: false,
        category: "core",
        changeTakesEffect: "immediate",
        transform: resolvePublicUrl
      },
      // Auth (multi-provider) configuration.
      { name: "AUTH_PROVIDER", description: "Comma-separated list of enabled auth providers (replit,okta,saml,oauth,local,clerk).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "AUTH_DEFAULT_PROVIDER", description: "Which configured auth provider is the default.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "AUTH_LOCAL_ENABLED", description: "Set to false to disable the local auth provider without editing AUTH_PROVIDER.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "AUTH_LOCAL_PEPPER", description: "Pepper concatenated to passwords before hashing for local auth.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "LOCAL_AUTH_EMAIL", description: "Break-glass admin account. While set (with LOCAL_AUTH_PASSWORD_HASH), every boot guarantees a user with this email exists, is active, holds the admin permission and carries that password. Requires 'local' in AUTH_PROVIDER. Any nonblank effective value disables public first-admin bootstrap, even if the hash is missing or invalid or local auth is disabled; that guard reads the value on each request.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "LOCAL_AUTH_PASSWORD_HASH", description: "bcrypt hash of the LOCAL_AUTH_EMAIL account's password (scripts/oneoffs/generate-password-hash.ts). Applied on every boot; a non-bcrypt value is refused and reported rather than stored.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "ISSUER_URL", description: "OIDC issuer URL for the Replit auth provider (legacy name).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "REPLIT_ISSUER_URL", description: "OIDC issuer URL for the Replit auth provider.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "REPLIT_CLIENT_ID", description: "OIDC client id for the Replit auth provider.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OKTA_ISSUER_URL", description: "Okta OIDC issuer URL.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OKTA_CLIENT_ID", description: "Okta OIDC client id.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OKTA_CLIENT_SECRET", description: "Okta OIDC client secret.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "OKTA_CALLBACK_PATH", description: "Override for the Okta OIDC callback path.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "SAML_ENTRY_POINT", description: "SAML IdP entry point URL.", secret: false, category: "core", changeTakesEffect: "immediate" },
      { name: "SAML_ISSUER", description: "SAML issuer (SP entity id).", secret: false, category: "core", changeTakesEffect: "immediate" },
      { name: "SAML_CERT", description: "SAML IdP signing certificate (PEM).", secret: true, category: "core", changeTakesEffect: "immediate" },
      { name: "SAML_CALLBACK_PATH", description: "Override for the SAML callback path. Must be a local path starting with a slash, such as /api/auth/saml/callback, and never a fully-qualified URL with a domain name. The default is almost always correct; leave this unset unless you have a specific reason.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_AUTHORIZATION_URL", description: "Generic OAuth2 authorization endpoint.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_TOKEN_URL", description: "Generic OAuth2 token endpoint.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_USERINFO_URL", description: "Generic OAuth2 userinfo endpoint.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_CLIENT_ID", description: "Generic OAuth2 client id.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_CLIENT_SECRET", description: "Generic OAuth2 client secret.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_SCOPE", description: "Generic OAuth2 scope string.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "OAUTH_CALLBACK_PATH", description: "Override for the generic OAuth2 callback path.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "CLERK_PUBLISHABLE_KEY", description: "Clerk publishable key (dev/default).", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "CLERK_PUBLISHABLE_KEY_PROD", description: "Clerk publishable key used when NODE_ENV=production.", secret: false, category: "core", changeTakesEffect: "restart" },
      { name: "CLERK_SECRET_KEY", description: "Clerk secret key (dev/default).", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "CLERK_SECRET_KEY_PROD", description: "Clerk secret key used when NODE_ENV=production.", secret: true, category: "core", changeTakesEffect: "restart" },
      { name: "VITE_CLERK_PUBLISHABLE_KEY", description: "Clerk publishable key as exposed to the Vite client bundle (server fallback read).", secret: false, category: "core", changeTakesEffect: "restart" }
    ]);
    registerEnvironmentVariables([
      { name: "REPL_ID", description: "Replit workspace id; doubles as the Replit OIDC client id.", secret: false, category: "platform", changeTakesEffect: "restart" },
      { name: "REPL_IDENTITY", description: "Replit workspace identity token (connector auth).", secret: true, category: "platform" },
      { name: "WEB_REPL_RENEWAL", description: "Replit deployment identity token (connector auth).", secret: true, category: "platform" },
      { name: "REPLIT_CONNECTORS_HOSTNAME", description: "Hostname of the Replit connectors API.", secret: false, category: "platform" },
      { name: "REPLIT_DEPLOYMENT", description: "Set to 1 inside a Replit deployment container.", secret: false, category: "platform", changeTakesEffect: "restart" },
      // Container-platform markers injected by the orchestrator, read by the
      // container facts service (server/services/container-facts.ts) on every
      // scan — hence "immediate". They are set by the platform, not by a
      // deployer, and are listed here so the facts service can read them
      // through the registry getter like every other variable (Task #1258).
      { name: "ECS_CONTAINER_METADATA_URI_V4", description: "Amazon ECS task metadata endpoint (v4), injected into every ECS task.", secret: false, category: "platform", changeTakesEffect: "immediate" },
      { name: "ECS_CONTAINER_METADATA_URI", description: "Amazon ECS task metadata endpoint (v3), the older spelling of the above.", secret: false, category: "platform", changeTakesEffect: "immediate" },
      { name: "AWS_EXECUTION_ENV", description: "Name of the AWS runtime executing this process, e.g. AWS_ECS_FARGATE.", secret: false, category: "platform", changeTakesEffect: "immediate" },
      { name: "KUBERNETES_SERVICE_HOST", description: "Kubernetes API service address, injected into every pod by the kubelet.", secret: false, category: "platform", changeTakesEffect: "immediate" },
      { name: "DEFAULT_OBJECT_STORAGE_BUCKET_ID", description: "Replit object storage default bucket id.", secret: false, category: "platform", changeTakesEffect: "restart" },
      { name: "PUBLIC_OBJECT_SEARCH_PATHS", description: "Comma-separated public search paths in object storage.", secret: false, category: "platform", changeTakesEffect: "restart" },
      { name: "PRIVATE_OBJECT_DIR", description: "Private directory prefix in object storage.", secret: false, category: "platform", changeTakesEffect: "restart" }
    ]);
  }
});

export {
  PUBLIC_URL_LOCAL_FALLBACK,
  setEnvironmentVariableOverrideSource,
  isEnvironmentVariableOverridable,
  ENV_RELEASE_SENTINEL,
  isEnvironmentVariableSetInProcess,
  isEnvironmentValuePlantedFromOverride,
  isEnvironmentVariableReleased,
  registerEnvironmentVariable,
  registerEnvironmentVariables,
  isEnvironmentVariableSecret,
  isEnvironmentVariableRegistered,
  getEnvironmentVariable,
  getConfiguredEnvironmentValue,
  getPlatformEnvironmentVariable,
  setEnvironmentVariableOverride,
  setEnvironmentVariable,
  listEnvironmentVariables,
  listPresentEnvironmentVariableNames,
  getRawProcessEnv,
  init_env_registry
};
