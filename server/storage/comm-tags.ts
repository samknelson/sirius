import { getClient } from './transaction-context';
import { commTags, optionsCommTags, type CommTagLink, type OptionsCommTag } from '@shared/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { runInTransaction } from './transaction-context';
import type { StorageLoggingConfig } from './middleware/logging';
import { storageLogger } from '../logger';
import { defineStorage, getStorage, type StorageDefinition } from './registry';
import { commStorage } from './comm';

type CommTagsStorageRef = CommTagsStorage;

export interface CommTagsStorage {
  listForComm(commId: string): Promise<OptionsCommTag[]>;
  listForComms(commIds: string[]): Promise<Map<string, OptionsCommTag[]>>;
  addTag(commId: string, tagId: string): Promise<CommTagLink>;
  removeTag(commId: string, tagId: string): Promise<boolean>;
  setTags(commId: string, tagIds: string[]): Promise<OptionsCommTag[]>;
  findMissingTagIds(tagIds: string[]): Promise<string[]>;
  listByIds(tagIds: string[]): Promise<OptionsCommTag[]>;
  getOrCreateBySiriusId(siriusId: string, name: string): Promise<OptionsCommTag>;
}

export const commTagsLoggingConfig: StorageLoggingConfig<CommTagsStorageRef> = {
  module: 'comm-tags',
  table: 'comm_tags',
  hostTable: 'comm',
  methods: {
    addTag: {
      enabled: true,
      getHostEntityId: (args) => args[0],
      getEntityId: (args) => args[1],
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
    },
    removeTag: {
      enabled: true,
      getHostEntityId: (args) => args[0],
      getEntityId: (args) => args[1],
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
    },
    // setTags intentionally omitted from the outer wrapper: the per-tag
    // add/remove diff lines emitted inside the method already capture
    // every meaningful change, and the high-level "user edited this
    // comm" summary lives on the comm.updateWithTags wrapper. An outer
    // setTags log here would always be redundant (and previously
    // produced a useless `setTags on comm-tags "unknown"` line on
    // every edit, including no-op ones).
  },
};

export interface CommTagsStorageDeps {
  resolveCommLabel?: (commId: string) => Promise<string | undefined>;
}

