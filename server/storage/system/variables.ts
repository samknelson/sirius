import { createNoopValidator } from '../utils/validation';
import { getClient, onAfterCommit } from '../transaction-context';
import { notifyLocalConfigurationCommit } from "../../services/configuration-cache-registry";
import { variables, type Variable, type InsertVariable } from "@shared/schema";
import { eq, like, sql } from "drizzle-orm";
import { defineLoggingConfig, type StorageLoggingConfig } from "../middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  uncachedRead,
  type StorageReadCacheConfig,
} from "../middleware/read-cache";
import { withMaskComponentChange } from "./mask-component";
import { defineStorage, getStorage } from "../registry";
import {
  invalidateSessionIdleTimeoutCache,
  SESSION_IDLE_TIMEOUT_VARIABLE,
} from "../../auth/session-idle-timeout";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

/**
 * Escapes LIKE wildcard metacharacters (`%`, `_`) and the escape character
 * (`\`) so a prefix is matched literally. PostgreSQL's default LIKE escape
 * character is the backslash, so no explicit ESCAPE clause is required.
 */
function escapeLikePrefix(prefix: string): string {
  return prefix.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function committed(): void {
  onAfterCommit(notifyLocalConfigurationCommit);
}

function invalidateIdleTimeoutIfMatching(name: string | undefined): void {
  if (name === SESSION_IDLE_TIMEOUT_VARIABLE) {
    onAfterCommit(invalidateSessionIdleTimeoutCache);
  }
}

export interface VariableStorage {
  getAll(): Promise<Variable[]>;
  get(id: string): Promise<Variable | undefined>;
  getByName(name: string): Promise<Variable | undefined>;
  getJsonState(name: string): Promise<{ value: unknown; version: string } | undefined>;
  getByNamePrefix(prefix: string): Promise<Variable[]>;
  create(variable: InsertVariable): Promise<Variable>;
  setByName(name: string, value: unknown): Promise<Variable>;
  setComponentEnabled(componentId: string, enabled: boolean): Promise<Variable>;
  update(id: string, variable: Partial<InsertVariable>): Promise<Variable | undefined>;
  upsertJsonBooleanKey(name: string, key: string, value: boolean): Promise<Variable>;
  delete(id: string): Promise<boolean>;
  deleteByNamePrefix(prefix: string): Promise<number>;
}

export function createVariableStorageImpl(): VariableStorage {
  const implementation: VariableStorage = {
    async setComponentEnabled(componentId, enabled) {
      const patch = { [componentId]: enabled };
      const [row] = await getClient().insert(variables).values({ name: "components", value: patch })
        .onConflictDoUpdate({ target: variables.name, set: {
          value: sql`${variables.value} || ${JSON.stringify(patch)}::jsonb`,
        } }).returning();
      return row;
    },
    async setByName(name: string, value: unknown): Promise<Variable> {
      const [row] = await getClient().insert(variables).values({ name, value })
        .onConflictDoUpdate({ target: variables.name, set: { value } }).returning();
      invalidateIdleTimeoutIfMatching(name);
      return row;
    },
    async getAll(): Promise<Variable[]> {
      const client = getClient();
      const allVariables = await client.select().from(variables);
      return allVariables.sort((a, b) => a.name.localeCompare(b.name));
    },

    async get(id: string): Promise<Variable | undefined> {
      const client = getClient();
      const [variable] = await client.select().from(variables).where(eq(variables.id, id));
      return variable || undefined;
    },

    async getByName(name: string): Promise<Variable | undefined> {
      const client = getClient();
      const [variable] = await client.select().from(variables).where(eq(variables.name, name));
      return variable || undefined;
    },

    async getByNamePrefix(prefix: string): Promise<Variable[]> {
      const client = getClient();
      return client.select().from(variables).where(like(variables.name, `${escapeLikePrefix(prefix)}%`));
    },
    async getJsonState(name) {
      const [state] = await getClient().select({
        value: variables.value,
        // Compare for equality only: detects same-value lifecycle/config repairs too.
        version: sql<string>`${variables}.xmin::text`,
      }).from(variables).where(eq(variables.name, name));
      return state;
    },

    async create(insertVariable: InsertVariable): Promise<Variable> {
      validate.validateOrThrow(insertVariable);
      const client = getClient();
      const [variable] = await client
        .insert(variables)
        .values(insertVariable)
        .returning();
      committed();
      invalidateIdleTimeoutIfMatching(variable.name);
      return variable;
    },

    async update(id: string, variableUpdate: Partial<InsertVariable>): Promise<Variable | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const [variable] = await client
        .update(variables)
        .set(variableUpdate)
        .where(eq(variables.id, id))
        .returning();
      
      if (variable) {
        committed();
        if (variable.name === SESSION_IDLE_TIMEOUT_VARIABLE || variableUpdate.name !== undefined) {
          onAfterCommit(invalidateSessionIdleTimeoutCache);
        }
      }
      return variable || undefined;
    },

    async upsertJsonBooleanKey(name, key, value) {
      const patch = JSON.stringify({ [key]: value });
      const [variable] = await getClient().insert(variables)
        .values({ name, value: { [key]: value } })
        .onConflictDoUpdate({
          target: variables.name,
          set: { value: sql`coalesce(${variables.value}, '{}'::jsonb) || ${patch}::jsonb` },
          // Refuse malformed legacy data rather than erasing it or making an array.
          setWhere: sql`${variables.value} is null or jsonb_typeof(${variables.value}) = 'object'`,
        }).returning();
      if (!variable) throw new Error(`Variable "${name}" must contain a JSON object`);
      committed();
      invalidateIdleTimeoutIfMatching(name);
      return variable;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(variables).where(eq(variables.id, id)).returning();
      if (result.length) {
        committed();
        if (result.some((v) => v.name === SESSION_IDLE_TIMEOUT_VARIABLE)) {
          onAfterCommit(invalidateSessionIdleTimeoutCache);
        }
      }
      return result.length > 0;
    },

    async deleteByNamePrefix(prefix: string): Promise<number> {
      const client = getClient();
      const result = await client
        .delete(variables)
        .where(like(variables.name, `${escapeLikePrefix(prefix)}%`))
        .returning();
      if (result.length) {
        committed();
        if (result.some((v) => v.name === SESSION_IDLE_TIMEOUT_VARIABLE)) {
          onAfterCommit(invalidateSessionIdleTimeoutCache);
        }
      }
      return result.length;
    }
  };
  // Cover generic config writes and imports as well as the Components UI.
  for (const method of ["create", "setByName", "setComponentEnabled", "update", "delete", "deleteByNamePrefix"] as const) {
    const original = implementation[method].bind(implementation) as (...args: any[]) => Promise<any>;
    // A pre-read of the variable name is insufficient: a concurrent rename
    // could otherwise turn an ordinary update into an unguarded components
    // write. Config writes are rare; serialize them before inspecting state.
    (implementation as any)[method] = (...args: any[]) =>
      withMaskComponentChange(() => original(...args));
  }
  return implementation;
}

