/**
 * Development-only, rollback-only fixture:
 * RUN_WORKER_MATCH_DB=1 npx vitest run tests/worker-match/match-index-db.test.ts
 *
 * Proves against real PostgreSQL that the duplicate-worker side tables follow
 * storage writes (SSN and name changes) and that the one blocking query finds
 * a one-digit-off SSN and a same-DOB candidate, honours the employer scope
 * and skips recorded "not a duplicate" pairs. Everything is rolled back.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

vi.mock("../../../../server/services/component/cache", () => ({
  isCacheInitialized: () => true,
  isComponentEnabledSync: () => true,
}));
const { failRefresh } = vi.hoisted(() => ({ failRefresh: { on: false } }));
// Lets a test make the index refresh fail, to prove the source write rolls
// back with it (worker storage imports the refresh through this module).
vi.mock("../../../../server/storage/worker-match-hooks", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../../../server/storage/worker-match-hooks")>();
  return {
    ...real,
    refreshWorkerMatchIndexIfRegistered: async (ids: readonly string[]) => {
      if (failRefresh.on) throw new Error("injected refresh failure");
      return real.refreshWorkerMatchIndexIfRegistered([...ids]);
    },
  };
});
import { createWorkerStorage } from "../../../../server/storage/workers";
import { createContactsStorage } from "../../../../server/storage/contacts";
import { refreshWorkerMatchIndex, resetCommonNameTokenCache } from "../../server/storage/workers/match-index";
import { orderedWorkerPair } from "../../server/services/worker-match";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import { pool } from "../../../../server/storage/db";

const enabled = process.env.RUN_WORKER_MATCH_DB === "1";
const rollback = Symbol("rollback worker match fixture");

describe.skipIf(!enabled)("duplicate-worker match index (PostgreSQL)", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("stays current on update and finds one-digit-SSN and same-DOB candidates", async () => {
    const prefix = `wm-${crypto.randomUUID().slice(0, 8)}`;
    const contactsStore = createContactsStorage();
    const store = createWorkerStorage(contactsStore);
    resetCommonNameTokenCache();
    try {
      await runInTransaction(async () => {
        const db = getClient();
        const make = async (key: string, given: string, family: string, ssn: string | null, dob: string | null) => {
          const id = `${prefix}-${key}`;
          await db.execute(sql`INSERT INTO contacts(id, display_name, given, family, birth_date)
            VALUES (${id}, ${given + " " + family}, ${given}, ${family}, ${dob})`);
          await db.execute(sql`INSERT INTO workers(id, contact_id, sirius_id, ssn) VALUES (${id}, ${id}, NULL, ${ssn})`);
          await refreshWorkerMatchIndex([id]);
          return id;
        };
        // Unusual surnames so the fixture never collides with real workers.
        const fam = `Qzx${prefix.slice(3, 7).replace(/\d/g, "q")}`;
        const mitchell = await make("mitchell", "Mitchell", `Mc${fam}`, "524111112", "1975-06-01");
        const ana = await make("ana", "Ana", `Ru${fam}`, "524335577", "1889-03-14");
        const other = await make("other", "Pedro", `Lo${fam}`, "524998877", "1960-01-01");

        const keys = async (id: string) =>
          (await db.execute(sql`SELECT key FROM worker_ssn_keys WHERE worker_id = ${id} ORDER BY key`)).rows.map((r: any) => r.key);
        const tokens = async (id: string) =>
          (await db.execute(sql`SELECT token FROM worker_name_tokens WHERE worker_id = ${id} ORDER BY token`)).rows.map((r: any) => r.token);

        expect(await keys(mitchell)).toHaveLength(9);
        expect(await keys(mitchell)).toContain("8:52411111");

        // An SSN change through storage re-derives the keys.
        await store.updateWorkerSSN(other, "524998866", { allowSsaRuleInvalid: true });
        expect(await keys(other)).toContain("7:52499886");
        expect(await keys(other)).not.toContain("7:52499887");

        // A name change through contact storage re-derives the tokens.
        await contactsStore.updateNameComponents(other, { given: "Pedrito", family: `Lo${fam}` });
        expect(await tokens(other)).toEqual([`lo${fam.toLowerCase()}`, "pedrito"].sort());

        // One-digit-off SSN, same name and DOB → strong, staff told the position.
        const bySsn = await store.findWorkerMatchCandidates(
          { given: "Mitchell", family: `Mc${fam}`, ssn: "524-11-1113", birthDate: "1975-06-01" },
          { scope: "all" },
        );
        expect(bySsn[0]?.workerId).toBe(mitchell);
        expect(bySsn[0]?.score.level).toBe("strong");
        expect(bySsn[0]?.score.ssn).toBe("one_digit");

        // Same DOB and same name, no SSN overlap → found through the DOB block.
        const byDob = await store.findWorkerMatchCandidates(
          { given: "Ana", family: `Ru${fam}`, ssn: "612345678", birthDate: "1889-03-14" },
          { scope: "all" },
        );
        expect(byDob.map((c) => c.workerId)).toContain(ana);

        // Employer scope: no hours at the employer → no candidate; add hours → found.
        const employerId = `${prefix}-emp`;
        await db.execute(sql`INSERT INTO employers(id, name) VALUES (${employerId}, 'Match fixture employer')`);
        const scoped = () => store.findWorkerMatchCandidates(
          { given: "Ana", family: `Ru${fam}`, ssn: null, birthDate: "1889-03-14" },
          { scope: "employer", employerId },
        );
        expect((await scoped()).map((c) => c.workerId)).not.toContain(ana);
        await db.execute(sql`INSERT INTO options_employment_status(id, name, code, employed)
          VALUES (${prefix + "-es"}, 'Match fixture status', ${prefix + "-es"}, true)`);
        await db.execute(sql`INSERT INTO worker_hours(year, month, day, worker_id, employer_id, employment_status_id, hours)
          VALUES (2026, 1, 1, ${ana}, ${employerId}, ${prefix + "-es"}, 8)`);
        expect((await scoped()).map((c) => c.workerId)).toContain(ana);

        // A recorded "not a duplicate" pair is skipped; self is never a candidate.
        const twin = await make("twin", "Mitchell", `Mc${fam}`, "524111113", "1975-06-01");
        const before = await store.findWorkerMatchCandidates(
          { workerId: twin, given: "Mitchell", family: `Mc${fam}`, ssn: "524111113", birthDate: "1975-06-01" },
          { scope: "all" },
        );
        expect(before.map((c) => c.workerId)).toEqual([mitchell]);
        const [a, b] = orderedWorkerPair(twin, mitchell);
        await db.execute(sql`INSERT INTO worker_not_duplicate(worker_a_id, worker_b_id, note) VALUES (${a}, ${b}, 'fixture')`);
        const after = await store.findWorkerMatchCandidates(
          { workerId: twin, given: "Mitchell", family: `Mc${fam}`, ssn: "524111113", birthDate: "1975-06-01" },
          { scope: "all" },
        );
        expect(after).toEqual([]);

        // The legacy Verify-step wrapper still answers in its old shape.
        const legacy = await store.findPotentialSsnMatches({ given: "Ana", family: `Ru${fam}`, birthDate: "1889-03-14" });
        expect(legacy.find((c) => c.id === ana)).toMatchObject({ given: "Ana", ssnLast4: "5577" });

        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });

  // These two need committed rows (separate transactions must see each
  // other), so they clean up explicitly instead of rolling back.
  it("an edit's refresh waits for an in-flight refresh and wins, never the older snapshot", async () => {
    const id = `wm-${crypto.randomUUID().slice(0, 8)}-race`;
    const contactsStore = createContactsStorage();
    try {
      await runInTransaction(async () => {
        await getClient().execute(sql`INSERT INTO contacts(id, display_name, given, family) VALUES (${id}, 'Old Qzxold', 'Old', 'Qzxold')`);
        await getClient().execute(sql`INSERT INTO workers(id, contact_id, sirius_id) VALUES (${id}, ${id}, NULL)`);
      });
      const { refreshWorkerMatchIndex: realRefresh } = await vi.importActual<typeof import("../../server/storage/workers/match-index")>(
        "../../server/storage/workers/match-index",
      );

      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let refreshed!: () => void;
      const backfillRead = new Promise<void>((resolve) => { refreshed = resolve; });
      // "Backfill": indexes the OLD name, then holds its transaction open.
      const backfill = runInTransaction(async () => {
        await realRefresh([id]);
        refreshed();
        await gate;
      });
      await backfillRead;

      let editDone = false;
      const edit = contactsStore
        .updateNameComponents(id, { given: "New", family: "Qzxnew" })
        .then(() => { editDone = true; });
      await new Promise((r) => setTimeout(r, 300));
      expect(editDone).toBe(false); // blocked on the backfill's worker lock
      release();
      await backfill;
      await edit;

      const tokens = (await getClient().execute(sql`SELECT token FROM worker_name_tokens WHERE worker_id = ${id} ORDER BY token`)).rows.map((r: any) => r.token);
      expect(tokens).toEqual(["new", "qzxnew"]);
    } finally {
      await getClient().execute(sql`DELETE FROM workers WHERE id = ${id}`);
      await getClient().execute(sql`DELETE FROM contacts WHERE id = ${id}`);
    }
  });

  it("attaching a worker to a contact mid-rename indexes the new name", async () => {
    const id = `wm-${crypto.randomUUID().slice(0, 8)}-attach`;
    const contactsStore = createContactsStorage();
    const { refreshWorkerMatchIndex: realRefresh } = await vi.importActual<typeof import("../../server/storage/workers/match-index")>(
      "../../server/storage/workers/match-index",
    );
    try {
      await getClient().execute(sql`INSERT INTO contacts(id, display_name, given, family) VALUES (${id}, 'Old Qzxold', 'Old', 'Qzxold')`);

      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let renamed!: () => void;
      const renameWritten = new Promise<void>((resolve) => { renamed = resolve; });
      // Rename: writes the new name (no worker attached yet) and holds its transaction open.
      const rename = runInTransaction(async () => {
        await contactsStore.updateNameComponents(id, { given: "New", family: "Qzxnew" });
        renamed();
        await gate;
      });
      await renameWritten;

      let attached = false;
      const attach = runInTransaction(async () => {
        await getClient().execute(sql`INSERT INTO workers(id, contact_id, sirius_id) VALUES (${id}, ${id}, NULL)`);
        await realRefresh([id]);
      }).then(() => { attached = true; });
      await new Promise((r) => setTimeout(r, 300));
      expect(attached).toBe(false); // waits for the rename's contact lock
      release();
      await rename;
      await attach;

      const tokens = (await getClient().execute(sql`SELECT token FROM worker_name_tokens WHERE worker_id = ${id} ORDER BY token`)).rows.map((r: any) => r.token);
      expect(tokens).toEqual(["new", "qzxnew"]);
    } finally {
      await getClient().execute(sql`DELETE FROM workers WHERE id = ${id}`);
      await getClient().execute(sql`DELETE FROM contacts WHERE id = ${id}`);
    }
  });

  it("a failed refresh rolls back the SSN change it belongs to", async () => {
    const id = `wm-${crypto.randomUUID().slice(0, 8)}-atomic`;
    const store = createWorkerStorage(createContactsStorage());
    try {
      await runInTransaction(async () => {
        await getClient().execute(sql`INSERT INTO contacts(id, display_name, given, family) VALUES (${id}, 'Atom Qzxatom', 'Atom', 'Qzxatom')`);
        await getClient().execute(sql`INSERT INTO workers(id, contact_id, sirius_id, ssn) VALUES (${id}, ${id}, NULL, '524223344')`);
      });
      failRefresh.on = true;
      await expect(store.updateWorkerSSN(id, "524223355", { allowSsaRuleInvalid: true })).rejects.toThrow("injected refresh failure");
      failRefresh.on = false;
      const [row] = (await getClient().execute(sql`SELECT ssn FROM workers WHERE id = ${id}`)).rows as any[];
      expect(row.ssn).toBe("524223344");
    } finally {
      failRefresh.on = false;
      await getClient().execute(sql`DELETE FROM workers WHERE id = ${id}`);
      await getClient().execute(sql`DELETE FROM contacts WHERE id = ${id}`);
    }
  });
});