export function createCommTagsStorageImpl(deps: CommTagsStorageDeps = {}): CommTagsStorage {
  return {
    async listForComm(commId: string): Promise<OptionsCommTag[]> {
      const client = getClient();
      const rows = await client
        .select({ tag: optionsCommTags })
        .from(commTags)
        .innerJoin(optionsCommTags, eq(commTags.commTagId, optionsCommTags.id))
        .where(eq(commTags.commId, commId));
      return rows.map((r) => r.tag);
    },

    async listForComms(commIds: string[]): Promise<Map<string, OptionsCommTag[]>> {
      const result = new Map<string, OptionsCommTag[]>();
      if (commIds.length === 0) return result;
      const client = getClient();
      const rows = await client
        .select({ commId: commTags.commId, tag: optionsCommTags })
        .from(commTags)
        .innerJoin(optionsCommTags, eq(commTags.commTagId, optionsCommTags.id))
        .where(inArray(commTags.commId, commIds));
      for (const row of rows) {
        const list = result.get(row.commId) ?? [];
        list.push(row.tag);
        result.set(row.commId, list);
      }
      return result;
    },

    async addTag(commId: string, tagId: string): Promise<CommTagLink> {
      const client = getClient();
      const [link] = await client
        .insert(commTags)
        .values({ commId, commTagId: tagId })
        .onConflictDoNothing()
        .returning();
      if (link) return link;
      const [existing] = await client
        .select()
        .from(commTags)
        .where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId)));
      return existing;
    },

    async removeTag(commId: string, tagId: string): Promise<boolean> {
      const client = getClient();
      const deleted = await client
        .delete(commTags)
        .where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId)))
        .returning();
      return deleted.length > 0;
    },

    async findMissingTagIds(tagIds: string[]): Promise<string[]> {
      const unique = Array.from(new Set(tagIds));
      if (unique.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({ id: optionsCommTags.id })
        .from(optionsCommTags)
        .where(inArray(optionsCommTags.id, unique));
      const found = new Set(rows.map((r) => r.id));
      return unique.filter((id) => !found.has(id));
    },

    async setTags(commId: string, tagIds: string[]): Promise<OptionsCommTag[]> {
      const unique = Array.from(new Set(tagIds));
      return runInTransaction(async () => {
        const client = getClient();
        const existingRows = await client
          .select({ commTagId: commTags.commTagId })
          .from(commTags)
          .where(eq(commTags.commId, commId));
        const existing = new Set(existingRows.map((r) => r.commTagId));
        const desired = new Set(unique);

        const toRemove = [...existing].filter((id) => !desired.has(id));
        const toAdd = unique.filter((id) => !existing.has(id));

        const affectedTagIds = Array.from(new Set([...toRemove, ...toAdd]));
        const tagNameMap = new Map<string, string>();
        if (affectedTagIds.length > 0) {
          const tagRows = await client
            .select({ id: optionsCommTags.id, name: optionsCommTags.name })
            .from(optionsCommTags)
            .where(inArray(optionsCommTags.id, affectedTagIds));
          for (const r of tagRows) tagNameMap.set(r.id, r.name);
        }

        let commLabel = `comm ${commId.slice(0, 8)}`;
        if (deps.resolveCommLabel && affectedTagIds.length > 0) {
          try {
            const resolved = await deps.resolveCommLabel(commId);
            if (resolved) commLabel = resolved;
          } catch {
            // fall back to short id
          }
        }

        for (const tagId of toRemove) {
          await client
            .delete(commTags)
            .where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId)));
          const tagName = tagNameMap.get(tagId);
          const tagLabel = tagName && tagName.length > 0 ? tagName : `tag ${tagId.slice(0, 8)}`;
          storageLogger.info('Storage operation: comm-tags.removeTag', {
            module: 'comm-tags',
            operation: 'removeTag',
            entity_id: tagId,
            host_entity_id: commId,
            description: `setTags diff: unlinked tag "${tagLabel}" from comm "${commLabel}"`,
            meta: { commId, tagId, source: 'setTags' },
          });
        }

        for (const tagId of toAdd) {
          await client
            .insert(commTags)
            .values({ commId, commTagId: tagId })
            .onConflictDoNothing();
          const tagName = tagNameMap.get(tagId);
          const tagLabel = tagName && tagName.length > 0 ? tagName : `tag ${tagId.slice(0, 8)}`;
          storageLogger.info('Storage operation: comm-tags.addTag', {
            module: 'comm-tags',
            operation: 'addTag',
            entity_id: tagId,
            host_entity_id: commId,
            description: `setTags diff: linked tag "${tagLabel}" to comm "${commLabel}"`,
            meta: { commId, tagId, source: 'setTags' },
          });
        }

        if (unique.length === 0) return [];
        const tags = await client
          .select()
          .from(optionsCommTags)
          .where(inArray(optionsCommTags.id, unique));
        return tags;
      });
    },

    async listByIds(tagIds: string[]): Promise<OptionsCommTag[]> {
      const unique = Array.from(new Set(tagIds));
      if (unique.length === 0) return [];
      const client = getClient();
      return client
        .select()
        .from(optionsCommTags)
        .where(inArray(optionsCommTags.id, unique));
    },

    async getOrCreateBySiriusId(siriusId: string, name: string): Promise<OptionsCommTag> {
      const client = getClient();
      const [existing] = await client
        .select()
        .from(optionsCommTags)
        .where(eq(optionsCommTags.siriusId, siriusId));
      if (existing) return existing;
      // siriusId is unique; onConflictDoNothing makes concurrent creates safe.
      const [created] = await client
        .insert(optionsCommTags)
        .values({ siriusId, name })
        .onConflictDoNothing({ target: optionsCommTags.siriusId })
        .returning();
      if (created) return created;
      const [raced] = await client
        .select()
        .from(optionsCommTags)
        .where(eq(optionsCommTags.siriusId, siriusId));
      return raced;
    },
  };
}

export const commTagsStorage: StorageDefinition<CommTagsStorage> = defineStorage({
  name: "commTags",
  logging: commTagsLoggingConfig,
  build: (): CommTagsStorage =>
    createCommTagsStorageImpl({
      resolveCommLabel: (id) => getStorage(commStorage).getLogLabel(id),
    }),
});

/**
 * The composed `storage.commTags`.
 *
 * Lazy: nothing resolves until a method runs, so a module-scope
 * `const tags = createCommTagsStorage();` is safe however early the module
 * loads.
 */
export function createCommTagsStorage(): CommTagsStorage {
  return getStorage(commTagsStorage);
}
