import { createNoopValidator } from './utils/validation';
import { getClient } from './transaction-context';
import { wizards, wizardReportData, wizardEmployerMonthly, type Wizard, type InsertWizard, type WizardReportData, type InsertWizardReportData } from "@shared/schema";
import { eq, and, desc, or, ne, sql, getTableColumns } from "drizzle-orm";
import { type StorageLoggingConfig } from "./middleware/logging";
import { db } from './db';
import { runInTransaction } from './transaction-context';
import { carriesS1Provenance, S1_PROVENANCE_WRITE_REFUSAL } from "@shared/s1-imported-upload";

/**
 * S1 provenance (`s1Import`, or the first loader's marker) is loader-owned.
 * The loader writes it with its own SQL; every write through this storage
 * refuses it in a patch, and whole-data replacements keep the stored block.
 */
function refuseProvenanceWrite(data: unknown) {
  if (carriesS1Provenance(data)) throw new Error(S1_PROVENANCE_WRITE_REFUSAL);
}
/**
 * Replacement data with the stored provenance re-applied (never the caller's).
 * A non-object replacement (null, scalar, array) cannot carry the block, so a
 * record that has provenance keeps only the provenance instead.
 */
function dataKeepingProvenance(data: unknown) {
  const stored = sql`coalesce(${wizards.data}, 'null'::jsonb)`;
  const kept = (key: string) => sql`CASE WHEN jsonb_typeof(${stored}) = 'object' AND ${stored} ? ${key}
    THEN jsonb_build_object(${key}::text, ${stored}->${key}) ELSE '{}'::jsonb END`;
  const provenance = sql`(${kept("s1Import")} || ${kept("historicalEmployerUpload")})`;
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    const replacement = data === null ? sql`NULL` : sql`${JSON.stringify(data)}::jsonb`;
    return sql`CASE WHEN ${provenance} = '{}'::jsonb THEN ${replacement} ELSE ${provenance} END`;
  }
  return sql`((${JSON.stringify(data)}::jsonb - 's1Import' - 'historicalEmployerUpload') || ${provenance})`;
}
/** Migrated uploads stay while S1 is the source; the next sync would recreate them. */
function migratedDeletionAllowed() {
  return sql`NOT (jsonb_typeof(coalesce(${wizards.data}, 'null'::jsonb)) = 'object'
    AND (${wizards.data} ? 's1Import' OR ${wizards.data} ? 'historicalEmployerUpload'))`;
}

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator<InsertWizard, Wizard>();

/**
 * The wizard plugin registry, reached lazily. Importing it at the top of this
 * file points storage back up at the plugin layer and closes a module-init
 * cycle (`plugins/_core/registry` → gating → component cache → storage →
 * here → `plugins/wizards` → `_core` barrel, whose registry is still
 * initializing). Node's ESM loader survives it; Vite's SSR transform, used by
 * the test runner, resolves the half-built barrel to `undefined`. The only
 * uses are inside async log-description callbacks, so deferring costs nothing.
 */
async function wizardRegistry() {
  const { wizardPluginRegistry } = await import("../plugins/wizards");
  return wizardPluginRegistry;
}

/** Evaluated by the mutating statement, including after a concurrent admission
 * commits while deletion was waiting on the row. Never trust a pre-delete read. */
function ediMutationAllowed() {
  return sql`NOT (${wizards.type} = 'trust_provider_edi' AND (
    coalesce(${wizards.data} #>> '{progress,run,status}', '') NOT IN ('', 'completed', 'failed')
    OR coalesce(${wizards.data} #>> '{progress,coverage,status}', '') NOT IN ('', 'completed', 'failed')
    OR (coalesce(${wizards.data} #>> '{progress,run,status}', '') = ''
      AND coalesce(${wizards.data} #>> '{progress,run,runId}', '') <> '')
    OR (coalesce(${wizards.data} #>> '{progress,coverage,status}', '') = ''
      AND coalesce(${wizards.data} #>> '{progress,coverage,runId}', '') <> '')))`;
}
function processDeletionAllowed() {
  return sql`${migratedDeletionAllowed()} AND ${ediMutationAllowed()} AND NOT (${wizards.type} IN ('bao_monthly_hours', 'bao_monthly_hours_correction', 'bao_exemptions') AND (
    coalesce(${wizards.data} #>> '{progress,process,status}', '') <> ''
    OR coalesce(${wizards.data} #>> '{progress,process,protocol}', '') = 'bao-process-v1'
    OR coalesce(${wizards.data}, '{}'::jsonb) ? 'processResults'))`;
}

