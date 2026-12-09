import { defineStorage } from "../../../../../server/storage/registry";
import { getClient, runInTransaction, onAfterCommit } from '../../../../../server/storage/transaction-context';
import { eventBus } from '../../../../../server/services/event-bus';
import { TRUST_EXEMPTION_SAVED } from '../../events';
import { trustBenefitEligibilityExemptions, workers, workerIds, trustBenefits, createTrustBenefitEligibilityExemptionRequestSchema, updateTrustBenefitEligibilityExemptionRequestSchema, trustBenefitEligibilityExemptionDataFor, readTrustBenefitEligibilityExemptionSource, type TrustBenefitEligibilityExemption, type TrustBenefitEligibilityExemptionSource, type TrustBenefitEligibilityExemptionView } from '@shared/schema';
import { isCalendarYmd } from '@shared/utils/date';
import { readTrustBenefitEligibilityExemptionSourceInfo } from "../../../shared/trust-exemption-source";
import { eq, and, asc, desc, sql, lte, gte, or, isNull, type SQL } from 'drizzle-orm';
import { exemptionCoversRequest } from '../../../shared/trust-exemption-grant';
import { defineLoggingConfig } from '../../../../../server/storage/middleware/logging';

export interface TrustBenefitEligibilityExemptionSearchParams {
  id?: string;
  subscriberWorkerId?: string;
  benefitId?: string;
  /** Only rows whose recorded provenance (`data.source`) is this source. */
  source?: TrustBenefitEligibilityExemptionSource;
  sort?: 'startAsc' | 'startDesc';
  limit?: number;
  offset?: number;
}

/** A programmatic, never-ending exemption grant (see `grantOpenEnded`). */
export interface GrantOpenEndedExemptionInput {
  subscriberWorkerId: string;
  benefitId: string;
  /** Checks to waive; duplicates and order are ignored. */
  eligibilityPlugins: string[];
  /** First day the exemption applies (YYYY-MM-DD). */
  startYmd: string;
  description: string | null;
  /** Recorded in the row's `data.source` so provenance can be shown. */
  source: TrustBenefitEligibilityExemptionSource;
}

export interface GrantExemptionInput extends GrantOpenEndedExemptionInput {
  endYmd?: string | null;
}

export interface GrantOpenEndedExemptionResult {
  exemption: TrustBenefitEligibilityExemptionView;
  /**
   * False when an equivalent open-ended exemption (same worker, benefit and
   * check set, starting on or before the requested day) already existed and
   * was reused instead of duplicated.
   */
  created: boolean;
}

/**
 * Every read returns `TrustBenefitEligibilityExemptionView` — the row minus
 * its raw `data` jsonb, plus the validated provenance — see the contract on
 * `trustBenefitEligibilityExemptionSourceSchema`. Nothing here hands the
 * raw jsonb to a caller.
 */
export interface TrustBenefitEligibilityExemptionsStorage {
  getEffectivePluginWaivers(workerId: string, benefitId: string, asOfYmd: string): Promise<{
    eligibilityPlugins: string[];
    description: string | null;
  }[]>;
  /** Exact, case-sensitive identifiers. Never search, prefix-match or pad. */
  resolveWorkerIdentifier(kind: string, value: string): Promise<string[]>;
  grant(input: GrantExemptionInput): Promise<GrantOpenEndedExemptionResult>;
  search(params: TrustBenefitEligibilityExemptionSearchParams): Promise<TrustBenefitEligibilityExemptionView[]>;
  getById(id: string): Promise<TrustBenefitEligibilityExemptionView | undefined>;
  listByWorker(workerId: string): Promise<TrustBenefitEligibilityExemptionView[]>;
  /** The exemptions a given originating record created, newest start first. */
  listBySource(source: TrustBenefitEligibilityExemptionSource): Promise<TrustBenefitEligibilityExemptionView[]>;
  create(workerId: string, input: unknown): Promise<TrustBenefitEligibilityExemptionView>;
  update(id: string, input: unknown): Promise<TrustBenefitEligibilityExemptionView | undefined>;
  delete(id: string): Promise<boolean>;
  /**
   * Idempotently grant a never-ending exemption on behalf of a process (a
   * trustee-approved appeal, a bulk import). Joins the caller's transaction
   * when one is open, so a caller can make the grant and its own record
   * commit or roll back together. Serialized per worker + benefit with an
   * advisory transaction lock, so two concurrent grants of the same request
   * still yield one row.
   */
  grantOpenEnded(input: GrantOpenEndedExemptionInput): Promise<GrantOpenEndedExemptionResult>;
}

