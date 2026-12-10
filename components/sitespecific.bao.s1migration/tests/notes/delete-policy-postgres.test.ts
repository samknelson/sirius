import { installNotePgFixture, pool } from "../../../../tests/notes/fixtures/postgres";
import { beforeEach, describe, expect, it } from "vitest";
import { s1EntityNotes } from "../../server/plugins/system/oneoff/plugins/s1-migration/entity-notes";

describe.skipIf(process.env.NOTES_DELETE_PG !== "1")("migration-only linked-note protection", () => {
  installNotePgFixture();
  beforeEach(async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS sitespecific_bao_case_notes(id text PRIMARY KEY, note_id varchar REFERENCES entity_notes(id) ON DELETE CASCADE);
      UPDATE entity_notes SET data='{"s1Loader":"fixture"}'::jsonb;
      INSERT INTO sitespecific_bao_case_notes VALUES ('link','note');
    `);
  });
  it.each(["single", "bulk"])("refuses %s deletion independently of the cascading FK", async mode => {
    const deleting = mode === "single"
      ? s1EntityNotes.deleteForMigration("note", "fixture")
      : s1EntityNotes.bulkDeleteForMigration(["note"], "fixture");
    await expect(deleting).rejects.toThrow("This note is part of a BAO case and cannot be deleted.");
    expect((await pool.query("SELECT id FROM entity_notes")).rowCount).toBe(1);
    expect((await pool.query("SELECT id FROM sitespecific_bao_case_notes")).rowCount).toBe(1);
  });
  it("retains ownership checks and missing-row accounting for unlinked notes", async () => {
    await pool.query("DELETE FROM sitespecific_bao_case_notes");
    await expect(s1EntityNotes.deleteForMigration("note", "someone-else"))
      .rejects.toThrow("ownership verification failed");
    await expect(s1EntityNotes.bulkDeleteForMigration(["note", "missing"], "fixture"))
      .resolves.toEqual({ deleted: 1, missing: 1 });
    await expect(s1EntityNotes.deleteForMigration("note", "fixture")).resolves.toBe("missing");
  });
});
