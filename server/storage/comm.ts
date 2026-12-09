import { getClient, runInTransaction } from './transaction-context';
import { comm, commSms, commSmsOptin, commEmail, commEmailOptin, commPostal, commPostalOptin, commInapp, contacts, type Comm, type InsertComm, type CommSms, type InsertCommSms, type CommSmsOptin, type InsertCommSmsOptin, type CommEmail, type InsertCommEmail, type CommEmailOptin, type InsertCommEmailOptin, type CommPostal, type InsertCommPostal, type CommPostalOptin, type InsertCommPostalOptin, type CommInapp, type InsertCommInapp, type OptionsCommTag } from "@shared/schema";
import { eq, desc, and, SQL, inArray, sql } from "drizzle-orm";
import { phoneValidationService } from "../services/comm/validators/phone";

import { commTagsStorage, type CommTagsStorage } from "./comm-tags";
import { defineStorage, getStorage, type StorageDefinition } from "./registry";
import type { StorageLoggingConfig } from "./middleware/logging";
import { type ValidationError, createAsyncStorageValidator } from "./utils/validation";

/**
 * Validates optional phone numbers - returns null for empty, validates and formats non-empty
 */
export const phoneValidateOptional = createAsyncStorageValidator<{ phoneNumber: string | null | undefined }, never, { phoneNumber: string | null }>(
  async (data) => {
    const errors: ValidationError[] = [];
    
    if (!data.phoneNumber) {
      return { ok: true, value: { phoneNumber: null } };
    }
    
    const validationResult = await phoneValidationService.validateAndFormat(data.phoneNumber, { revalidate: 'never' });
    if (!validationResult.isValid) {
      errors.push({
        field: 'phoneNumber',
        code: 'INVALID_PHONE',
        message: `Invalid phone number: ${validationResult.error}`
      });
      return { ok: false, errors };
    }
    
    return { ok: true, value: { phoneNumber: validationResult.e164Format || data.phoneNumber } };
  }
);

/**
 * Validates required phone numbers - throws if empty or invalid
 */
export const phoneValidateRequired = createAsyncStorageValidator<{ phoneNumber: string }, never, { phoneNumber: string }>(
  async (data) => {
    const errors: ValidationError[] = [];
    
    if (!data.phoneNumber || !data.phoneNumber.trim()) {
      errors.push({
        field: 'phoneNumber',
        code: 'REQUIRED',
        message: "Phone number is required"
      });
      return { ok: false, errors };
    }
    
    const validationResult = await phoneValidationService.validateAndFormat(data.phoneNumber, { revalidate: 'never' });
    if (!validationResult.isValid) {
      errors.push({
        field: 'phoneNumber',
        code: 'INVALID_PHONE',
        message: `Invalid phone number: ${validationResult.error}`
      });
      return { ok: false, errors };
    }
    
    return { ok: true, value: { phoneNumber: validationResult.e164Format || data.phoneNumber } };
  }
);

export interface CommWithSms extends Comm {
  smsDetails?: CommSms | null;
  tags?: OptionsCommTag[];
}

export interface CommWithEmail extends Comm {
  emailDetails?: CommEmail | null;
  tags?: OptionsCommTag[];
}

export interface CommWithPostal extends Comm {
  postalDetails?: CommPostal | null;
  tags?: OptionsCommTag[];
}

export interface CommWithDetails extends Comm {
  smsDetails?: CommSms | null;
  emailDetails?: CommEmail | null;
  postalDetails?: CommPostal | null;
  inappDetails?: CommInapp | null;
  tags?: OptionsCommTag[];
}

export interface CommStorage {
  getComm(id: string): Promise<Comm | undefined>;
  getByIds(ids: string[]): Promise<Comm[]>;
  getCommsByContact(contactId: string): Promise<Comm[]>;
  getCommsByContactWithSms(contactId: string): Promise<CommWithSms[]>;
  getCommsByContactWithDetails(contactId: string): Promise<CommWithDetails[]>;
  getCommWithSms(id: string): Promise<CommWithSms | undefined>;
  getCommWithDetails(id: string): Promise<CommWithDetails | undefined>;
  /**
   * The communication row whose send key was already claimed, if any.
   *
   * READ-ONLY OPTIMIZATION, NOT A GUARANTEE. It takes no lock, so two callers
   * asking at the same time can both be told "not yet". The guarantee is the
   * conflict-tolerant insert in {@link CommStorage.createComm}; this exists
   * only so a caller can skip composing a message or spending a rate-limit
   * budget on a send that is going to be refused anyway.
   */
  getCommBySendKey(medium: string, contactId: string, sendKey: string): Promise<Comm | undefined>;
  /**
   * Insert a communication row, claiming its send key if it has one.
   *
   * Returns `undefined` — and writes nothing — when the key was already
   * claimed for this (medium, contact). Callers must abandon the send in that
   * case: the message has already gone out, and nothing may be handed to the
   * provider a second time. A row with no key (or a blank one, which is
   * trimmed to absent here) can never lose and always comes back.
   */
  createComm(data: InsertComm): Promise<Comm | undefined>;
  /**
   * Serialize lifecycle changes for one communication. Must be called inside
   * runInTransaction before re-reading and updating the row.
   */
  lockComm(id: string): Promise<void>;
  updateComm(id: string, data: Partial<InsertComm>): Promise<Comm | undefined>;
  updateWithTags(
    id: string,
    data: Partial<InsertComm>,
    tagIds?: string[],
  ): Promise<Comm | undefined>;
  deleteComm(id: string): Promise<boolean>;
  getLogLabel(id: string): Promise<string | undefined>;
}

