/**
 * The storage read-cache mechanism's own rules.
 *
 * The user-identity behaviors it now carries are covered end-to-end in
 * `tests/auth/request-permission-memoization.test.ts`. What is tested here is
 * the part no module can be relied on to notice if it breaks: the mechanism
 * is shared, declarative, and silently wrong rather than loud when a rule
 * stops holding — a cache that outlives a transaction, a write that stops
 * invalidating, or a kill switch that no longer switches anything off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ inTransaction: false, afterCommit: [] as Array<() => void> }));

vi.mock("../../server/storage/transaction-context", async () => (await import("./fixtures/storage-mocks")).createTransactionContextMock({
  isInTransaction: () => state.inTransaction,
  onAfterCommit: (callback: () => void) => {
    if (state.inTransaction) state.afterCommit.push(callback);
    else callback();
  },
}));

/** Commit the open transaction: leave it, then run what it deferred. */
function commit(): void {
  state.inTransaction = false;
  const queued = state.afterCommit.splice(0);
  for (const callback of queued) callback();
}

import {
  cachedRead,
  getStorageReadCacheStats,
  invalidatingWrite,
  isStorageReadCacheActive,
  uncachedRead,
  withStorageReadCache,
  type StorageReadCacheConfig,
} from "../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../server/middleware/request-context";

interface ThingStorage {
  getThing(id: string): Promise<{ id: string; tags: string[] }>;
  countThings(): Promise<number>;
  updateThing(id: string, name: string): Promise<string>;
  reseedEverything(): Promise<void>;
}

interface AnythingStorage {
  execute(sql: string): Promise<void>;
}

const calls = {
  getThing: [] as string[],
  countThings: 0,
  updateThing: 0,
  reseedEverything: 0,
};
let failNextRead = false;

function createThingStorage(): ThingStorage {
  return {
    async getThing(id: string) {
      calls.getThing.push(id);
      if (failNextRead) {
        failNextRead = false;
        throw new Error("transient read failure");
      }
      return { id, tags: ["original"] };
    },
    async countThings() {
      calls.countThings++;
      return 7;
    },
    async updateThing(id: string, name: string) {
      calls.updateThing++;
      return `${id}:${name}`;
    },
    async reseedEverything() {
      calls.reseedEverything++;
    },
  };
}

const thingConfig: StorageReadCacheConfig<ThingStorage> = {
  module: "things",
  methods: {
    getThing: cachedRead(),
    countThings: uncachedRead(),
    updateThing: invalidatingWrite([{ read: "getThing", key: args => args[0] }]),
    // reseedEverything is deliberately undeclared: the conservative default.
  },
};

const anythingConfig: StorageReadCacheConfig<AnythingStorage> = {
  module: "anything",
  invalidateScope: "all",
  methods: {},
};

let things: ThingStorage;
let anything: AnythingStorage;

beforeEach(() => {
  calls.getThing = [];
  calls.countThings = 0;
  calls.updateThing = 0;
  calls.reseedEverything = 0;
  failNextRead = false;
  state.inTransaction = false;
  state.afterCommit = [];
  delete process.env.STORAGE_READ_CACHE_DISABLED;
  things = withStorageReadCache(createThingStorage(), thingConfig);
  anything = withStorageReadCache({ async execute() {} } as AnythingStorage, anythingConfig);
});

afterEach(() => {
  delete process.env.STORAGE_READ_CACHE_DISABLED;
});

