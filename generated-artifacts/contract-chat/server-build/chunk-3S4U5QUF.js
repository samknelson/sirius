import {
  getClient,
  init_transaction_context,
  runOutsideTransaction,
  runWithTransaction
} from "./chunk-HVPAGSF3.js";
import {
  db,
  driverKind,
  init_db,
  pool
} from "./chunk-7LNVDT3B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/configuration-revision-ddl.ts
var CONFIGURATION_REVISION_DDL;
var init_configuration_revision_ddl = __esm({
  "server/storage/configuration-revision-ddl.ts"() {
    "use strict";
    CONFIGURATION_REVISION_DDL = `
CREATE TABLE IF NOT EXISTS configuration_revisions (
  scope text PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION configuration_variable_scope(name text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN name LIKE 'ENV\\_%' ESCAPE '\\' THEN 'environment'
    WHEN name = 'site_terminology' THEN 'terminology'
    WHEN name = 'system_mode' THEN 'maintenance'
    ELSE NULL END
$$;

CREATE OR REPLACE FUNCTION configuration_revision_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  scopes text[];
  old_scope text;
  new_scope text;
  changed_scope text;
BEGIN
  IF TG_TABLE_NAME = 'variables' THEN
    IF TG_OP <> 'INSERT' THEN old_scope := configuration_variable_scope(OLD.name); END IF;
    IF TG_OP <> 'DELETE' THEN new_scope := configuration_variable_scope(NEW.name); END IF;
    scopes := ARRAY[old_scope, new_scope];
  ELSE
    scopes := ARRAY['plugins'];
    IF TG_TABLE_NAME = 'plugin_configs_cron' THEN
      scopes := array_append(scopes, 'cron');
    ELSIF TG_TABLE_NAME = 'plugin_configs' THEN
      IF TG_OP <> 'INSERT' THEN
        IF OLD.plugin_kind = 'cron' THEN scopes := array_append(scopes, 'cron'); END IF;
      END IF;
      IF TG_OP <> 'DELETE' THEN
        IF NEW.plugin_kind = 'cron' THEN scopes := array_append(scopes, 'cron'); END IF;
      END IF;
    END IF;
  END IF;
  -- Consistent row-lock order; arithmetic upsert cannot lose concurrent increments.
  FOR changed_scope IN SELECT DISTINCT s FROM unnest(scopes) AS s WHERE s IS NOT NULL ORDER BY s LOOP
    INSERT INTO configuration_revisions(scope, revision) VALUES(changed_scope, 1)
      ON CONFLICT(scope) DO UPDATE SET revision = configuration_revisions.revision + 1;
  END LOOP;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION install_configuration_revision_triggers() RETURNS void
LANGUAGE plpgsql SET lock_timeout = '5s' AS $$
DECLARE table_name text;
BEGIN
  -- Component enable and boot can both install missing optional triggers.
  -- Serialize the check/create pair, without holding a session lock.
  PERFORM pg_advisory_xact_lock(1919191919);
  FOREACH table_name IN ARRAY ARRAY[
    'variables', 'plugin_configs', 'plugin_configs_charge',
    'plugin_configs_dashboard', 'plugin_configs_quicksearch',
    'plugin_configs_wc_vendors', 'plugin_configs_event_notifier',
    'plugin_configs_cron', 'plugin_configs_flood', 'plugin_configs_dispatch',
    'plugin_configs_benefit_eligibility', 'plugin_configs_trust_provider_edi'
  ] LOOP
    -- Optional component tables may not exist yet. Component schema creation
    -- calls this function before returning to its configuration backfill.
    IF to_regclass(table_name) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass(table_name)
        AND tgname = 'configuration_revision_changed'
    ) THEN
      EXECUTE format('CREATE TRIGGER configuration_revision_changed AFTER INSERT OR UPDATE OR DELETE ON %I
        FOR EACH ROW EXECUTE FUNCTION configuration_revision_changed()', table_name);
    END IF;
  END LOOP;
END
$$;
SELECT install_configuration_revision_triggers();
`;
  }
});

// server/storage/configuration-revisions.ts
import { sql } from "drizzle-orm";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
function readConfigurationSnapshot(read) {
  return runOutsideTransaction(async () => {
    let client;
    let expired = false;
    let timer;
    const work = (async () => {
      const acquired = await pool.connect();
      if (expired) {
        acquired.release(true);
        throw new Error("Configuration checkout expired");
      }
      client = acquired;
      const connection = driverKind === "pg" ? drizzlePg(acquired) : drizzleNeon(acquired);
      return connection.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL statement_timeout = '2000ms'`);
        await tx.execute(sql`SET LOCAL lock_timeout = '2000ms'`);
        return runWithTransaction(tx, read);
      }, { isolationLevel: "read committed", accessMode: "read only" });
    })();
    try {
      return await Promise.race([
        work,
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => {
            expired = true;
            client?.release(true);
            client = void 0;
            reject(new Error("Configuration read timed out after 4 seconds"));
          }, 4e3);
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      client?.release();
    }
  });
}
async function readConfigurationRevisions() {
  return readConfigurationSnapshot(async () => {
    const result = await getClient().execute(
      sql`SELECT scope, revision::text FROM configuration_revisions`
    );
    return Object.fromEntries(result.rows.map((row) => [row.scope, row.revision]));
  });
}
async function requestGlobalConfigurationInvalidation() {
  await getClient().execute(sql`
    INSERT INTO configuration_revisions(scope, revision) VALUES ('global', 1)
    ON CONFLICT(scope) DO UPDATE SET revision = configuration_revisions.revision + 1
  `);
}
async function installConfigurationRevisionInfrastructure() {
  await db.transaction((tx) => tx.execute(sql.raw(CONFIGURATION_REVISION_DDL)).then(() => void 0));
}
var init_configuration_revisions = __esm({
  "server/storage/configuration-revisions.ts"() {
    init_db();
    init_transaction_context();
    init_configuration_revision_ddl();
  }
});

export {
  CONFIGURATION_REVISION_DDL,
  init_configuration_revision_ddl,
  readConfigurationSnapshot,
  readConfigurationRevisions,
  requestGlobalConfigurationInvalidation,
  installConfigurationRevisionInfrastructure,
  init_configuration_revisions
};
