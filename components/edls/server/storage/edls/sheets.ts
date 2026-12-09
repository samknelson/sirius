import { defineStorage } from "../../../../../server/storage/registry";
import { 
  createAsyncStorageValidator, 
  type ValidationError,
  type AsyncStorageValidator 
} from '../../../../../server/storage/utils/validation';
import { 
  edlsSheets,
  edlsCrews,
  edlsAssignments,
  employers,
  users,
  optionsDepartment,
  optionsEdlsShowStatus,
  dispatchJobGroups,
  facilities,
  type EdlsSheet, 
  type InsertEdlsSheet,
  type EdlsCrew,
  type InsertEdlsCrew,
  type InsertEdlsAssignment,
} from "@shared/schema";
import { eq, ne, desc, sql, and, or, gt, gte, lt, lte, ilike, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { defineLoggingConfig } from "../../../../../server/storage/middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  uncachedRead,
  type StorageReadCacheConfig,
} from "../../../../../server/storage/middleware/read-cache";
import { getClient, runInSavepoint, runInTransaction, onAfterCommit } from "../../../../../server/storage/transaction-context";
import { eventBus } from "../../../../../server/services/event-bus";
import { EDLS_SHEET_SAVED } from "../../events";
import { logger } from "../../../../../server/logger";
import { storage } from "../../../../../server/storage";
import { isComponentEnabledSync } from "../../../../../server/services/component/cache";
import { getRequestContext } from "../../../../../server/middleware/request-context";
import { entityMetadataStorage } from "../../../../../server/storage/system/entity-metadata";
import type { SnapshotNode } from "@shared/snapshots";
import { getEdlsSheetsPageOrder } from "./sheets-page-order";
import { importedFieldsDiffer } from "./import-comparison";

/**
 * The dispatch_job_group table is owned by the `dispatch.job_group`
 * component; it may not exist in the database when that component is
 * disabled. All reads must gate their join on this check.
 */
function jobGroupsEnabled(): boolean {
  return isComponentEnabledSync("dispatch.job_group");
}

export interface EdlsSheetWithCrews extends EdlsSheet {
  crews: EdlsCrew[];
}

export interface EdlsSheetWithRelations extends EdlsSheet {
  employer?: { id: string; name: string };
  department?: { id: string; name: string };
  supervisorUser?: { id: string; firstName: string | null; lastName: string | null; email: string };
  assigneeUser?: { id: string; firstName: string | null; lastName: string | null; email: string };
  jobGroup?: { id: string; name: string };
  facility?: { id: string; name: string };
  showStatus?: { id: string; name: string };
  assignedCount?: number;
}

export interface PaginatedEdlsSheets {
  data: EdlsSheetWithRelations[];
  total: number;
  totalWorkerCount: number;
  totalAssignedCount: number;
  page: number;
  limit: number;
}

export type CrewInput = Omit<InsertEdlsCrew, 'sheetId'> & { id?: string };
export interface EdlsImportedCrewInput {
  crew: CrewInput;
  assignments: Array<Omit<InsertEdlsAssignment, "crewId">>;
}

export interface EdlsImportAssignmentOmission {
  crewIndex: number;
  assignmentIndex: number;
  error: unknown;
}

/**
 * Input type for sheet validation that includes optional crews context.
 * - _crews: Pass crews directly (on create, or when updating crews)
 * - If _crews is not provided on update, validator loads existing crews from DB
 */
export interface EdlsSheetValidationInput extends Partial<InsertEdlsSheet> {
  _crews?: Array<{ workerCount: number }>;
}

/**
 * Validates EDLS sheets:
 * - Ensures workerCount equals the sum of crew workerCounts
 * - Smart loading: if _crews not provided but validation is needed, loads from DB
 * - Skips crew validation only when neither workerCount nor crews are changing
 */
export const validate: AsyncStorageValidator<EdlsSheetValidationInput, EdlsSheet, {}> = createAsyncStorageValidator<EdlsSheetValidationInput, EdlsSheet, {}>(
  async (data, existing) => {
    const errors: ValidationError[] = [];
    
    const isChangingWorkerCount = 'workerCount' in data;
    const isProvidingCrews = '_crews' in data;
    
    // Only validate crew counts if crews are provided OR workerCount is changing
    if (isProvidingCrews || isChangingWorkerCount) {
      // Determine crews to validate against
      let crews: Array<{ workerCount: number }>;
      if (isProvidingCrews) {
        crews = data._crews ?? [];
      } else if (existing?.id) {
        // Load existing crews from database
        crews = await storage.edlsCrews.getBySheetId(existing.id);
      } else {
        // No existing record and no crews provided - can't validate
        crews = [];
      }
      
      const workerCount = data.workerCount ?? existing?.workerCount ?? 0;
      const crewsTotal = crews.reduce((sum, crew) => sum + (crew.workerCount || 0), 0);
      
      if (workerCount !== crewsTotal) {
        errors.push({
          field: 'workerCount',
          code: 'WORKER_COUNT_MISMATCH',
          message: `Sheet worker count (${workerCount}) must equal sum of crew worker counts (${crewsTotal})`
        });
      }
    }
    
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    
    return { ok: true, value: {} };
  }
);