export const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The check set an exemption waives, in a canonical order-free form. */
export function normalizePluginSet(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort();
}

export function samePluginSet(a: readonly string[], b: readonly string[]): boolean {
  const left = normalizePluginSet(a);
  const right = normalizePluginSet(b);
  return left.length === right.length && left.every((id, i) => id === right[i]);
}

export class TrustBenefitEligibilityExemptionValidationError extends Error {
  constructor(public field: string, message: string) {
    super(message);
    this.name = 'TrustBenefitEligibilityExemptionValidationError';
  }
}

/**
 * Emit `TRUST_EXEMPTION_SAVED` after the current transaction commits so
 * listeners (e.g. the auto-rescan service) never observe an uncommitted
 * change. The affected worker/benefit and date range are carried on the
 * payload because the row is already gone for deletes.
 */
export function emitExemptionSaved(
  row: TrustBenefitEligibilityExemption,
  operation: 'created' | 'updated' | 'deleted',
): void {
  onAfterCommit(() => {
    void eventBus.emit(TRUST_EXEMPTION_SAVED, {
      exemptionId: row.id,
      workerId: row.subscriberWorkerId,
      benefitId: row.benefitId,
      startYmd: row.startYmd,
      endYmd: row.endYmd ?? null,
      operation,
    });
  });
}

interface ExemptionBeforeState {
  exemption: TrustBenefitEligibilityExemptionView | undefined;
}

async function describeExemption(
  subscriberWorkerId: string | null | undefined,
  startYmd: string | null | undefined,
): Promise<string> {
  const startPart = startYmd ? ` (start ${startYmd})` : '';
  if (!subscriberWorkerId) return `unknown worker${startPart}`;
  const { storage } = await import('../../../../../server/storage');
  const name = await storage.workers.getWorkerDisplayName(subscriberWorkerId);
  return `${name}${startPart}`;
}

export const trustBenefitEligibilityExemptionsLoggingConfig =
  defineLoggingConfig<TrustBenefitEligibilityExemptionsStorage>({
    module: 'trust-benefit-eligibility-exemptions',
    table: 'trust_benefit_eligibility_exemptions',
    hostTable: 'workers',
    state: { key: 'exemption' },
    getter: 'getById',
    hostEntityId: (args, result, before) =>
      (before as ExemptionBeforeState | undefined)?.exemption?.subscriberWorkerId
      ?? result?.subscriberWorkerId
      ?? args[0],
    methods: {
      create: {
        getEntityId: (_args, result) => result?.id || 'new exemption',
        getDescription: async (_args, result) =>
          `Created eligibility exemption for ${await describeExemption(result?.subscriberWorkerId, result?.startYmd)}`,
      },
      update: {
        getDescription: async (_args, result, beforeState) => {
          const r = result || (beforeState as ExemptionBeforeState | undefined)?.exemption;
          return `Updated eligibility exemption for ${await describeExemption(r?.subscriberWorkerId, r?.startYmd)}`;
        },
      },
      delete: {
        getDescription: async (_args, _result, beforeState) => {
          const r = (beforeState as ExemptionBeforeState | undefined)?.exemption;
          if (!r) return 'Deleted eligibility exemption';
          return `Deleted eligibility exemption for ${await describeExemption(r.subscriberWorkerId, r.startYmd)}`;
        },
      },
      // Non-conventional name: no synthesized hooks, so args[0] (the grant
      // input, not an id) is never handed to the getter. A reused grant is
      // logged too — the audit trail shows the appeal that leaned on an
      // existing exemption.
      grantOpenEnded: {
        getEntityId: (_args, result: GrantOpenEndedExemptionResult | undefined) =>
          result?.exemption?.id || 'new exemption',
        getHostEntityId: (args, result: GrantOpenEndedExemptionResult | undefined) =>
          result?.exemption?.subscriberWorkerId
          ?? (args[0] as GrantOpenEndedExemptionInput | undefined)?.subscriberWorkerId,
        after: async (_args, result: GrantOpenEndedExemptionResult | undefined) =>
          ({ exemption: result?.exemption, created: result?.created }),
        getDescription: async (args, result: GrantOpenEndedExemptionResult | undefined) => {
          const input = args[0] as GrantOpenEndedExemptionInput | undefined;
          const verb = result?.created ? 'Granted' : 'Reused';
          return `${verb} open-ended eligibility exemption (${input?.source?.kind ?? 'unknown source'}) for ${
            await describeExemption(result?.exemption?.subscriberWorkerId ?? input?.subscriberWorkerId, result?.exemption?.startYmd)
          }`;
        },
      },
      grant: {
        getEntityId: (_args, result: GrantOpenEndedExemptionResult | undefined) => result?.exemption.id || 'new exemption',
        getHostEntityId: (args) => (args[0] as GrantExemptionInput).subscriberWorkerId,
        after: async (_args, result: GrantOpenEndedExemptionResult | undefined) =>
          ({ exemption: result?.exemption, created: result?.created }),
        getDescription: async (_args, result: GrantOpenEndedExemptionResult | undefined) =>
          `${result?.created ? 'Granted' : 'Reused'} eligibility exemption for ${await describeExemption(result?.exemption.subscriberWorkerId, result?.exemption.startYmd)}`,
      },
    },
  });

