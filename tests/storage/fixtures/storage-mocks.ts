/**
 * Complete, import-free stubs for `server/storage/middleware/logging` and
 * `server/storage/transaction-context`.
 *
 * Isolated unit tests mock these modules to avoid loading `server/storage/db`,
 * `server/logger`, or `entity-metadata` at import time. Hand-rolled partial
 * mocks break whenever a newly imported module uses `defineStorage()` (which
 * calls `registerLoggedTables()` at module load time) or adds a
 * `runInTransaction()` / `onAfterCommit()` call.
 *
 * Both factories are type-checked against the real modules' runtime exports
 * using `import type` (erased at runtime, so no server modules are imported).
 * Default implementations are plain functions rather than `vi.fn()` so
 * `vi.resetAllMocks()` in a suite's `beforeEach` does not erase them.
 */
import type * as StorageLoggingModule from "../../../server/storage/middleware/logging";
import type * as TransactionContextModule from "../../../server/storage/transaction-context";

type StorageLoggingExports = {
  [K in keyof typeof StorageLoggingModule]: unknown;
};

type TransactionContextExports = {
  [K in keyof typeof TransactionContextModule]: unknown;
};

export class StubTransactionInterrupted extends Error {
  constructor() {
    super("Database transaction interrupted; partial earlier work may remain.");
  }
}

export function createStorageLoggingMock(
  overrides: Partial<StorageLoggingExports> = {},
): StorageLoggingExports {
  return {
    getLoggedTableNames: () => [],
    getModulesNamingTablesAtRuntime: () => [],
    defineLoggingConfig: <T>(config: T) => config,
    withMasqueradeMeta: <T>(details: T) => details,
    flushDeferredStorageWork: async () => {},
    setStorageLogSampling: async () => {},
    registerLoggedTables: () => {},
    withStorageLogging: <T>(storage: T) => storage,
    ...overrides,
  } satisfies StorageLoggingExports;
}

export function createTransactionContextMock(
  overrides: Partial<TransactionContextExports> = {},
): TransactionContextExports {
  return {
    onAfterCommit: (callback: () => void) => {
      callback();
    },
    getClient: () => {
      throw new Error(
        "getClient() was called on createTransactionContextMock() without a stubbed client",
      );
    },
    runOutsideTransaction: <T>(fn: () => T) => fn(),
    runWithTransaction: async <T>(_tx: unknown, fn: () => Promise<T>) => fn(),
    getCurrentTransaction: () => undefined,
    isInTransaction: () => false,
    runInTransaction: async <T>(fn: () => Promise<T>) => fn(),
    runInSavepoint: async <T>(fn: () => Promise<T>) => fn(),
    TransactionInterrupted: StubTransactionInterrupted,
    ...overrides,
  } satisfies TransactionContextExports;
}
