import { beforeEach, describe, expect, it, vi } from "vitest";
import ts from "typescript";

const mocks = vi.hoisted(() => ({
  logInfo: vi.fn(),
  logError: vi.fn(),
  recordMutation: vi.fn().mockResolvedValue(undefined),
  recordDeletion: vi.fn().mockResolvedValue(undefined),
  readCacheScope: undefined as
    | {
        entries: Map<string, Promise<unknown>>;
        hits: number;
        misses: number;
        byMethod: Map<string, { hits: number; misses: number }>;
      }
    | undefined,
}));

function makeReadCacheScope() {
  return {
    entries: new Map<string, Promise<unknown>>(),
    hits: 0,
    misses: 0,
    byMethod: new Map<string, { hits: number; misses: number }>(),
  };
}

async function flushDeferredLogging(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  storageLogger: { info: mocks.logInfo, error: mocks.logError },
}));

vi.mock("../../server/storage/system/entity-metadata", () => ({
  entityMetadataStorage: {
    recordMutation: mocks.recordMutation,
    recordDeletion: mocks.recordDeletion,
  },
}));

vi.mock("../../server/middleware/request-context", () => ({
  getRequestContext: () => undefined,
  isFrameworkWrite: () => false,
  getStorageReadCacheScope: () => mocks.readCacheScope,
}));

vi.mock("../../server/storage/transaction-context", async () => (await import("./fixtures/storage-mocks")).createTransactionContextMock({
  isInTransaction: () => false,
  onAfterCommit: (cb: () => void) => cb(),
  runOutsideTransaction: <T>(fn: () => T) => fn(),
}));

import { defineStorage, getStorage } from "../../server/storage/registry";
import { defineLoggingConfig, getLoggedTableNames } from "../../server/storage/middleware/logging";
import { cachedRead, invalidatingWrite, type StorageReadCacheConfig } from "../../server/storage/middleware/read-cache";
import {
  findDirectWrapperCallsInSource,
  findDisallowedGetStorageOptionsInSource,
} from "../../scripts/dev/check-storage-composition";
import {
  createStorageLoggingMock,
  createTransactionContextMock,
} from "./fixtures/storage-mocks";

const LOGGING_WRAPPED = Symbol.for("sirius.storage.loggingWrapped");

interface WidgetStorage {
  get(id: string): Promise<{ id: string; label: string } | undefined>;
  save(id: string, label: string): Promise<{ id: string; label: string }>;
}

function makeWidgetDef(name: string, table: string, onBuild?: () => void) {
  let reads = 0;
  const rows = new Map<string, { id: string; label: string }>();

  const logging = defineLoggingConfig<WidgetStorage>({
    module: name,
    table,
    methods: {
      save: {
        enabled: true,
        getEntityId: (args) => args[0],
        after: async (_args, result) => result,
      },
    },
  });

  const readCache: StorageReadCacheConfig<WidgetStorage> = {
    module: name,
    methods: {
      get: cachedRead(),
      save: invalidatingWrite(),
    },
  };

  const def = defineStorage<WidgetStorage>({
    name,
    logging,
    readCache,
    build() {
      onBuild?.();
      return {
        async get(id) {
          reads += 1;
          return rows.get(id);
        },
        async save(id, label) {
          const row = { id, label };
          rows.set(id, row);
          return row;
        },
      };
    },
  });

  return { def, getReadCount: () => reads, resetReads: () => { reads = 0; } };
}

