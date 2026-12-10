/**
 * Caching, key-normalization and invalidation tests for each storage module's
 * explicit `StorageReadCacheConfig` declaration.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
// Load database.ts first so component-storage's back-reference to storage
// initializes in the same order as application boot (avoids Vite SSR cycles).
import { storage } from "../../server/storage/database";
import { db } from "../../server/storage/db";
import { withStorageReadCache } from "../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../server/middleware/request-context";
import { variableReadCacheConfig, type VariableStorage } from "../../server/storage/system/variables";
import { pluginConfigReadCacheConfig, type PluginConfigStorage } from "../../server/storage/system/plugin-configs";
import { contactReadCacheConfig, type ContactsStorage } from "../../server/storage/contacts";
import { workerReadCacheConfig, type WorkerStorage } from "../../server/storage/workers";
import { employerReadCacheConfig, type EmployerStorage } from "../../server/storage/employers/employers";
import { dispatchJobReadCacheConfig, type DispatchJobStorage } from "../../server/storage/dispatch/jobs";
import { wizardReadCacheConfig, type WizardStorage } from "../../server/storage/wizards";
import { userReadCacheConfig, type UserStorage } from "../../server/storage/users";
import {
  checkReadCacheWiring,
  findExportedReadCacheConfigsInSource,
  findSelfWiredReadCacheConfigsInSource,
} from "../../scripts/dev/check-read-cache-wiring";

import { flushDeferredStorageWork } from "../../server/storage/middleware/logging";
import { entityMetadataStorage } from "../../server/storage/system/entity-metadata";
import { storageLogger } from "../../server/logger";
import { eventBus } from "../../server/services/event-bus";
import { alterHooks } from "@shared/alter";

describe("declared storage read-cache configs", () => {
  it("variables: caches reads, keeps getJsonState uncached, and invalidates on writes", async () => {
    const counts = { getByName: 0, getAll: 0, getJsonState: 0 };
    const fake = withStorageReadCache(
      {
        getByName: async (name: string) => {
          counts.getByName++;
          return { id: `v-${name}`, name, value: counts.getByName };
        },
        getAll: async () => {
          counts.getAll++;
          return [];
        },
        getJsonState: async () => {
          counts.getJsonState++;
          return { value: {}, version: String(counts.getJsonState) };
        },
        setByName: async (name: string, value: unknown) => ({ id: `v-${name}`, name, value }),
        update: async (id: string) => ({ id, name: "x", value: null }),
      } as unknown as VariableStorage,
      variableReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getByName("site_name");
      await fake.getByName("site_name");
      await fake.getByName("other");
      await fake.getAll();
      await fake.getAll();
      // getJsonState must pass through without caching or invalidating.
      await fake.getJsonState("components");
      await fake.getJsonState("components");
      expect(counts).toEqual({ getByName: 2, getAll: 1, getJsonState: 2 });

      // setByName invalidates only the written name + getAll, preserving "other".
      await fake.setByName("site_name", "New");
      await fake.getByName("site_name");
      await fake.getByName("other");
      await fake.getAll();
      expect(counts).toEqual({ getByName: 3, getAll: 2, getJsonState: 2 });

      // update(id) drops all variable reads because it does not know the name.
      await fake.update("v-other", { value: 2 });
      await fake.getByName("other");
      expect(counts.getByName).toBe(4);
    });
  });

  it("pluginConfigs: canonicalizes search keys, leaves acquireWriteLock uncached, and invalidates on writes", async () => {
    const counts = { search: 0, acquireWriteLock: 0 };
    const fake = withStorageReadCache(
      {
        search: async () => {
          counts.search++;
          return [];
        },
        acquireWriteLock: async () => {
          counts.acquireWriteLock++;
        },
        update: async () => undefined,
      } as unknown as PluginConfigStorage,
      pluginConfigReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.search("charge");
      await fake.search("charge", {});
      await fake.search("charge", { enabled: true, employerId: "e1", scope: undefined });
      await fake.search("charge", { employerId: "e1", enabled: true });
      await fake.acquireWriteLock("k");
      expect(counts).toEqual({ search: 2, acquireWriteLock: 1 });

      await fake.update("c1", { enabled: false });
      await fake.search("charge", {});
      expect(counts.search).toBe(3);
    });
  });

  it("contacts: normalizes email lookup keys and targets single-contact invalidation", async () => {
    const counts = { getContact: 0, getContactByEmail: 0 };
    const fake = withStorageReadCache(
      {
        getContact: async (id: string) => {
          counts.getContact++;
          return { id, email: `${id}@example.com` };
        },
        getContactByEmail: async (email: string) => {
          counts.getContactByEmail++;
          return { id: "c1", email };
        },
        updateEmail: async (id: string) => ({ id }),
      } as unknown as ContactsStorage,
      contactReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getContact("c1");
      await fake.getContact("c1");
      await fake.getContact("c2");
      await fake.getContactByEmail("Alice@Example.com");
      await fake.getContactByEmail(" alice@example.com ");
      expect(counts).toEqual({ getContact: 2, getContactByEmail: 1 });

      await fake.updateEmail("c1", "new@example.com");
      await fake.getContact("c1");
      await fake.getContact("c2");
      await fake.getContactByEmail("alice@example.com");
      expect(counts).toEqual({ getContact: 3, getContactByEmail: 2 });
    });
  });

  it("workers: caches single-table lookups, keeps getWorker uncached, and invalidates on writes", async () => {
    const counts = { getWorkerContactId: 0, getWorkerByContactId: 0, getWorker: 0 };
    const fake = withStorageReadCache(
      {
        getWorkerContactId: async (id: string) => {
          counts.getWorkerContactId++;
          return `c-${id}`;
        },
        getWorkerByContactId: async (contactId: string) => {
          counts.getWorkerByContactId++;
          return { id: `w-${contactId}`, contactId };
        },
        getWorker: async (id: string) => {
          counts.getWorker++;
          return { id };
        },
        deleteWorker: async () => true,
      } as unknown as WorkerStorage,
      workerReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getWorkerContactId("w1");
      await fake.getWorkerContactId("w1");
      await fake.getWorkerContactId("w2");
      await fake.getWorkerByContactId("c1");
      await fake.getWorkerByContactId("c1");
      // getWorker reads denorm tables owned by other modules so stays uncached.
      await fake.getWorker("w1");
      await fake.getWorker("w1");
      expect(counts).toEqual({ getWorkerContactId: 2, getWorkerByContactId: 1, getWorker: 2 });

      await fake.deleteWorker("w1");
      await fake.getWorkerContactId("w1");
      await fake.getWorkerContactId("w2");
      await fake.getWorkerByContactId("c1");
      expect(counts).toEqual({ getWorkerContactId: 3, getWorkerByContactId: 2, getWorker: 2 });
    });
  });

  it("employers, dispatchJobs, wizards and users.getAllRoles cache and invalidate cleanly", async () => {
    const counts = { emp: 0, job: 0, wiz: 0, roles: 0 };

    const employers = withStorageReadCache(
      {
        getEmployer: async (id: string) => {
          counts.emp++;
          return { id };
        },
        updateEmployer: async (id: string) => ({ id }),
      } as unknown as EmployerStorage,
      employerReadCacheConfig,
    );

    const dispatchJobs = withStorageReadCache(
      {
        get: async (id: string) => {
          counts.job++;
          return { id };
        },
        update: async (id: string) => ({ id }),
      } as unknown as DispatchJobStorage,
      dispatchJobReadCacheConfig,
    );

    const wizards = withStorageReadCache(
      {
        getById: async (id: string, progressOnly = false) => {
          counts.wiz++;
          return { id, progressOnly };
        },
        writeStepProgress: async (id: string) => ({ id }),
      } as unknown as WizardStorage,
      wizardReadCacheConfig,
    );

    const users = withStorageReadCache(
      {
        getAllRoles: async () => {
          counts.roles++;
          return [];
        },
        createRole: async () => ({ id: "r1" }),
      } as unknown as UserStorage,
      userReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await employers.getEmployer("e1");
      await employers.getEmployer("e1");
      await employers.getEmployer("e2");
      await employers.updateEmployer("e1", { name: "Renamed" });
      await employers.getEmployer("e1");
      await employers.getEmployer("e2");

      await dispatchJobs.get("j1");
      await dispatchJobs.get("j1");
      await dispatchJobs.update("j1", { title: "Updated" });
      await dispatchJobs.get("j1");

      // getById(id) and getById(id, false) share one key; progressOnly=true is distinct.
      await wizards.getById("w1");
      await wizards.getById("w1", false);
      await wizards.getById("w1", true);
      await wizards.getById("w1", true);
      await wizards.writeStepProgress("w1", "step", "run", {});
      await wizards.getById("w1", true);

      await users.getAllRoles();
      await users.getAllRoles();
      await users.createRole({ name: "New", description: null, sequence: 1 });
      await users.getAllRoles();

      expect(counts).toEqual({ emp: 3, job: 2, wiz: 3, roles: 2 });
    });
  });
});

function stubSelectQueries(rows: () => unknown[]) {
  let count = 0;
  vi.spyOn(db, "select").mockImplementation((() => {
    const query: Record<string, unknown> = {
      from: () => query,
      where: () => query,
      orderBy: () => query,
      limit: () => query,
      then: (
        onFulfilled: (value: unknown[]) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => {
        count += 1;
        return Promise.resolve(rows()).then(onFulfilled, onRejected);
      },
    };
    return query;
  }) as unknown as typeof db.select);

  return {
    get count() {
      return count;
    },
    reset() {
      count = 0;
    },
  };
}

function stubWriteQueries(options: {
  insertRows?: () => unknown[];
  updateRows?: () => unknown[];
  deleteRows?: () => unknown[];
  executeResult?: () => { rows: unknown[] };
} = {}) {
  const counts = { insert: 0, update: 0, delete: 0, transaction: 0 };

  const makeChain = (kind: "insert" | "update" | "delete", rows: () => unknown[]) => {
    const chain: Record<string, unknown> = {
      values: () => chain,
      set: () => chain,
      where: () => chain,
      onConflictDoUpdate: () => chain,
      onConflictDoNothing: () => chain,
      returning: () => chain,
      then: (
        onFulfilled: (value: unknown[]) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => {
        counts[kind] += 1;
        return Promise.resolve(rows()).then(onFulfilled, onRejected);
      },
    };
    return chain;
  };

  vi.spyOn(db, "insert").mockImplementation(
    (() => makeChain("insert", options.insertRows ?? (() => []))) as unknown as typeof db.insert,
  );
  vi.spyOn(db, "update").mockImplementation(
    (() => makeChain("update", options.updateRows ?? (() => []))) as unknown as typeof db.update,
  );
  vi.spyOn(db, "delete").mockImplementation(
    (() => makeChain("delete", options.deleteRows ?? (() => []))) as unknown as typeof db.delete,
  );
  vi.spyOn(db, "execute").mockImplementation(
    (async () => (options.executeResult ? options.executeResult() : { rows: [] })) as unknown as typeof db.execute,
  );
  vi.spyOn(db, "transaction").mockImplementation(
    (async (callback: (tx: typeof db) => Promise<unknown>) => {
      counts.transaction += 1;
      return callback(db);
    }) as unknown as typeof db.transaction,
  );

  return counts;
}

function stubLoggingSideEffects() {
  const infoSpy = vi.spyOn(storageLogger, "info").mockImplementation((() => storageLogger) as any);
  vi.spyOn(storageLogger, "error").mockImplementation((() => storageLogger) as any);
  vi.spyOn(entityMetadataStorage, "recordMutation").mockResolvedValue(undefined);
  vi.spyOn(entityMetadataStorage, "recordDeletion").mockResolvedValue(undefined);
  vi.spyOn(entityMetadataStorage, "recordSubrecordTouch").mockResolvedValue(undefined);
  vi.spyOn(eventBus, "emit").mockResolvedValue(undefined as any);
  vi.spyOn(alterHooks, "run").mockImplementation((async (_hook: unknown, value: unknown) => value) as any);
  return { infoSpy };
}

describe("DatabaseStorage read-cache wiring", () => {
  afterEach(async () => {
    await flushDeferredStorageWork();
    vi.restoreAllMocks();
    delete process.env.STORAGE_READ_CACHE_DISABLED;
  });

  const wiredCoreModules: Array<{
    name: string;
    row: Record<string, unknown>;
    read: () => Promise<unknown>;
    expected: unknown;
  }> = [
    {
      name: "variables",
      row: { id: "v1", name: "site_name", value: "Sirius" },
      read: () => storage.variables.getByName("site_name"),
      expected: { id: "v1", name: "site_name", value: "Sirius" },
    },
    {
      name: "pluginConfigs",
      row: { id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: true },
      read: () => storage.pluginConfigs.get("pc1"),
      expected: { id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: true },
    },
    {
      name: "contacts",
      row: { id: "c1", displayName: "Ada Lovelace", email: "ada@example.com" },
      read: () => storage.contacts.getContact("c1"),
      expected: { id: "c1", displayName: "Ada Lovelace", email: "ada@example.com" },
    },
    {
      name: "workers",
      row: { contactId: "c1" },
      read: () => storage.workers.getWorkerContactId("w1"),
      expected: "c1",
    },
    {
      name: "employers",
      row: { id: "e1", name: "Acme Local", isActive: true },
      read: () => storage.employers.getEmployer("e1"),
      expected: { id: "e1", name: "Acme Local", isActive: true },
    },
    {
      name: "dispatchJobs",
      row: { id: "j1", employerId: "e1", title: "Stagehand" },
      read: () => storage.dispatchJobs.get("j1"),
      expected: { id: "j1", employerId: "e1", title: "Stagehand" },
    },
    {
      name: "wizards",
      row: { id: "wiz1", type: "import", data: { step: 1 } },
      read: () => storage.wizards.getById("wiz1"),
      expected: { id: "wiz1", type: "import", data: { step: 1 } },
    },
    {
      name: "users",
      row: { id: "u1", email: "ada@example.com", isActive: true },
      read: () => storage.users.getUser("u1"),
      expected: { id: "u1", email: "ada@example.com", isActive: true },
    },
  ];

  it.each(wiredCoreModules)(
    "collapses repeated $name lookups through DatabaseStorage to one database read per request",
    async ({ row, read, expected }) => {
      const selects = stubSelectQueries(() => [{ ...row }]);

      await openStorageReadCacheScope(async () => {
        const [first, concurrent] = await Promise.all([read(), read()]);
        const repeat = await read();

        expect(first).toEqual(expected);
        expect(concurrent).toEqual(expected);
        expect(repeat).toEqual(expected);
        expect(selects.count).toBe(1);
      });

      // A new request scope must issue a fresh database read.
      await openStorageReadCacheScope(async () => {
        await expect(read()).resolves.toEqual(expected);
        expect(selects.count).toBe(2);
      });
    },
  );

  it("wires rawSql with scope-wide invalidation on DatabaseStorage", async () => {
    const selects = stubSelectQueries(() => [{ id: "v1", name: "site_name", value: "Sirius" }]);
    const executeSpy = vi.spyOn(db, "execute").mockResolvedValue({ rows: [] } as any);

    await openStorageReadCacheScope(async () => {
      await storage.variables.getByName("site_name");
      await storage.variables.getByName("site_name");
      expect(selects.count).toBe(1);

      await storage.rawSql.execute("SELECT 1");
      expect(executeSpy).toHaveBeenCalledTimes(1);

      await storage.variables.getByName("site_name");
      expect(selects.count).toBe(2);
    });
  });

  it("wires every *ReadCacheConfig across core and component storages through defineStorage({ readCache })", () => {
    const result = checkReadCacheWiring();

    expect(result.discovered.some((cfg) => cfg.file.startsWith("server/storage/"))).toBe(true);
    expect(result.discovered.some((cfg) => cfg.file.startsWith("components/"))).toBe(true);
    expect(result.discovered.length).toBeGreaterThanOrEqual(wiredCoreModules.length + 1);
    expect(result.violations).toEqual([]);
  });

  it("distinguishes wired and dormant *ReadCacheConfig declarations in a module", () => {
    const file = "server/storage/example.ts";
    const source = `
      import { defineStorage } from "./registry";
      export type ExampleReadCacheConfig = { module: string };
      export const exampleReadCacheConfig = { module: "example", methods: {} };
      const secondary = { module: "secondary", methods: {} };
      export { secondary as secondaryReadCacheConfig };
      export const dormantReadCacheConfig = { module: "dormant", methods: {} };

      export const exampleStorage = defineStorage({
        name: "example",
        readCache: exampleReadCacheConfig,
        build: () => ({}),
      });

      export const secondaryStorage = defineStorage({
        name: "secondary",
        readCache: secondary,
        build: () => ({}),
      });
    `;

    const exported = findExportedReadCacheConfigsInSource(file, source);
    expect(exported.map((e) => e.name)).toEqual([
      "exampleReadCacheConfig",
      "secondaryReadCacheConfig",
      "dormantReadCacheConfig",
    ]);

    const wired = findSelfWiredReadCacheConfigsInSource(file, source);
    expect(wired).toEqual([
      { file, name: "exampleReadCacheConfig" },
      { file, name: "secondaryReadCacheConfig" },
    ]);
  });

  it("flags dormant *ReadCacheConfig exports in both core and optional component storages", () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "read-cache-wiring-"));
    try {
      mkdirSync(join(tmpRoot, "server/storage"), { recursive: true });
      mkdirSync(join(tmpRoot, "components/demo/server/storage"), { recursive: true });

      writeFileSync(
        join(tmpRoot, "server/storage/wired-core.ts"),
        `
          import { defineStorage } from "./registry";
          export const wiredCoreReadCacheConfig = { module: "wiredCore", methods: {} };
          export const wiredCoreStorage = defineStorage({
            name: "wiredCore",
            readCache: wiredCoreReadCacheConfig,
            build: () => ({}),
          });
        `,
      );
      writeFileSync(
        join(tmpRoot, "server/storage/dormant-core.ts"),
        `
          import { defineStorage } from "./registry";
          export const dormantCoreReadCacheConfig = { module: "dormantCore", methods: {} };
          export const dormantCoreStorage = defineStorage({
            name: "dormantCore",
            build: () => ({}),
          });
        `,
      );
      writeFileSync(
        join(tmpRoot, "components/demo/server/storage/wired-component.ts"),
        `
          import { defineStorage } from "../../../../server/storage/registry";
          export const wiredComponentReadCacheConfig = { module: "wiredComponent", methods: {} };
          export const wiredComponentStorage = defineStorage({
            name: "wiredComponent",
            readCache: wiredComponentReadCacheConfig,
            build: () => ({}),
          });
        `,
      );
      writeFileSync(
        join(tmpRoot, "components/demo/server/storage/dormant-component.ts"),
        `
          import { defineStorage } from "../../../../server/storage/registry";
          export const dormantComponentReadCacheConfig = { module: "dormantComponent", methods: {} };
          export const dormantComponentStorage = defineStorage({
            name: "dormantComponent",
            build: () => ({}),
          });
        `,
      );

      const result = checkReadCacheWiring(tmpRoot);
      expect(result.discovered.map((cfg) => `${cfg.file}::${cfg.name}`)).toEqual([
        "components/demo/server/storage/dormant-component.ts::dormantComponentReadCacheConfig",
        "components/demo/server/storage/wired-component.ts::wiredComponentReadCacheConfig",
        "server/storage/dormant-core.ts::dormantCoreReadCacheConfig",
        "server/storage/wired-core.ts::wiredCoreReadCacheConfig",
      ]);
      expect(result.wired).toEqual([
        {
          file: "components/demo/server/storage/wired-component.ts",
          name: "wiredComponentReadCacheConfig",
        },
        {
          file: "server/storage/wired-core.ts",
          name: "wiredCoreReadCacheConfig",
        },
      ]);
      expect(result.violations).toHaveLength(2);
      expect(result.violations.map((v) => ({ file: v.file, name: v.name }))).toEqual([
        {
          file: "components/demo/server/storage/dormant-component.ts",
          name: "dormantComponentReadCacheConfig",
        },
        {
          file: "server/storage/dormant-core.ts",
          name: "dormantCoreReadCacheConfig",
        },
      ]);
      for (const violation of result.violations) {
        expect(violation.message).toContain("defineStorage");
        expect(violation.message).toContain("readCache");
        expect(violation.message).not.toContain("withStorageReadCache");
        expect(violation.message).not.toContain("database.ts");
      }
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  const wiredWriteInvalidationCases: Array<{
    name: string;
    writeKind: "insert" | "update" | "delete";
    initialRows: Record<string, unknown>[];
    afterWriteRows: Record<string, unknown>[];
    writeReturningRows: Record<string, unknown>[];
    read: () => Promise<unknown>;
    write: () => Promise<unknown>;
    expectedBefore: unknown;
    expectedAfter: unknown;
  }> = [
    {
      name: "variables (setByName insert through withStorageLogging)",
      writeKind: "insert",
      initialRows: [{ id: "v1", name: "site_name", value: "Sirius" }],
      afterWriteRows: [{ id: "v1", name: "site_name", value: "Sirius Updated" }],
      writeReturningRows: [{ id: "v1", name: "site_name", value: "Sirius Updated" }],
      read: () => storage.variables.getByName("site_name"),
      write: () => storage.variables.setByName("site_name", "Sirius Updated"),
      expectedBefore: { id: "v1", name: "site_name", value: "Sirius" },
      expectedAfter: { id: "v1", name: "site_name", value: "Sirius Updated" },
    },
    {
      name: "pluginConfigs (update through withAuditedPluginConfigBulkOperations + withStorageLogging)",
      writeKind: "update",
      initialRows: [{ id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: true }],
      afterWriteRows: [{ id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: false }],
      writeReturningRows: [{ id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: false }],
      read: () => storage.pluginConfigs.get("pc1"),
      write: () => storage.pluginConfigs.update("pc1", { enabled: false }),
      expectedBefore: { id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: true },
      expectedAfter: { id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: false },
    },
    {
      name: "contacts (updateName through contacts spread + withStorageLogging)",
      writeKind: "update",
      initialRows: [{ id: "c1", displayName: "Ada Lovelace", email: "ada@example.com" }],
      afterWriteRows: [{ id: "c1", displayName: "Grace Hopper", email: "ada@example.com" }],
      writeReturningRows: [{ id: "c1", displayName: "Grace Hopper", email: "ada@example.com" }],
      read: () => storage.contacts.getContact("c1"),
      write: () => storage.contacts.updateName("c1", "Grace Hopper"),
      expectedBefore: { id: "c1", displayName: "Ada Lovelace", email: "ada@example.com" },
      expectedAfter: { id: "c1", displayName: "Grace Hopper", email: "ada@example.com" },
    },
    {
      name: "workers (setData update through withStorageLogging)",
      writeKind: "update",
      initialRows: [{ id: "w1", contactId: "c1", ssn: null }],
      afterWriteRows: [{ id: "w1", contactId: "c1", ssn: "123456789" }],
      writeReturningRows: [{ id: "w1" }],
      read: () => storage.workers.getWorkerByContactId("c1"),
      write: () => storage.workers.setData("w1", { custom: true }),
      expectedBefore: { id: "w1", contactId: "c1", ssn: null },
      expectedAfter: { id: "w1", contactId: "c1", ssn: "123456789" },
    },
    {
      name: "employers (updateEmployer transactional update through withStorageLogging)",
      writeKind: "update",
      initialRows: [{ id: "e1", name: "Acme Local", isActive: true }],
      afterWriteRows: [{ id: "e1", name: "Acme Renamed", isActive: true }],
      writeReturningRows: [{ id: "e1", name: "Acme Renamed", isActive: true }],
      read: () => storage.employers.getEmployer("e1"),
      write: () => storage.employers.updateEmployer("e1", { name: "Acme Renamed" }),
      expectedBefore: { id: "e1", name: "Acme Local", isActive: true },
      expectedAfter: { id: "e1", name: "Acme Renamed", isActive: true },
    },
    {
      name: "dispatchJobs (delete through withStorageLogging)",
      writeKind: "delete",
      initialRows: [{ id: "j1", employerId: "e1", title: "Stagehand" }],
      afterWriteRows: [],
      writeReturningRows: [{ id: "j1" }],
      read: () => storage.dispatchJobs.get("j1"),
      write: () => storage.dispatchJobs.delete("j1"),
      expectedBefore: { id: "j1", employerId: "e1", title: "Stagehand" },
      expectedAfter: undefined,
    },
    {
      name: "wizards (update through withStorageLogging)",
      writeKind: "update",
      initialRows: [{ id: "wiz1", type: "import", status: "draft", data: { step: 1 } }],
      afterWriteRows: [{ id: "wiz1", type: "import", status: "completed", data: { step: 1 } }],
      writeReturningRows: [{ id: "wiz1", type: "import", status: "completed", data: { step: 1 } }],
      read: () => storage.wizards.getById("wiz1"),
      write: () => storage.wizards.update("wiz1", { status: "completed" }),
      expectedBefore: { id: "wiz1", type: "import", status: "draft", data: { step: 1 } },
      expectedAfter: { id: "wiz1", type: "import", status: "completed", data: { step: 1 } },
    },
    {
      name: "users (createRole insert through withStorageLogging)",
      writeKind: "insert",
      initialRows: [{ id: "r1", name: "Member", sequence: 1 }],
      afterWriteRows: [
        { id: "r1", name: "Member", sequence: 1 },
        { id: "r2", name: "Steward", sequence: 2 },
      ],
      writeReturningRows: [{ id: "r2", name: "Steward", sequence: 2 }],
      read: () => storage.users.getAllRoles(),
      write: () => storage.users.createRole({ name: "Steward", description: null, sequence: 2 }),
      expectedBefore: [{ id: "r1", name: "Member", sequence: 1 }],
      expectedAfter: [
        { id: "r1", name: "Member", sequence: 1 },
        { id: "r2", name: "Steward", sequence: 2 },
      ],
    },
  ];

  it.each(wiredWriteInvalidationCases)(
    "invalidates cached $name reads after a wired write",
    async ({ writeKind, initialRows, afterWriteRows, writeReturningRows, read, write, expectedBefore, expectedAfter }) => {
      let currentRows = initialRows;
      const selects = stubSelectQueries(() => currentRows.map(row => ({ ...row })));
      const writes = stubWriteQueries({
        insertRows: () => writeReturningRows.map(row => ({ ...row })),
        updateRows: () => writeReturningRows.map(row => ({ ...row })),
        deleteRows: () => writeReturningRows.map(row => ({ ...row })),
        executeResult: () => ({ rows: [{ enabled: false, epoch: null }] }),
      });
      const { infoSpy } = stubLoggingSideEffects();

      await openStorageReadCacheScope(async () => {
        await expect(read()).resolves.toEqual(expectedBefore);
        await expect(read()).resolves.toEqual(expectedBefore);
        expect(selects.count).toBe(1);

        currentRows = afterWriteRows;
        await write();
        expect(writes[writeKind]).toBe(1);

        await expect(read()).resolves.toEqual(expectedAfter);
        expect(selects.count).toBe(2);
      });

      await flushDeferredStorageWork();
      expect(infoSpy).toHaveBeenCalledTimes(1);
    },
  );

  it("invalidates cached pluginConfigs reads after bulkUpdate through withAuditedPluginConfigBulkOperations", async () => {
    let row: Record<string, unknown> = { id: "pc1", pluginKind: "charge", pluginId: "p1", enabled: true };
    const selects = stubSelectQueries(() => [{ ...row }]);
    const writes = stubWriteQueries({
      updateRows: () => [{ ...row }],
    });
    const { infoSpy } = stubLoggingSideEffects();

    await openStorageReadCacheScope(async () => {
      await expect(storage.pluginConfigs.get("pc1")).resolves.toEqual(row);
      await expect(storage.pluginConfigs.get("pc1")).resolves.toEqual(row);
      expect(selects.count).toBe(1);

      row = { ...row, enabled: false };
      const updated = await storage.pluginConfigs.bulkUpdate([
        { id: "pc1", patch: { enabled: false } },
      ]);
      expect(updated).toEqual([row]);
      expect(writes.transaction).toBe(1);
      expect(writes.update).toBe(1);

      const selectsBeforeReRead = selects.count;
      await expect(storage.pluginConfigs.get("pc1")).resolves.toEqual(row);
      expect(selects.count).toBe(selectsBeforeReRead + 1);
    });

    await flushDeferredStorageWork();
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });

  it("preserves contacts sub-storages and targets contact invalidation through the DatabaseStorage spread", async () => {
    expect(typeof storage.contacts.addresses.getContactPostal).toBe("function");
    expect(typeof storage.contacts.phoneNumbers.getPhoneNumber).toBe("function");

    let c1 = { id: "c1", displayName: "Ada Lovelace", email: "ada@example.com" };
    const c2 = { id: "c2", displayName: "Alan Turing", email: "alan@example.com" };
    const queue: Array<Record<string, unknown>[]> = [[{ ...c1 }], [{ ...c2 }], [{ ...c1 }]];
    const selects = stubSelectQueries(() => queue.shift() ?? [{ ...c1 }]);
    const writes = stubWriteQueries({
      updateRows: () => [{ ...c1 }],
    });
    const { infoSpy } = stubLoggingSideEffects();

    await openStorageReadCacheScope(async () => {
      await expect(storage.contacts.getContact("c1")).resolves.toEqual(c1);
      await expect(storage.contacts.getContact("c2")).resolves.toEqual(c2);
      await expect(storage.contacts.getContactByEmail("Ada@Example.com")).resolves.toEqual(c1);
      expect(selects.count).toBe(3);

      c1 = { ...c1, email: "grace@example.com" };
      await storage.contacts.updateEmail("c1", "grace@example.com");
      expect(writes.update).toBe(1);

      // c2 remains cached; c1 and email lookups re-query.
      await expect(storage.contacts.getContact("c2")).resolves.toEqual(c2);
      expect(selects.count).toBe(3);

      await expect(storage.contacts.getContact("c1")).resolves.toEqual(c1);
      await expect(storage.contacts.getContactByEmail("ada@example.com")).resolves.toEqual(c1);
      expect(selects.count).toBe(5);
    });

    await flushDeferredStorageWork();
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });
});
