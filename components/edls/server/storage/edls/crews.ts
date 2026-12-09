import { 
  createAsyncStorageValidator,
  type ValidationError
} from '../../../../../server/storage/utils/validation';
import { 
  edlsCrews,
  edlsAssignments,
  users,
  optionsEdlsTasks,
  type EdlsCrew, 
  type InsertEdlsCrew
} from "@shared/schema";
import { eq, sql, asc } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { defineLoggingConfig } from "../../../../../server/storage/middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  uncachedRead,
  type StorageReadCacheConfig,
} from "../../../../../server/storage/middleware/read-cache";
import { getClient, runInTransaction } from "../../../../../server/storage/transaction-context";
import { storage } from "../../../../../server/storage";
import type { SnapshotNode } from "@shared/snapshots";
import { defineStorage, getStorage } from "../../../../../server/storage/registry";

export const validate = createAsyncStorageValidator<InsertEdlsCrew, EdlsCrew, {}>(
  async (data, existing) => {
    const errors: ValidationError[] = [];
    const client = getClient();
    
    if (!existing) {
      return { ok: true, value: {} };
    }
    
    const crewId = existing.id;
    
    const lockedRows = await client.execute(
      sql`SELECT id FROM edls_assignments WHERE crew_id = ${crewId} FOR UPDATE`
    );
    const assignmentCount = lockedRows.rows.length;
    
    if (data.workerCount !== undefined && data.workerCount < assignmentCount) {
      errors.push({
        field: 'workerCount',
        code: 'BELOW_ASSIGNMENT_COUNT',
        message: `Cannot reduce worker count below ${assignmentCount} (current assignments)`
      });
    }
    
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true, value: {} };
  }
);

export async function validateCrewDelete(crewId: string): Promise<void> {
  const client = getClient();
  
  const lockedRows = await client.execute(
    sql`SELECT id FROM edls_assignments WHERE crew_id = ${crewId} FOR UPDATE`
  );
  const assignmentCount = lockedRows.rows.length;
  
  if (assignmentCount > 0) {
    const { DomainValidationError } = await import('../../../../../server/storage/utils/validation');
    throw new DomainValidationError([{
      field: 'id',
      code: 'HAS_ASSIGNMENTS',
      message: `Cannot delete crew with ${assignmentCount} active assignment(s)`
    }]);
  }
}

export interface EdlsCrewWithRelations extends EdlsCrew {
  supervisorUser?: { id: string; firstName: string | null; lastName: string | null; email: string };
  task?: { id: string; name: string };
}

export interface EdlsCrewsStorage {
  getBySheetId(sheetId: string): Promise<EdlsCrew[]>;
  getBySheetIdWithRelations(sheetId: string): Promise<EdlsCrewWithRelations[]>;
  get(id: string): Promise<EdlsCrew | undefined>;
  create(crew: InsertEdlsCrew): Promise<EdlsCrew>;
  createMany(crews: InsertEdlsCrew[]): Promise<EdlsCrew[]>;
  update(id: string, crew: Partial<InsertEdlsCrew>): Promise<EdlsCrew | undefined>;
  delete(id: string): Promise<boolean>;
  deleteBySheetId(sheetId: string): Promise<number>;
  getCrewsTotalWorkerCount(sheetId: string): Promise<number>;
  /**
   * Snapshot export: one versioned bundle per crew (with relations rendered
   * as ref stubs) each containing its own assignment bundles. See
   * `shared/snapshots.ts` for the bundle contract.
   */
  exportBySheetId(sheetId: string, industryId?: string | null): Promise<SnapshotNode[]>;
}

