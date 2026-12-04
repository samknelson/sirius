import {
  init_bringup_report,
  recordDatabaseIdentity
} from "./chunk-2UOXFU6C.js";
import {
  getDatabaseUrlSource,
  init_assemble_database_url,
  isIamAuth
} from "./chunk-CGUPOOHA.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  init_schema11 as init_schema,
  schema_exports
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/pg-pool-config.ts
function parseConnectionUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      "DATABASE_URL could not be parsed as a URL, which IAM auth requires in order to pass host/port/database/user to the pool as discrete fields."
    );
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const user = decodeURIComponent(parsed.username);
  const missing = [
    !parsed.hostname && "host",
    !database && "database",
    !user && "user"
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(
      `DATABASE_URL is missing ${missing.join(", ")}, which IAM auth requires. Under DB_IAM_AUTH the URL carries no password, so every other part must be present. Either set the DB_* parts (DB_HOST, DB_NAME, DB_USER) and let them be assembled, or include the missing part in an explicitly-provided DATABASE_URL (e.g. postgresql://fls_api_service_user@host:5432/dbname?sslmode=require).`
    );
  }
  const port = Number(parsed.port || "5432");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `DATABASE_URL has an invalid port (${parsed.port || port}). Expected an integer between 1 and 65535; Postgres is conventionally 5432.`
    );
  }
  return {
    host: parsed.hostname,
    port,
    database,
    user
  };
}
function buildPgPoolConfig(url, ssl, iamAuth, passwordProvider, stripSslParams2) {
  if (!iamAuth) {
    return { connectionString: stripSslParams2(url), ssl };
  }
  const { host, port, database, user } = parseConnectionUrl(url);
  return { host, port, database, user, password: passwordProvider, ssl };
}
var init_pg_pool_config = __esm({
  "server/storage/pg-pool-config.ts"() {
    "use strict";
  }
});