/** Exemption inputs freeze on Process admission, including failed attempts. */
function exemptionsMutationAllowed() {
  return sql`NOT (${wizards.type} = 'bao_exemptions' AND (
    coalesce(${wizards.data} #>> '{progress,validate,status}', '') = 'in_progress'
    OR coalesce(${wizards.data} #>> '{progress,process,status}', '') <> ''))`;
}

export interface MonthlyWizardCreateParams {
  wizard: InsertWizard;
  employerId: string;
  year: number;
  month: number;
}

export interface WizardStorage {
  /** Lock the wizard and fence work by the caller's server-owned type and active run. */
  withOwnedRun<T>(id: string, expectedType: string, step: string, runId: string, work: () => Promise<T>): Promise<T>;
  list(filters?: { type?: string; status?: string; entityId?: string }): Promise<Wizard[]>;
  listAll(): Promise<Pick<Wizard, 'id' | 'type' | 'data'>[]>;
  /** Progress polling excludes EDI review payloads at the database boundary. */
  getById(id: string, progressOnly?: boolean): Promise<Wizard | undefined>;
  create(wizard: InsertWizard): Promise<Wizard>;
  /**
   * Insert a wizard and its `wizard_employer_monthly` subsidiary row
   * atomically. Type-agnostic: any monthly (employer/year/month) wizard uses
   * it. Per-wizard gating (duplicate / prerequisite checks) lives in the
   * wizard's own create hook, composed from the find* primitives below.
   */
  createMonthlyWizard(params: MonthlyWizardCreateParams): Promise<Wizard>;
  /** All wizards of `type` for a given employer + reporting period. */
  findMonthlyWizardsForPeriod(employerId: string, year: number, month: number, type: string): Promise<Wizard[]>;
  /** The completed wizard of `type` for a given employer + reporting period, if any. */
  findCompletedMonthlyWizardForPeriod(employerId: string, year: number, month: number, type: string): Promise<Wizard | undefined>;
  update(id: string, updates: Partial<Omit<InsertWizard, 'id'>>, expectedType?: string, expectedData?: unknown): Promise<Wizard | undefined>;
  /**
   * Row-lock the wizard until the surrounding transaction ends, so a
   * read-modify-write of its data cannot interleave with another one.
   */
  lockForUpdate(id: string): Promise<void>;
  /** Merge top-level wizard data keys without replacing concurrent progress writes. */
  mergeData(id: string, patch: Record<string, unknown>, activeStep?: string, runId?: string): Promise<Wizard | undefined>;
  /** Atomic, run-scoped progress write; late writes cannot revive a terminal run. */
  writeStepProgress(
    id: string,
    step: string,
    runId: string,
    patch: Record<string, unknown>,
    start?: boolean,
    dataPatch?: Record<string, unknown>,
    wizardStatus?: string,
    leasePid?: number,
    expectedType?: string,
    startPolicy?: "initial" | "safe-retry" | "validation-lease" | "process-once",
    expectedData?: unknown,
  ): Promise<Wizard | undefined>;
  delete(id: string): Promise<boolean>;
  saveReportData(wizardId: string, pk: string, data: any): Promise<WizardReportData>;
  getReportData(wizardId: string): Promise<WizardReportData[]>;
  getLatestReportData(wizardId: string): Promise<WizardReportData | undefined>;
  deleteReportData(wizardId: string): Promise<number>;
  /** Delete a single wizard_report_data row by its id. */
  deleteReportDataById(id: string): Promise<boolean>;
}

