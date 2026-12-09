import { installNotePgFixture, pool, waitForBlockedQuery } from "./fixtures/postgres";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { createEntityNotesStorageImpl } from "../../server/storage/entity-notes";
import { getClient } from "../../server/storage/transaction-context";
import { entityNotesDeleteRefusalHook, EntityNoteDeleteRefusedError } from "../../server/services/entity-notes/extensions";

// Orphan discovery is outside this storage-delete test. Loading its context
// registry would bootstrap the application's complete storage graph.
vi.mock("../../server/storage/entity-notes-context-tables", () => ({
  getNoteContextTable: () => undefined, isNoteContextAvailable: () => false,
}));

describe.skipIf(process.env.NOTES_DELETE_PG !== "1")("transactional note deletion refusals", () => {
  installNotePgFixture();
  const notes = createEntityNotesStorageImpl();
  let enabled = true;
  let reached = 0;
  let pause: Promise<void> | undefined;
  beforeAll(() => {
    alterHooks.register(entityNotesDeleteRefusalHook, {
      id: "test.note-links", component: "test.note-links", priority: 10,
      metadata: {}, description: "Protect linked notes while the consumer is enabled",
      async alter(refusal, { note }) {
        reached++;
        const links = await getClient().execute(sql`SELECT id FROM note_links WHERE note_id = ${note.id}`);
        if (pause) await pause;
        return refusal ?? (links.rows.length ? "Referenced note" : null);
      },
    });
    alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
  });
  beforeEach(() => { enabled = true; reached = 0; pause = undefined; });

  it("refuses a linked note when enabled and permits cascade when disabled", async () => {
    await pool.query("INSERT INTO note_links VALUES ('link','record','note')");
    await expect(notes.delete("note")).rejects.toThrow(EntityNoteDeleteRefusedError);
    expect((await pool.query("SELECT id FROM entity_notes")).rowCount).toBe(1);
    enabled = false;
    expect(await notes.delete("note")).toBe(true);
    expect((await pool.query("SELECT id FROM note_links")).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM protected_records")).rowCount).toBe(1);
    expect(await notes.delete("note")).toBe(false);
  });

  it("sees a link committed while deletion waits for the note lock", async () => {
    const linker = await pool.connect();
    let outcome: Promise<unknown> | undefined;
    try {
      await linker.query("BEGIN");
      await linker.query("INSERT INTO note_links VALUES ('link','record','note')");
      outcome = notes.delete("note").then(value => value, error => error);
      await waitForBlockedQuery("for update");
      expect(reached).toBe(0);
      await linker.query("COMMIT");
      expect(await outcome).toBeInstanceOf(EntityNoteDeleteRefusedError);
      expect((await pool.query("SELECT id FROM note_links")).rowCount).toBe(1);
    } finally {
      await linker.query("ROLLBACK");
      linker.release();
      await outcome;
    }
  });

  it("prevents a new link from being inserted after deletion takes the lock", async () => {
    let release!: () => void;
    pause = new Promise(resolve => { release = resolve; });
    const deleted = notes.delete("note");
    let link: Promise<unknown> | undefined;
    try {
      for (let attempt = 0; reached === 0 && attempt < 150; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      expect(reached).toBe(1);
      link = pool.query("INSERT INTO note_links VALUES ('link','record','note')")
        .then(value => value, error => error);
      await waitForBlockedQuery("INSERT INTO note_links");
      release();
      expect(await deleted).toBe(true);
      expect(await link).toMatchObject({ code: "23503" });
      expect((await pool.query("SELECT id FROM protected_records")).rowCount).toBe(1);
    } finally {
      release();
      await deleted;
      await link;
    }
  });
});
