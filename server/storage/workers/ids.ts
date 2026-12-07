import { createNoopValidator } from '../utils/validation';
import { getClient } from '../transaction-context';
import { workerIds, optionsWorkerIdType, type WorkerId, type InsertWorkerId } from "@shared/schema";
import { eq, and, inArray, sql } from "drizzle-orm";
import { type StorageLoggingConfig } from "../middleware/logging";
import { SYSTEM_WORKER_ID_TYPES } from "@shared/worker-identity";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

/** Escape a literal string for safe embedding in a Postgres regex. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ShowOnListsIdType {
  id: string;
  name: string;
}

export interface WorkerIdForList {
  workerId: string;
  typeId: string;
  value: string;
}

export interface WorkerIdStorage {
  getWorkerIdsByWorkerId(workerId: string): Promise<WorkerId[]>;
  getWorkerId(id: string): Promise<WorkerId | undefined>;
  createWorkerId(workerId: InsertWorkerId): Promise<WorkerId>;
  updateWorkerId(id: string, workerId: Partial<InsertWorkerId>): Promise<WorkerId | undefined>;
  deleteWorkerId(id: string): Promise<boolean>;
  getShowOnListsIdTypes(): Promise<ShowOnListsIdType[]>;
  getExportIdTypes(includeSensitive?: boolean): Promise<ShowOnListsIdType[]>;
  getWorkerIdsForExport(workerIdsList: string[], types: ShowOnListsIdType[], includeSensitive?: boolean): Promise<WorkerIdForList[]>;
  getWorkerIdsForListByWorkerIds(workerIdsList: string[], showOnListsTypes?: ShowOnListsIdType[]): Promise<WorkerIdForList[]>;
  getWorkerIdsByTypeForWorkerIds(typeId: string, workerIdsList: string[]): Promise<{ workerId: string; value: string }[]>;
  getWorkerIdByTypeAndValue(typeId: string, value: string): Promise<WorkerId | undefined>;
  /**
   * All rows for a type whose value has the same digits as `digits`.
   * Non-numeric characters in stored values are ignored.
   */
  getWorkerIdsByTypeAndDigits(typeId: string, digits: string): Promise<WorkerId[]>;
  /**
   * Rows whose value becomes `value` after stripping only leading non-numeric
   * characters. Results are stable so callers may deliberately take the first.
   */
  getWorkerIdsByTypeAndLeadingNonNumericPrefix(typeId: string, value: string): Promise<WorkerId[]>;
  /**
   * All rows for a type whose value equals `value` OR equals `value` with a
   * single leading letter (case-insensitive), e.g. "118637" also matches
   * "I118637" / "O118637". Returns every match so callers can prefer the
   * exact match and detect ambiguity among prefixed variants.
   */
  getWorkerIdsByTypeAndValueWithOptionalPrefix(typeId: string, value: string): Promise<WorkerId[]>;
  getByTypeAndValues(typeId: string, values: string[]): Promise<Array<{ value: string; workerId: string }>>;
  getTypeIdBySiriusId(siriusId: string): Promise<string | null>;
}

