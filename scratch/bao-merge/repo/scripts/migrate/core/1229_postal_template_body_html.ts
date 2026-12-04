import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

/**
 * One postal letter body key: `bodyHtml`.
 *
 * Before the bao-stg merge, main's postal letter templates stored their letter
 * body under `content.body`; BAO's use `content.bodyHtml`, which is the only
 * key the merged postal medium declares. Move `body` across (never overwriting
 * a non-blank `bodyHtml`) and drop the old key. BAO databases never wrote
 * `content.body` for postal templates, so this is a no-op there. Safe to re-run.
 */
const migration: Migration = {
  version: 1229,
  name: "postal_template_body_html",
  description: "Move postal letter template content.body into content.bodyHtml.",
  async up() {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        UPDATE letter_templates
        SET content = (content - 'body') || jsonb_build_object(
          'bodyHtml',
          COALESCE(NULLIF(btrim(content->>'bodyHtml'), ''), content->>'body')
        )
        WHERE medium = 'postal' AND content ? 'body'
      `);
    });
  },
};
registerMigration(migration);
export default migration;