export interface EdlsSheetsFilterOptions {
  employerId?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  jobGroupId?: string;
  facilityId?: string;
  showStatusId?: string;
  departmentId?: string;
  supervisorId?: string;
  /**
   * Case-insensitive "contains" match on the sheet title (the job number).
   * A blank string is not a filter — the caller is expected to drop it.
   */
  title?: string;
  /**
   * Only sheets whose `changed` timestamp is at or after this instant — i.e.
   * sheets created or edited since that point in time.
   */
  changedSince?: Date;
}

export interface EdlsSheetsStorage {
  getAll(): Promise<EdlsSheet[]>;
  getPaginated(page: number, limit: number, filters?: EdlsSheetsFilterOptions): Promise<PaginatedEdlsSheets>;
  exportMatching(
    filters: EdlsSheetsFilterOptions | undefined,
    write: (rows: EdlsSheetWithRelations[]) => Promise<void>,
  ): Promise<void>;
  get(id: string): Promise<EdlsSheet | undefined>;
  getWithRelations(id: string): Promise<EdlsSheetWithRelations | undefined>;
  getByEmployer(employerId: string): Promise<EdlsSheet[]>;
  /**
   * Creates a sheet with its crews. Crews are required on create.
   * Validates that sheet.workerCount === sum of crew.workerCount.
   */
  create(sheet: InsertEdlsSheet, crews: CrewInput[]): Promise<EdlsSheetWithCrews>;
  /**
   * Updates a sheet and optionally its crews.
   * If crews are provided, replaces all crews and validates counts.
   * If crews are omitted, loads existing crews to validate counts.
   */
  update(id: string, sheet: Partial<InsertEdlsSheet>, crews?: CrewInput[]): Promise<EdlsSheetWithCrews | undefined>;
  /**
   * Reconcile one imported sheet and its complete roster as one save boundary.
   * Matched crew IDs come from the importer; unchanged fillings are untouched.
   * The root snapshot/event is emitted only for changes, after children are final.
   */
  replaceFromImport(
    id: string | undefined,
    sheet: InsertEdlsSheet,
    crews: EdlsImportedCrewInput[],
  ): Promise<{
    kind: "created" | "updated" | "unchanged";
    sheet: EdlsSheetWithCrews;
    omittedAssignments: EdlsImportAssignmentOmission[];
  }>;
  delete(id: string): Promise<boolean>;
  /**
   * Snapshot export: a self-contained, versioned bundle of the sheet with
   * its relations rendered as ref stubs and its crews (each with their
   * assignments) nested as child bundles. Returns undefined if the sheet
   * does not exist. See `shared/snapshots.ts` for the bundle contract.
   */
  export(id: string): Promise<SnapshotNode | undefined>;

}

export const edlsSheetsReadCacheConfig: StorageReadCacheConfig<EdlsSheetsStorage> = {
  module: "edlsSheets",
  methods: {
    get: cachedRead(),
    getAll: cachedRead(),
    getByEmployer: cachedRead(),

    // Multi-table joined/paginated/streaming views also read employers, users,
    // options, crews, assignments, or component state.
    getPaginated: uncachedRead(),
    exportMatching: uncachedRead(),
    getWithRelations: uncachedRead(),
    export: uncachedRead(),

    create: invalidatingWrite([
      { read: "getAll" },
      { read: "getByEmployer", key: args => args[0]?.employerId },
    ]),
    update: invalidatingWrite([
      { read: "get", key: args => args[0] },
      { read: "getAll" },
      { read: "getByEmployer" },
    ]),
    replaceFromImport: invalidatingWrite([
      { read: "get", key: args => args[0] },
      { read: "getAll" },
      { read: "getByEmployer" },
    ]),
    delete: invalidatingWrite([
      { read: "get", key: args => args[0] },
      { read: "getAll" },
      { read: "getByEmployer" },
    ]),
  },
};

/**
 * Record the save in the sheet's history and emit `EDLS_SHEET_SAVED` after the
 * surrounding transaction commits. `previousStatus` is null on create (the
 * sheet "arrives" at its initial status) and the pre-update status on update;
 * consumers gate on the transition themselves. The event is emitted after
 * commit so a listener can never observe (or notify about) a write that later
 * rolled back.
 *
 * MUST be called from inside the save's transaction. The history entry is
 * written there, with the save, rather than by a listener afterwards: see
 * `captureEntitySnapshot`. Consumers that read that history back — the EDLS
 * worker SMS notifier compares each save's roster against the previous one's —
 * depend on every earlier save's entry already being committed by the time
 * they run, which only holds if the entry commits with the save.
 */
