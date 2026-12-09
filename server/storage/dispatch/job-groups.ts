import { defineStorage } from "../registry";
import { createNoopValidator } from '../utils/validation';
import { getClient } from '../transaction-context';
import {
  dispatchJobGroups,
  type DispatchJobGroup,
  type InsertDispatchJobGroup
} from "@shared/schema";
import { eq, desc, asc, sql, SQL, and, ilike, or, isNull, lte, gte } from "drizzle-orm";
import { defineLoggingConfig } from "../middleware/logging";

export const validate = createNoopValidator<InsertDispatchJobGroup, DispatchJobGroup>();

export interface DispatchJobGroupFilters {
  search?: string;
  active?: 'active' | 'inactive' | 'all';
  date?: string;
  sort?: 'name' | 'startYmd';
  sortDir?: 'asc' | 'desc';
}

export interface PaginatedDispatchJobGroups {
  data: DispatchJobGroup[];
  total: number;
  page: number;
  limit: number;
}

export interface DispatchJobGroupStorage {
  getAll(): Promise<DispatchJobGroup[]>;
  getPaginated(page: number, limit: number, filters?: DispatchJobGroupFilters): Promise<PaginatedDispatchJobGroups>;
  get(id: string): Promise<DispatchJobGroup | undefined>;
  getBySiriusId(siriusId: string): Promise<DispatchJobGroup | undefined>;
  getByName(name: string): Promise<DispatchJobGroup | undefined>;
  getActiveOnDate(ymd: string): Promise<{ id: string; name: string }[]>;
  create(group: InsertDispatchJobGroup): Promise<DispatchJobGroup>;
  update(id: string, group: Partial<InsertDispatchJobGroup>): Promise<DispatchJobGroup | undefined>;
  delete(id: string): Promise<boolean>;
}

export const dispatchJobGroupLoggingConfig = defineLoggingConfig<DispatchJobGroupStorage>({
  module: 'dispatchJobGroups',
  table: 'dispatch_job_group',
  state: { key: 'group' },
  // Legacy: before-state for update/delete is `null` when row missing, not
  // `{ group: undefined }`. Keep the explicit before hooks below to preserve
  // byte-identical logs.
  methods: {
    create: {
      state: { fallbackId: 'new dispatch job group' },
      getHostEntityId: (_args, result) => result?.id,
      metadata: (_args, result) => ({ groupId: result?.id, name: result?.name }),
      getDescription: async (args, result) => {
        const name = result?.name || args[0]?.name || 'Unnamed';
        return `Created Dispatch Job Group "${name}"`;
      },
    },
    update: {
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        const group = await storage.get(args[0]);
        return group ? { group } : null;
      },
      state: { previousKey: 'previousState' },
      metadata: (_args, result) => ({ groupId: result?.id, name: result?.name }),
      getDescription: async (_args, result, beforeState) => {
        const name = result?.name || beforeState?.group?.name || 'Unknown';
        return `Updated Dispatch Job Group "${name}"`;
      },
    },
    delete: {
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        const group = await storage.get(args[0]);
        return group ? { group } : null;
      },
      getDescription: async (_args, _result, beforeState) => {
        const name = beforeState?.group?.name || 'Unknown';
        return `Deleted Dispatch Job Group "${name}"`;
      },
    },
  },
});

