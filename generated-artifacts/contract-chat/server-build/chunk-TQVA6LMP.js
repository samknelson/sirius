import {
  getCurrentTransaction,
  init_transaction_context
} from "./chunk-HVPAGSF3.js";
import {
  init_db,
  pool
} from "./chunk-7LNVDT3B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/system/semaphores.ts
import { sql } from "drizzle-orm";
async function guardSemaphoreTransaction(id, assertOwned, work) {
  const tx = getCurrentTransaction();
  if (!tx) throw new Error("Semaphore mutation fencing requires an ambient transaction");
  assertOwned();
  const previous = await tx.execute(sql`SELECT current_setting('lock_timeout') AS timeout`);
  await tx.execute(sql`SELECT set_config('lock_timeout', '2s', true)`);
  try {
    await tx.execute(sql`SELECT key FROM semaphores WHERE key = ${id.key} FOR UPDATE`);
  } catch {
    throw new SemaphoreLost();
  }
  await tx.execute(sql`SELECT set_config('lock_timeout', ${String(previous.rows[0].timeout)}, true)`);
  const check = async () => {
    assertOwned();
    const current = await tx.execute(sql`SELECT key FROM semaphores
      WHERE key = ${id.key} AND owner_process_id = ${id.owner}
      AND ownership_token = ${id.token} AND expires_at > clock_timestamp()`);
    if (!current.rowCount) throw new SemaphoreLost();
    assertOwned();
  };
  await check();
  const result = await work();
  await check();
  return result;
}
async function transaction(work, readOnly = false) {
  let client;
  let expired = false;
  let released = false;
  const onError = () => {
  };
  const destroy = () => {
    if (client && !released) {
      released = true;
      client.release(true);
    }
  };
  let timer;
  const timeoutError = () => readOnly ? new Error("Semaphore status read timed out") : new SemaphoreLost();
  const operation = (async () => {
    client = await pool.connect();
    client.on("error", onError);
    if (expired) {
      destroy();
      throw timeoutError();
    }
    try {
      await client.query("BEGIN");
      await client.query(readOnly ? "SET LOCAL transaction_read_only = on" : "SET LOCAL transaction_read_only = off");
      await client.query("SET LOCAL statement_timeout = '4s'");
      await client.query("SET LOCAL lock_timeout = '2s'");
      const result = await work(client);
      if (expired) throw timeoutError();
      await client.query("COMMIT");
      return result;
    } catch (error) {
      destroy();
      throw error;
    } finally {
      if (!released) {
        released = true;
        client.removeListener("error", onError);
        client.release();
      }
    }
  })();
  try {
    return await Promise.race([operation, new Promise((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        destroy();
        reject(timeoutError());
      }, SEMAPHORE_OPERATION_MS);
      timer.unref();
    })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
var SEMAPHORE_OPERATION_MS, SEMAPHORE_LEASE_MS, SemaphoreLost, values, semaphoreHistoryTransaction, SEMAPHORE_STATUS_LIMIT, semaphoreStorage;
var init_semaphores = __esm({
  "server/storage/system/semaphores.ts"() {
    init_db();
    init_transaction_context();
    SEMAPHORE_OPERATION_MS = 5e3;
    SEMAPHORE_LEASE_MS = 3e4;
    SemaphoreLost = class extends Error {
      constructor() {
        super("Semaphore ownership lost. Partial work may still be finishing; results are uncertain. Nothing was automatically retried.");
      }
    };
    values = (id) => [id.key, id.owner, id.token];
    semaphoreHistoryTransaction = transaction;
    SEMAPHORE_STATUS_LIMIT = 200;
    semaphoreStorage = {
      /** Independent, bounded read; telemetry is descriptive, never lease authority. */
      status() {
        return transaction(async (client) => {
          const { rows } = await client.query(`
        WITH observation AS MATERIALIZED (SELECT clock_timestamp() AS observed_at),
        resources AS (
          SELECT key, owner_process_id, expires_at FROM semaphores
          ORDER BY (key = 'cron:scheduler') DESC, key
          LIMIT $1
        )
        SELECT observation.observed_at, resources.key, resources.owner_process_id,
          resources.expires_at, processes.name AS owner_name,
          processes.id IS NOT NULL AS telemetry_present,
          CASE WHEN resources.owner_process_id IS NULL THEN 'unowned'
            WHEN resources.expires_at <= observation.observed_at THEN 'expired'
            ELSE 'held' END AS state
        FROM observation LEFT JOIN resources ON true
        LEFT JOIN processes ON processes.id = resources.owner_process_id
        ORDER BY (resources.key = 'cron:scheduler') DESC, resources.key
      `, [SEMAPHORE_STATUS_LIMIT + 1]);
          return {
            observedAt: rows[0].observed_at,
            truncated: rows.length > SEMAPHORE_STATUS_LIMIT,
            entries: rows.filter((row) => row.key !== null).slice(0, SEMAPHORE_STATUS_LIMIT).map((row) => ({
              key: row.key,
              ownerProcessId: row.owner_process_id,
              expiresAt: row.expires_at,
              ownerName: row.owner_name,
              ownerTelemetry: row.telemetry_present ? "present" : "missing",
              state: row.state
            }))
          };
        }, true);
      },
      claim(id) {
        return transaction(async (client) => {
          const result = await client.query(`
        INSERT INTO semaphores (key, owner_process_id, ownership_token, expires_at)
        VALUES ($1, $2, $3, clock_timestamp() + interval '30 seconds')
        ON CONFLICT (key) DO UPDATE SET owner_process_id = EXCLUDED.owner_process_id,
          ownership_token = EXCLUDED.ownership_token, expires_at = clock_timestamp() + interval '30 seconds'
        WHERE semaphores.ownership_token IS NULL OR semaphores.expires_at <= clock_timestamp()
        RETURNING key`, values(id));
          return result.rowCount === 1;
        });
      },
      renew(id) {
        return transaction(async (client) => {
          const result = await client.query(`UPDATE semaphores SET expires_at = clock_timestamp() + interval '30 seconds'
        WHERE key = $1 AND owner_process_id = $2 AND ownership_token = $3
        AND expires_at > clock_timestamp() RETURNING key`, values(id));
          return result.rowCount === 1;
        });
      },
      release(id) {
        return transaction(async (client) => {
          await client.query(`UPDATE semaphores SET owner_process_id = NULL, ownership_token = NULL, expires_at = NULL
        WHERE key = $1 AND owner_process_id = $2 AND ownership_token = $3`, values(id));
        });
      },
      guarded(id, work) {
        return transaction(async (client) => {
          await client.query("SELECT key FROM semaphores WHERE key = $1 FOR UPDATE", [id.key]);
          const check = async () => {
            const result2 = await client.query(`SELECT key FROM semaphores
          WHERE key = $1 AND owner_process_id = $2 AND ownership_token = $3
          AND expires_at > clock_timestamp()`, values(id));
            if (!result2.rowCount) throw new SemaphoreLost();
          };
          await check();
          const result = await work(client);
          await check();
          return result;
        });
      }
    };
  }
});

export {
  SEMAPHORE_OPERATION_MS,
  SEMAPHORE_LEASE_MS,
  SemaphoreLost,
  guardSemaphoreTransaction,
  semaphoreHistoryTransaction,
  SEMAPHORE_STATUS_LIMIT,
  semaphoreStorage,
  init_semaphores
};