export function createWorkerIdStorage(): WorkerIdStorage {
  return {
    async getExportIdTypes(includeSensitive = false) {
      return getClient().select({ id: optionsWorkerIdType.id, name: optionsWorkerIdType.name })
        .from(optionsWorkerIdType)
        .where(includeSensitive ? undefined : sql`${optionsWorkerIdType.id} NOT IN (${sql.join(SYSTEM_WORKER_ID_TYPES.map(type => sql`${type.id}`), sql`, `)})`)
        .orderBy(optionsWorkerIdType.sequence, optionsWorkerIdType.name, optionsWorkerIdType.id);
    },

    async getWorkerIdsForExport(workerIdsList, types, includeSensitive = false) {
      const sensitive = new Set(SYSTEM_WORKER_ID_TYPES.map(type => type.id));
      const typeIds = types.filter(type => includeSensitive || !sensitive.has(type.id)).map(type => type.id);
      if (!workerIdsList.length || !typeIds.length) return [];
      return getClient().select({ workerId: workerIds.workerId, typeId: workerIds.typeId, value: workerIds.value })
        .from(workerIds)
        .where(and(inArray(workerIds.workerId, workerIdsList), inArray(workerIds.typeId, typeIds)))
        .orderBy(workerIds.workerId, workerIds.typeId, workerIds.value, workerIds.id);
    },

    async getWorkerIdsByWorkerId(workerId: string): Promise<WorkerId[]> {
      const client = getClient();
      return client.select().from(workerIds).where(eq(workerIds.workerId, workerId));
    },

    async getWorkerId(id: string): Promise<WorkerId | undefined> {
      const client = getClient();
      const [workerId] = await client.select().from(workerIds).where(eq(workerIds.id, id));
      return workerId || undefined;
    },

    async createWorkerId(insertWorkerId: InsertWorkerId): Promise<WorkerId> {
      validate.validateOrThrow(insertWorkerId);
      const client = getClient();
      const [workerId] = await client
        .insert(workerIds)
        .values(insertWorkerId)
        .returning();
      return workerId;
    },

    async updateWorkerId(id: string, workerIdUpdate: Partial<InsertWorkerId>): Promise<WorkerId | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const [workerId] = await client
        .update(workerIds)
        .set(workerIdUpdate)
        .where(eq(workerIds.id, id))
        .returning();
      return workerId || undefined;
    },

    async deleteWorkerId(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(workerIds).where(eq(workerIds.id, id)).returning();
      return result.length > 0;
    },

    async getByTypeAndValues(typeId: string, values: string[]): Promise<Array<{ value: string; workerId: string }>> {
      if (values.length === 0) return [];
      const client = getClient();
      const results = await client
        .select({ value: workerIds.value, workerId: workerIds.workerId })
        .from(workerIds)
        .where(and(eq(workerIds.typeId, typeId), inArray(workerIds.value, values)));
      return results;
    },

    async getTypeIdBySiriusId(siriusId: string): Promise<string | null> {
      const client = getClient();
      const [row] = await client
        .select({ id: optionsWorkerIdType.id })
        .from(optionsWorkerIdType)
        .where(eq(optionsWorkerIdType.siriusId, siriusId))
        .limit(1);
      return row?.id ?? null;
    },

    async getWorkerIdByTypeAndValue(typeId: string, value: string): Promise<WorkerId | undefined> {
      const client = getClient();
      const [row] = await client
        .select()
        .from(workerIds)
        .where(and(eq(workerIds.typeId, typeId), eq(workerIds.value, value)))
        .limit(1);
      return row || undefined;
    },

    async getWorkerIdsByTypeAndDigits(typeId: string, digits: string): Promise<WorkerId[]> {
      if (!digits || /\D/.test(digits)) return [];
      const client = getClient();
      return client
        .select()
        .from(workerIds)
        .where(and(
          eq(workerIds.typeId, typeId),
          sql`regexp_replace(${workerIds.value}, '[^0-9]', '', 'g') = ${digits}`,
        ));
    },

    async getWorkerIdsByTypeAndLeadingNonNumericPrefix(
      typeId: string,
      value: string,
    ): Promise<WorkerId[]> {
      if (!value) return [];
      const client = getClient();
      return client
        .select()
        .from(workerIds)
        .where(and(
          eq(workerIds.typeId, typeId),
          sql`regexp_replace(${workerIds.value}, '^[^0-9]+', '') = ${value}`,
        ))
        .orderBy(workerIds.id);
    },

    async getWorkerIdsByTypeAndValueWithOptionalPrefix(typeId: string, value: string): Promise<WorkerId[]> {
      const client = getClient();
      return client
        .select()
        .from(workerIds)
        .where(and(
          eq(workerIds.typeId, typeId),
          sql`(${workerIds.value} = ${value} OR ${workerIds.value} ~* ${`^[A-Za-z]${escapeRegex(value)}$`})`,
        ));
    },

    async getShowOnListsIdTypes(): Promise<ShowOnListsIdType[]> {
      const client = getClient();
      const results = await client
        .select({ id: optionsWorkerIdType.id, name: optionsWorkerIdType.name })
        .from(optionsWorkerIdType)
        .where(sql`(${optionsWorkerIdType.data}->>'showOnLists')::boolean = true`)
        .orderBy(optionsWorkerIdType.sequence, optionsWorkerIdType.name, optionsWorkerIdType.id);
      return results;
    },

    async getWorkerIdsForListByWorkerIds(workerIdsList: string[], showOnListsTypes?: ShowOnListsIdType[]): Promise<WorkerIdForList[]> {
      if (workerIdsList.length === 0) return [];
      const client = getClient();
      const idTypes = showOnListsTypes ?? await this.getShowOnListsIdTypes();
      if (idTypes.length === 0) return [];
      const typeIds = idTypes.map(t => t.id);
      const results = await client
        .select({
          workerId: workerIds.workerId,
          typeId: workerIds.typeId,
          value: workerIds.value,
        })
        .from(workerIds)
        .where(
          and(
            inArray(workerIds.typeId, typeIds),
            inArray(workerIds.workerId, workerIdsList)
          )
        );
      return results;
    },

    async getWorkerIdsByTypeForWorkerIds(typeId: string, workerIdsList: string[]): Promise<{ workerId: string; value: string }[]> {
      if (workerIdsList.length === 0) return [];
      const client = getClient();
      const results = await client
        .select({
          workerId: workerIds.workerId,
          value: workerIds.value,
        })
        .from(workerIds)
        .where(
          and(
            eq(workerIds.typeId, typeId),
            inArray(workerIds.workerId, workerIdsList)
          )
        );
      return results;
    }
  };
}

