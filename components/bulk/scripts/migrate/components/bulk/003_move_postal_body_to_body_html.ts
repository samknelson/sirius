import { sql } from "drizzle-orm";
import { db } from "../../../../../../server/db";
import {
  registerComponentMigration,
  type Migration,
} from "../../../../../../server/services/boot/migration-runner";

const COMPONENT_ID = "bulk";

/**
 * One postal letter body: `bulk_messages_postal.body_html`.
 *
 * Older bulk letter rows kept their authored body in `data.body`; other
 * databases already used `body_html` (added by 002). Current code reads and
 * writes only `body_html`, so copy any stored `data.body` across (never
 * overwriting a body already there) and remove the old key. Rows already
 * using `body_html` are unaffected. Safe to re-run.
 */
async function up(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE bulk_messages_postal
      SET body_html = COALESCE(NULLIF(btrim(body_html), ''), data->>'body'),
          data = data - 'body'
      WHERE data ? 'body'
    `);
  });
}

const migration: Migration = {
  version: 3,
  name: "move_postal_body_to_body_html",
  description: "Move main's bulk postal data.body into the single body_html column.",
  up,
};

registerComponentMigration(COMPONENT_ID, migration);

export default migration;
