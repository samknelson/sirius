import { and, asc, eq, sql } from "drizzle-orm";
import { contactNames, employers, workers, type ContactName } from "@shared/schema";
import type { ContactNameKind } from "@shared/worker-identity";
import { normalizeName } from "../../../worker.duplicates/server/services/worker-match";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import { refreshWorkerMatchIndexForContacts } from "../../../worker.duplicates/server/storage/workers/match-index";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";

export type { ContactName };

/**
 * Names a contact is known by besides its legal name (duplicate-workers v2,
 * section 4): aliases reported by employers whose SSN matched but whose
 * name differed, and the preferred name.
 *
 * This is the minimal stand-in for John's BTU alias/preferred-name model
 * (not in this repository as of Dec 2026). Keep every read and write behind
 * this storage so the model can be swapped without touching callers.
 *
 * Every write refreshes the duplicate-worker name index of the contact's
 * workers in the same transaction (alias tokens feed `worker_name_tokens`).
 */

export interface ContactNameInput {
  contactId: string;
  given?: string | null;
  middle?: string | null;
  family?: string | null;
  kind: Exclude<ContactNameKind, "legal">;
  /** Where the name came from, e.g. "upload" or "staff". */
  source?: string | null;
  employerId?: string | null;
}

export interface ContactNameWithEmployer extends ContactName {
  employerName: string | null;
}

export interface RecordContactNameResult {
  /** The row (new, or the existing one whose last_seen was bumped); null when not stored. */
  name: ContactName | null;
  created: boolean;
  /** The name normalizes to the contact's legal name: nothing was stored. */
  isLegalName: boolean;
}

export interface ContactNameStorage {
  /** Aliases and preferred names of a contact, preferred first, oldest first. */
  listByContact(contactId: string): Promise<ContactNameWithEmployer[]>;
  /** Same, for a worker's contact. */
  listByWorker(workerId: string): Promise<ContactNameWithEmployer[]>;
  /**
   * Record a name. The same normalized name of the same kind reported by
   * the same employer only bumps `last_seen`. A name equal to the legal
   * name is not stored. A preferred name replaces the previous preferred
   * name (at most one).
   */
  recordName(input: ContactNameInput): Promise<RecordContactNameResult | null>;
  delete(id: string): Promise<boolean>;
  get(id: string): Promise<ContactName | undefined>;
}

function sameName(a: { given?: string | null; middle?: string | null; family?: string | null },
  b: { given?: string | null; middle?: string | null; family?: string | null }): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  return na.given === nb.given && na.family === nb.family && na.tokens.join(" ") === nb.tokens.join(" ");
}

function clean(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  return v ? v : null;
}

export function createContactNameStorage(): ContactNameStorage {
  const storage: ContactNameStorage = {
    async listByContact(contactId) {
      const rows = await getClient()
        .select({ name: contactNames, employerName: employers.name })
        .from(contactNames)
        .leftJoin(employers, eq(employers.id, contactNames.employerId))
        .where(eq(contactNames.contactId, contactId))
        .orderBy(sql`CASE ${contactNames.kind} WHEN 'preferred' THEN 0 ELSE 1 END`, asc(contactNames.firstSeen), asc(contactNames.id));
      return rows.map((r) => ({ ...r.name, employerName: r.employerName ?? null }));
    },

    async listByWorker(workerId) {
      const [w] = await getClient().select({ contactId: workers.contactId }).from(workers).where(eq(workers.id, workerId));
      return w ? storage.listByContact(w.contactId) : [];
    },

    async recordName(input) {
      const given = clean(input.given);
      const middle = clean(input.middle);
      const family = clean(input.family);
      if (normalizeName({ given, middle, family }).tokens.length === 0) return null;
      return runInTransaction(async () => {
        const client = getClient();
        // Lock the contact first: the index refresh below reads the alias
        // set, and a concurrent refresh of the same worker must wait for it
        // (see the lock protocol in workers/match-index.ts).
        const locked = await client.execute(sql`
          SELECT id, given, middle, family FROM contacts WHERE id = ${input.contactId} FOR UPDATE
        `);
        const [contact] = locked.rows as Array<{ id: string; given: string | null; middle: string | null; family: string | null }>;
        if (!contact) throw new Error("Contact not found");
        if (input.kind === "alias" && sameName(contact, { given, middle, family })) {
          return { name: null, created: false, isLegalName: true };
        }
        const existing = await client.select().from(contactNames)
          .where(and(eq(contactNames.contactId, input.contactId), eq(contactNames.kind, input.kind)));
        const employerId = input.employerId ?? null;
        const match = existing.find((n) => (n.employerId ?? null) === employerId && sameName(n, { given, middle, family }));
        if (match) {
          const [bumped] = await client.update(contactNames)
            .set({ lastSeen: sql`now()` })
            .where(eq(contactNames.id, match.id))
            .returning();
          return { name: bumped, created: false, isLegalName: false };
        }
        if (input.kind === "preferred" && existing.length) {
          await client.delete(contactNames)
            .where(and(eq(contactNames.contactId, input.contactId), eq(contactNames.kind, "preferred")));
        }
        const [created] = await client.insert(contactNames).values({
          contactId: input.contactId, given, middle, family, kind: input.kind,
          source: clean(input.source), employerId,
        }).returning();
        await refreshWorkerMatchIndexForContacts([input.contactId]);
        return { name: created, created: true, isLegalName: false };
      });
    },

    async get(id) {
      const [row] = await getClient().select().from(contactNames).where(eq(contactNames.id, id));
      return row;
    },

    async delete(id) {
      return runInTransaction(async () => {
        const client = getClient();
        const [row] = await client.select({ contactId: contactNames.contactId }).from(contactNames).where(eq(contactNames.id, id));
        if (!row) return false;
        await client.execute(sql`SELECT id FROM contacts WHERE id = ${row.contactId} FOR UPDATE`);
        await client.delete(contactNames).where(eq(contactNames.id, id));
        await refreshWorkerMatchIndexForContacts([row.contactId]);
        return true;
      });
    },
  };
  return storage;
}

/** Names are personal data but not credentials; log ids and kinds only. */
export const contactNameLoggingConfig: StorageLoggingConfig<ContactNameStorage> = {
  module: "contactNames",
  table: "contact_names",
  hostTable: "contacts",
  methods: {
    recordName: {
      enabled: true,
      getEntityId: (args, result) => (result as RecordContactNameResult | null)?.name?.id ?? args[0]?.contactId,
      getHostEntityId: (args) => args[0]?.contactId,
      logArgs: (args) => [{ contactId: args[0]?.contactId, kind: args[0]?.kind, employerId: args[0]?.employerId ?? null, source: args[0]?.source ?? null }],
      getDescription: (args, result) => {
        const r = result as RecordContactNameResult | null;
        if (!r || r.isLegalName) return `Name not recorded (same as the legal name)`;
        return r.created ? `Recorded ${args[0]?.kind} name` : `${args[0]?.kind} name seen again`;
      },
    },
    delete: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      getHostEntityId: (_args, _result, before) => (before as ContactName | undefined)?.contactId,
      before: async (args, storage) => storage.get(args[0]),
      getDescription: () => "Removed a name",
    },
  },
};