export const commLoggingConfig: StorageLoggingConfig<CommStorage> = {
  module: 'comm',
  table: 'comm',
  methods: {
    createComm: { enabled: true },
    updateComm: {
      enabled: true,
      getEntityId: (args) => args[0],
      before: async (args, storage) => storage.getComm(args[0]),
      after: async (_args, result) => result,
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const id = args[0];
        const label = (await storage.getLogLabel(id)) ?? `comm ${id.slice(0, 8)}`;
        const before = beforeState ?? {};
        const after = afterState ?? result ?? {};
        const data = (args[1] ?? {}) as Record<string, unknown>;
        const parts: string[] = [];
        for (const field of Object.keys(data)) {
          const from = (before as Record<string, unknown>)[field];
          const to = (after as Record<string, unknown>)[field];
          if (from !== to) parts.push(`${field} ${from ?? '∅'} → ${to ?? '∅'}`);
        }
        if (parts.length === 0) return `Updated ${label} (no changes)`;
        return `Updated ${label}: ${parts.join(', ')}`;
      },
    },
    updateWithTags: {
      enabled: true,
      getEntityId: (args) => args[0],
      before: async (args, storage) => {
        const id = args[0];
        const data = (args[1] ?? {}) as Record<string, unknown>;
        const tagIds = args[2];
        const c = data.status !== undefined ? await storage.getComm(id) : undefined;
        const tags = tagIds !== undefined ? await getStorage(commTagsStorage).listForComm(id) : [];
        return { status: c?.status, tags };
      },
      after: async (args, result, storage) => {
        const id = args[0];
        const data = (args[1] ?? {}) as Record<string, unknown>;
        const tagIds = args[2];
        const status =
          data.status !== undefined
            ? (result?.status ?? (await storage.getComm(id))?.status)
            : undefined;
        const tags = tagIds !== undefined ? await getStorage(commTagsStorage).listForComm(id) : [];
        return { status, tags };
      },
      getDescription: async (args, _result, beforeState, afterState, storage) => {
        const id = args[0];
        const label = (await storage.getLogLabel(id)) ?? `comm ${id.slice(0, 8)}`;
        const parts: string[] = [];
        const fromStatus = beforeState?.status;
        const toStatus = afterState?.status;
        if (fromStatus !== toStatus) {
          parts.push(`status ${fromStatus ?? '∅'} → ${toStatus ?? '∅'}`);
        }
        const beforeTags: Array<{ id: string; name: string }> = beforeState?.tags ?? [];
        const afterTags: Array<{ id: string; name: string }> = afterState?.tags ?? [];
        const beforeIds = new Set(beforeTags.map((t) => t.id));
        const afterIds = new Set(afterTags.map((t) => t.id));
        const added = afterTags.filter((t) => !beforeIds.has(t.id)).map((t) => t.name);
        const removed = beforeTags.filter((t) => !afterIds.has(t.id)).map((t) => t.name);
        for (const name of added) parts.push(`+${name}`);
        for (const name of removed) parts.push(`-${name}`);
        if (parts.length === 0) return `Updated ${label} (no changes)`;
        return `Updated ${label}: ${parts.join(', ')}`;
      },
    },
    deleteComm: { enabled: true, getEntityId: (args) => args[0] },
  },
};

export interface CommSmsWithComm {
  commSms: CommSms;
  comm: Comm;
}

export interface CommSmsStorage {
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommSms(id: string): Promise<CommSms | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommSmsByComm(commId: string): Promise<CommSms | undefined>;
  getCommSmsByTwilioSid(twilioSid: string): Promise<CommSmsWithComm | undefined>;
  createCommSms(data: InsertCommSms): Promise<CommSms>;
  updateCommSms(id: string, data: Partial<InsertCommSms>): Promise<CommSms | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // updateCommSmsByTwilioSid(twilioSid: string, data: Partial<InsertCommSms>): Promise<CommSms | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteCommSms(id: string): Promise<boolean>;
}

// apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
// export interface CommEmailWithComm {
//   commEmail: CommEmail;
//   comm: Comm;
// }

export interface CommEmailStorage {
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommEmail(id: string): Promise<CommEmail | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommEmailByComm(commId: string): Promise<CommEmail | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommEmailBySendGridId(sendgridMessageId: string): Promise<CommEmailWithComm | undefined>;
  createCommEmail(data: InsertCommEmail): Promise<CommEmail>;
  updateCommEmail(id: string, data: Partial<InsertCommEmail>): Promise<CommEmail | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteCommEmail(id: string): Promise<boolean>;
}

/**
 * Assembly-only. The tags storage is required rather than defaulted: a
 * default would either build a second unwrapped tags storage or reach for the
 * composed one, and neither belongs in a raw constructor.
 */