export function createWizardStorage(): WizardStorage {
  return {
    async withOwnedRun(id, expectedType, step, runId, work) {
      return runInTransaction(async () => {
        const [row] = await getClient().select().from(wizards).where(eq(wizards.id, id)).for('update');
        const progress = (row?.data as any)?.progress?.[step];
        if (!row || row.type !== expectedType || progress?.status !== 'in_progress' || progress.runId !== runId) {
          throw new Error('This run no longer owns the wizard');
        }
        return work();
      });
    },
    async list(filters?: { type?: string; status?: string; entityId?: string }): Promise<Wizard[]> {
      const client = getClient();
      const conditions = [];
      
      if (filters?.type) {
        conditions.push(eq(wizards.type, filters.type));
      }
      if (filters?.status) {
        conditions.push(eq(wizards.status, filters.status));
      }
      if (filters?.entityId) {
        conditions.push(eq(wizards.entityId, filters.entityId));
      }

      if (conditions.length > 0) {
        return client
          .select()
          .from(wizards)
          .where(and(...conditions))
          .orderBy(desc(wizards.date));
      } else {
        return client
          .select()
          .from(wizards)
          .orderBy(desc(wizards.date));
      }
    },

    async listAll(): Promise<Pick<Wizard, 'id' | 'type' | 'data'>[]> {
      const client = getClient();
      return client
        .select({
          id: wizards.id,
          type: wizards.type,
          data: wizards.data,
        })
        .from(wizards);
    },

    async getById(id: string, progressOnly = false): Promise<Wizard | undefined> {
      const client = getClient();
      const [wizard] = await client.select({
        ...getTableColumns(wizards),
        data: progressOnly
          ? sql<Wizard["data"]>`CASE WHEN ${wizards.type} = 'trust_provider_edi'
              THEN (${wizards.data} - 'coverageSnapshot' - 'coverageDecisions') #- '{reportMeta,coverageDecisions}'
              ELSE ${wizards.data} END`
          : wizards.data,
      }).from(wizards).where(eq(wizards.id, id));
      return wizard || undefined;
    },

    async create(insertWizard: InsertWizard): Promise<Wizard> {
      refuseProvenanceWrite(insertWizard.data);
      validate.validateOrThrow(insertWizard);
      const client = getClient();
      const [wizard] = await client
        .insert(wizards)
        .values(insertWizard)
        .returning();
      return wizard;
    },

    async createMonthlyWizard(params: MonthlyWizardCreateParams): Promise<Wizard> {
      const { wizard: wizardData, employerId, year, month } = params;
      refuseProvenanceWrite(wizardData.data);
      return db.transaction(async (tx) => {
        const [wizard] = await tx
          .insert(wizards)
          .values(wizardData)
          .returning();

        await tx.insert(wizardEmployerMonthly).values({
          wizardId: wizard.id,
          employerId,
          year,
          month,
        });

        return wizard;
      });
    },

    async findMonthlyWizardsForPeriod(employerId: string, year: number, month: number, type: string): Promise<Wizard[]> {
      const client = getClient();
      const rows = await client
        .select({ wizard: wizards })
        .from(wizardEmployerMonthly)
        .innerJoin(wizards, eq(wizardEmployerMonthly.wizardId, wizards.id))
        .where(
          and(
            eq(wizardEmployerMonthly.employerId, employerId),
            eq(wizardEmployerMonthly.year, year),
            eq(wizardEmployerMonthly.month, month),
            eq(wizards.type, type)
          )
        );
      return rows.map((r) => r.wizard);
    },

    async findCompletedMonthlyWizardForPeriod(employerId: string, year: number, month: number, type: string): Promise<Wizard | undefined> {
      const client = getClient();
      const [row] = await client
        .select({ wizard: wizards })
        .from(wizardEmployerMonthly)
        .innerJoin(wizards, eq(wizardEmployerMonthly.wizardId, wizards.id))
        .where(
          and(
            eq(wizardEmployerMonthly.employerId, employerId),
            eq(wizardEmployerMonthly.year, year),
            eq(wizardEmployerMonthly.month, month),
            eq(wizards.type, type),
            or(eq(wizards.status, 'completed'), eq(wizards.status, 'complete'))
          )
        );
      return row?.wizard;
    },

    async update(id: string, updates: Partial<Omit<InsertWizard, 'id'>>, expectedType?: string, expectedData?: unknown): Promise<Wizard | undefined> {
      validate.validateOrThrow(updates);
      if (updates.type !== undefined && expectedType !== undefined &&
          updates.type !== expectedType &&
          Object.keys(updates).some((key) => key !== "type")) {
        return undefined;
      }
      const typeMixedUpdate = updates.type !== undefined &&
        Object.keys(updates).some((key) => key !== "type");
      const client = getClient();
      const [wizard] = await client
        .update(wizards)
        .set(updates.data !== undefined ? { ...updates, data: dataKeepingProvenance(updates.data) } : updates)
        .where(and(
          expectedData !== undefined ? sql`${wizards.data} IS NOT DISTINCT FROM ${JSON.stringify(expectedData)}::jsonb` : undefined,
          updates.data !== undefined ? ediMutationAllowed() : undefined,
          updates.data !== undefined ? exemptionsMutationAllowed() : undefined,
          // A type-only PATCH must not turn admitted BAO evidence into an
          // unprotected wizard. This is checked against the stored row.
          updates.type !== undefined
            ? or(eq(wizards.type, updates.type), sql`${wizards.status} = 'draft'
                AND ${wizards.currentStep} IS NULL
                AND ${wizards.entityId} IS NULL
                AND ((${wizards.data} IS NULL) OR ${wizards.data} = '{}'::jsonb)
                AND NOT EXISTS (SELECT 1 FROM ${wizardReportData} WHERE ${wizardReportData.wizardId} = ${wizards.id})
                AND NOT EXISTS (SELECT 1 FROM ${wizardEmployerMonthly} WHERE ${wizardEmployerMonthly.wizardId} = ${wizards.id})`)
            : undefined,
          expectedType ? eq(wizards.type, expectedType) : undefined,
          typeMixedUpdate && !expectedType ? eq(wizards.type, updates.type!) : undefined,
          updates.status === "deleting"
            ? and(eq(wizards.id, id), processDeletionAllowed())
            : and(eq(wizards.id, id), ne(wizards.status, "deleting"),
                // A stale whole-data snapshot must never erase a managed run,
                // even after its terminal write. Navigation/status-only edits
                // remain available; BAO inputs are immutable after admission.
                updates.data !== undefined ? sql`NOT (${wizards.type} IN ('bao_monthly_hours', 'bao_monthly_hours_correction')
                  AND coalesce(${wizards.data} #>> '{progress,process,protocol}', '') = 'bao-process-v1')` : undefined),
        ))
        .returning();
      return wizard || undefined;
    },

    async lockForUpdate(id) {
      await getClient().execute(sql`SELECT id FROM wizards WHERE id = ${id} FOR UPDATE`);
    },

    async mergeData(id, patch, activeStep, runId) {
      refuseProvenanceWrite(patch);
      const [wizard] = await getClient().update(wizards)
        .set({ data: sql`coalesce(${wizards.data}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
        .where(and(eq(wizards.id, id), ne(wizards.status, "deleting"),
          exemptionsMutationAllowed(),
          sql`NOT (${wizards.type} IN ('bao_monthly_hours', 'bao_monthly_hours_correction')
            AND coalesce(${wizards.data} #>> '{progress,process,protocol}', '') = 'bao-process-v1')`,
          !(activeStep && runId) ? ediMutationAllowed() : undefined,
          activeStep && runId
            ? sql`${wizards.data} #>> ARRAY['progress', ${activeStep}::text, 'runId']::text[] = ${runId}
                AND ${wizards.data} #>> ARRAY['progress', ${activeStep}::text, 'status']::text[] = 'in_progress'`
            : undefined,
        )).returning();
      return wizard;
    },

    async writeStepProgress(id, step, runId, patch, start = false, dataPatch = {}, wizardStatus, leasePid, expectedType, startPolicy = "initial", expectedData) {
      refuseProvenanceWrite(dataPatch);
      const current = sql`coalesce(${wizards.data}, '{}'::jsonb)`;
      // A Parameters save deliberately writes JSON null. SQL COALESCE alone
      // does not remove JSON null; null || object creates an array and loses
      // the status/runId paths used by polling and the ownership fence.
      const entry = sql`coalesce(nullif(${current} #> ARRAY['progress', ${step}::text]::text[], 'null'::jsonb), '{}'::jsonb)`;
      const startEntry = start && (startPolicy === "safe-retry" || startPolicy === "validation-lease")
        ? sql`CASE WHEN coalesce(${entry}->>'status', '') <> ''
            THEN jsonb_set(${entry}, '{attempts}',
              coalesce(${entry}->'attempts', '[]'::jsonb) || jsonb_build_array(${entry} - 'attempts'), true)
            ELSE ${entry} END`
        : entry;
      const next = sql`jsonb_set(${current} || ${JSON.stringify(dataPatch)}::jsonb,
        '{progress}'::text[],
        coalesce(nullif(${current}->'progress', 'null'::jsonb), '{}'::jsonb) ||
          jsonb_build_object(${step}::text, ${startEntry} || ${JSON.stringify({ ...patch, runId })}::jsonb), true)`;
      const [wizard] = await getClient().update(wizards).set({
        data: next,
        ...(wizardStatus ? { status: wizardStatus } : {}),
      })
        .where(and(eq(wizards.id, id), ne(wizards.status, "deleting"),
          start ? sql`NOT (${wizards.type} = 'bao_exemptions' AND (
            coalesce(${wizards.data} #>> '{progress,validate,status}', '') = 'in_progress'
            OR coalesce(${wizards.data} #>> '{progress,process,status}', '') = 'in_progress'
            OR (${step} <> 'process' AND coalesce(${wizards.data} #>> '{progress,process,status}', '') <> '')))` : undefined,
          start && expectedData !== undefined
            ? sql`${wizards.data} IS NOT DISTINCT FROM ${JSON.stringify(expectedData)}::jsonb` : undefined,
          start && expectedType ? eq(wizards.type, expectedType) : undefined,
          start ? ediMutationAllowed() : undefined,
          leasePid !== undefined ? sql`exists (select 1 from pg_locks where locktype = 'advisory'
            and pid = ${leasePid} and granted and classid = 1350
            and objid = hashtext(${'wizard-validation:' + id})::oid and objsubid = 2)` : undefined,
          step !== "process" ? sql`NOT (${wizards.type} IN ('bao_monthly_hours', 'bao_monthly_hours_correction')
            AND coalesce(${wizards.data} #>> '{progress,process,protocol}', '') = 'bao-process-v1')` : undefined,
          start
            ? startPolicy === "process-once" || patch.protocol === "bao-process-v1"
              ? sql`coalesce(${entry}->>'status', '') = ''
                  AND ${wizards.type} IN ('bao_monthly_hours', 'bao_monthly_hours_correction')
                  AND NOT (coalesce(${wizards.data}, '{}'::jsonb) ? 'processResults')`
              // drizzle's and() does not parenthesize its operands: an OR
              // here must carry its own parentheses or it escapes the id filter.
              : startPolicy === "safe-retry"
                ? sql`(coalesce(${entry}->>'status', '') = ''
                    OR ${entry}->>'status' IN ('failed', 'completed'))`
                : startPolicy === "validation-lease"
                  ? sql`(coalesce(${entry}->>'status', '') <> 'in_progress'
                      OR coalesce((${entry}->>'heartbeatAt')::timestamptz < now() - interval '2 minutes', true))`
                  : sql`coalesce(${entry}->>'status', '') = ''`
            : sql`${entry}->>'runId' = ${runId} AND ${entry}->>'status' = 'in_progress'`
        )).returning();
      return wizard;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(wizards).where(and(eq(wizards.id, id), processDeletionAllowed())).returning();
      return result.length > 0;
    },

    async saveReportData(wizardId: string, pk: string, data: any): Promise<WizardReportData> {
      const client = getClient();
      const [reportData] = await client
        .insert(wizardReportData)
        .values({
          wizardId,
          pk,
          data
        })
        .onConflictDoUpdate({
          target: [wizardReportData.wizardId, wizardReportData.pk],
          set: { data, createdAt: new Date() }
        })
        .returning();
      return reportData;
    },

    async getReportData(wizardId: string): Promise<WizardReportData[]> {
      const client = getClient();
      return client
        .select()
        .from(wizardReportData)
        .where(eq(wizardReportData.wizardId, wizardId))
        .orderBy(desc(wizardReportData.createdAt));
    },

    async getLatestReportData(wizardId: string): Promise<WizardReportData | undefined> {
      const client = getClient();
      const [reportData] = await client
        .select()
        .from(wizardReportData)
        .where(eq(wizardReportData.wizardId, wizardId))
        .orderBy(desc(wizardReportData.createdAt))
        .limit(1);
      return reportData || undefined;
    },

    async deleteReportData(wizardId: string): Promise<number> {
      const client = getClient();
      const result = await client
        .delete(wizardReportData)
        .where(eq(wizardReportData.wizardId, wizardId))
        .returning();
      return result.length;
    },

    async deleteReportDataById(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client
        .delete(wizardReportData)
        .where(eq(wizardReportData.id, id))
        .returning();
      return result.length > 0;
    }
  };
}

/**
 * Only the wizard record itself is logged.
 *
 * The report-data methods below (`saveReportData`, `deleteReportData`,
 * `deleteReportDataById`) are deliberately absent, and that is the decision
 * about `wizard_report_data`: its rows are bulk output of a run, written one
 * per result row — thousands for a single import — and read back only as the
 * run's result set. They are not records anyone edits, so there is nothing to
 * ask "who changed this?" about, and putting them in the framework would turn
 * one wizard run into one log entry and one provenance row per row of output.
 * The run itself is already logged, on the wizard, which is the grain that
 * answers the question a person actually asks.
 *
 * `wizard_report_data.created_at` therefore stays. It is not provenance: the
 * data-retention purge reads it to decide which output has outlived its
 * wizard's retention setting, and it is the order the rows are read back in.
 * See `docs/provenance-columns.md` (KEEP), same call as `ebs_status`.
 */
export const wizardLoggingConfig: StorageLoggingConfig<WizardStorage> = {
  module: 'wizards',
  table: 'wizards',
  methods: {
    create: {
      enabled: true,
      getEntityId: (args) => args[0]?.type || 'new wizard',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (args, result) => {
        return result?.entityId || null;
      },
      getDescription: async (args, result) => {
        const wizard = result;
        const wizardType = (await wizardRegistry()).get(wizard?.type);
        const displayName = wizardType?.name || wizard?.type || 'Unknown wizard';
        const date = wizard?.date ? new Date(wizard.date).toISOString() : 'unknown date';
        return `${displayName}, ${date}`;
      },
      after: async (args, result, storage) => {
        return result;
      }
    },
    update: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => {
        return result?.entityId ?? beforeState?.entityId ?? null;
      },
      getDescription: async (args, result, beforeState) => {
        const wizard = result ?? beforeState;
        const wizardType = (await wizardRegistry()).get(wizard?.type);
        const displayName = wizardType?.name || wizard?.type || 'Unknown wizard';
        const date = wizard?.date ? new Date(wizard.date).toISOString() : 'unknown date';
        return `${displayName}, ${date}`;
      },
      before: async (args, storage) => {
        return await storage.getById(args[0]);
      },
      after: async (args, result, storage) => {
        return result;
      }
    },
    delete: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => {
        return beforeState?.entityId ?? null;
      },
      getDescription: async (args, result, beforeState) => {
        const wizard = beforeState;
        const wizardType = (await wizardRegistry()).get(wizard?.type);
        const displayName = wizardType?.name || wizard?.type || 'Unknown wizard';
        const date = wizard?.date ? new Date(wizard.date).toISOString() : 'unknown date';
        return `${displayName}, ${date}`;
      },
      before: async (args, storage) => {
        return await storage.getById(args[0]);
      }
    }
  }
};