/**
 * Logging configuration for worker ID storage operations
 * 
 * Logs all worker ID mutations with full argument capture and change tracking.
 */
export const workerIdLoggingConfig: StorageLoggingConfig<WorkerIdStorage> = {
  module: 'workerIds',
  table: 'worker_ids',
  hostTable: 'workers',
  methods: {
    createWorkerId: {
      enabled: true,
      getEntityId: (args) => args[0]?.workerId || 'new worker ID',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (args, result) => result?.workerId || args[0]?.workerId, // Worker ID is the host
      after: async (args, result, storage) => {
        return result; // Capture created worker ID
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const client = getClient();
        const workerId = result;
        
        // Get the type name directly from the database
        const typeId = workerId?.typeId;
        let typeName = 'Unknown type';
        if (typeId) {
          const [type] = await client.select().from(optionsWorkerIdType).where(eq(optionsWorkerIdType.id, typeId));
          typeName = type?.name || 'Unknown type';
        }
        
        // Get the value
        const value = workerId?.value || 'unknown';
        
        return `Created ${typeName} with value "${value}"`;
      }
    },
    updateWorkerId: {
      enabled: true,
      getEntityId: (args) => args[0], // Worker ID record ID
      getHostEntityId: (args, result, beforeState) => result?.workerId || beforeState?.workerId, // Worker ID is the host
      before: async (args, storage) => {
        return await storage.getWorkerId(args[0]); // Current state
      },
      after: async (args, result, storage) => {
        return result; // New state (diff auto-calculated)
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const client = getClient();
        const updates = args[1];
        const workerId = result;
        
        // Get the type name directly from the database
        const typeId = workerId?.typeId;
        let typeName = 'Unknown type';
        if (typeId) {
          const [type] = await client.select().from(optionsWorkerIdType).where(eq(optionsWorkerIdType.id, typeId));
          typeName = type?.name || 'Unknown type';
        }
        
        // Get the new value
        const newValue = updates?.value || workerId?.value || 'unknown';
        
        return `Updated ${typeName} to "${newValue}"`;
      }
    },
    deleteWorkerId: {
      enabled: true,
      getEntityId: (args) => args[0], // Worker ID record ID
      getHostEntityId: (args, result, beforeState) => beforeState?.workerId, // Worker ID is the host
      before: async (args, storage) => {
        return await storage.getWorkerId(args[0]); // Capture what's being deleted
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const client = getClient();
        const workerId = beforeState;
        
        // Get the type name directly from the database
        const typeId = workerId?.typeId;
        let typeName = 'Unknown type';
        if (typeId) {
          const [type] = await client.select().from(optionsWorkerIdType).where(eq(optionsWorkerIdType.id, typeId));
          typeName = type?.name || 'Unknown type';
        }
        
        // Get the value
        const value = workerId?.value || 'unknown';
        
        return `Deleted ${typeName} with value "${value}"`;
      }
    }
  }
};