async function emitSheetSaved(sheet: EdlsSheet, previousStatus: string | null): Promise<void> {
  // Sheet history is part of the save transaction so the snapshot can read
  // the exact revision that its export represents. The logging wrapper opts
  // out for this root method; crew/assignment wrappers contribute their
  // transactional subrecord touches before this final root mutation.
  await entityMetadataStorage.recordMutation({
    tableName: "edls_sheets",
    entityId: sheet.id,
    at: new Date(),
    actorId: getRequestContext()?.userId ?? null,
    created: previousStatus === null,
  });

  const payload = {
    sheetId: sheet.id,
    previousStatus,
    newStatus: sheet.status,
    sheet,
  };

  const { captureEntitySnapshot } = await import("../../../../../server/services/snapshots/capture");
  await captureEntitySnapshot(EDLS_SHEET_SAVED, payload);

  onAfterCommit(() => {
    eventBus
      .emit(EDLS_SHEET_SAVED, payload)
      .catch((err) => {
        logger.error(
          `Failed to emit EDLS_SHEET_SAVED for sheet ${sheet.id}: ${err instanceof Error ? err.message : String(err)}`,
          { service: "edls-sheets-storage" },
        );
      });
  });
}

const SHEETS_EXPORT_BATCH_SIZE = 500;