export function createCommStorageImpl(
  commTagsStorage: CommTagsStorage,
): CommStorage {
  return {
    async getComm(id: string): Promise<Comm | undefined> {
      const client = getClient();
      const [result] = await client.select().from(comm).where(eq(comm.id, id));
      return result || undefined;
    },

    async getByIds(ids: string[]): Promise<Comm[]> {
      if (ids.length === 0) return [];
      const client = getClient();
      return await client.select().from(comm).where(inArray(comm.id, ids)).orderBy(desc(comm.sent));
    },

    async getCommsByContact(contactId: string): Promise<Comm[]> {
      const client = getClient();
      return await client.select().from(comm).where(eq(comm.contactId, contactId)).orderBy(desc(comm.sent));
    },

    async getCommsByContactWithSms(contactId: string): Promise<CommWithSms[]> {
      const client = getClient();
      const comms = await client.select().from(comm).where(eq(comm.contactId, contactId)).orderBy(desc(comm.sent));
      const tagsByComm = await commTagsStorage.listForComms(comms.map((c) => c.id));

      const result: CommWithSms[] = await Promise.all(
        comms.map(async (c) => {
          const tags = tagsByComm.get(c.id) ?? [];
          if (c.medium === 'sms') {
            const [smsDetails] = await client.select().from(commSms).where(eq(commSms.commId, c.id));
            return { ...c, smsDetails: smsDetails || null, tags };
          }
          return { ...c, smsDetails: null, tags };
        })
      );

      return result;
    },

    async getCommWithSms(id: string): Promise<CommWithSms | undefined> {
      const client = getClient();
      const [c] = await client.select().from(comm).where(eq(comm.id, id));
      if (!c) return undefined;

      const tags = await commTagsStorage.listForComm(c.id);
      if (c.medium === 'sms') {
        const [smsDetails] = await client.select().from(commSms).where(eq(commSms.commId, c.id));
        return { ...c, smsDetails: smsDetails || null, tags };
      }

      return { ...c, smsDetails: null, tags };
    },

    async getCommsByContactWithDetails(contactId: string): Promise<CommWithDetails[]> {
      const client = getClient();
      const comms = await client.select().from(comm).where(eq(comm.contactId, contactId)).orderBy(desc(comm.sent));
      const tagsByComm = await commTagsStorage.listForComms(comms.map((c) => c.id));

      const result: CommWithDetails[] = await Promise.all(
        comms.map(async (c) => {
          const tags = tagsByComm.get(c.id) ?? [];
          const base = { smsDetails: null as CommSms | null, emailDetails: null as CommEmail | null, postalDetails: null as CommPostal | null, inappDetails: null as CommInapp | null };
          if (c.medium === 'sms') {
            const [smsDetails] = await client.select().from(commSms).where(eq(commSms.commId, c.id));
            return { ...c, ...base, smsDetails: smsDetails || null, tags };
          } else if (c.medium === 'email') {
            const [emailDetails] = await client.select().from(commEmail).where(eq(commEmail.commId, c.id));
            return { ...c, ...base, emailDetails: emailDetails || null, tags };
          } else if (c.medium === 'postal') {
            const [postalDetails] = await client.select().from(commPostal).where(eq(commPostal.commId, c.id));
            return { ...c, ...base, postalDetails: postalDetails || null, tags };
          } else if (c.medium === 'inapp') {
            const [inappDetails] = await client.select().from(commInapp).where(eq(commInapp.commId, c.id));
            return { ...c, ...base, inappDetails: inappDetails || null, tags };
          }
          return { ...c, ...base, tags };
        })
      );

      return result;
    },

    async getCommWithDetails(id: string): Promise<CommWithDetails | undefined> {
      const client = getClient();
      const [c] = await client.select().from(comm).where(eq(comm.id, id));
      if (!c) return undefined;

      const tags = await commTagsStorage.listForComm(c.id);
      const base = { smsDetails: null as CommSms | null, emailDetails: null as CommEmail | null, postalDetails: null as CommPostal | null, inappDetails: null as CommInapp | null };
      if (c.medium === 'sms') {
        const [smsDetails] = await client.select().from(commSms).where(eq(commSms.commId, c.id));
        return { ...c, ...base, smsDetails: smsDetails || null, tags };
      } else if (c.medium === 'email') {
        const [emailDetails] = await client.select().from(commEmail).where(eq(commEmail.commId, c.id));
        return { ...c, ...base, emailDetails: emailDetails || null, tags };
      } else if (c.medium === 'postal') {
        const [postalDetails] = await client.select().from(commPostal).where(eq(commPostal.commId, c.id));
        return { ...c, ...base, postalDetails: postalDetails || null, tags };
      } else if (c.medium === 'inapp') {
        const [inappDetails] = await client.select().from(commInapp).where(eq(commInapp.commId, c.id));
        return { ...c, ...base, inappDetails: inappDetails || null, tags };
      }

      return { ...c, ...base, tags };
    },

    async getCommBySendKey(medium: string, contactId: string, sendKey: string): Promise<Comm | undefined> {
      const trimmed = sendKey.trim();
      if (!trimmed) return undefined;
      const client = getClient();
      const [result] = await client
        .select()
        .from(comm)
        .where(and(eq(comm.medium, medium), eq(comm.contactId, contactId), eq(comm.sendKey, trimmed)));
      return result || undefined;
    },

    async createComm(data: InsertComm): Promise<Comm | undefined> {
      const client = getClient();

      // The one insert boundary for a communication row, and therefore the one
      // place a send key is normalized. A blank key is no key: an empty string
      // is a real value to the unique constraint, so leaving it through would
      // make two unrelated un-keyed sends collide with each other.
      const sendKey = typeof data.sendKey === 'string' ? data.sendKey.trim() : data.sendKey;
      const values = { ...data, sendKey: sendKey ? sendKey : null };

      if (!values.sendKey) {
        const [result] = await client.insert(comm).values(values).returning();
        return result;
      }

      // The insert IS the claim. Losing the race must not raise: inside a
      // Postgres transaction a unique violation aborts the whole transaction,
      // so the caller could not recover from a catch even if it wanted to.
      // Nothing coming back means someone else already sent this message.
      const [result] = await client
        .insert(comm)
        .values(values)
        .onConflictDoNothing({ target: [comm.medium, comm.contactId, comm.sendKey] })
        .returning();
      return result || undefined;
    },

    async updateComm(id: string, data: Partial<InsertComm>): Promise<Comm | undefined> {
      const client = getClient();
      const [result] = await client.update(comm).set(data).where(eq(comm.id, id)).returning();
      return result || undefined;
    },

    async lockComm(id: string): Promise<void> {
      const client = getClient();
      await client
        .select({ id: comm.id })
        .from(comm)
        .where(eq(comm.id, id))
        .for("update");
    },

    async updateWithTags(
      id: string,
      data: Partial<InsertComm>,
      tagIds?: string[],
    ): Promise<Comm | undefined> {
      return runInTransaction(async () => {
        // Call the local raw DB operations directly so the inner updateComm
        // logging wrapper does NOT fire — updateWithTags emits the single
        // high-level summary for this edit.
        const client = getClient();
        let updated: Comm | undefined;
        if (data && Object.keys(data).length > 0) {
          const [row] = await client.update(comm).set(data).where(eq(comm.id, id)).returning();
          updated = row || undefined;
        } else {
          const [row] = await client.select().from(comm).where(eq(comm.id, id));
          updated = row || undefined;
        }
        if (!updated) return undefined;
        if (tagIds !== undefined) {
          await commTagsStorage.setTags(id, tagIds);
        }
        return updated;
      });
    },

    async deleteComm(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(comm).where(eq(comm.id, id)).returning();
      return result.length > 0;
    },

    async getLogLabel(id: string): Promise<string | undefined> {
      const client = getClient();
      const [row] = await client
        .select({ medium: comm.medium, displayName: contacts.displayName })
        .from(comm)
        .leftJoin(contacts, eq(contacts.id, comm.contactId))
        .where(eq(comm.id, id));
      if (!row) return undefined;
      const medium = (row.medium || '').toUpperCase() || 'COMM';
      if (row.displayName) return `${medium} to ${row.displayName}`;
      return `${medium} comm ${id.slice(0, 8)}`;
    },
  };
}

