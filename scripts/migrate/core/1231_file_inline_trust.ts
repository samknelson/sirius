import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

const migration: Migration = {
  version: 1231,
  name: "file_inline_trust",
  description: "Default all files to unapproved and bind explicit inline approval to content",
  async up() {
    await db.execute(sql`ALTER TABLE files
      ADD COLUMN IF NOT EXISTS trusted boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS trusted_content_hash varchar`);
  },
};
registerMigration(migration);
export default migration;
