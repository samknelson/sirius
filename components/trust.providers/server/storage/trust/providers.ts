import { defineStorage } from "../../../../../server/storage/registry";
import { getDatabaseError } from "@shared/utils/database-error";
import { createNoopValidator } from '../../../../../server/storage/utils/validation';
import { getClient, onAfterCommit } from '../../../../../server/storage/transaction-context';
import { trustProviders, InsertTrustProvider, TrustProvider } from "@shared/schema";
import { eq, sql } from "drizzle-orm";
import { type StorageLoggingConfig } from "../../../../../server/storage/middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  type StorageReadCacheConfig,
} from "../../../../../server/storage/middleware/read-cache";
import { eventBus } from "../../../../../server/services/event-bus";
import { TRUST_PROVIDER_DELETE_AFTER } from "../../events";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface TrustProviderStorage {
  getAllTrustProviders(): Promise<TrustProvider[]>;
  getTrustProvider(id: string): Promise<TrustProvider | undefined>;
  createTrustProvider(provider: InsertTrustProvider): Promise<TrustProvider>;
  updateTrustProvider(id: string, provider: Partial<InsertTrustProvider>): Promise<TrustProvider | undefined>;
  setLedgerAccountId(id: string, accountId: string | null, name?: string): Promise<TrustProvider | undefined>;
  deleteTrustProvider(id: string): Promise<boolean>;
}

export const trustProviderLoggingConfig: StorageLoggingConfig<TrustProviderStorage> = {
  module: 'trust-providers',
  table: 'trust_providers',
  methods: {
    createTrustProvider: {
      enabled: true,
      getEntityId: (args, result) => result?.id,
      getHostEntityId: (args, result) => result?.id,
      after: async (args, result) => result,
    },
    updateTrustProvider: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => await storage.getTrustProvider(args[0]),
      after: async (args, result) => result,
    },
    deleteTrustProvider: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => await storage.getTrustProvider(args[0]),
    },
  },
};

export function createTrustProviderStorage(): TrustProviderStorage {
  return {
    async getAllTrustProviders(): Promise<TrustProvider[]> {
      const client = getClient();
      const results = await client
        .select()
        .from(trustProviders)
        .orderBy(trustProviders.name);
      
      return results;
    },

    async getTrustProvider(id: string): Promise<TrustProvider | undefined> {
      const client = getClient();
      const [provider] = await client
        .select()
        .from(trustProviders)
        .where(eq(trustProviders.id, id));
      
      return provider || undefined;
    },

    async createTrustProvider(provider: InsertTrustProvider): Promise<TrustProvider> {
      validate.validateOrThrow(provider);
      const client = getClient();
      try {
        const [newProvider] = await client
          .insert(trustProviders)
          .values(provider)
          .returning();
        return newProvider;
      } catch (error: any) {
        if (getDatabaseError(error)?.code === '23505') {
          throw new Error("A trust provider with this ID already exists");
        }
        throw error;
      }
    },

    async updateTrustProvider(id: string, provider: Partial<InsertTrustProvider>): Promise<TrustProvider | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      try {
        const [updatedProvider] = await client
          .update(trustProviders)
          .set(provider)
          .where(eq(trustProviders.id, id))
          .returning();
        return updatedProvider || undefined;
      } catch (error: any) {
        if (getDatabaseError(error)?.code === '23505') {
          throw new Error("A trust provider with this ID already exists");
        }
        throw error;
      }
    },

    async setLedgerAccountId(id: string, accountId: string | null, name?: string): Promise<TrustProvider | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      // Atomic jsonb merge in SQL so concurrent writers to other `data` keys are not clobbered.
      const dataExpr = accountId
        ? sql`jsonb_set(coalesce(${trustProviders.data}, '{}'::jsonb), '{ledgerAccountId}', to_jsonb(${accountId}::text))`
        : sql`nullif(coalesce(${trustProviders.data}, '{}'::jsonb) - 'ledgerAccountId', '{}'::jsonb)`;
      const updates: Record<string, unknown> = { data: dataExpr };
      if (name !== undefined) {
        updates.name = name;
      }
      const [updated] = await client
        .update(trustProviders)
        .set(updates)
        .where(eq(trustProviders.id, id))
        .returning();
      return updated || undefined;
    },

    async deleteTrustProvider(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(trustProviders).where(eq(trustProviders.id, id)).returning();
      if (result.length > 0) {
        // Announce the deletion once it is durable, so the areas that hang off
        // a provider with no foreign key (notes, file attachments) clean up now
        // rather than waiting for their nightly sweep. Best-effort: a failed
        // emit or handler never fails the delete.
        onAfterCommit(() => {
          void eventBus.emit(TRUST_PROVIDER_DELETE_AFTER, { trustProviderId: id });
        });
      }
      return result.length > 0;
    }
  };
}

export const trustProviderReadCacheConfig: StorageReadCacheConfig<TrustProviderStorage> = {
  module: "trustProviders",
  methods: {
    getAllTrustProviders: cachedRead(),
    getTrustProvider: cachedRead(),

    createTrustProvider: invalidatingWrite([
      { read: "getAllTrustProviders" },
    ]),
    updateTrustProvider: invalidatingWrite([
      { read: "getTrustProvider", key: args => args[0] },
      { read: "getAllTrustProviders" },
    ]),
    setLedgerAccountId: invalidatingWrite([
      { read: "getTrustProvider", key: args => args[0] },
      { read: "getAllTrustProviders" },
    ]),
    deleteTrustProvider: invalidatingWrite([
      { read: "getTrustProvider", key: args => args[0] },
      { read: "getAllTrustProviders" },
    ]),
  },
};

export const trustProviderStorage = defineStorage({
  name: "trustProviders",
  readCache: trustProviderReadCacheConfig,
  logging: trustProviderLoggingConfig,
  build: () => createTrustProviderStorage(),
});