describe("storage read cache", () => {
  it("issues one query for repeated and concurrent reads, and counts hits", async () => {
    await openStorageReadCacheScope(async () => {
      const [a, b] = await Promise.all([things.getThing("t1"), things.getThing("t1")]);
      const c = await things.getThing("t1");
      const other = await things.getThing("t2");

      expect([a.id, b.id, c.id, other.id]).toEqual(["t1", "t1", "t1", "t2"]);
      expect(calls.getThing).toEqual(["t1", "t2"]);
      expect(getStorageReadCacheStats()).toEqual({
        hits: 2,
        misses: 2,
        byMethod: { "things.getThing": { hits: 2, misses: 2 } },
      });
    });
  });

  it("passes reads through when no scope is open", async () => {
    expect(isStorageReadCacheActive()).toBe(false);
    await things.getThing("t1");
    await things.getThing("t1");
    expect(calls.getThing).toEqual(["t1", "t1"]);
    expect(getStorageReadCacheStats()).toBeUndefined();
  });

  it("neither reads nor populates the cache inside a transaction", async () => {
    await openStorageReadCacheScope(async () => {
      await things.getThing("t1");

      state.inTransaction = true;
      expect(isStorageReadCacheActive()).toBe(false);
      // The cached value must not be served to a transaction, which may have
      // written the row itself.
      await things.getThing("t1");
      // Nor may the transaction's own read be kept: it may roll back.
      await things.getThing("t2");
      state.inTransaction = false;

      await things.getThing("t2");
      expect(calls.getThing).toEqual(["t1", "t1", "t2", "t2"]);
    });
  });

  it("does not cache a failed read", async () => {
    await openStorageReadCacheScope(async () => {
      failNextRead = true;
      await expect(things.getThing("t1")).rejects.toThrow("transient read failure");
      await expect(things.getThing("t1")).resolves.toEqual({ id: "t1", tags: ["original"] });
      expect(calls.getThing).toEqual(["t1", "t1"]);
    });
  });

  it("drops the keys a write names, and everything the module cached when it names none", async () => {
    await openStorageReadCacheScope(async () => {
      await things.getThing("t1");
      await things.getThing("t2");

      await things.updateThing("t1", "renamed");
      await things.getThing("t1");
      await things.getThing("t2");
      expect(calls.getThing).toEqual(["t1", "t2", "t1"]);

      // An undeclared method is treated as a write of unknown reach.
      await things.reseedEverything();
      await things.getThing("t1");
      await things.getThing("t2");
      expect(calls.getThing).toEqual(["t1", "t2", "t1", "t1", "t2"]);
    });
  });

  it("re-invalidates on commit, so a read taken outside the transaction cannot outlive it", async () => {
    await openStorageReadCacheScope(async () => {
      state.inTransaction = true;
      await things.updateThing("t1", "renamed");

      // An authority check reads deliberately OUTSIDE the open transaction,
      // and so caches the pre-commit row.
      state.inTransaction = false;
      await things.getThing("t1");
      state.inTransaction = true;

      commit();

      await things.getThing("t1");
      expect(calls.getThing).toEqual(["t1", "t1"]);
    });
  });

  it("clears every module's entries when a scope-wide module runs", async () => {
    await openStorageReadCacheScope(async () => {
      await things.getThing("t1");
      await anything.execute("UPDATE things SET name = 'x'");
      await things.getThing("t1");
      expect(calls.getThing).toEqual(["t1", "t1"]);
    });
  });

  it("hands every caller its own copy", async () => {
    await openStorageReadCacheScope(async () => {
      const first = await things.getThing("t1");
      first.tags.push("mutated");

      expect((await things.getThing("t1")).tags).toEqual(["original"]);
      expect(calls.getThing).toEqual(["t1"]);
    });
  });

  it("caches nothing while the kill switch is set", async () => {
    process.env.STORAGE_READ_CACHE_DISABLED = "true";
    await openStorageReadCacheScope(async () => {
      expect(isStorageReadCacheActive()).toBe(false);
      await things.getThing("t1");
      await things.getThing("t1");
      expect(calls.getThing).toEqual(["t1", "t1"]);
    });

    delete process.env.STORAGE_READ_CACHE_DISABLED;
    await openStorageReadCacheScope(async () => {
      await things.getThing("t1");
      await things.getThing("t1");
      expect(calls.getThing).toEqual(["t1", "t1", "t1"]);
    });
  });

  it("leaves undeclared reads and non-cacheable methods alone", async () => {
    await openStorageReadCacheScope(async () => {
      expect(await things.countThings()).toBe(7);
      await things.getThing("t1");
      // An uncached read must not invalidate what the module has cached.
      expect(await things.countThings()).toBe(7);
      await things.getThing("t1");
      expect(calls.countThings).toBe(2);
      expect(calls.getThing).toEqual(["t1"]);
    });
  });
});
