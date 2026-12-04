import {
  getEnvironmentVariable,
  init_env_registry,
  listPresentEnvironmentVariableNames,
  setEnvironmentVariable
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/config/assemble-database-url.ts
function getDatabaseUrlSource() {
  return urlSource;
}
function envFlag(name) {
  const v = getEnvironmentVariable(name);
  if (!v) return false;
  return ["1", "true", "yes", "on"].includes(v.trim().toLowerCase());
}
function isIamAuth() {
  return envFlag("DB_IAM_AUTH");
}
function firstNonEmpty(...values) {
  for (const v of values) {
    if (typeof v === "string" && v.length > 0) return v;
  }
  return void 0;
}
function parseDbSecret(raw) {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed);
      const str = (k) => typeof obj[k] === "string" ? obj[k] : obj[k] != null ? String(obj[k]) : void 0;
      return {
        json: {
          username: str("username") ?? str("user"),
          password: str("password"),
          host: str("host"),
          port: str("port"),
          dbname: str("dbname") ?? str("database")
        }
      };
    } catch {
    }
  }
  return { rawPassword: trimmed };
}
function assembleDatabaseUrl() {
  const iamAuth = isIamAuth();
  if (getEnvironmentVariable("DATABASE_URL")) {
    urlSource = "explicit";
    return;
  }
  const { json, rawPassword } = parseDbSecret(getEnvironmentVariable("DB_SECRET"));
  const host = firstNonEmpty(getEnvironmentVariable("DB_HOST"), json?.host);
  const port = firstNonEmpty(getEnvironmentVariable("DB_PORT"), json?.port) ?? "5432";
  const dbname = firstNonEmpty(getEnvironmentVariable("DB_NAME"), json?.dbname);
  const user = firstNonEmpty(
    getEnvironmentVariable("DB_USER"),
    getEnvironmentVariable("DB_USERNAME"),
    json?.username
  );
  const password = firstNonEmpty(getEnvironmentVariable("DB_PASSWORD"), json?.password, rawPassword);
  const sslmode = firstNonEmpty(getEnvironmentVariable("DB_SSLMODE")) ?? "require";
  if (iamAuth && host && dbname && user) {
    const url = `postgresql://${encodeURIComponent(user)}@${host}:${port}/${dbname}?sslmode=${sslmode}`;
    setEnvironmentVariable("DATABASE_URL", url, "environment");
    urlSource = "assembled-from-parts";
    console.log(
      `[db-config] Assembled password-less DATABASE_URL for IAM auth (host=${host} port=${port} db=${dbname} user=${user} sslmode=${sslmode}).`
    );
    return;
  }
  if (host && dbname && user && password) {
    const url = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(
      password
    )}@${host}:${port}/${dbname}?sslmode=${sslmode}`;
    setEnvironmentVariable("DATABASE_URL", url, "environment");
    urlSource = "assembled-from-parts";
    console.log(
      `[db-config] Assembled DATABASE_URL from parts (host=${host} port=${port} db=${dbname} sslmode=${sslmode}).`
    );
    return;
  }
  const dbEnvNames = listPresentEnvironmentVariableNames(
    (k) => k === "DATABASE_URL" || k.startsWith("DB_")
  );
  const missing = [
    !host && "host (DB_HOST or DB_SECRET.host)",
    !dbname && "dbname (DB_NAME or DB_SECRET.dbname)",
    !user && "username (DB_USER/DB_USERNAME or DB_SECRET.username)",
    // Under IAM auth a password is not merely optional — none exists — so
    // listing it as unresolved would send whoever reads this log looking for a
    // secret that was deliberately removed.
    !iamAuth && !password && "password (DB_PASSWORD or DB_SECRET.password / raw DB_SECRET)"
  ].filter(Boolean);
  throw new Error(
    `DATABASE_URL is not set and could not be assembled from component env vars. Present DB-related env var names: [${dbEnvNames.join(", ") || "none"}]. Unresolved: ${missing.join("; ")}.` + (iamAuth ? " (DB_IAM_AUTH is on: no password is required, but DB_HOST, DB_NAME and DB_USER all are.)" : "")
  );
}
var urlSource;
var init_assemble_database_url = __esm({
  "server/config/assemble-database-url.ts"() {
    init_env_registry();
    urlSource = "explicit";
  }
});

export {
  getDatabaseUrlSource,
  isIamAuth,
  assembleDatabaseUrl,
  init_assemble_database_url
};