export function createCommSmsStorageImpl(): CommSmsStorage {
  return {
    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommSms(id: string): Promise<CommSms | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commSms).where(eq(commSms.id, id));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommSmsByComm(commId: string): Promise<CommSms | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commSms).where(eq(commSms.commId, commId));
    //   return result || undefined;
    // },

    async getCommSmsByTwilioSid(twilioSid: string): Promise<CommSmsWithComm | undefined> {
      const client = getClient();
      const allSmsRecords = await client.select().from(commSms);
      
      for (const sms of allSmsRecords) {
        const data = sms.data as { twilioMessageSid?: string } | null;
        if (data?.twilioMessageSid === twilioSid) {
          const [commRecord] = await client.select().from(comm).where(eq(comm.id, sms.commId));
          if (commRecord) {
            return { commSms: sms, comm: commRecord };
          }
        }
      }
      
      return undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async updateCommSmsByTwilioSid(twilioSid: string, data: Partial<InsertCommSms>): Promise<CommSms | undefined> {
    //   const client = getClient();
    //   const found = await this.getCommSmsByTwilioSid(twilioSid);
    //   if (!found) return undefined;
    //
    //   let updateData = { ...data };
    //
    //   if (data.to !== undefined) {
    //     const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });
    //     updateData.to = validated.phoneNumber;
    //   }
    //
    //   const [result] = await client.update(commSms).set(updateData).where(eq(commSms.id, found.commSms.id)).returning();
    //   return result || undefined;
    // },

    async createCommSms(data: InsertCommSms): Promise<CommSms> {
      const client = getClient();
      const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });

      const [result] = await client.insert(commSms).values({
        ...data,
        to: validated.phoneNumber,
      }).returning();
      return result;
    },

    async updateCommSms(id: string, data: Partial<InsertCommSms>): Promise<CommSms | undefined> {
      const client = getClient();
      let updateData = { ...data };
      
      if (data.to !== undefined) {
        const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });
        updateData.to = validated.phoneNumber;
      }

      const [result] = await client.update(commSms).set(updateData).where(eq(commSms.id, id)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteCommSms(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commSms).where(eq(commSms.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export interface CommSmsOptinStorage {
  getSmsOptinByPhoneNumber(phoneNumber: string): Promise<CommSmsOptin | undefined>;
  /**
   * Opt-in rows for many numbers in one query, keyed by the phone number AS
   * PASSED IN (callers hold un-normalized contact numbers and need to map the
   * answer back to them). Numbers with no row are absent from the map.
   * Normalization matches {@link CommSmsOptinStorage.getSmsOptinByPhoneNumber}
   * so a bulk pre-check and a single send agree on the same row.
   */
  getSmsOptinsByPhoneNumbers(phoneNumbers: string[]): Promise<Map<string, CommSmsOptin>>;
  getSmsOptinByPublicToken(token: string): Promise<CommSmsOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getSmsOptin(id: string): Promise<CommSmsOptin | undefined>;
  createSmsOptin(data: InsertCommSmsOptin): Promise<CommSmsOptin>;
  updateSmsOptin(id: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined>;
  updateSmsOptinByPhoneNumber(phoneNumber: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined>;
  updateSmsOptinByPublicToken(token: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined>;
  getOrCreatePublicToken(phoneNumber: string): Promise<string>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteSmsOptin(id: string): Promise<boolean>;
}

export function createCommSmsOptinStorageImpl(): CommSmsOptinStorage {
  return {
    async getSmsOptinByPhoneNumber(phoneNumber: string): Promise<CommSmsOptin | undefined> {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: 'never' });
      const normalizedPhone = validationResult.e164Format || phoneNumber;
      
      const [result] = await client.select().from(commSmsOptin).where(eq(commSmsOptin.phoneNumber, normalizedPhone));
      return result || undefined;
    },

    async getSmsOptinsByPhoneNumbers(phoneNumbers: string[]): Promise<Map<string, CommSmsOptin>> {
      const byInput = new Map<string, CommSmsOptin>();
      const unique = Array.from(new Set(phoneNumbers.filter((p) => !!p)));
      if (unique.length === 0) return byInput;

      const client = getClient();
      // Normalize each distinct number once, then read every matching row in a
      // single query — the same normalization a single lookup does, so both
      // resolve to the same opt-in row.
      const normalizedByInput = new Map<string, string>();
      for (const phoneNumber of unique) {
        const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: 'never' });
        normalizedByInput.set(phoneNumber, validationResult.e164Format || phoneNumber);
      }

      const rows = await client
        .select()
        .from(commSmsOptin)
        .where(inArray(commSmsOptin.phoneNumber, Array.from(new Set(normalizedByInput.values()))));

      const byNormalized = new Map(rows.map((row) => [row.phoneNumber, row]));
      for (const [input, normalized] of normalizedByInput) {
        const row = byNormalized.get(normalized);
        if (row) byInput.set(input, row);
      }
      return byInput;
    },

    async getSmsOptinByPublicToken(token: string): Promise<CommSmsOptin | undefined> {
      const client = getClient();
      const [result] = await client.select().from(commSmsOptin).where(eq(commSmsOptin.publicToken, token));
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getSmsOptin(id: string): Promise<CommSmsOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commSmsOptin).where(eq(commSmsOptin.id, id));
    //   return result || undefined;
    // },

    async createSmsOptin(data: InsertCommSmsOptin): Promise<CommSmsOptin> {
      const client = getClient();
      const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });

      const [result] = await client.insert(commSmsOptin).values({
        ...data,
        phoneNumber: validated.phoneNumber,
      }).returning();
      return result;
    },

    async updateSmsOptin(id: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined> {
      const client = getClient();
      let updateData = { ...data };
      
      if (data.phoneNumber !== undefined) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }

      const [result] = await client.update(commSmsOptin).set(updateData).where(eq(commSmsOptin.id, id)).returning();
      return result || undefined;
    },

    async updateSmsOptinByPhoneNumber(phoneNumber: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined> {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: 'never' });
      const normalizedPhone = validationResult.e164Format || phoneNumber;

      let updateData = { ...data };
      if (data.phoneNumber !== undefined) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }

      const [result] = await client.update(commSmsOptin).set(updateData).where(eq(commSmsOptin.phoneNumber, normalizedPhone)).returning();
      return result || undefined;
    },

    async updateSmsOptinByPublicToken(token: string, data: Partial<InsertCommSmsOptin>): Promise<CommSmsOptin | undefined> {
      const client = getClient();
      let updateData = { ...data };
      
      if (data.phoneNumber !== undefined) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }

      const [result] = await client.update(commSmsOptin).set(updateData).where(eq(commSmsOptin.publicToken, token)).returning();
      return result || undefined;
    },

    async getOrCreatePublicToken(phoneNumber: string): Promise<string> {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: 'never' });
      const normalizedPhone = validationResult.e164Format || phoneNumber;
      
      const [existing] = await client.select().from(commSmsOptin).where(eq(commSmsOptin.phoneNumber, normalizedPhone));
      
      if (existing) {
        if (existing.publicToken) {
          return existing.publicToken;
        }
        const newToken = crypto.randomUUID();
        await client.update(commSmsOptin).set({ publicToken: newToken }).where(eq(commSmsOptin.id, existing.id));
        return newToken;
      }
      
      const newToken = crypto.randomUUID();
      await client.insert(commSmsOptin).values({
        phoneNumber: normalizedPhone,
        optin: false,
        allowlist: false,
        publicToken: newToken,
      });
      return newToken;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteSmsOptin(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commSmsOptin).where(eq(commSmsOptin.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export function createCommEmailStorageImpl(): CommEmailStorage {
  return {
    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommEmail(id: string): Promise<CommEmail | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commEmail).where(eq(commEmail.id, id));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommEmailByComm(commId: string): Promise<CommEmail | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commEmail).where(eq(commEmail.commId, commId));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommEmailBySendGridId(sendgridMessageId: string): Promise<CommEmailWithComm | undefined> {
    //   const client = getClient();
    //   const allEmailRecords = await client.select().from(commEmail);
    //
    //   for (const email of allEmailRecords) {
    //     const data = email.data as { sendgridMessageId?: string } | null;
    //     if (data?.sendgridMessageId === sendgridMessageId) {
    //       const [commRecord] = await client.select().from(comm).where(eq(comm.id, email.commId));
    //       if (commRecord) {
    //         return { commEmail: email, comm: commRecord };
    //       }
    //     }
    //   }
    //
    //   return undefined;
    // },

    async createCommEmail(data: InsertCommEmail): Promise<CommEmail> {
      const client = getClient();
      const [result] = await client.insert(commEmail).values(data).returning();
      return result;
    },

    async updateCommEmail(id: string, data: Partial<InsertCommEmail>): Promise<CommEmail | undefined> {
      const client = getClient();
      const [result] = await client.update(commEmail).set(data).where(eq(commEmail.id, id)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteCommEmail(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commEmail).where(eq(commEmail.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export interface CommEmailOptinStorage {
  getEmailOptinByEmail(email: string): Promise<CommEmailOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getEmailOptinByPublicToken(token: string): Promise<CommEmailOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getEmailOptin(id: string): Promise<CommEmailOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getAllEmailOptins(): Promise<CommEmailOptin[]>;
  createEmailOptin(data: InsertCommEmailOptin): Promise<CommEmailOptin>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // updateEmailOptin(id: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined>;
  updateEmailOptinByEmail(email: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // updateEmailOptinByPublicToken(token: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getOrCreatePublicToken(email: string): Promise<string>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteEmailOptin(id: string): Promise<boolean>;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createCommEmailOptinStorageImpl(): CommEmailOptinStorage {
  return {
    async getEmailOptinByEmail(email: string): Promise<CommEmailOptin | undefined> {
      const client = getClient();
      const normalized = normalizeEmail(email);
      const [result] = await client.select().from(commEmailOptin).where(eq(commEmailOptin.email, normalized));
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getEmailOptinByPublicToken(token: string): Promise<CommEmailOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commEmailOptin).where(eq(commEmailOptin.publicToken, token));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getEmailOptin(id: string): Promise<CommEmailOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commEmailOptin).where(eq(commEmailOptin.id, id));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getAllEmailOptins(): Promise<CommEmailOptin[]> {
    //   const client = getClient();
    //   return await client.select().from(commEmailOptin);
    // },

    async createEmailOptin(data: InsertCommEmailOptin): Promise<CommEmailOptin> {
      const client = getClient();
      const normalized = normalizeEmail(data.email);
      const [result] = await client.insert(commEmailOptin).values({
        ...data,
        email: normalized,
      }).returning();
      return result;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async updateEmailOptin(id: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined> {
    //   const client = getClient();
    //   let updateData = { ...data };
    //   if (data.email !== undefined) {
    //     updateData.email = normalizeEmail(data.email);
    //   }
    //   const [result] = await client.update(commEmailOptin).set(updateData).where(eq(commEmailOptin.id, id)).returning();
    //   return result || undefined;
    // },

    async updateEmailOptinByEmail(email: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined> {
      const client = getClient();
      const normalized = normalizeEmail(email);
      let updateData = { ...data };
      if (data.email !== undefined) {
        updateData.email = normalizeEmail(data.email);
      }
      const [result] = await client.update(commEmailOptin).set(updateData).where(eq(commEmailOptin.email, normalized)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async updateEmailOptinByPublicToken(token: string, data: Partial<InsertCommEmailOptin>): Promise<CommEmailOptin | undefined> {
    //   const client = getClient();
    //   let updateData = { ...data };
    //   if (data.email !== undefined) {
    //     updateData.email = normalizeEmail(data.email);
    //   }
    //   const [result] = await client.update(commEmailOptin).set(updateData).where(eq(commEmailOptin.publicToken, token)).returning();
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getOrCreatePublicToken(email: string): Promise<string> {
    //   const client = getClient();
    //   const normalized = normalizeEmail(email);
    //   const [existing] = await client.select().from(commEmailOptin).where(eq(commEmailOptin.email, normalized));
    //
    //   if (existing) {
    //     if (existing.publicToken) {
    //       return existing.publicToken;
    //     }
    //     const newToken = crypto.randomUUID();
    //     await client.update(commEmailOptin).set({ publicToken: newToken }).where(eq(commEmailOptin.id, existing.id));
    //     return newToken;
    //   }
    //
    //   const newToken = crypto.randomUUID();
    //   await client.insert(commEmailOptin).values({
    //     email: normalized,
    //     optin: false,
    //     allowlist: false,
    //     publicToken: newToken,
    //   });
    //   return newToken;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteEmailOptin(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commEmailOptin).where(eq(commEmailOptin.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export interface CommPostalWithComm {
  commPostal: CommPostal;
  comm: Comm;
}

export interface CommPostalStorage {
  getCommPostal(id: string): Promise<CommPostal | undefined>;
  getCommPostalByComm(commId: string): Promise<CommPostal | undefined>;
  getCommPostalByLobLetterId(lobLetterId: string): Promise<CommPostalWithComm | undefined>;
  createCommPostal(data: InsertCommPostal): Promise<CommPostal>;
  updateCommPostal(id: string, data: Partial<InsertCommPostal>): Promise<CommPostal | undefined>;
  mergeCommPostalData(id: string, patch: Record<string, unknown>, preserveMailingConfirmation: boolean): Promise<CommPostal | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteCommPostal(id: string): Promise<boolean>;
}

export function createCommPostalStorageImpl(): CommPostalStorage {
  return {
    async getCommPostal(id: string): Promise<CommPostal | undefined> {
      const client = getClient();
      const [result] = await client.select().from(commPostal).where(eq(commPostal.id, id));
      return result || undefined;
    },

    async getCommPostalByComm(commId: string): Promise<CommPostal | undefined> {
      const client = getClient();
      const [result] = await client.select().from(commPostal).where(eq(commPostal.commId, commId));
      return result || undefined;
    },

    async getCommPostalByLobLetterId(lobLetterId: string): Promise<CommPostalWithComm | undefined> {
      const client = getClient();
      const allPostalRecords = await client.select().from(commPostal).where(eq(commPostal.lobLetterId, lobLetterId));
      
      if (allPostalRecords.length > 0) {
        const postal = allPostalRecords[0];
        const [commRecord] = await client.select().from(comm).where(eq(comm.id, postal.commId));
        if (commRecord) {
          return { commPostal: postal, comm: commRecord };
        }
      }
      
      return undefined;
    },

    async createCommPostal(data: InsertCommPostal): Promise<CommPostal> {
      const client = getClient();
      const [result] = await client.insert(commPostal).values(data).returning();
      return result;
    },

    async updateCommPostal(id: string, data: Partial<InsertCommPostal>): Promise<CommPostal | undefined> {
      const client = getClient();
      const [result] = await client.update(commPostal).set(data).where(eq(commPostal.id, id)).returning();
      return result || undefined;
    },

    async mergeCommPostalData(id, patch, preserveMailingConfirmation) {
      const monotonicPatch = preserveMailingConfirmation
        ? sql`jsonb_strip_nulls(${JSON.stringify(patch)}::jsonb) ||
            CASE WHEN COALESCE(${commPostal.data}->>'mailingConfirmedAt', '') <> ''
              THEN jsonb_build_object(
                'mailingConfirmedAt', ${commPostal.data}->>'mailingConfirmedAt',
                'mailingConfirmedEvent', ${commPostal.data}->>'mailingConfirmedEvent'
              )
              ELSE '{}'::jsonb
            END`
        : sql`jsonb_strip_nulls(${JSON.stringify(patch)}::jsonb)`;
      const [result] = await getClient().update(commPostal).set({
        data: sql`COALESCE(${commPostal.data}, '{}'::jsonb) || ${monotonicPatch}`,
      }).where(eq(commPostal.id, id)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteCommPostal(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commPostal).where(eq(commPostal.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export interface CommPostalOptinStorage {
  getPostalOptinByCanonicalAddress(canonicalAddress: string): Promise<CommPostalOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getPostalOptinByPublicToken(token: string): Promise<CommPostalOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getPostalOptin(id: string): Promise<CommPostalOptin | undefined>;
  getAllPostalOptins(): Promise<CommPostalOptin[]>;
  createPostalOptin(data: InsertCommPostalOptin): Promise<CommPostalOptin>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // updatePostalOptin(id: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined>;
  updatePostalOptinByCanonicalAddress(canonicalAddress: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // updatePostalOptinByPublicToken(token: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getOrCreatePublicToken(canonicalAddress: string): Promise<string>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deletePostalOptin(id: string): Promise<boolean>;
}

export function createCommPostalOptinStorageImpl(): CommPostalOptinStorage {
  return {
    async getPostalOptinByCanonicalAddress(canonicalAddress: string): Promise<CommPostalOptin | undefined> {
      const client = getClient();
      const [result] = await client.select().from(commPostalOptin).where(eq(commPostalOptin.canonicalAddress, canonicalAddress));
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getPostalOptinByPublicToken(token: string): Promise<CommPostalOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commPostalOptin).where(eq(commPostalOptin.publicToken, token));
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getPostalOptin(id: string): Promise<CommPostalOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commPostalOptin).where(eq(commPostalOptin.id, id));
    //   return result || undefined;
    // },

    async getAllPostalOptins(): Promise<CommPostalOptin[]> {
      const client = getClient();
      return await client.select().from(commPostalOptin);
    },

    async createPostalOptin(data: InsertCommPostalOptin): Promise<CommPostalOptin> {
      const client = getClient();
      const [result] = await client.insert(commPostalOptin).values(data).returning();
      return result;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async updatePostalOptin(id: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.update(commPostalOptin).set(data).where(eq(commPostalOptin.id, id)).returning();
    //   return result || undefined;
    // },

    async updatePostalOptinByCanonicalAddress(canonicalAddress: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined> {
      const client = getClient();
      const [result] = await client.update(commPostalOptin).set(data).where(eq(commPostalOptin.canonicalAddress, canonicalAddress)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async updatePostalOptinByPublicToken(token: string, data: Partial<InsertCommPostalOptin>): Promise<CommPostalOptin | undefined> {
    //   const client = getClient();
    //   const [result] = await client.update(commPostalOptin).set(data).where(eq(commPostalOptin.publicToken, token)).returning();
    //   return result || undefined;
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getOrCreatePublicToken(canonicalAddress: string): Promise<string> {
    //   const client = getClient();
    //   const [existing] = await client.select().from(commPostalOptin).where(eq(commPostalOptin.canonicalAddress, canonicalAddress));
    //
    //   if (existing) {
    //     if (existing.publicToken) {
    //       return existing.publicToken;
    //     }
    //     const newToken = crypto.randomUUID();
    //     await client.update(commPostalOptin).set({ publicToken: newToken }).where(eq(commPostalOptin.id, existing.id));
    //     return newToken;
    //   }
    //
    //   throw new Error('Postal opt-in record not found for canonical address');
    // },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deletePostalOptin(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commPostalOptin).where(eq(commPostalOptin.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export interface CommInappWithComm extends CommInapp {
  comm: Comm;
}

export interface CommInappStorage {
  getCommInapp(id: string): Promise<CommInapp | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // getCommInappByComm(commId: string): Promise<CommInapp | undefined>;
  getCommInappsByUser(userId: string, status?: string): Promise<CommInappWithComm[]>;
  getUnreadCountByUser(userId: string): Promise<number>;
  createCommInapp(data: InsertCommInapp): Promise<CommInapp>;
  updateCommInapp(id: string, data: Partial<InsertCommInapp>): Promise<CommInapp | undefined>;
  // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
  // deleteCommInapp(id: string): Promise<boolean>;
}

export function createCommInappStorageImpl(): CommInappStorage {
  return {
    async getCommInapp(id: string): Promise<CommInapp | undefined> {
      const client = getClient();
      const [result] = await client.select().from(commInapp).where(eq(commInapp.id, id));
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async getCommInappByComm(commId: string): Promise<CommInapp | undefined> {
    //   const client = getClient();
    //   const [result] = await client.select().from(commInapp).where(eq(commInapp.commId, commId));
    //   return result || undefined;
    // },

    async getCommInappsByUser(userId: string, status?: string): Promise<CommInappWithComm[]> {
      const client = getClient();
      const conditions: SQL[] = [eq(commInapp.userId, userId)];
      if (status) {
        conditions.push(eq(commInapp.status, status));
      }

      const rows = await client
        .select({
          inapp: commInapp,
          comm: comm,
        })
        .from(commInapp)
        .innerJoin(comm, eq(commInapp.commId, comm.id))
        .where(and(...conditions))
        .orderBy(desc(commInapp.createdAt));

      return rows.map((row) => ({
        ...row.inapp,
        comm: row.comm,
      }));
    },

    async getUnreadCountByUser(userId: string): Promise<number> {
      const client = getClient();
      const result = await client
        .select()
        .from(commInapp)
        .where(and(eq(commInapp.userId, userId), eq(commInapp.status, "pending")));
      return result.length;
    },

    async createCommInapp(data: InsertCommInapp): Promise<CommInapp> {
      const client = getClient();
      const [result] = await client.insert(commInapp).values(data).returning();
      return result;
    },

    async updateCommInapp(id: string, data: Partial<InsertCommInapp>): Promise<CommInapp | undefined> {
      const client = getClient();
      const [result] = await client.update(commInapp).set(data).where(eq(commInapp.id, id)).returning();
      return result || undefined;
    },

    // apparently-unused-20261205: Appears unused after caller review; preserved for restoration or later removal.
    // async deleteCommInapp(id: string): Promise<boolean> {
    //   const client = getClient();
    //   const result = await client.delete(commInapp).where(eq(commInapp.id, id)).returning();
    //   return result.length > 0;
    // },
  };
}

export const commStorage: StorageDefinition<CommStorage> = defineStorage({
  name: "comm",
  logging: commLoggingConfig,
  build: (): CommStorage => createCommStorageImpl(getStorage(commTagsStorage)),
});

export const commSmsStorage = defineStorage({
  name: "commSms",
  build: () => createCommSmsStorageImpl(),
});

export const commSmsOptinStorage = defineStorage({
  name: "commSmsOptin",
  build: () => createCommSmsOptinStorageImpl(),
});

export const commEmailStorage = defineStorage({
  name: "commEmail",
  build: () => createCommEmailStorageImpl(),
});

export const commEmailOptinStorage = defineStorage({
  name: "commEmailOptin",
  build: () => createCommEmailOptinStorageImpl(),
});

export const commPostalStorage = defineStorage({
  name: "commPostal",
  build: () => createCommPostalStorageImpl(),
});

export const commPostalOptinStorage = defineStorage({
  name: "commPostalOptin",
  build: () => createCommPostalOptinStorageImpl(),
});

export const commInappStorage = defineStorage({
  name: "commInapp",
  build: () => createCommInappStorageImpl(),
});

/**
 * The composed `storage.comm`.
 */
export function createCommStorage(): CommStorage {
  return getStorage(commStorage);
}

/** The composed `storage.commSms`. */
export function createCommSmsStorage(): CommSmsStorage {
  return getStorage(commSmsStorage);
}

/** The composed `storage.commSmsOptin`. */
export function createCommSmsOptinStorage(): CommSmsOptinStorage {
  return getStorage(commSmsOptinStorage);
}

/** The composed `storage.commEmail`. */
export function createCommEmailStorage(): CommEmailStorage {
  return getStorage(commEmailStorage);
}

/** The composed `storage.commEmailOptin`. */
export function createCommEmailOptinStorage(): CommEmailOptinStorage {
  return getStorage(commEmailOptinStorage);
}

/** The composed `storage.commPostal`. */
export function createCommPostalStorage(): CommPostalStorage {
  return getStorage(commPostalStorage);
}

/** The composed `storage.commPostalOptin`. */
export function createCommPostalOptinStorage(): CommPostalOptinStorage {
  return getStorage(commPostalOptinStorage);
}

/** The composed `storage.commInapp`. */
export function createCommInappStorage(): CommInappStorage {
  return getStorage(commInappStorage);
}