function buildSheetsFilterCondition(filters?: EdlsSheetsFilterOptions): SQL | undefined {
  const conditions: SQL[] = [];
  if (filters?.employerId) {
    conditions.push(eq(edlsSheets.employerId, filters.employerId));
  }
  if (filters?.dateFrom) {
    conditions.push(gte(edlsSheets.ymd, filters.dateFrom));
  }
  if (filters?.dateTo) {
    conditions.push(lte(edlsSheets.ymd, filters.dateTo));
  }
  if (filters?.status) {
    conditions.push(eq(edlsSheets.status, filters.status));
  } else {
    conditions.push(ne(edlsSheets.status, 'trash'));
  }
  if (filters?.jobGroupId) {
    conditions.push(eq(edlsSheets.jobGroupId, filters.jobGroupId));
  }
  if (filters?.facilityId) {
    conditions.push(eq(edlsSheets.facilityId, filters.facilityId));
  }
  if (filters?.showStatusId) {
    conditions.push(eq(edlsSheets.showStatusId, filters.showStatusId));
  }
  if (filters?.departmentId) {
    conditions.push(eq(edlsSheets.departmentId, filters.departmentId));
  }
  if (filters?.supervisorId) {
    conditions.push(eq(edlsSheets.supervisor, filters.supervisorId));
  }
  if (filters?.title) {
    // `ilike` needs the wildcards escaped, or a title containing % or _
    // would match far more than the caller typed.
    const pattern = `%${filters.title.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    conditions.push(ilike(edlsSheets.title, pattern));
  }
  if (filters?.changedSince) {
    conditions.push(gte(edlsSheets.changed, filters.changedSince));
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

function buildSheetsRelationQuery(client: ReturnType<typeof getClient>, withJobGroups: boolean) {
  const supervisorUsers = alias(users, 'supervisor_user');
  const assigneeUsers = alias(users, 'assignee_user');
  const assignedCountSubquery = sql<number>`(
    SELECT COUNT(*)::int
    FROM ${edlsAssignments}
    INNER JOIN ${edlsCrews} ON ${edlsAssignments.crewId} = ${edlsCrews.id}
    WHERE ${edlsCrews.sheetId} = ${edlsSheets.id}
  )`.as('assigned_count');

  const baseQuery = client
    .select({
      sheet: edlsSheets,
      employer: {
        id: employers.id,
        name: employers.name,
      },
      department: {
        id: optionsDepartment.id,
        name: optionsDepartment.name,
      },
      supervisorUser: {
        id: supervisorUsers.id,
        firstName: supervisorUsers.firstName,
        lastName: supervisorUsers.lastName,
        email: supervisorUsers.email,
      },
      assigneeUser: {
        id: assigneeUsers.id,
        firstName: assigneeUsers.firstName,
        lastName: assigneeUsers.lastName,
        email: assigneeUsers.email,
      },
      assignedCount: assignedCountSubquery,
      jobGroup: withJobGroups
        ? {
            id: dispatchJobGroups.id,
            name: dispatchJobGroups.name,
          }
        : {
            id: sql<string | null>`NULL::varchar`,
            name: sql<string | null>`NULL::text`,
          },
      facility: {
        id: facilities.id,
        name: facilities.name,
      },
      showStatus: {
        id: optionsEdlsShowStatus.id,
        name: optionsEdlsShowStatus.name,
      },
    })
    .from(edlsSheets)
    .leftJoin(employers, eq(edlsSheets.employerId, employers.id))
    .leftJoin(optionsDepartment, eq(edlsSheets.departmentId, optionsDepartment.id))
    .leftJoin(supervisorUsers, eq(edlsSheets.supervisor, supervisorUsers.id))
    .leftJoin(assigneeUsers, eq(edlsSheets.assignee, assigneeUsers.id))
    .leftJoin(facilities, eq(edlsSheets.facilityId, facilities.id))
    .leftJoin(optionsEdlsShowStatus, eq(edlsSheets.showStatusId, optionsEdlsShowStatus.id))
    .$dynamic();

  return withJobGroups
    ? baseQuery.leftJoin(dispatchJobGroups, eq(edlsSheets.jobGroupId, dispatchJobGroups.id))
    : baseQuery;
}

function mapSheetRelationRow(row: {
  sheet: EdlsSheet;
  employer: { id: string; name: string } | null;
  department: { id: string; name: string } | null;
  supervisorUser: { id: string; firstName: string | null; lastName: string | null; email: string } | null;
  assigneeUser: { id: string; firstName: string | null; lastName: string | null; email: string } | null;
  jobGroup: { id: string | null; name: string | null } | null;
  facility: { id: string; name: string } | null;
  showStatus: { id: string; name: string } | null;
  assignedCount: number | null;
}): EdlsSheetWithRelations {
  return {
    ...row.sheet,
    employer: row.employer?.id ? row.employer : undefined,
    department: row.department?.id ? row.department : undefined,
    supervisorUser: row.supervisorUser?.id ? row.supervisorUser : undefined,
    assigneeUser: row.assigneeUser?.id ? row.assigneeUser : undefined,
    jobGroup: row.jobGroup?.id && row.jobGroup.name != null
      ? { id: row.jobGroup.id, name: row.jobGroup.name }
      : undefined,
    facility: row.facility?.id ? row.facility : undefined,
    showStatus: row.showStatus?.id ? row.showStatus : undefined,
    assignedCount: row.assignedCount ?? 0,
  };
}

export function createEdlsSheetsStorage(): EdlsSheetsStorage {
  return {
    async getAll(): Promise<EdlsSheet[]> {
      const client = getClient();
      return client.select().from(edlsSheets).orderBy(desc(edlsSheets.ymd));
    },

    async getPaginated(page: number, limit: number, filters?: EdlsSheetsFilterOptions): Promise<PaginatedEdlsSheets> {
      const client = getClient();
      const withJobGroups = jobGroupsEnabled();
      const whereCondition = buildSheetsFilterCondition(filters);

      const totalsQuery = client
        .select({
          count: sql<number>`count(*)::int`,
          totalWorkerCount: sql<number>`COALESCE(SUM(${edlsSheets.workerCount}), 0)::int`,
        })
        .from(edlsSheets);

      const [totalsResult] = whereCondition
        ? await totalsQuery.where(whereCondition)
        : await totalsQuery;

      const total = totalsResult?.count ?? 0;
      const totalWorkerCount = totalsResult?.totalWorkerCount ?? 0;

      if (total === 0) {
        return { data: [], total: 0, totalWorkerCount: 0, totalAssignedCount: 0, page, limit };
      }

      const assignedTotalsQuery = client
        .select({
          totalAssignedCount: sql<number>`count(*)::int`,
        })
        .from(edlsAssignments)
        .innerJoin(edlsCrews, eq(edlsAssignments.crewId, edlsCrews.id))
        .innerJoin(edlsSheets, eq(edlsCrews.sheetId, edlsSheets.id));

      const [assignedTotalsResult] = whereCondition
        ? await assignedTotalsQuery.where(whereCondition)
        : await assignedTotalsQuery;

      const totalAssignedCount = assignedTotalsResult?.totalAssignedCount ?? 0;

      const joinedQuery = buildSheetsRelationQuery(client, withJobGroups);
      const pageOrder = getEdlsSheetsPageOrder();

      const rows = whereCondition
        ? await joinedQuery.where(whereCondition).orderBy(...pageOrder).limit(limit).offset(page * limit)
        : await joinedQuery.orderBy(...pageOrder).limit(limit).offset(page * limit);

      const data: EdlsSheetWithRelations[] = rows.map(mapSheetRelationRow);

      return { data, total, totalWorkerCount, totalAssignedCount, page, limit };
    },

    async exportMatching(
      filters: EdlsSheetsFilterOptions | undefined,
      write: (rows: EdlsSheetWithRelations[]) => Promise<void>,
    ): Promise<void> {
      const withJobGroups = jobGroupsEnabled();
      const whereCondition = buildSheetsFilterCondition(filters);
      const pageOrder = getEdlsSheetsPageOrder();

      await runInTransaction(async () => {
        const client = getClient();
        // REPEATABLE READ keeps one consistent snapshot across keyset batches
        // so edits during a slow download cannot duplicate or skip sheets.
        await client.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);

        let cursor: { ymd: string; title: string; id: string } | undefined;
        for (;;) {
          const cursorCondition = cursor
            ? or(
                lt(edlsSheets.ymd, cursor.ymd),
                and(eq(edlsSheets.ymd, cursor.ymd), gt(edlsSheets.title, cursor.title)),
                and(
                  eq(edlsSheets.ymd, cursor.ymd),
                  eq(edlsSheets.title, cursor.title),
                  lt(edlsSheets.id, cursor.id),
                ),
              )
            : undefined;
          const batchWhere = whereCondition && cursorCondition
            ? and(whereCondition, cursorCondition)
            : (whereCondition ?? cursorCondition);

          const joinedQuery = buildSheetsRelationQuery(client, withJobGroups);
          const rows = batchWhere
            ? await joinedQuery.where(batchWhere).orderBy(...pageOrder).limit(SHEETS_EXPORT_BATCH_SIZE)
            : await joinedQuery.orderBy(...pageOrder).limit(SHEETS_EXPORT_BATCH_SIZE);

          if (rows.length === 0) break;

          const mapped = rows.map(mapSheetRelationRow);
          await write(mapped);

          if (rows.length < SHEETS_EXPORT_BATCH_SIZE) break;
          const last = mapped[mapped.length - 1];
          cursor = { ymd: last.ymd, title: last.title, id: last.id };
        }
      });
    },

    async get(id: string): Promise<EdlsSheet | undefined> {
      const client = getClient();
      const [sheet] = await client.select().from(edlsSheets).where(eq(edlsSheets.id, id));
      return sheet || undefined;
    },


    async export(id: string): Promise<SnapshotNode | undefined> {
      const sheet = await this.getWithRelations(id);
      if (!sheet) return undefined;

      // Member status is industry-scoped; resolve the sheet employer's
      // industry the same way the live assignments endpoint does.
      let industryId: string | null = null;
      if (sheet.employerId) {
        const employer = await storage.employers.getEmployer(sheet.employerId);
        industryId = employer?.industryId ?? null;
      }

      const crews = await storage.edlsCrews.exportBySheetId(id, industryId);
      return {
        version: 1,
        data: {
          ...sheet,
          crews,
        },
      };
    },

    async getWithRelations(id: string): Promise<EdlsSheetWithRelations | undefined> {
      const client = getClient();
      const withJobGroups = jobGroupsEnabled();
      const supervisorUsers = alias(users, 'supervisor_user');
      const assigneeUsers = alias(users, 'assignee_user');
      
      const relationsQuery = client
        .select({
          sheet: edlsSheets,
          employer: {
            id: employers.id,
            name: employers.name,
          },
          department: {
            id: optionsDepartment.id,
            name: optionsDepartment.name,
          },
          supervisorUser: {
            id: supervisorUsers.id,
            firstName: supervisorUsers.firstName,
            lastName: supervisorUsers.lastName,
            email: supervisorUsers.email,
          },
          assigneeUser: {
            id: assigneeUsers.id,
            firstName: assigneeUsers.firstName,
            lastName: assigneeUsers.lastName,
            email: assigneeUsers.email,
          },
          jobGroup: withJobGroups
            ? {
                id: dispatchJobGroups.id,
                name: dispatchJobGroups.name,
              }
            : {
                id: sql<string | null>`NULL::varchar`,
                name: sql<string | null>`NULL::text`,
              },
          facility: {
            id: facilities.id,
            name: facilities.name,
          },
          showStatus: {
            id: optionsEdlsShowStatus.id,
            name: optionsEdlsShowStatus.name,
          },
        })
        .from(edlsSheets)
        .leftJoin(employers, eq(edlsSheets.employerId, employers.id))
        .leftJoin(optionsDepartment, eq(edlsSheets.departmentId, optionsDepartment.id))
        .leftJoin(supervisorUsers, eq(edlsSheets.supervisor, supervisorUsers.id))
        .leftJoin(assigneeUsers, eq(edlsSheets.assignee, assigneeUsers.id))
        .leftJoin(facilities, eq(edlsSheets.facilityId, facilities.id))
        .leftJoin(optionsEdlsShowStatus, eq(edlsSheets.showStatusId, optionsEdlsShowStatus.id))
        .$dynamic();
      
      const [row] = withJobGroups
        ? await relationsQuery
            .leftJoin(dispatchJobGroups, eq(edlsSheets.jobGroupId, dispatchJobGroups.id))
            .where(eq(edlsSheets.id, id))
        : await relationsQuery.where(eq(edlsSheets.id, id));
      
      if (!row) return undefined;
      
      return {
        ...row.sheet,
        employer: row.employer || undefined,
        department: row.department || undefined,
        supervisorUser: row.supervisorUser?.id ? row.supervisorUser : undefined,
        assigneeUser: row.assigneeUser?.id ? row.assigneeUser : undefined,
        jobGroup: row.jobGroup?.id && row.jobGroup.name != null
          ? { id: row.jobGroup.id, name: row.jobGroup.name }
          : undefined,
        facility: row.facility?.id ? row.facility : undefined,
        showStatus: row.showStatus?.id ? row.showStatus : undefined,
      };
    },

    async getByEmployer(employerId: string): Promise<EdlsSheet[]> {
      const client = getClient();
      return client.select().from(edlsSheets)
        .where(eq(edlsSheets.employerId, employerId))
        .orderBy(desc(edlsSheets.ymd));
    },


    async create(insertSheet: InsertEdlsSheet, crews: CrewInput[]): Promise<EdlsSheetWithCrews> {
      await validate.validateOrThrow({ ...insertSheet, _crews: crews });
      
      return runInTransaction(async () => {
        const client = getClient();
        // `changed` is storage-owned: refreshed on every save so no caller can
        // forget it, and stamped by the DATABASE rather than by `new Date()`.
        // See the note on `update` below: consumers order it against
        // timestamps the database wrote, and two clocks would order wrongly.
        //
        // Who created the sheet is NOT recorded here. That is provenance, and
        // this table is logged, so the framework stamps it in
        // `entity_metadata` from the acting user.
        const [sheet] = await client
          .insert(edlsSheets)
          .values({ ...insertSheet, changed: sql`now()` })
          .returning();
        
        const crewsWithSheetId = crews.map((c, index) => {
          const { id: _, ...crewData } = c;
          return { ...crewData, sheetId: sheet.id, sequence: index };
        });
        const createdCrews = await storage.edlsCrews.createMany(crewsWithSheetId);
        
        await emitSheetSaved(sheet, null);
        
        return { ...sheet, crews: createdCrews };
      });
    },

    async update(id: string, sheetUpdate: Partial<InsertEdlsSheet>, crews?: CrewInput[]): Promise<EdlsSheetWithCrews | undefined> {
      return runInTransaction(async () => {
        const client = getClient();
        
        const [existingSheet] = await client.select().from(edlsSheets).where(eq(edlsSheets.id, id));
        if (!existingSheet) return undefined;
        
        // Strip ymd from update - date cannot be changed after sheet creation
        const { ymd: _ymd, ...safeSheetUpdate } = sheetUpdate;
        
        // Always validate - validator is smart enough to:
        // - Use provided crews if available
        // - Load existing crews from DB if workerCount is changing
        // - Skip crew validation if neither crews nor workerCount are changing
        const validationInput = crews !== undefined 
          ? { ...safeSheetUpdate, _crews: crews }
          : safeSheetUpdate;
        await validate.validateOrThrow(validationInput, existingSheet);
        
        // Update the sheet. `changed` is refreshed on every save — including a
        // crews-only save, where no sheet column changes — so no caller can
        // forget it.
        //
        // The stamp comes from the DATABASE (`now()`), deliberately not from
        // `new Date()` on the app host. It is not just a display value: it is
        // this save's IDENTITY, captured into the sheet's snapshot bundle and
        // read back later to tell one save's history from another's (the EDLS
        // worker SMS notifier compares rosters between saves that way). Every
        // app host stamping from its own clock would order the same sheet's
        // saves differently depending on which host handled them; one database
        // clock has no skew to reason about.
        const [updatedSheet] = await client
          .update(edlsSheets)
          .set({ ...safeSheetUpdate, changed: sql`now()` })
          .where(eq(edlsSheets.id, id))
          .returning();
        
        // A trashed sheet releases its workers but keeps their assignment rows.
        if (safeSheetUpdate.status === 'trash' && existingSheet.status !== 'trash') {
          const sheetCrews = await storage.edlsCrews.getBySheetId(id);
          for (const crew of sheetCrews) {
            await storage.edlsAssignments.deleteByCrewId(crew.id);
          }
        }
        
        // If crews were provided, sync them
        if (crews !== undefined) {
          const existingCrews = await storage.edlsCrews.getBySheetId(id);
          const existingCrewMap = new Map(existingCrews.map(c => [c.id, c]));
          
          const incomingCrewIds = new Set(crews.filter(c => c.id).map(c => c.id!));
          
          // Delete crews that are no longer in the list
          const crewIdsToDelete = existingCrews.filter(c => !incomingCrewIds.has(c.id)).map(c => c.id);
          for (const crewId of crewIdsToDelete) {
            await storage.edlsCrews.delete(crewId);
          }
          
          // Update existing crews
          for (let i = 0; i < crews.length; i++) {
            const crew = crews[i];
            if (crew.id && existingCrewMap.has(crew.id)) {
              const { id: crewId, ...crewData } = crew;
              await storage.edlsCrews.update(crewId!, { ...crewData, sheetId: id, sequence: i });
            }
          }
          
          // Create new crews
          const crewsToCreate = crews
            .map((c, index) => ({ crew: c, sequence: index }))
            .filter(({ crew }) => !crew.id);
          
          const newCrewsWithSheetId = crewsToCreate.map(({ crew, sequence }) => {
            const { id: _, ...crewData } = crew;
            return { ...crewData, sheetId: id, sequence };
          });
          await storage.edlsCrews.createMany(newCrewsWithSheetId);
        }
        
        // Load final crews state
        const allCrews = await storage.edlsCrews.getBySheetId(id);
        
        await emitSheetSaved(updatedSheet, existingSheet.status);
        
        return { ...updatedSheet, crews: allCrews };
      });
    },

    async replaceFromImport(
      id: string | undefined,
      insertSheet: InsertEdlsSheet,
      importedCrews: EdlsImportedCrewInput[],
    ): Promise<{
      kind: "created" | "updated" | "unchanged";
      sheet: EdlsSheetWithCrews;
      omittedAssignments: EdlsImportAssignmentOmission[];
    }> {
      const crewInputs = importedCrews.map(({ crew }) => crew);
      await validate.validateOrThrow({ ...insertSheet, _crews: crewInputs });

      return runInTransaction(async () => {
        const client = getClient();
        const [existing] = id
          ? await client.select().from(edlsSheets).where(eq(edlsSheets.id, id)).for("update")
          : [];
        if (id && !existing) throw new Error("Target sheet disappeared during import.");

        let saved: EdlsSheet;
        let kind: "created" | "updated" | "unchanged";
        let changed = !existing || importedFieldsDiffer(existing, insertSheet);
        const oldCrews = existing ? await client.select().from(edlsCrews)
          .where(eq(edlsCrews.sheetId, existing.id)).for("update") : [];
        const oldAssignments = existing
          ? await client.select({ assignment: edlsAssignments }).from(edlsAssignments)
            .innerJoin(edlsCrews, eq(edlsAssignments.crewId, edlsCrews.id))
            .where(eq(edlsCrews.sheetId, existing.id))
            .for("update", { of: edlsAssignments })
          : [];
        const retainedCrewIds = new Set<string>();
        for (const { crew } of importedCrews) {
          if (!crew.id) continue;
          if (retainedCrewIds.has(crew.id) || !oldCrews.some((old) => old.id === crew.id)) {
            throw new Error("Ambiguous or foreign imported crew identity.");
          }
          retainedCrewIds.add(crew.id);
        }
        // Release only absent/moved fillings before reducing capacities or
        // adding replacements. Unchanged fillings retain generation/answer/receipt.
        for (const { assignment } of oldAssignments) {
          const retained = importedCrews.some(({ crew, assignments }) =>
            crew.id === assignment.crewId && assignments.some((desired) =>
              desired.workerId === assignment.workerId && desired.ymd === assignment.ymd,
            ),
          );
          if (!retained || insertSheet.status === "trash") {
            if (!assignment.crewId || !assignment.generationId
              || !await storage.edlsAssignments.delete(assignment.id, assignment.crewId, assignment.generationId)) {
              throw new Error("Imported assignment changed during reconciliation.");
            }
            changed = true;
          }
        }
        for (const oldCrew of oldCrews) {
          if (!retainedCrewIds.has(oldCrew.id)) {
            await storage.edlsCrews.delete(oldCrew.id);
            changed = true;
          }
        }
        if (existing) {
          saved = existing;
          if (importedFieldsDiffer(existing, insertSheet)) {
            [saved] = await client.update(edlsSheets)
              .set({ ...insertSheet, changed: sql`now()` })
              .where(eq(edlsSheets.id, existing.id)).returning();
          }
          kind = "updated";
        } else {
          [saved] = await client.insert(edlsSheets)
            .values({ ...insertSheet, changed: sql`now()` })
            .returning();
          kind = "created";
        }

        const createdCrews: EdlsCrew[] = [];
        for (const [index, crew] of crewInputs.entries()) {
          const { id: crewId, ...crewData } = crew;
          const desired = { ...crewData, sheetId: saved.id, sequence: index };
          const old = oldCrews.find((item) => item.id === crewId);
          if (!old) {
            createdCrews.push(await storage.edlsCrews.create(desired));
            changed = true;
          } else if (importedFieldsDiffer(old, desired)) {
            const updated = await storage.edlsCrews.update(old.id, desired);
            if (!updated) throw new Error("Imported crew disappeared during reconciliation.");
            createdCrews.push(updated);
            changed = true;
          } else createdCrews.push(old);
        }
        const omittedAssignments: EdlsImportAssignmentOmission[] = [];
        const seenWorkers = new Set<string>();
        if (saved.status !== "trash") {
          for (let index = 0; index < createdCrews.length; index++) {
            const assignments = importedCrews[index]?.assignments ?? [];
            for (let assignmentIndex = 0; assignmentIndex < assignments.length; assignmentIndex++) {
              try {
                const desired = { ...assignments[assignmentIndex], crewId: createdCrews[index].id };
                const key = `${desired.ymd}:${desired.workerId}`;
                if (seenWorkers.has(key)) throw new Error("The same worker is assigned more than once on this date.");
                seenWorkers.add(key);
                const old = oldAssignments.find(({ assignment }) =>
                  assignment.crewId === desired.crewId && assignment.ymd === desired.ymd
                  && assignment.workerId === desired.workerId,
                )?.assignment;
                if (!old) {
                  await runInSavepoint(() => storage.edlsAssignments.create(desired, saved.id));
                  changed = true;
                } else if (importedFieldsDiffer(old, desired)) {
                  await runInSavepoint(async () => {
                    if (!old.generationId || !await storage.edlsAssignments.updateData(
                      old.id, (desired.data ?? {}) as Record<string, unknown>, desired.crewId, old.generationId,
                    )) throw new Error("Imported assignment changed during reconciliation.");
                  });
                  changed = true;
                }
              } catch (error) {
                omittedAssignments.push({
                  crewIndex: index,
                  assignmentIndex,
                  error,
                });
              }
            }
          }
        }

        if (changed) {
          if (existing && saved === existing) {
            [saved] = await client.update(edlsSheets).set({ changed: sql`now()` })
              .where(eq(edlsSheets.id, existing.id)).returning();
          }
          await emitSheetSaved(saved, existing?.status ?? null);
        } else kind = "unchanged";
        return {
          kind,
          sheet: { ...saved, crews: createdCrews },
          omittedAssignments,
        };
      });
    },

    async delete(id: string): Promise<boolean> {
      return runInTransaction(async () => {
        const client = getClient();
        // Lock the parent first (the same order as assignment creation), then
        // each crew. A concurrent assignment cannot slip in after the clear
        // and be cascaded away with the crew.
        const locked = await client.execute(sql`SELECT id FROM edls_sheets WHERE id = ${id} FOR UPDATE`);
        if (!locked.rows.length) return false;
        const crews = await storage.edlsCrews.getBySheetId(id);
        for (const crew of crews) {
          await client.execute(sql`SELECT id FROM edls_crews WHERE id = ${crew.id} FOR UPDATE`);
          await storage.edlsAssignments.deleteByCrewId(crew.id);
        }
        const result = await client.delete(edlsSheets).where(eq(edlsSheets.id, id)).returning();
        return result.length > 0;
      });
    }
  };
}

export const edlsSheetsLoggingConfig = defineLoggingConfig<EdlsSheetsStorage>({
  module: 'edls-sheets',
  table: 'edls_sheets',
  // Note: no module-level stateKey — `before` for update/delete stores the raw
  // sheet row (legacy shape). The explicit `after` hooks on create/update
  // wrap the result as `{ sheet, crews, metadata }` to preserve byte-identical
  // log payloads.
  methods: {
    create: {
      // emitSheetSaved records the root row before snapshot capture.
      metadataMode: 'none',
      state: { fallbackId: 'new sheet' },
      getHostEntityId: (_args, result) => result?.id,
      getDescription: async (args, result) => {
        const title = result?.title || args[0]?.title || 'Untitled';
        const ymd = result?.ymd || args[0]?.ymd || 'Unknown';
        return `Created sheet [${title}] [${ymd}]`;
      },
      after: async (_args, result) => ({
        sheet: result,
        crews: result?.crews,
        metadata: {
          sheetId: result?.id,
          title: result?.title,
          ymd: result?.ymd,
          crewCount: result?.crews?.length,
        },
      }),
    },
    update: {
      // emitSheetSaved records the root row after all child mutations.
      metadataMode: 'none',
      getHostEntityId: (args) => args[0],
      getDescription: async (_args, result, beforeState) => {
        const title = result?.title || beforeState?.title || 'Untitled';
        const ymd = result?.ymd || beforeState?.ymd || 'Unknown';
        return `Updated sheet [${title}] [${ymd}]`;
      },
      after: async (_args, result) => ({
        sheet: result,
        crews: result?.crews,
        metadata: {
          sheetId: result?.id,
          title: result?.title,
          crewCount: result?.crews?.length,
        },
      }),
    },
    replaceFromImport: {
      metadataMode: 'none',
      shouldLog: (_args, result) => result?.kind !== "unchanged",
      getEntityId: (_args, result) => result?.sheet.id,
      getHostEntityId: (_args, result) => result?.sheet.id,
      getDescription: async (_args, result) => {
        const action = result?.kind === "created" ? "Created" : "Updated";
        const title = result?.sheet.title || "Untitled";
        const ymd = result?.sheet.ymd || "Unknown";
        return `${action} imported sheet [${title}] [${ymd}]`;
      },
      after: async (_args, result) => ({
        sheet: result?.sheet,
        crews: result?.sheet.crews,
        metadata: {
          sheetId: result?.sheet.id,
          title: result?.sheet.title,
          ymd: result?.sheet.ymd,
          crewCount: result?.sheet.crews.length,
        },
      }),
    },
    delete: {
      getHostEntityId: (args) => args[0],
      getDescription: async (_args, _result, beforeState) => {
        const title = beforeState?.title || 'Untitled';
        const ymd = beforeState?.ymd || 'Unknown';
        return `Deleted sheet [${title}] [${ymd}]`;
      },
    },
  },
});

export const edlsSheetsStorage = defineStorage({
  name: "edlsSheets",
  readCache: edlsSheetsReadCacheConfig,
  logging: edlsSheetsLoggingConfig,
  build: () => createEdlsSheetsStorage(),
});