export function createDispatchJobGroupStorage(): DispatchJobGroupStorage {
  return {
    async getAll(): Promise<DispatchJobGroup[]> {
      const client = getClient();
      return client.select().from(dispatchJobGroups).orderBy(desc(dispatchJobGroups.startYmd));
    },

    async getPaginated(page: number, limit: number, filters?: DispatchJobGroupFilters): Promise<PaginatedDispatchJobGroups> {
      const client = getClient();
      const conditions: SQL[] = [];

      if (filters?.search) {
        conditions.push(ilike(dispatchJobGroups.name, `%${filters.search}%`));
      }

      if (filters?.date) {
        conditions.push(sql`(${dispatchJobGroups.startYmd} IS NULL OR ${dispatchJobGroups.startYmd} <= ${filters.date})`);
        conditions.push(sql`(${dispatchJobGroups.endYmd} IS NULL OR ${dispatchJobGroups.endYmd} >= ${filters.date})`);
      }

      if (filters?.active === 'active') {
        const today = new Date().toISOString().slice(0, 10);
        conditions.push(sql`${dispatchJobGroups.startYmd} <= ${today}`);
        conditions.push(sql`${dispatchJobGroups.endYmd} >= ${today}`);
      } else if (filters?.active === 'inactive') {
        const today = new Date().toISOString().slice(0, 10);
        conditions.push(sql`(${dispatchJobGroups.startYmd} > ${today} OR ${dispatchJobGroups.endYmd} < ${today})`);
      }

      const sortCol = filters?.sort === 'startYmd' ? dispatchJobGroups.startYmd : dispatchJobGroups.name;
      const orderFn = filters?.sortDir === 'desc' ? desc : asc;

      const hasFilters = conditions.length > 0;
      const whereClause = hasFilters ? and(...conditions) : undefined;

      const countQuery = client
        .select({ count: sql<number>`count(*)::int` })
        .from(dispatchJobGroups);

      const [countResult] = hasFilters
        ? await countQuery.where(whereClause!)
        : await countQuery;

      const total = countResult?.count || 0;

      const baseQuery = client
        .select()
        .from(dispatchJobGroups);

      const data = hasFilters
        ? await baseQuery.where(whereClause!).orderBy(orderFn(sortCol)).limit(limit).offset(page * limit)
        : await baseQuery.orderBy(orderFn(sortCol)).limit(limit).offset(page * limit);

      return { data, total, page, limit };
    },

    async get(id: string): Promise<DispatchJobGroup | undefined> {
      const client = getClient();
      const [group] = await client.select().from(dispatchJobGroups).where(eq(dispatchJobGroups.id, id));
      return group || undefined;
    },

    async getBySiriusId(siriusId: string): Promise<DispatchJobGroup | undefined> {
      const client = getClient();
      const [group] = await client.select().from(dispatchJobGroups).where(eq(dispatchJobGroups.siriusId, siriusId));
      return group || undefined;
    },

    async getByName(name: string): Promise<DispatchJobGroup | undefined> {
      const client = getClient();
      const [group] = await client.select().from(dispatchJobGroups).where(ilike(dispatchJobGroups.name, name));
      return group || undefined;
    },

    async getActiveOnDate(ymd: string): Promise<{ id: string; name: string }[]> {
      const client = getClient();
      return await client
        .select({ id: dispatchJobGroups.id, name: dispatchJobGroups.name })
        .from(dispatchJobGroups)
        .where(
          and(
            or(isNull(dispatchJobGroups.startYmd), lte(dispatchJobGroups.startYmd, ymd)),
            or(isNull(dispatchJobGroups.endYmd), gte(dispatchJobGroups.endYmd, ymd))
          )
        )
        .orderBy(dispatchJobGroups.name);
    },

    async create(insertGroup: InsertDispatchJobGroup): Promise<DispatchJobGroup> {
      validate.validateOrThrow(insertGroup);
      const client = getClient();
      const [group] = await client.insert(dispatchJobGroups).values(insertGroup).returning();
      return group;
    },

    async update(id: string, groupUpdate: Partial<InsertDispatchJobGroup>): Promise<DispatchJobGroup | undefined> {
      const client = getClient();
      const [existing] = await client.select().from(dispatchJobGroups).where(eq(dispatchJobGroups.id, id));
      if (!existing) return undefined;

      const [group] = await client
        .update(dispatchJobGroups)
        .set(groupUpdate)
        .where(eq(dispatchJobGroups.id, id))
        .returning();
      return group || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(dispatchJobGroups).where(eq(dispatchJobGroups.id, id)).returning();
      return result.length > 0;
    }
  };
}

export const dispatchJobGroupStorage = defineStorage({
  name: "dispatchJobGroups",
  logging: dispatchJobGroupLoggingConfig,
  build: () => createDispatchJobGroupStorage(),
});