/**
 * The one projection from a table row to what callers see: the raw `data`
 * jsonb is replaced by the provenance it records. Throws on a malformed
 * `data.source` (a writer bug) rather than reading it as a manual entry.
 */
export function toView(row: TrustBenefitEligibilityExemption): TrustBenefitEligibilityExemptionView {
  const { data: _omit, ...rest } = row;
  return { ...rest, ...readTrustBenefitEligibilityExemptionSourceInfo(row) };
}

/**
 * Rows whose `data` contains exactly this provenance. Containment (`@>`)
 * matches the stored shape while ignoring any writer-private keys beside it,
 * mirroring what `readTrustBenefitEligibilityExemptionSource` accepts.
 */
function recordsSource(source: TrustBenefitEligibilityExemptionSource): SQL {
  const stored = JSON.stringify(trustBenefitEligibilityExemptionDataFor(source));
  return sql`${trustBenefitEligibilityExemptions.data} @> ${stored}::jsonb`;
}

export async function assertWorkerExists(workerId: string): Promise<void> {
  const client = getClient();
  const [found] = await client.select({ id: workers.id }).from(workers).where(eq(workers.id, workerId));
  if (!found) {
    throw new TrustBenefitEligibilityExemptionValidationError('subscriberWorkerId', 'worker does not exist');
  }
}

export async function assertBenefitExists(benefitId: string): Promise<void> {
  const client = getClient();
  const [found] = await client.select({ id: trustBenefits.id }).from(trustBenefits).where(eq(trustBenefits.id, benefitId));
  if (!found) {
    throw new TrustBenefitEligibilityExemptionValidationError('benefitId', 'benefit does not exist');
  }
}

