import {
  getOneoffPlugin,
  oneoffPluginRegistry,
  registerOneoffPlugin
} from "./chunk-WQPAU56H.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import {
  registerPluginKind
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
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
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

// server/plugins/system/oneoff/index.ts
init_logger();
init_core();
import { z } from "zod";

// server/plugins/system/oneoff/plugins/test.ts
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
var TABLE = "public.oneoff_test";
var DEFAULT_BATCH_COUNT = 300;
var DEFAULT_BATCH_DELAY_MS = 1e3;
var MAX_BATCH_COUNT = 1e3;
var MAX_BATCH_DELAY_MS = 6e4;
function requireDb(context) {
  if (!context.db) {
    throw new Error("Oneoff action requires a database connection.");
  }
  return context.db;
}
function rowsOf(result) {
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) {
    return result.rows;
  }
  return [];
}
async function tableExists(database) {
  const result = await database.execute(sql`
    SELECT EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'oneoff_test'
        AND c.relkind IN ('r', 'p')
    ) AS exists
  `);
  return rowsOf(result)[0]?.exists === true;
}
async function countRows(database) {
  const result = await database.execute(sql`SELECT count(*)::int AS count FROM ${sql.raw(TABLE)}`);
  const value = rowsOf(result)[0]?.count;
  const count = typeof value === "number" ? value : Number(value ?? 0);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("Could not read a valid row count from public.oneoff_test.");
  }
  return count;
}
async function validateTableShape(database) {
  if (!await tableExists(database)) {
    throw new Error("public.oneoff_test does not exist; run action preflight before execution.");
  }
  const relation = await database.execute(sql`
    SELECT c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'oneoff_test'
  `);
  if (rowsOf(relation)[0]?.relkind !== "r") {
    throw new Error("public.oneoff_test exists but is not an ordinary table.");
  }
  const columnsResult = await database.execute(sql`
    SELECT column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'oneoff_test'
    ORDER BY ordinal_position
  `);
  const columns = rowsOf(columnsResult);
  const id = columns[0];
  const data = columns[1];
  if (columns.length !== 2 || id?.column_name !== "id" || id.data_type !== "uuid" || id.is_nullable !== "NO" || typeof id.column_default !== "string" || !id.column_default.includes("gen_random_uuid") || data?.column_name !== "data" || data.udt_name !== "jsonb" || data.is_nullable !== "NO") {
    throw new Error(
      "public.oneoff_test has an unexpected schema; expected exactly id uuid NOT NULL DEFAULT gen_random_uuid() and data jsonb NOT NULL."
    );
  }
  const constraintsResult = await database.execute(sql`
    SELECT contype, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid = 'public.oneoff_test'::regclass
    ORDER BY contype
  `);
  const constraints = rowsOf(constraintsResult);
  if (constraints.length !== 1 || constraints[0]?.contype !== "p" || String(constraints[0]?.definition).replace(/\s+/g, " ").trim() !== "PRIMARY KEY (id)") {
    throw new Error(
      "public.oneoff_test has unexpected constraints; expected only a primary key on id."
    );
  }
}
async function ensureTable(database) {
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS public.oneoff_test (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      data jsonb NOT NULL
    )
  `);
  await validateTableShape(database);
}
function batchOptions(input) {
  const values = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const count = values.count === void 0 ? DEFAULT_BATCH_COUNT : values.count;
  const delayMs = values.delayMs === void 0 ? DEFAULT_BATCH_DELAY_MS : values.delayMs;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > MAX_BATCH_COUNT) {
    throw new Error(`count must be a positive integer no greater than ${MAX_BATCH_COUNT}.`);
  }
  if (typeof delayMs !== "number" || !Number.isInteger(delayMs) || delayMs < 1 || delayMs > MAX_BATCH_DELAY_MS) {
    throw new Error(`delayMs must be a positive integer no greater than ${MAX_BATCH_DELAY_MS}.`);
  }
  return { count, delayMs };
}
function throwIfAborted(signal) {
  if (signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("Oneoff action was aborted.");
  }
}
function abortableDelay(delayMs, signal) {
  if (delayMs === 0) return Promise.resolve();
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof Error ? signal.reason : new Error("Oneoff action was aborted."));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
async function report(context, database, progress) {
  await context.reportProgress({ ...progress, rowCount: await countRows(database) });
}
function randomJson() {
  return JSON.stringify({
    id: randomUUID(),
    value: randomUUID(),
    sequence: Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)
  });
}
async function runAction(context, actionId) {
  const database = requireDb(context);
  const { count, delayMs } = actionId === "run-once" ? { count: 10, delayMs: 0 } : batchOptions(context.input);
  const insertedIds = /* @__PURE__ */ new Set();
  await validateTableShape(database);
  for (let index = 0; index < count; index += 1) {
    throwIfAborted(context.signal);
    const result = await database.execute(sql`
      INSERT INTO ${sql.raw(TABLE)} (data)
      VALUES (${randomJson()}::jsonb)
      RETURNING id::text AS id
    `);
    const id = rowsOf(result)[0]?.id;
    if (typeof id !== "string") {
      throw new Error("Database did not return the generated oneoff_test row id.");
    }
    if (actionId === "run-batch") insertedIds.add(id);
    await report(context, database, {
      phase: "insert",
      completed: index + 1,
      total: count,
      checkpoint: { generatedId: id }
    });
    await abortableDelay(delayMs, context.signal);
  }
  if (actionId === "run-batch") {
    for (let index = 0; index < count; index += 1) {
      throwIfAborted(context.signal);
      const id = insertedIds.values().next().value;
      if (!id) throw new Error("Generated oneoff_test row tracking became inconsistent.");
      await database.execute(sql`DELETE FROM ${sql.raw(TABLE)} WHERE id = ${id}::uuid`);
      insertedIds.delete(id);
      await report(context, database, {
        phase: "delete",
        completed: index + 1,
        total: count,
        checkpoint: { generatedId: id }
      });
      await abortableDelay(delayMs, context.signal);
    }
  }
  return { inserted: count, rowCount: await countRows(database) };
}
async function preflightRun(context) {
  const database = requireDb(context);
  const actionId = context.action;
  const { count, delayMs } = actionId === "run-once" ? { count: 10, delayMs: 0 } : batchOptions(context.input);
  await ensureTable(database);
  const rowCount = await countRows(database);
  return {
    message: `This action may create public.oneoff_test. Ready to insert ${count} generated test row(s)${actionId === "run-batch" ? " and then delete only those generated rows" : " and keep them"}.`,
    rowCount,
    estimatedDurationMs: count * 2 * delayMs
  };
}
var runOnceAction = {
  id: "run-once",
  label: "Run once",
  description: "Insert and keep ten random JSON rows in the oneoff_test scratch table.",
  preflightDatabaseAccess: "read-write",
  executeDatabaseAccess: "read-write",
  preflight: preflightRun,
  async execute(context) {
    return runAction(context, "run-once");
  }
};
var runBatchAction = {
  id: "run-batch",
  label: "Run batch",
  description: "Insert and remove a bounded batch of generated rows with a delay per operation.",
  background: true,
  preflightDatabaseAccess: "read-write",
  executeDatabaseAccess: "read-write",
  preflight: preflightRun,
  async execute(context) {
    return runAction(context, "run-batch");
  }
};
var cleanupAction = {
  id: "cleanup",
  label: "Drop test table",
  description: "Permanently drops the oneoff_test scratch table after confirmation.",
  destructive: true,
  preflightDatabaseAccess: "read-write",
  executeDatabaseAccess: "read-write",
  async preflight(context) {
    const database = requireDb(context);
    if (!await tableExists(database)) {
      return { message: "The scratch table does not exist.", rowCount: 0 };
    }
    await validateTableShape(database);
    return {
      message: "The scratch table will be dropped after confirmation.",
      rowCount: await countRows(database)
    };
  },
  async execute(context) {
    const database = requireDb(context);
    throwIfAborted(context.signal);
    if (!await tableExists(database)) {
      return { message: "The scratch table does not exist.", dropped: false };
    }
    await validateTableShape(database);
    throwIfAborted(context.signal);
    await database.execute(sql`DROP TABLE public.oneoff_test`);
    return { message: "Dropped public.oneoff_test.", dropped: true };
  }
};
var actions = [runOnceAction, runBatchAction, cleanupAction];
registerOneoffPlugin({
  metadata: {
    id: "oneoff-test",
    name: "Oneoff Test",
    description: "Exercises oneoff execution against a disposable database scratch table.",
    singleton: true,
    requiredPolicy: "admin"
  },
  actions,
  async status({ db: database }) {
    const exists = await tableExists(database);
    return { tableExists: exists, rowCount: exists ? await countRows(database) : 0 };
  }
});

// server/plugins/system/oneoff/index.ts
var kindRegistered = false;
function registerOneoffKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "oneoff",
    registry: oneoffPluginRegistry,
    label: "Oneoff Actions",
    description: "Administrator-triggered one-time database operations.",
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id)
  });
  registerPluginConfigAdapter({
    pluginKind: "oneoff",
    configSchema: z.object(baseConfigSchemaShape),
    searchParamsSchema: z.object(baseSearchSchemaShape),
    toRows: (input) => ({
      base: {
        pluginKind: "oneoff",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      }
    }),
    seedDefault: (plugin) => {
      const p = plugin;
      if (!p.metadata.singleton || p.metadata.id !== "oneoff-test") return null;
      return {
        pluginId: p.metadata.id,
        name: p.metadata.name,
        enabled: false,
        ordering: 0,
        data: {}
      };
    }
  });
  kindRegistered = true;
}
function initializeOneoffPluginSystem() {
  registerOneoffKind();
  logger.info("Oneoff plugins registered", {
    service: "oneoff-plugins",
    plugins: oneoffPluginRegistry.listIds()
  });
}
export {
  getOneoffPlugin,
  initializeOneoffPluginSystem,
  oneoffPluginRegistry,
  registerOneoffPlugin
};
