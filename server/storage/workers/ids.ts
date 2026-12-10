import { createNoopValidator } from '../utils/validation';
import { getClient, runInTransaction } from '../transaction-context';
import { ALTERNATE_TAX_ID, ALTERNATE_TAX_NAME, normalizeAlternateTaxId, redactTaxIdRecord, TaxIdentityReviewError } from "@shared/utils/worker-tax-identity";
import { workers, workerIds, optionsWorkerIdType, type WorkerId, type InsertWorkerId } from "@shared/schema";
import { eq, and, inArray, ne, isNull, sql } from "drizzle-orm";
import { type StorageLoggingConfig } from "../middleware/logging";
import { SYSTEM_WORKER_ID_TYPES } from "@shared/worker-identity";
import { identityRead, invalidateIdentityReads, lockWorkerIdentities, withLockedIdentityReads } from "./identity-read-scope";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

/** Read-only feature prerequisite. Missing reference data is never repaired
 * during a request or boot; provisioning belongs to core migration 1136.
 */
async function requireAlternateTaxIdType(): Promise<void> {
  const rows = await identityRead(["alternate-tax-id-type"], () => getClient()
    .select({ id: optionsWorkerIdType.id }).from(optionsWorkerIdType).where(and(
      eq(optionsWorkerIdType.id, ALTERNATE_TAX_ID),
      eq(optionsWorkerIdType.siriusId, ALTERNATE_TAX_ID),
      eq(optionsWorkerIdType.name, ALTERNATE_TAX_NAME),
      isNull(optionsWorkerIdType.validator),
    )));
  if (rows.length === 0) {
    throw new TaxIdentityReviewError("Alternate Tax ID configuration is missing or invalid. Ask an administrator to apply database migrations or correct the worker ID type before retrying.");
  }
}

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
  withLockedIdentityReads<T>(work: () => Promise<T>): Promise<T>;
  getWorkerIdsByWorkerId(workerId: string, includeSensitive?: boolean): Promise<WorkerId[]>;
  getWorkerId(id: string, includeSensitive?: boolean): Promise<WorkerId | undefined>;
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

    withLockedIdentityReads,
    async getWorkerIdsByWorkerId(workerId: string, includeSensitive = false): Promise<WorkerId[]> {
      const client = getClient();
      return client.select().from(workerIds).where(and(eq(workerIds.workerId, workerId),
        includeSensitive ? undefined : ne(workerIds.typeId, ALTERNATE_TAX_ID)));
    },

    async getWorkerId(id: string, includeSensitive = false): Promise<WorkerId | undefined> {
      const client = getClient();
      const [workerId] = await client.select().from(workerIds).where(and(eq(workerIds.id, id),
        includeSensitive ? undefined : ne(workerIds.typeId, ALTERNATE_TAX_ID)));
      return workerId || undefined;
    },

    async createWorkerId(insertWorkerId: InsertWorkerId): Promise<WorkerId> {
      validate.validateOrThrow(insertWorkerId);
      invalidateIdentityReads();
      const data = { ...insertWorkerId };
      if (data.typeId === ALTERNATE_TAX_ID) data.value = normalizeAlternateTaxId(data.value);
      try {
        return await runInTransaction(async () => {
          if (data.typeId === ALTERNATE_TAX_ID) await requireAlternateTaxIdType();
          const [workerId] = await getClient().insert(workerIds).values(data).returning();
          return workerId;
        });
      } catch (error) {
        if (error instanceof TaxIdentityReviewError) throw error;
        if (data.typeId === ALTERNATE_TAX_ID) throw new TaxIdentityReviewError("Alternate Tax ID could not be saved. It may already belong to another worker; review IDs before retrying.");
        throw error;
      }
    },

    async updateWorkerId(id: string, workerIdUpdate: Partial<InsertWorkerId>): Promise<WorkerId | undefined> {
      validate.validateOrThrow(id);
      invalidateIdentityReads();
      const current = await this.getWorkerId(id, true);
      if (!current) return undefined;
      const data = { ...workerIdUpdate };
      if ((current.typeId === ALTERNATE_TAX_ID || data.typeId === ALTERNATE_TAX_ID)
        && (data.workerId && data.workerId !== current.workerId || data.typeId && data.typeId !== current.typeId)) {
        throw new TaxIdentityReviewError("Do not reassign a tax identifier or change its type. Review and correct the worker's IDs instead.");
      }
      const sensitive = current.typeId === ALTERNATE_TAX_ID;
      if (sensitive) data.value = normalizeAlternateTaxId(data.value ?? current.value);
      try {
        return await runInTransaction(async () => {
          if (sensitive) await requireAlternateTaxIdType();
          const [workerId] = await getClient().update(workerIds).set(data).where(eq(workerIds.id, id)).returning();
          return workerId || undefined;
        });
      } catch (error) {
        if (error instanceof TaxIdentityReviewError) throw error;
        if (sensitive) throw new TaxIdentityReviewError("Alternate Tax ID could not be saved. Review conflicting worker IDs before retrying.");
        throw error;
      }
    },

    async deleteWorkerId(id: string): Promise<boolean> {
      invalidateIdentityReads();
      const client = getClient();
      const result = await client.delete(workerIds).where(eq(workerIds.id, id)).returning();
      return result.length > 0;
    },

    async getByTypeAndValues(typeId: string, values: string[]): Promise<Array<{ value: string; workerId: string }>> {
      if (typeId === ALTERNATE_TAX_ID) return [];
      if (values.length === 0) return [];
      const client = getClient();
      const results = await identityRead(["values", typeId, ...[...values].sort()], async () => client
        .select({ value: workerIds.value, workerId: workerIds.workerId })
        .from(workerIds)
        .where(and(eq(workerIds.typeId, typeId), inArray(workerIds.value, values))));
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
      if (typeId === ALTERNATE_TAX_ID) {
        value = normalizeAlternateTaxId(value);
        await requireAlternateTaxIdType();
      }
      const client = getClient();
      const [row] = await identityRead(["holder", typeId, value], async () => client
        .select()
        .from(workerIds)
        .where(and(eq(workerIds.typeId, typeId), eq(workerIds.value, value)))
        .limit(1));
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
      if (typeId === ALTERNATE_TAX_ID) return [];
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
        .where(and(ne(optionsWorkerIdType.id, ALTERNATE_TAX_ID), sql`(${optionsWorkerIdType.data}->>'showOnLists')::boolean = true`))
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
      if (typeId === ALTERNATE_TAX_ID) return [];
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
      logArgs: args => [redactTaxIdRecord(args[0])],
      getEntityId: (args) => args[0]?.workerId || 'new worker ID',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (args, result) => result?.workerId || args[0]?.workerId, // Worker ID is the host
      after: async (args, result, storage) => {
        return redactTaxIdRecord(result);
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
        const value = redactTaxIdRecord(workerId)?.value || 'unknown';
        
        return `Created ${typeName} with value "${value}"`;
      }
    },
    updateWorkerId: {
      enabled: true,
      logArgs: args => [args[0], { ...args[1], value: args[1]?.value === undefined ? undefined : "[REDACTED]" }],
      getEntityId: (args) => args[0], // Worker ID record ID
      getHostEntityId: (args, result, beforeState) => result?.workerId || beforeState?.workerId, // Worker ID is the host
      before: async (args, storage) => {
        const row = await storage.getWorkerId(args[0], true);
        return row && redactTaxIdRecord(row);
      },
      after: async (args, result, storage) => {
        return redactTaxIdRecord(result);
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
        const newValue = workerId?.typeId === ALTERNATE_TAX_ID ? "[REDACTED]" : updates?.value || workerId?.value || 'unknown';
        
        return `Updated ${typeName} to "${newValue}"`;
      }
    },
    deleteWorkerId: {
      enabled: true,
      getEntityId: (args) => args[0], // Worker ID record ID
      getHostEntityId: (args, result, beforeState) => beforeState?.workerId, // Worker ID is the host
      before: async (args, storage) => {
        const row = await storage.getWorkerId(args[0], true);
        return row && redactTaxIdRecord(row);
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
