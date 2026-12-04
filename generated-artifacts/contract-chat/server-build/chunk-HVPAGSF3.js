import {
  db,
  init_db,
  pool
} from "./chunk-7LNVDT3B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/transaction-context.ts
import { AsyncLocalStorage } from "async_hooks";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
function onAfterCommit(callback) {
  const queue = afterCommitStorage.getStore();
  if (queue) {
    queue.push(callback);
    return;
  }
  callback();
}
function getClient() {
  return transactionStorage.getStore() ?? db;
}
function runOutsideTransaction(fn) {
  return transactionStorage.exit(() => afterCommitStorage.exit(fn));
}
function runWithTransaction(tx, fn) {
  return transactionStorage.run(tx, fn);
}
function getCurrentTransaction() {
  return transactionStorage.getStore();
}
function isInTransaction() {
  return transactionStorage.getStore() !== void 0;
}
async function runInTransaction(fn, limits) {
  const existingTx = transactionStorage.getStore();
  if (existingTx) {
    if (limits) throw new Error("Transaction limits require a new outer transaction.");
    return fn();
  }
  const afterCommit = [];
  const result = await afterCommitStorage.run(
    afterCommit,
    () => limits ? limitedTransaction(fn, limits) : db.transaction(async (tx) => transactionStorage.run(tx, fn))
  );
  for (const callback of afterCommit) {
    try {
      callback();
    } catch {
    }
  }
  return result;
}
function isDatabaseInterruption(error) {
  const seen = /* @__PURE__ */ new Set();
  while (error && typeof error === "object" && !seen.has(error)) {
    seen.add(error);
    const value = error;
    if (value.code === "57014" || value.code === "25P03" || value.code?.startsWith("08") || /^57P0[123]$/.test(value.code ?? "")) return true;
    error = value.cause;
  }
  return false;
}
async function limitedTransaction(fn, limits) {
  for (const ms of [limits.statementMs, limits.idleMs]) {
    if (!Number.isSafeInteger(ms) || ms <= 0) throw new Error("Transaction limits must be positive milliseconds.");
  }
  const client = await pool.connect();
  let failed = false;
  let released = false;
  const destroy = () => {
    if (!released) {
      released = true;
      client.release(true);
    }
  };
  let rejectFailure;
  const failure = new Promise((_, reject) => {
    rejectFailure = reject;
  });
  const onError = () => {
    failed = true;
    destroy();
    rejectFailure(new TransactionInterrupted());
  };
  client.on("error", onError);
  const operation = drizzle(client).transaction(async (tx) => {
    await tx.execute(sql`SELECT
      set_config('statement_timeout', ${String(limits.statementMs)}, true),
      set_config('idle_in_transaction_session_timeout', ${String(limits.idleMs)}, true),
      set_config('application_name', ${limits.applicationName}, true)`);
    try {
      const result = await transactionStorage.run(tx, fn);
      if (failed) throw new TransactionInterrupted();
      return result;
    } catch (error) {
      if (isDatabaseInterruption(error)) throw new TransactionInterrupted();
      throw error;
    }
  });
  try {
    return await Promise.race([operation, failure]);
  } catch (error) {
    destroy();
    if (failed || isDatabaseInterruption(error)) throw new TransactionInterrupted();
    throw error;
  } finally {
    if (!released) {
      client.removeListener("error", onError);
      released = true;
      client.release();
    }
  }
}
async function runInSavepoint(fn) {
  const existingTx = transactionStorage.getStore();
  if (!existingTx) return runInTransaction(fn);
  const outerAfterCommit = afterCommitStorage.getStore();
  if (!outerAfterCommit) {
    throw new Error("A savepoint requires an outer transaction with after-commit tracking.");
  }
  const nestedAfterCommit = [];
  const result = await existingTx.transaction(
    (savepoint) => afterCommitStorage.run(
      nestedAfterCommit,
      () => transactionStorage.run(savepoint, fn)
    )
  );
  outerAfterCommit.push(...nestedAfterCommit);
  return result;
}
var transactionStorage, afterCommitStorage, TransactionInterrupted;
var init_transaction_context = __esm({
  "server/storage/transaction-context.ts"() {
    init_db();
    transactionStorage = new AsyncLocalStorage();
    afterCommitStorage = new AsyncLocalStorage();
    TransactionInterrupted = class extends Error {
      constructor() {
        super("Database transaction interrupted; partial earlier work may remain.");
      }
    };
  }
});

export {
  onAfterCommit,
  getClient,
  runOutsideTransaction,
  runWithTransaction,
  getCurrentTransaction,
  isInTransaction,
  runInTransaction,
  TransactionInterrupted,
  runInSavepoint,
  init_transaction_context
};