export const variableReadCacheConfig: StorageReadCacheConfig<VariableStorage> = {
  module: "variables",
  methods: {
    get: cachedRead(),
    getByName: cachedRead(),
    getByNamePrefix: cachedRead(),
    getAll: cachedRead(),
    // Version-polling read (`xmin::text`) used by component-cache / coherency;
    // never serve a cached version stamp.
    getJsonState: uncachedRead(),

    create: invalidatingWrite([
      { read: "getAll" },
      { read: "getByNamePrefix" },
      { read: "getByName", key: args => args[0]?.name },
    ]),
    setByName: invalidatingWrite([
      { read: "getAll" },
      { read: "getByNamePrefix" },
      { read: "get" },
      { read: "getByName", key: args => args[0] },
    ]),
    setComponentEnabled: invalidatingWrite([
      { read: "getAll" },
      { read: "getByNamePrefix" },
      { read: "get" },
      { read: "getByName", key: () => "components" },
    ]),
    upsertJsonBooleanKey: invalidatingWrite([
      { read: "getAll" },
      { read: "getByNamePrefix" },
      { read: "get" },
      { read: "getByName", key: args => args[0] },
    ]),
    // update/delete only know the row id (not the variable name), and
    // deleteByNamePrefix can remove any matching set, so drop all variable reads.
    update: invalidatingWrite(),
    delete: invalidatingWrite(),
    deleteByNamePrefix: invalidatingWrite(),
  },
};

export const variableLoggingConfig = defineLoggingConfig<VariableStorage>({
  module: 'variables',
  table: 'variables',
  methods: {
    setComponentEnabled: { getEntityId: () => "components" },
    setByName: { getEntityId: (args) => args[0] },
    create: { getEntityId: (args) => args[0]?.name },
    update: {},
    upsertJsonBooleanKey: {
      getEntityId: (_args, result) => result?.id,
      getDescription: (args) => `Updated ${args[0]} flag ${args[1]} to ${args[2]}`,
    },
    delete: {},
  },
});

/**
 * The composed `storage.variables`: one instance, with the logging and
 * read-cache wrappers this module's configs ask for already applied.
 *
 * Call this rather than `createVariableStorageImpl()`, which is assembly-only — an
 * instance built here would silently skip them.
 */
export function createVariableStorage(): VariableStorage {
  return getStorage(variableStorage);
}

export const variableStorage = defineStorage({
  name: "variables",
  readCache: variableReadCacheConfig,
  logging: variableLoggingConfig,
  build: () => createVariableStorageImpl(),
});