export function createEdlsCrewsStorageImpl(): EdlsCrewsStorage {
  return {
    async getBySheetId(sheetId: string): Promise<EdlsCrew[]> {
      const client = getClient();
      return client.select().from(edlsCrews).where(eq(edlsCrews.sheetId, sheetId)).orderBy(asc(edlsCrews.sequence));
    },

    async getBySheetIdWithRelations(sheetId: string): Promise<EdlsCrewWithRelations[]> {
      const client = getClient();
      const supervisorUsers = alias(users, 'supervisor_user');
      
      const rows = await client
        .select({
          crew: edlsCrews,
          supervisorUser: {
            id: supervisorUsers.id,
            firstName: supervisorUsers.firstName,
            lastName: supervisorUsers.lastName,
            email: supervisorUsers.email,
          },
          task: {
            id: optionsEdlsTasks.id,
            name: optionsEdlsTasks.name,
          },
        })
        .from(edlsCrews)
        .leftJoin(supervisorUsers, eq(edlsCrews.supervisor, supervisorUsers.id))
        .leftJoin(optionsEdlsTasks, eq(edlsCrews.taskId, optionsEdlsTasks.id))
        .where(eq(edlsCrews.sheetId, sheetId))
        .orderBy(asc(edlsCrews.sequence));
      
      return rows.map(row => ({
        ...row.crew,
        supervisorUser: row.supervisorUser?.id ? row.supervisorUser : undefined,
        task: row.task?.id ? row.task : undefined,
      }));
    },

    async get(id: string): Promise<EdlsCrew | undefined> {
      const client = getClient();
      const [crew] = await client.select().from(edlsCrews).where(eq(edlsCrews.id, id));
      return crew || undefined;
    },

    async create(insertCrew: InsertEdlsCrew): Promise<EdlsCrew> {
      await validate.validateOrThrow(insertCrew);
      const client = getClient();
      const [crew] = await client.insert(edlsCrews).values(insertCrew).returning();
      return crew;
    },

    async createMany(crews: InsertEdlsCrew[]): Promise<EdlsCrew[]> {
      if (crews.length === 0) return [];
      const client = getClient();
      return client.insert(edlsCrews).values(crews).returning();
    },

    async update(id: string, crewUpdate: Partial<InsertEdlsCrew>): Promise<EdlsCrew | undefined> {
      return runInTransaction(async () => {
        const client = getClient();
        const [existing] = await client.select().from(edlsCrews).where(eq(edlsCrews.id, id));
        if (!existing) return undefined;
        
        await validate.validateOrThrow(crewUpdate, existing);
        
        const [crew] = await client
          .update(edlsCrews)
          .set(crewUpdate)
          .where(eq(edlsCrews.id, id))
          .returning();
        return crew || undefined;
      });
    },

    async delete(id: string): Promise<boolean> {
      return runInTransaction(async () => {
        const client = getClient();
        await client.execute(sql`SELECT id FROM edls_crews WHERE id = ${id} FOR UPDATE`);
        await validateCrewDelete(id);
        const result = await client.delete(edlsCrews).where(eq(edlsCrews.id, id)).returning();
        return result.length > 0;
      });
    },

    async deleteBySheetId(sheetId: string): Promise<number> {
      return runInTransaction(async () => {
        const crews = await this.getBySheetId(sheetId);
        for (const crew of crews) {
          await storage.edlsAssignments.deleteByCrewId(crew.id);
          await this.delete(crew.id);
        }
        return crews.length;
      });
    },

    async exportBySheetId(sheetId: string, industryId?: string | null): Promise<SnapshotNode[]> {
      const crews = await this.getBySheetIdWithRelations(sheetId);
      const assignmentNodesByCrewId = await storage.edlsAssignments.exportBySheetId(sheetId, industryId ?? null);
      return crews.map((crew) => ({
        version: 1,
        data: {
          ...crew,
          assignments: assignmentNodesByCrewId.get(crew.id) ?? [],
        },
      }));
    },

    async getCrewsTotalWorkerCount(sheetId: string): Promise<number> {
      const client = getClient();
      const [result] = await client
        .select({ total: sql<number>`COALESCE(SUM(${edlsCrews.workerCount}), 0)::int` })
        .from(edlsCrews)
        .where(eq(edlsCrews.sheetId, sheetId));
      return result?.total || 0;
    },
  };
}

function createManySheetIds(args: any[]): string[] | undefined {
  const crews = args[0];
  if (!Array.isArray(crews)) return undefined;
  const ids: string[] = [];
  for (const crew of crews) {
    if (typeof crew?.sheetId !== "string" || !crew.sheetId) return undefined;
    ids.push(crew.sheetId);
  }
  return Array.from(new Set(ids));
}

