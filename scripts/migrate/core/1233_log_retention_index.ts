import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";

registerMigration({
  version: 1233,
  name: "log_retention_index",
  description: "Bound exact-pair System Log retention scans by module, operation and timestamp",
  async up() {
    await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_winston_logs_retention
      ON winston_logs(module, operation, timestamp, id)`);
  },
});