export function createTrustBenefitEligibilityExemptionsStorage(): TrustBenefitEligibilityExemptionsStorage {
  const storage: TrustBenefitEligibilityExemptionsStorage = {
    async getEffectivePluginWaivers(workerId, benefitId, asOfYmd) {
      return getClient().select({
        eligibilityPlugins: trustBenefitEligibilityExemptions.eligibilityPlugins,
        description: trustBenefitEligibilityExemptions.description,
      }).from(trustBenefitEligibilityExemptions).where(and(
        eq(trustBenefitEligibilityExemptions.subscriberWorkerId, workerId),
        eq(trustBenefitEligibilityExemptions.benefitId, benefitId),
        lte(trustBenefitEligibilityExemptions.startYmd, asOfYmd),
        or(
          isNull(trustBenefitEligibilityExemptions.endYmd),
          gte(trustBenefitEligibilityExemptions.endYmd, asOfYmd),
        ),
      ));
    },
    async resolveWorkerIdentifier(kind, value) {
      if (!value) return [];
      const client = getClient();
      if (kind.startsWith('id-type:')) {
        const rows = await client.select({ id: workers.id }).from(workerIds)
          .innerJoin(workers, eq(workerIds.workerId, workers.id))
          .where(and(eq(workerIds.typeId, kind.slice(8)), eq(workerIds.value, value))).limit(2);
        return [...new Set(rows.map(row => row.id))];
      }
      if (!['ssn', 'uuid', 'sirius'].includes(kind)) throw new Error('Unknown worker identifier type');
      // SSN punctuation may be removed, but never invent missing digits.
      if (kind === 'ssn' && !/^(\d{9}|\d{3}-\d{2}-\d{4})$/.test(value)) return [];
      const column = kind === 'uuid' ? workers.id : kind === 'ssn' ? workers.ssn : workers.siriusId;
      const rows = await client.select({ id: workers.id }).from(workers)
        .where(eq(column, kind === 'ssn' ? value.replace(/-/g, '') : value)).limit(2);
      return rows.map(row => row.id);
    },
    async search(params): Promise<TrustBenefitEligibilityExemptionView[]> {
      const client = getClient();
      const conds: SQL[] = [];
      if (params.id) conds.push(eq(trustBenefitEligibilityExemptions.id, params.id));
      if (params.subscriberWorkerId) {
        conds.push(eq(trustBenefitEligibilityExemptions.subscriberWorkerId, params.subscriberWorkerId));
      }
      if (params.benefitId) {
        conds.push(eq(trustBenefitEligibilityExemptions.benefitId, params.benefitId));
      }
      if (params.source) conds.push(recordsSource(params.source));
      const where = conds.length > 0 ? and(...conds) : undefined;
      const order = params.sort === 'startAsc'
        ? asc(trustBenefitEligibilityExemptions.startYmd)
        : desc(trustBenefitEligibilityExemptions.startYmd);
      const base = client.select().from(trustBenefitEligibilityExemptions).$dynamic();
      const filtered = where ? base.where(where) : base;
      const ordered = filtered.orderBy(order);
      const limited = params.limit !== undefined ? ordered.limit(params.limit) : ordered;
      const final = params.offset !== undefined ? limited.offset(params.offset) : limited;
      return (await final).map(toView);
    },

    async getById(id) {
      const rows = await storage.search({ id, limit: 1 });
      return rows[0];
    },

    async listByWorker(workerId) {
      return await storage.search({ subscriberWorkerId: workerId, sort: 'startDesc' });
    },

    async listBySource(source) {
      return await storage.search({ source, sort: 'startDesc' });
    },

    async create(workerId, input) {
      const parsed = createTrustBenefitEligibilityExemptionRequestSchema.parse({
        ...(input as Record<string, unknown>),
        subscriberWorkerId: workerId,
      });
      return await runInTransaction(async () => {
        await assertWorkerExists(parsed.subscriberWorkerId);
        await assertBenefitExists(parsed.benefitId);
        const client = getClient();
        const [created] = await client
          .insert(trustBenefitEligibilityExemptions)
          .values({
            subscriberWorkerId: parsed.subscriberWorkerId,
            benefitId: parsed.benefitId,
            eligibilityPlugins: parsed.eligibilityPlugins,
            startYmd: parsed.startYmd,
            endYmd: parsed.endYmd ?? null,
            description: parsed.description ?? null,
          })
          .returning();
        emitExemptionSaved(created, 'created');
        return toView(created);
      });
    },

    async update(id, input) {
      const parsed = updateTrustBenefitEligibilityExemptionRequestSchema.parse(input);
      return await runInTransaction(async () => {
        const client = getClient();
        const [existing] = await client
          .select()
          .from(trustBenefitEligibilityExemptions)
          .where(eq(trustBenefitEligibilityExemptions.id, id));
        if (!existing) return undefined;

        const startYmd = parsed.startYmd ?? existing.startYmd;
        const endYmd = parsed.endYmd !== undefined ? parsed.endYmd : existing.endYmd;
        if (endYmd && endYmd <= startYmd) {
          throw new TrustBenefitEligibilityExemptionValidationError(
            'endYmd',
            'endYmd must be strictly after startYmd',
          );
        }

        if (parsed.benefitId !== undefined) {
          await assertBenefitExists(parsed.benefitId);
        }

        const updateValues: Record<string, unknown> = {};
        if (parsed.benefitId !== undefined) updateValues.benefitId = parsed.benefitId;
        if (parsed.eligibilityPlugins !== undefined) updateValues.eligibilityPlugins = parsed.eligibilityPlugins;
        if (parsed.startYmd !== undefined) updateValues.startYmd = parsed.startYmd;
        if (parsed.endYmd !== undefined) updateValues.endYmd = parsed.endYmd;
        if (parsed.description !== undefined) updateValues.description = parsed.description;

        if (Object.keys(updateValues).length === 0) return toView(existing);

        const [updated] = await client
          .update(trustBenefitEligibilityExemptions)
          .set(updateValues)
          .where(eq(trustBenefitEligibilityExemptions.id, id))
          .returning();
        emitExemptionSaved(updated, 'updated');
        // Include the pre-update range too: narrowing an exemption changes
        // eligibility for months that only the OLD range covered.
        if (existing.startYmd !== updated.startYmd || existing.endYmd !== updated.endYmd) {
          emitExemptionSaved(existing, 'updated');
        }
        return toView(updated);
      });
    },

    async delete(id) {
      const client = getClient();
      const [deleted] = await client
        .delete(trustBenefitEligibilityExemptions)
        .where(eq(trustBenefitEligibilityExemptions.id, id))
        .returning();
      if (deleted) emitExemptionSaved(deleted, 'deleted');
      return !!deleted;
    },

    async grantOpenEnded(input) {
      return storage.grant({ ...input, endYmd: null });
    },

    async grant(input) {
      const eligibilityPlugins = normalizePluginSet(input.eligibilityPlugins);
      if (eligibilityPlugins.length === 0) {
        throw new TrustBenefitEligibilityExemptionValidationError(
          'eligibilityPlugins',
          'At least one eligibility check is required',
        );
      }
      if (!isCalendarYmd(input.startYmd)) {
        throw new TrustBenefitEligibilityExemptionValidationError('startYmd', 'startYmd must be YYYY-MM-DD');
      }
      if (input.endYmd && (!isCalendarYmd(input.endYmd) || input.endYmd <= input.startYmd)) {
        throw new TrustBenefitEligibilityExemptionValidationError('endYmd', 'endYmd must be a real date strictly after startYmd');
      }
      return await runInTransaction(async () => {
        const client = getClient();
        // The reuse check below is check-then-insert: serialize grants for
        // this worker + benefit for the rest of the transaction so two
        // concurrent identical grants cannot both miss and both insert.
        const lockKey = `trust-exemption-grant:${input.subscriberWorkerId}:${input.benefitId}`;
        await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
        await assertWorkerExists(input.subscriberWorkerId);
        await assertBenefitExists(input.benefitId);

        const candidates = await client
          .select()
          .from(trustBenefitEligibilityExemptions)
          .where(and(
            eq(trustBenefitEligibilityExemptions.subscriberWorkerId, input.subscriberWorkerId),
            eq(trustBenefitEligibilityExemptions.benefitId, input.benefitId),
          ))
          .orderBy(asc(trustBenefitEligibilityExemptions.startYmd));
        const covering = candidates.find(row => exemptionCoversRequest(row, { ...input, eligibilityPlugins }));
        if (covering) return { exemption: toView(covering), created: false };

        const [created] = await client
          .insert(trustBenefitEligibilityExemptions)
          .values({
            subscriberWorkerId: input.subscriberWorkerId,
            benefitId: input.benefitId,
            eligibilityPlugins,
            startYmd: input.startYmd,
            endYmd: input.endYmd ?? null,
            description: input.description,
            data: trustBenefitEligibilityExemptionDataFor(input.source),
          })
          .returning();
        emitExemptionSaved(created, 'created');
        return { exemption: toView(created), created: true };
      });
    },
  };
  return storage;
}

export const trustBenefitEligibilityExemptionsStorage = defineStorage({
  name: "trustBenefitEligibilityExemptions",
  logging: trustBenefitEligibilityExemptionsLoggingConfig,
  build: () => createTrustBenefitEligibilityExemptionsStorage(),
});