export const edlsCrewsReadCacheConfig: StorageReadCacheConfig<EdlsCrewsStorage> = {
  module: "edlsCrews",
  methods: {
    get: cachedRead(),
    getBySheetId: cachedRead(),
    getCrewsTotalWorkerCount: cachedRead(),

    // Multi-table joined/snapshot views also read users, options, or assignments.
    getBySheetIdWithRelations: uncachedRead(),
    exportBySheetId: uncachedRead(),

    create: invalidatingWrite([
      { read: "getBySheetId", key: args => args[0]?.sheetId },
      { read: "getCrewsTotalWorkerCount", key: args => args[0]?.sheetId },
    ]),
    createMany: invalidatingWrite([
      { read: "getBySheetId", key: createManySheetIds },
      { read: "getCrewsTotalWorkerCount", key: createManySheetIds },
    ]),
    update: invalidatingWrite([
      { read: "get", key: args => args[0] },
      { read: "getBySheetId" },
      { read: "getCrewsTotalWorkerCount" },
    ]),
    delete: invalidatingWrite([
      { read: "get", key: args => args[0] },
      { read: "getBySheetId" },
      { read: "getCrewsTotalWorkerCount" },
    ]),
    deleteBySheetId: invalidatingWrite([
      { read: "get" },
      { read: "getBySheetId", key: args => args[0] },
      { read: "getCrewsTotalWorkerCount", key: args => args[0] },
    ]),
  },
};

export const edlsCrewsLoggingConfig = defineLoggingConfig<EdlsCrewsStorage>({
  module: 'edls-crews',
  table: 'edls_crews',
  hostTable: 'edls_sheets',
  metadataTiming: 'transactional',
  // No module-level stateKey — update/delete `before` is the raw crew row
  // (legacy shape) and the create/createMany `after` hooks wrap the result
  // explicitly so the emitted log payloads stay byte-identical.
  methods: {
    create: {
      state: { fallbackId: 'new crew' },
      getHostEntityId: (args, result) => result?.sheetId || args[0]?.sheetId,
      getDescription: async (args, result) => {
        const title = result?.title || args[0]?.title || 'Untitled';
        return `Created crew [${title}]`;
      },
      after: async (_args, result) => ({
        crew: result,
        metadata: {
          crewId: result?.id,
          sheetId: result?.sheetId,
          title: result?.title,
          workerCount: result?.workerCount,
        },
      }),
    },
    createMany: {
      // The bulk log has no real crew id to own metadata, but its rows still
      // change the sheet's subrecord history.
      metadataHostTouch: true,
      getEntityId: () => 'bulk create',
      getHostEntityId: (args, result) => result?.[0]?.sheetId || args[0]?.[0]?.sheetId,
      getDescription: async (args, result) => {
        const count = result?.length || args[0]?.length || 0;
        const titles = (result || args[0] || []).map((c: any) => c.title || 'Untitled').join(', ');
        return `Created ${count} crew(s) [${titles}]`;
      },
      after: async (_args, result) => ({
        crews: result,
        metadata: {
          count: result?.length,
          sheetId: result?.[0]?.sheetId,
        },
      }),
    },
    update: {
      getHostEntityId: async (_args, result, beforeState) => result?.sheetId || beforeState?.sheetId,
      getDescription: async (_args, result, beforeState) => {
        const title = result?.title || beforeState?.title || 'Untitled';
        return `Updated crew [${title}]`;
      },
      after: async (_args, result) => result,
    },
    delete: {
      getHostEntityId: async (_args, _result, beforeState) => beforeState?.sheetId,
      getDescription: async (_args, _result, beforeState) => {
        const title = beforeState?.title || 'Untitled';
        return `Deleted crew [${title}]`;
      },
    },
    deleteBySheetId: {
      // args[0] is a sheetId here, not a crew id — explicitly suppress the
      // default `storage.get(args[0])` before-fetch and the default
      // delete getEntityId.
      getEntityId: () => 'bulk delete',
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
      getHostEntityId: (args) => args[0],
      before: undefined,
      getDescription: async (_args, result) =>
        `Deleted all crews for sheet (${result} crews removed)`,
      after: async (_args, result) => ({ deletedCount: result }),
    },
  },
});

/**
 * The composed `storage.edlsCrews`: one instance, with the logging and
 * read-cache wrappers this module's configs ask for already applied.
 *
 * Call this rather than `createEdlsCrewsStorageImpl()`, which is assembly-only — an
 * instance built here would silently skip them.
 */
export function createEdlsCrewsStorage(): EdlsCrewsStorage {
  return getStorage(edlsCrewsStorage);
}

export const edlsCrewsStorage = defineStorage({
  name: "edlsCrews",
  readCache: edlsCrewsReadCacheConfig,
  logging: edlsCrewsLoggingConfig,
  build: () => createEdlsCrewsStorageImpl(),
});
