/**
 * Caching, key-normalization and invalidation tests for each storage module's
 * explicit `StorageReadCacheConfig` declaration.
 */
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
  checkCoreReadCacheWiring,
  findExportedReadCacheConfigsInSource,
  findWiredReadCacheConfigsInSource,
} from "../../scripts/dev/check-read-cache-wiring";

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

describe("DatabaseStorage read-cache wiring", () => {
  afterEach(() => {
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

  it("wires every *ReadCacheConfig exported under server/storage/ through withStorageReadCache in database.ts", () => {
    const result = checkCoreReadCacheWiring();

    expect(result.discovered.length).toBeGreaterThanOrEqual(wiredCoreModules.length + 1);
    expect(result.violations).toEqual([]);
  });

  it("flags an exported *ReadCacheConfig that is not passed to withStorageReadCache", () => {
    const exported = findExportedReadCacheConfigsInSource(
      "server/storage/example.ts",
      `
        export type ExampleReadCacheConfig = { module: string };
        export const exampleReadCacheConfig = { module: "example", methods: {} };
        const secondary = { module: "secondary", methods: {} };
        export { secondary as secondaryReadCacheConfig };
      `,
    );
    expect(exported.map((e) => e.name)).toEqual([
      "exampleReadCacheConfig",
      "secondaryReadCacheConfig",
    ]);

    const { importedKeys, wired } = findWiredReadCacheConfigsInSource(
      "server/storage/database.ts",
      `
        import { withStorageReadCache as wrapCache } from "./middleware/read-cache";
        import { exampleReadCacheConfig as exCfg, secondaryReadCacheConfig } from "./example";
        const a = wrapCache(createExample(), exCfg);
        // secondaryReadCacheConfig is imported but never passed to withStorageReadCache
        void secondaryReadCacheConfig;
      `,
      process.cwd(),
    );

    expect(importedKeys.has("server/storage/example.ts::secondaryReadCacheConfig")).toBe(true);
    expect(wired).toEqual([
      { file: "server/storage/example.ts", name: "exampleReadCacheConfig" },
    ]);
  });
});
