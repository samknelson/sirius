import { installNotePgFixture, pool } from "../../../../tests/notes/fixtures/postgres";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";

vi.mock("../../../../server/services/boot/migration-runner", () => ({
  registerMigration: vi.fn(), registerComponentMigration: vi.fn(),
}));
import componentMigration from "../../scripts/migrate/components/sitespecific.bao/1149_note_delete_policy";
import retainedMigration from "../../scripts/migrate/core/1230_note_delete_policy";
import { sitespecificBaoCaseNotes } from "../../shared/schema/sitespecific/bao/schema";

describe.skipIf(process.env.NOTES_DELETE_PG !== "1")("case-note delete-policy upgrade", () => {
  installNotePgFixture();
  beforeEach(async () => {
    await pool.query(`
      DROP TABLE IF EXISTS sitespecific_bao_case_notes;
      DROP TABLE IF EXISTS sitespecific_bao_cases;
      CREATE TABLE sitespecific_bao_cases(id text PRIMARY KEY);
      CREATE TABLE sitespecific_bao_case_notes(
        id text PRIMARY KEY, case_id text REFERENCES sitespecific_bao_cases(id),
        note_id varchar,
        CONSTRAINT sitespecific_bao_case_notes_note_id_fkey
          FOREIGN KEY(note_id) REFERENCES entity_notes(id) ON DELETE RESTRICT
      );
      INSERT INTO sitespecific_bao_cases VALUES ('case');
      INSERT INTO sitespecific_bao_case_notes VALUES ('link','case','note');
    `);
  });
  it("upgrades retained-disabled tables without deleting data and matches the declared FK", async () => {
    expect(retainedMigration.up).toBe(componentMigration.up);
    await retainedMigration.up();
    await componentMigration.up(); // safe on later enable and repeated execution
    expect((await pool.query("SELECT id FROM entity_notes")).rowCount).toBe(1);
    expect((await pool.query("SELECT id FROM sitespecific_bao_case_notes")).rowCount).toBe(1);
    const constraint = await pool.query(`
      SELECT confdeltype FROM pg_constraint
      WHERE conrelid = 'sitespecific_bao_case_notes'::regclass
        AND conname = 'sitespecific_bao_case_notes_note_id_fkey'
    `);
    expect(constraint.rows[0].confdeltype).toBe("c");
    const declared = getTableConfig(sitespecificBaoCaseNotes).foreignKeys
      .find(fk => fk.getName() === "sitespecific_bao_case_notes_note_id_fkey");
    expect(declared?.onDelete).toBe("cascade");
    await pool.query("DELETE FROM entity_notes WHERE id='note'");
    expect((await pool.query("SELECT id FROM sitespecific_bao_case_notes")).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM sitespecific_bao_cases")).rowCount).toBe(1);
  });
  it("does nothing when the optional table never existed", async () => {
    await pool.query("DROP TABLE sitespecific_bao_case_notes");
    await retainedMigration.up();
    expect((await pool.query("SELECT id FROM entity_notes")).rowCount).toBe(1);
    expect((await pool.query("SELECT id FROM sitespecific_bao_cases")).rowCount).toBe(1);
  });
});