function parseTs(file: string, code: string): ts.SourceFile {
  return ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

describe("self-declaring storage registry", () => {
  beforeEach(() => {
    mocks.logInfo.mockClear();
    mocks.logError.mockClear();
    mocks.recordMutation.mockClear();
    mocks.readCacheScope = undefined;
  });

  it("defers construction until first getStorage call and caches the singleton", () => {
    let builds = 0;
    const { def } = makeWidgetDef("registryLazyTest", "registry_lazy_test_table", () => {
      builds += 1;
    });

    // Declaration itself does not construct the storage, yet registers its logged table.
    expect(builds).toBe(0);
    expect(getLoggedTableNames()).toContain("registry_lazy_test_table");

    const first = getStorage(def);
    const second = getStorage(def);

    expect(builds).toBe(1);
    expect(second).toBe(first);
    expect(LOGGING_WRAPPED in first).toBe(true);
  });

  it("applies read-cache inside logging in the canonical order", async () => {
    const { def, getReadCount } = makeWidgetDef("registryOrderTest", "registry_order_test_table");
    const store = getStorage(def);

    mocks.readCacheScope = makeReadCacheScope();
    await store.save("w1", "alpha");
    await flushDeferredLogging();
    expect(mocks.logInfo).toHaveBeenCalledTimes(1);

    const a = await store.get("w1");
    const b = await store.get("w1");
    expect(a).toEqual({ id: "w1", label: "alpha" });
    expect(b).toEqual({ id: "w1", label: "alpha" });
    expect(getReadCount()).toBe(1);

    // A logged write invalidates the inner read cache.
    await store.save("w1", "beta");
    await flushDeferredLogging();
    const c = await store.get("w1");
    expect(c).toEqual({ id: "w1", label: "beta" });
    expect(getReadCount()).toBe(2);
    expect(mocks.logInfo).toHaveBeenCalledTimes(2);
  });

  it("does not poison the singleton cache when build throws", () => {
    let attempts = 0;
    const def = defineStorage<{ ping(): string }>({
      name: "flakyRegistryTest",
      build() {
        attempts += 1;
        if (attempts === 1) throw new Error("transient init failure");
        return { ping: () => "pong" };
      },
    });

    expect(() => getStorage(def)).toThrow("transient init failure");
    const recovered = getStorage(def);
    expect(recovered.ping()).toBe("pong");
    expect(getStorage(def)).toBe(recovered);
    expect(attempts).toBe(2);
  });

  it("returns isolated instances for opt-out options without affecting the singleton", async () => {
    const { def, getReadCount, resetReads } = makeWidgetDef(
      "registryOptOutTest",
      "registry_opt_out_test_table",
    );
    const singleton = getStorage(def);

    const unlogged = getStorage(def, { logging: false });
    const uncached = getStorage(def, { cache: false });
    const raw = getStorage(def, { logging: false, cache: false });

    expect(unlogged).not.toBe(singleton);
    expect(uncached).not.toBe(singleton);
    expect(raw).not.toBe(singleton);
    expect(getStorage(def)).toBe(singleton);

    // logging: false skips the logging wrapper but keeps read caching.
    expect(LOGGING_WRAPPED in unlogged).toBe(false);
    mocks.readCacheScope = makeReadCacheScope();
    await unlogged.save("u1", "one");
    await flushDeferredLogging();
    expect(mocks.logInfo).not.toHaveBeenCalled();
    resetReads();
    await unlogged.get("u1");
    await unlogged.get("u1");
    expect(getReadCount()).toBe(1);

    // cache: false skips read caching but keeps the logging wrapper.
    expect(LOGGING_WRAPPED in uncached).toBe(true);
    await uncached.save("u2", "two");
    await flushDeferredLogging();
    expect(mocks.logInfo).toHaveBeenCalledTimes(1);
    resetReads();
    await uncached.get("u2");
    await uncached.get("u2");
    expect(getReadCount()).toBe(2);

    // Both false skips both wrappers.
    expect(LOGGING_WRAPPED in raw).toBe(false);
    mocks.logInfo.mockClear();
    await raw.save("u3", "three");
    await flushDeferredLogging();
    expect(mocks.logInfo).not.toHaveBeenCalled();
    resetReads();
    await raw.get("u3");
    await raw.get("u3");
    expect(getReadCount()).toBe(2);
  });
});

describe("storage-composition lint rules for registry", () => {
  it("forbids passing options to getStorage outside tests", () => {
    const appCode = `
      import { getStorage, getStorage as gs } from "./storage/registry";
      import * as registry from "./storage/registry";
      const ok = getStorage(def);
      const bad1 = getStorage(def, { logging: false });
      const bad2 = gs(def, { cache: false });
      const bad3 = registry.getStorage(def, opts);
    `;
    const violations = findDisallowedGetStorageOptionsInSource(
      parseTs("server/modules/example.ts", appCode),
      "server/modules/example.ts",
    );
    expect(violations.map((v) => v.callee)).toEqual(["getStorage", "gs", "registry.getStorage"]);

    const testViolations = findDisallowedGetStorageOptionsInSource(
      parseTs("tests/storage/example.test.ts", appCode),
      "tests/storage/example.test.ts",
    );
    expect(testViolations).toEqual([]);
  });

  it("forbids direct withStorageLogging / withStorageReadCache calls outside registry and tests", () => {
    const code = `
      import { withStorageLogging as wrapLog } from "./middleware/logging";
      import { withStorageReadCache } from "./middleware/read-cache";
      const a = wrapLog(raw, logCfg);
      const b = withStorageReadCache(raw, cacheCfg);
    `;
    const appViolations = findDirectWrapperCallsInSource(
      parseTs("server/modules/example.ts", code),
      "server/modules/example.ts",
    );
    expect(appViolations.map((v) => v.wrapper)).toEqual([
      "withStorageLogging",
      "withStorageReadCache",
    ]);

    expect(
      findDirectWrapperCallsInSource(
        parseTs("server/storage/registry.ts", code),
        "server/storage/registry.ts",
      ),
    ).toEqual([]);
    expect(
      findDirectWrapperCallsInSource(
        parseTs("tests/storage/example.test.ts", code),
        "tests/storage/example.test.ts",
      ),
    ).toEqual([]);
  });
});

describe("shared storage mock helpers", () => {
  it("covers every runtime export of middleware/logging and survives resetAllMocks", async () => {
    const actualLogging = await import("../../server/storage/middleware/logging");
    const stub = createStorageLoggingMock();
    expect(Object.keys(stub).sort()).toEqual(Object.keys(actualLogging).sort());

    vi.resetAllMocks();
    const impl = { ping: () => "ok" };
    expect((stub.withStorageLogging as (s: unknown) => unknown)(impl)).toBe(impl);
    expect((stub.defineLoggingConfig as (c: unknown) => unknown)({ module: "m" })).toEqual({ module: "m" });
    expect((stub.getLoggedTableNames as () => string[])()).toEqual([]);
  });

  it("covers every runtime export of transaction-context and survives resetAllMocks", async () => {
    const actualTx = await vi.importActual<typeof import("../../server/storage/transaction-context")>(
      "../../server/storage/transaction-context",
    );
    const stub = createTransactionContextMock();
    expect(Object.keys(stub).sort()).toEqual(Object.keys(actualTx).sort());

    vi.resetAllMocks();
    await expect((stub.runInTransaction as <T>(fn: () => Promise<T>) => Promise<T>)(async () => 42)).resolves.toBe(42);
    expect((stub.runOutsideTransaction as <T>(fn: () => T) => T)(() => "ok")).toBe("ok");
    let committed = false;
    (stub.onAfterCommit as (fn: () => void) => void)(() => { committed = true; });
    expect(committed).toBe(true);
    expect((stub.isInTransaction as () => boolean)()).toBe(false);
  });
});