// server/storage/db.ts
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import pg from "pg";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import ws from "ws";
function detectDriver(url) {
  const override = getEnvironmentVariable("DATABASE_DRIVER");
  if (override === "neon" || override === "pg") return override;
  if (override) {
    throw new Error(
      `DATABASE_DRIVER must be "neon" or "pg" (got "${override}").`
    );
  }
  try {
    const host = new URL(url).hostname;
    return host.endsWith(".neon.tech") || host.includes(".neon.") ? "neon" : "pg";
  } catch {
    return "neon";
  }
}
function sslConfigFromUrl(url) {
  let sslmode = null;
  try {
    sslmode = new URL(url).searchParams.get("sslmode");
  } catch {
    sslmode = null;
  }
  switch (sslmode) {
    case "disable":
      return false;
    case "verify-ca":
    case "verify-full":
      return { rejectUnauthorized: true };
    case "require":
    case "prefer":
    case "allow":
    case "no-verify":
      return { rejectUnauthorized: false };
    default:
      return { rejectUnauthorized: false };
  }
}
function stripSslParams(url) {
  try {
    const parsed = new URL(url);
    for (const key of [
      "sslmode",
      "ssl",
      "sslcert",
      "sslkey",
      "sslrootcert",
      "sslnegotiation"
    ]) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}
function iamPasswordProvider(url) {
  const { host: hostname, port, user: username } = parseConnectionUrl(url);
  const region = getEnvironmentVariable("AWS_REGION") ?? getEnvironmentVariable("AWS_DEFAULT_REGION");
  if (!region) {
    throw new Error(
      "DB_IAM_AUTH is on but neither AWS_REGION nor AWS_DEFAULT_REGION is set; the RDS signer cannot build a token without a region."
    );
  }
  let signer;
  return async () => {
    if (!signer) {
      const { Signer } = await import("@aws-sdk/rds-signer");
      signer = new Signer({ hostname, port, username, region });
    }
    return signer.getAuthToken();
  };
}
function getDatabaseIdentity() {
  let host = "(unparseable URL)";
  let port = "";
  let database = "";
  let user = "";
  try {
    const parsed = new URL(databaseUrl);
    host = parsed.hostname;
    port = parsed.port || "5432";
    database = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "(default)";
    user = parsed.username ? decodeURIComponent(parsed.username) : "(none in URL)";
  } catch {
  }
  return {
    host,
    port,
    database,
    user,
    driver: driverKind === "neon" ? "neon (serverless/WebSocket)" : "pg (node-postgres/TCP)",
    tls: tlsDescription,
    urlSource: getDatabaseUrlSource() === "assembled-from-parts" ? "assembled from DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_SECRET parts" : "DATABASE_URL supplied directly"
  };
}
async function applySessionTimeZone(client) {
  const desired = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (client[APPLIED_TIME_ZONE] === desired) return;
  client[APPLIED_TIME_ZONE] = desired;
  try {
    await client.query(`SET TIME ZONE '${desired.replace(/'/g, "''")}'`);
  } catch (error) {
    client[APPLIED_TIME_ZONE] = void 0;
    console.error(
      "[db] Failed to set session time zone; timestamps written by column defaults may be offset from those written by the app:",
      error instanceof Error ? error.message : String(error)
    );
  }
}
function registerPoolCheckoutInitializer(initializer) {
  checkoutInitializers.add(initializer);
}
async function initializeCheckout(client) {
  await applySessionTimeZone(client);
  for (const initializer of checkoutInitializers) await initializer(client);
}
var databaseUrl, driverKind, poolInstance, dbInstance, tlsDescription, connectionTimeoutMillis, identity, APPLIED_TIME_ZONE, rawPoolConnect, checkoutInitializers, pool, db;
var init_db = __esm({
  "server/storage/db.ts"() {
    init_schema();
    init_env_registry();
    init_assemble_database_url();
    init_bringup_report();
    init_pg_pool_config();
    databaseUrl = getEnvironmentVariable("DATABASE_URL");
    if (!databaseUrl) {
      throw new Error(
        "DATABASE_URL must be set. Did you forget to provision a database?"
      );
    }
    driverKind = detectDriver(databaseUrl);
    connectionTimeoutMillis = (() => {
      const raw = getEnvironmentVariable("DB_CONNECT_TIMEOUT_MS");
      const parsed = raw === void 0 ? NaN : Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 15e3;
    })();
    if (driverKind === "neon") {
      neonConfig.webSocketConstructor = ws;
      poolInstance = new NeonPool({ connectionString: databaseUrl, connectionTimeoutMillis });
      dbInstance = drizzleNeon({ client: poolInstance, schema: schema_exports });
      tlsDescription = "TLS terminated by the Neon WebSocket proxy";
      console.log("[db] driver=neon (serverless/WebSocket)");
    } else {
      const ssl = sslConfigFromUrl(databaseUrl);
      const iamAuth = isIamAuth();
      poolInstance = new pg.Pool({
        ...buildPgPoolConfig(
          databaseUrl,
          ssl,
          iamAuth,
          // Built only in IAM mode: iamPasswordProvider validates its inputs and
          // throws when they are absent, which must not happen on the password path.
          iamAuth ? iamPasswordProvider(databaseUrl) : (async () => ""),
          stripSslParams
        ),
        // Bounded checkout applies on BOTH paths: an unreachable database must be a
        // named boot failure whether we authenticate with a password or an IAM token.
        connectionTimeoutMillis
      });
      dbInstance = drizzlePg({
        client: poolInstance,
        schema: schema_exports
      });
      const sslDesc = ssl === false ? "disabled (plaintext)" : ssl.rejectUnauthorized ? "encrypted, certificate verified" : "encrypted, certificate NOT verified";
      tlsDescription = sslDesc;
      console.log(`[db] driver=pg (node-postgres/TCP), tls=${sslDesc}`);
      if (ssl !== false && !ssl.rejectUnauthorized) {
        console.warn(
          "[db] TLS certificate verification is OFF (sslmode is missing or set to require/no-verify). For production, use sslmode=verify-full and provide the server CA via NODE_EXTRA_CA_CERTS \u2014 see docs/aurora.md."
        );
      }
    }
    identity = getDatabaseIdentity();
    recordDatabaseIdentity(identity);
    console.log(
      `[db] connected target: host=${identity.host}:${identity.port} database=${identity.database} user=${identity.user} driver=${identity.driver} tls=${identity.tls} url=${getDatabaseUrlSource()}`
    );
    poolInstance.on("error", (err) => {
      console.error("PG Pool error (idle client terminated, recovering):", err.message);
    });
    APPLIED_TIME_ZONE = /* @__PURE__ */ Symbol("sessionTimeZoneApplied");
    rawPoolConnect = poolInstance.connect.bind(poolInstance);
    checkoutInitializers = /* @__PURE__ */ new Set();
    poolInstance.connect = (callback) => {
      if (callback) {
        return rawPoolConnect((error, client, release) => {
          if (error || !client) {
            callback(error, client, release);
            return;
          }
          void initializeCheckout(client).then(
            () => callback(void 0, client, release),
            (error2) => {
              release(error2);
              callback(error2);
            }
          );
        });
      }
      return rawPoolConnect().then(async (client) => {
        try {
          await initializeCheckout(client);
        } catch (error) {
          client.release(true);
          throw error;
        }
        return client;
      });
    };
    pool = poolInstance;
    db = dbInstance;
  }
});

export {
  driverKind,
  getDatabaseIdentity,
  registerPoolCheckoutInitializer,
  pool,
  db,
  init_db
};
