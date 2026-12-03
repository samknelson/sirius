import { sql } from "drizzle-orm";
import { db } from "../../../../server/db";
import {
  registerComponentMigration,
  type Migration,
} from "../../../../server/services/boot/migration-runner";

const COMPONENT_ID = "bulk";

/**
 * One postal letter body: `bulk_messages_postal.body_html`.
 *
 * Before the bao-stg merge, main kept an authored bulk letter body inside the
 * row's `data` JSON under `body`, while BAO kept it in the `body_html` column
 * (added by 002). The merged code reads and writes only `body_html`, so copy
 * any stored `data.body` across (never overwriting a body already there) and
 * remove the old key. BAO databases never wrote `data.body`, so this is a
 * no-op there. Safe to re-run.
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
