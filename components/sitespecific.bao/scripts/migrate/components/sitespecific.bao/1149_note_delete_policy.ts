import { sql } from "drizzle-orm";
import { db } from "../../../../../../server/db";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

async function up(): Promise<void> {
  await db.transaction(async tx => {
    const present = await tx.execute(sql`
      SELECT to_regclass('sitespecific_bao_case_notes') IS NOT NULL AS present
    `);
    const exists = present.rows[0]?.present;
    if (exists === false || exists === "f") return;
    if (exists !== true && exists !== "t") throw new Error("Could not determine whether BAO case-note links exist");
    // The enabled component's transactional refusal protects linked notes.
    // A disabled/removed component must not leave an unconditional DB veto.
    // Replacing the FK changes future deletion behavior, not existing rows.
    await tx.execute(sql`
      ALTER TABLE sitespecific_bao_case_notes
        DROP CONSTRAINT IF EXISTS sitespecific_bao_case_notes_note_id_fkey
    `);
    await tx.execute(sql`
      ALTER TABLE sitespecific_bao_case_notes
        ADD CONSTRAINT sitespecific_bao_case_notes_note_id_fkey
        FOREIGN KEY (note_id) REFERENCES entity_notes(id) ON DELETE CASCADE
    `);
  });
}

const migration: Migration = {
  version: 1149,
  name: "note_delete_policy",
  description: "Delegate case-linked note protection to enabled BAO, retaining cases when a note is deliberately deleted",
  up,
};
registerComponentMigration("sitespecific.bao", migration);
export default migration;
