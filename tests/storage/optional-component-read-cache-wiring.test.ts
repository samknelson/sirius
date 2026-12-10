/**
 * Verifies that every optional component storage module declaring a
 * `StorageReadCacheConfig` is actually wired with `withStorageReadCache`
 * (inside `withStorageLogging`) on the live composed `storage` instance.
 *
 * Per-module unit tests exercise each config on fake objects, so a refactor
 * that drops `withStorageReadCache` from a component factory or places it
 * outside `withStorageLogging` would otherwise silently disable caching.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queryState = vi.hoisted(() => ({ count: 0 }));

function createStubQueryChain(): unknown {
  const chain: any = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: (value: unknown) => unknown, reject: (reason?: unknown) => unknown) => {
            queryState.count += 1;
            return Promise.resolve([]).then(resolve, reject);
          };
        }
        if (prop === "catch") {
          return (onRejected: (reason?: unknown) => unknown) => Promise.resolve([]).catch(onRejected);
        }
        if (prop === "finally") {
          return (onFinally: () => void) => Promise.resolve([]).finally(onFinally);
        }
        if (typeof prop === "symbol") return undefined;
        return (..._args: unknown[]) => chain;
      },
    },
  );
  return chain;
}

const stubClient = vi.hoisted(() => ({
  select: () => createStubQueryChain(),
  selectDistinct: () => createStubQueryChain(),
  execute: async () => {
    queryState.count += 1;
    return { rows: [{ exists: true }] };
  },
}));

vi.mock("../../server/storage/transaction-context", async () => (await import("./fixtures/storage-mocks")).createTransactionContextMock({
  getClient: () => stubClient,
  isInTransaction: () => false,
  getCurrentTransaction: () => undefined,
  onAfterCommit: (callback: () => void) => callback(),
  runOutsideTransaction: <T>(fn: () => T) => fn(),
  runInTransaction: async <T>(fn: () => Promise<T>) => fn(),
  runWithTransaction: async <T>(_tx: unknown, fn: () => Promise<T>) => fn(),
  runInSavepoint: async <T>(fn: () => Promise<T>) => fn(),
}));

import { storage } from "../../server/storage/database";
import {
  cachedRead,
  getStorageReadCacheStats,
  withStorageReadCache,
  type StorageReadCacheConfig,
  type StorageReadCacheMethod,
} from "../../server/storage/middleware/read-cache";
import { withStorageLogging } from "../../server/storage/middleware/logging";
import { openStorageReadCacheScope } from "../../server/middleware/request-context";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const COMPONENTS_DIR = path.join(REPO_ROOT, "components");

interface DiscoveredConfig {
  file: string;
  exportName: string;
  config: StorageReadCacheConfig<Record<string, any>>;
}

function collectComponentServerTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "tests" || entry.name === "__tests__" || entry.name === "node_modules") {
        continue;
      }
      collectComponentServerTsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function isStorageReadCacheMethod(value: unknown): value is StorageReadCacheMethod {
  if (!value || typeof value !== "object") return false;
  const kind = (value as { kind?: unknown }).kind;
  return kind === "read" || kind === "uncachedRead" || kind === "write";
}

function isStorageReadCacheConfig(value: unknown): value is StorageReadCacheConfig<Record<string, any>> {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.module !== "string" || candidate.module.length === 0) return false;
  if (!candidate.methods || typeof candidate.methods !== "object") return false;
  const methodEntries = Object.values(candidate.methods as Record<string, unknown>);
  if (candidate.invalidateScope === "all") return true;
  return methodEntries.length > 0 && methodEntries.every(isStorageReadCacheMethod);
}

async function discoverOptionalComponentReadCacheConfigs(): Promise<{
  configs: DiscoveredConfig[];
  unexportedFiles: string[];
}> {
  const configs: DiscoveredConfig[] = [];
  const unexportedFiles: string[] = [];

  for (const entry of fs.readdirSync(COMPONENTS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const serverDir = path.join(COMPONENTS_DIR, entry.name, "server");
    if (!fs.existsSync(serverDir)) continue;

    for (const file of collectComponentServerTsFiles(serverDir)) {
      const source = fs.readFileSync(file, "utf8");
      if (!/\bStorageReadCacheConfig\b/.test(source) && !/\bcachedRead\s*\(/.test(source)) {
        continue;
      }

      const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
      let foundInFile = 0;
      for (const [exportName, value] of Object.entries(mod)) {
        if (isStorageReadCacheConfig(value)) {
          configs.push({
            file: path.relative(REPO_ROOT, file),
            exportName,
            config: value,
          });
          foundInFile += 1;
        }
      }

      if (foundInFile === 0) {
        unexportedFiles.push(path.relative(REPO_ROOT, file));
      }
    }
  }

  configs.sort((a, b) => a.config.module.localeCompare(b.config.module));
  return { configs, unexportedFiles };
}

function pickCachedReadMethod(
  config: StorageReadCacheConfig<Record<string, any>>,
  storageModule: Record<string, any>,
): { methodName: string; args: unknown[] } {
  const cachedReads = Object.entries(config.methods)
    .filter(([, decl]) => decl?.kind === "read")
    .map(([name]) => name);

  if (cachedReads.length === 0) {
    throw new Error(`Read-cache config "${config.module}" declares no cachedRead() methods.`);
  }

  // Prefer a zero-argument read other than tableExists, then any non-tableExists read,
  // falling back to tableExists only if it is the sole declared cachedRead.
  const nonTableExists = cachedReads.filter((name) => name !== "tableExists");
  const candidates = nonTableExists.length > 0 ? nonTableExists : cachedReads;

  const zeroArg = candidates.find(
    (name) => typeof storageModule[name] === "function" && storageModule[name].length === 0,
  );
  if (zeroArg) {
    return { methodName: zeroArg, args: [] };
  }

  const chosen = candidates.find((name) => typeof storageModule[name] === "function") ?? candidates[0];
  const fn = storageModule[chosen];
  const arity = typeof fn === "function" ? fn.length : 1;
  return {
    methodName: chosen,
    args: Array.from({ length: arity }, (_, i) => `probe-${i}`),
  };
}

describe("optional component read-cache wiring on live storage", () => {
  beforeEach(() => {
    queryState.count = 0;
  });

  it("wires every optional component StorageReadCacheConfig on the live composed storage instance", async () => {
    const { configs, unexportedFiles } = await discoverOptionalComponentReadCacheConfigs();

    expect(
      unexportedFiles,
      "Files declaring StorageReadCacheConfig or cachedRead() must export their config for verification",
    ).toEqual([]);
    expect(configs.length).toBeGreaterThan(0);

    // Module namespaces must be unique across all optional component configs.
    const seenModules = new Set<string>();
    for (const { file, config } of configs) {
      expect(seenModules.has(config.module), `Duplicate read-cache module "${config.module}" in ${file}`).toBe(false);
      seenModules.add(config.module);
    }

    const liveStorage = storage as unknown as Record<string, Record<string, any> | undefined>;

    for (const { file, exportName, config } of configs) {
      const storageModule = liveStorage[config.module];
      expect(
        storageModule,
        `Expected live storage.${config.module} to exist for ${exportName} (${file})`,
      ).toBeDefined();

      const { methodName, args } = pickCachedReadMethod(config, storageModule!);
      expect(
        typeof storageModule![methodName],
        `Expected storage.${config.module}.${methodName} to be a function`,
      ).toBe("function");

      const opKey = `${config.module}.${methodName}`;

      await openStorageReadCacheScope(async () => {
        queryState.count = 0;

        await storageModule![methodName](...args);
        const afterFirst = getStorageReadCacheStats();
        expect(
          afterFirst?.byMethod[opKey],
          `First call to live storage.${opKey} (${file}) should record a cache miss (is withStorageReadCache wired?)`,
        ).toEqual({ hits: 0, misses: 1 });
        const queriesAfterFirst = queryState.count;
        expect(queriesAfterFirst, `Expected live storage.${opKey} to query the client on cache miss`).toBeGreaterThanOrEqual(1);

        await storageModule![methodName](...args);
        const afterSecond = getStorageReadCacheStats();
        expect(
          afterSecond?.byMethod[opKey],
          `Second call to live storage.${opKey} (${file}) should record a cache hit`,
        ).toEqual({ hits: 1, misses: 1 });
        expect(
          queryState.count,
          `Second call to live storage.${opKey} (${file}) should be served from cache without querying the client`,
        ).toBe(queriesAfterFirst);
      });
    }
  });

  it("rejects wrapping withStorageReadCache outside withStorageLogging", async () => {
    const base = {
      getItem: async (id: string) => ({ id }),
    };
    const logged = withStorageLogging(base, {
      module: "test-order-check",
      table: "test_order_check",
      methods: {},
    });

    expect(() =>
      withStorageReadCache(logged, {
        module: "testOrderCheck",
        methods: { getItem: cachedRead() },
      }),
    ).toThrow(/inside withStorageLogging/i);

    // Correct order: read cache inside logging succeeds and records cache hits.
    const correctlyWrapped = withStorageLogging(
      withStorageReadCache(
        { getItem: async (id: string) => ({ id }) },
        { module: "testOrderCheckOk", methods: { getItem: cachedRead() } },
      ),
      { module: "test-order-check-ok", table: "test_order_check_ok", methods: {} },
    );

    await openStorageReadCacheScope(async () => {
      await correctlyWrapped.getItem("1");
      await correctlyWrapped.getItem("1");
      expect(getStorageReadCacheStats()?.byMethod["testOrderCheckOk.getItem"]).toEqual({
        hits: 1,
        misses: 1,
      });
    });
  });
});
