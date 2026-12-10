import { pool } from "./db";

/**
 * Offline infrastructure read, deliberately avoiding the storage barrel and
 * its application registries. One repeatable, database-enforced read-only
 * snapshot; no migrations, cache refreshes, lifecycle calls or queue listeners.
 */
export async function readPrerequisiteSnapshot(): Promise<{ savedState: unknown; tables: Set<string> }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '5000ms'");
    await client.query("SET LOCAL lock_timeout = '2000ms'");
    const settings = await client.query(
      "SELECT value FROM variables WHERE name = $1", ["components"],
    );
    if (settings.rows.length > 1) throw new Error("Duplicate components variables; cannot determine saved settings");
    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    await client.query("COMMIT");
    return {
      savedState: settings.rows.length ? settings.rows[0].value : {},
      tables: new Set(tables.rows.map(row => row.table_name)),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePrerequisiteConnection(): Promise<void> {
  await pool.end();
}
