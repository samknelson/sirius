import { and, eq, inArray, isNotNull } from "drizzle-orm";
import {
  workers,
  workerIds as workerIdsTable,
  optionsWorkerIdType,
  contacts,
  contactPostal,
  phoneNumbers,
  optionsGender,
  trustBenefits,
  trustWmb,
  employers,
  workerRelations,
  optionsWorkerRelationType,
} from "@shared/schema";
import type {
  TrustProviderEdiContext,
  TrustProviderEdiPlugin,
  EdiBatchAggregates,
} from "./registry";
import { logger } from "../../../../../../server/logger";
import { assertUnambiguousMonth } from "./coverage-segments";
import { coverageKey, retainCoverage } from "./coverage-conflicts";
import { readSegmentStarts, requireSegmentStart } from "./coverage-starts";
import { COVERAGE_LIMITS } from "./coverage-budget";
import { recordMemberFamilies } from "./family-order";

function boundedCoverageRows<T>(rows: T[]): T[] {
  if (rows.length > COVERAGE_LIMITS.rows) throw new Error("Coverage evidence exceeded its safe resource budget. No partial generation is available.");
  return rows;
}

/**
 * Shared base logic for trust-provider EDI plugins.
 *
 * Every EDI file type so far shares the same skeleton: membership is the
 * set of workers holding a monthly benefit record (trust_wmb) for the
 * plugin's benefit(s) in the as-of month; each subscriber carries its
 * active dependents; records are fixed-width lines. This module holds all
 * of that so each plugin only implements its own field layout, code
 * mappings, and type-specific row fields.
 */

// ---------------------------------------------------------------------------
// Fixed-width encoding
// ---------------------------------------------------------------------------

/** One output field: `get` reads from the persisted row; no `get` emits spaces. */
export interface EdiField {
  name: string;
  width: number;
  /** 'left' (default, space pad) | 'right' (zero pad, numeric). */
  align?: "left" | "right";
  get?: (row: Record<string, unknown>) => string;
}

export function str(v: unknown): string {
  return v == null ? "" : String(v);
}

export function padField(value: string, field: EdiField): string {
  const v = value.slice(0, field.width);
  return field.align === "right"
    ? v.padStart(field.width, "0")
    : v.padEnd(field.width, " ");
}

/** Concatenate every field of `fields`, truncated/padded to its width. */
export function encodeFixedWidthRow(
  fields: readonly EdiField[],
  row: Record<string, unknown>,
): string {
  return fields.map((f) => padField(f.get ? f.get(row) : "", f)).join("");
}

// ---------------------------------------------------------------------------
// CSV encoding
// ---------------------------------------------------------------------------

/** One CSV output column: `get` reads from the persisted row; no `get` emits empty. */
export interface EdiCsvField {
  name: string;
  get?: (row: Record<string, unknown>) => string;
}

/** RFC-4180 escaping: quote when the value contains a comma, quote, or newline. */
export function csvEscape(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Encode one row as a CSV line (no trailing newline). */
export function encodeCsvRow(
  fields: readonly EdiCsvField[],
  row: Record<string, unknown>,
): string {
  return fields.map((f) => csvEscape(f.get ? f.get(row) : "")).join(",");
}

/** The CSV column-header line (field names, escaped). */
export function encodeCsvHeaderRow(fields: readonly EdiCsvField[]): string {
  return fields.map((f) => csvEscape(f.name)).join(",");
}

// ---------------------------------------------------------------------------
// File assembly (detail rows + optional header/trailer + CSV column header)
// ---------------------------------------------------------------------------

/**
 * Assemble the full ordered list of output lines for an EDI file:
 *
 *   1. `encodeFileHeader` record(s), when the plugin provides them
 *   2. the CSV column-header row (CSV format only, unless suppressed via
 *      `csvIncludeHeaderRow: false`)
 *   3. one detail line per persisted row (`encodeRow`)
 *   4. `encodeFileTrailer` record(s), when the plugin provides them
 *
 * Header/trailer hooks receive batch aggregates (currently the detail
 * record count) so trailers can carry record counts. Plugins with none of
 * the optional hooks produce exactly the detail lines — byte-identical to
 * the pre-header/trailer behavior (Kaiser, Health Net).
 */
export function assembleEdiFileLines(
  plugin: TrustProviderEdiPlugin,
  rows: ReadonlyArray<Record<string, unknown>>,
  ctx: TrustProviderEdiContext,
): string[] {
  const detail = rows.map((r) => plugin.encodeRow(r, ctx));
  const aggregates: EdiBatchAggregates = {
    detailRecordCount: detail.length,
    detailRows: rows,
  };
  const lines: string[] = [];
  const push = (v: string | string[] | null | undefined) => {
    if (v == null) return;
    if (Array.isArray(v)) lines.push(...v);
    else lines.push(v);
  };
  push(plugin.encodeFileHeader?.(ctx, aggregates));
  if (
    (plugin.outputFormat ?? "fixed-width") === "csv" &&
    plugin.csvIncludeHeaderRow !== false
  ) {
    push(plugin.encodeCsvHeaderRow?.(ctx));
  }
  lines.push(...detail);
  push(plugin.encodeFileTrailer?.(ctx, aggregates));
  return lines;
}

// ---------------------------------------------------------------------------
// Value normalization
// ---------------------------------------------------------------------------

/** yyyy-mm-dd (or Date) → YYYYMMDD; empty when absent. */
export function ymdCompact(value: unknown): string {
  if (!value) return "";
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.replace(/-/g, "") : "";
}

/** SSN digits, zero-padded to 9; empty stays empty. */
export function padSsn(ssn: unknown): string {
  const digits = String(ssn ?? "").replace(/\D/g, "");
  return digits ? digits.padStart(9, "0").slice(-9) : "";
}

/** Phone digits, 10 wide; a leading US country code 1 is stripped. */
export function phoneDigits(phone: unknown): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1")
    ? digits.slice(1)
    : digits.slice(0, 10);
}

// ---------------------------------------------------------------------------
// Run input
// ---------------------------------------------------------------------------

/** The wizard's as-of date (defaults to today). */
export function readAsOfYmd(ctx: TrustProviderEdiContext): string {
  const input = ctx.input ?? {};
  const today = new Date().toISOString().slice(0, 10);
  return typeof input.asOfDate === "string" && input.asOfDate
    ? input.asOfDate
    : today;
}

// ---------------------------------------------------------------------------
// Membership (default getPrimaryKeys)
// ---------------------------------------------------------------------------

/**
 * Registered by a feed that has no default benefit: the configuration must
 * name one, and nothing falls back to another benefit.
 */
export const BENEFIT_FROM_CONFIG: readonly string[] = [""];

/**
 * The benefit Sirius IDs a run should use: the config-level override
 * (`benefitSiriusIds` array or single `benefitSiriusId` in the config data
 * blob) when present, else the plugin's registered defaults.
 */
export function effectiveBenefitSiriusIds(
  ctx: TrustProviderEdiContext,
  registeredSiriusIds: readonly string[],
): string[] {
  const data = ctx.configData ?? {};
  const listOverride = data.benefitSiriusIds;
  if (Array.isArray(listOverride)) {
    const ids = listOverride.filter(
      (s): s is string => typeof s === "string" && !!s,
    );
    if (ids.length) return ids;
  }
  const override = data.benefitSiriusId;
  if (typeof override === "string" && override) return [override];
  const registered = registeredSiriusIds.filter(Boolean);
  if (!registered.length) {
    throw new Error("No benefit is configured. Set Benefit Sirius ID on this EDI configuration.");
  }
  return registered;
}

/** Resolve benefit Sirius IDs to row ids; throws when any is missing. */
export async function resolveBenefitIds(
  ctx: TrustProviderEdiContext,
  benefitSiriusIds: readonly string[],
): Promise<string[]> {
  const rows = await ctx.storage.readOnly.query(async (db) =>
    db
      .select({ id: trustBenefits.id, siriusId: trustBenefits.siriusId })
      .from(trustBenefits)
      .where(inArray(trustBenefits.siriusId, [...benefitSiriusIds])),
    { statementTimeoutMs: COVERAGE_LIMITS.queryMs },
  );
  const found = new Map(rows.map((r) => [r.siriusId, r.id]));
  const missing = benefitSiriusIds.filter((s) => !found.has(s));
  if (missing.length) {
    throw new Error(
      `No trust benefit found with Sirius ID '${missing.join("', '")}' — check the EDI configuration.`,
    );
  }
  return benefitSiriusIds.map((s) => found.get(s)!);
}

// NOTE on provider scoping: file membership is defined by the benefit(s) —
// workers with a monthly benefit record (trust_wmb) in the as-of month. The
// config's providerId is an organizational dimension (which provider entity
// the file/SFTP destination belongs to); the schema has no provider→benefit
// relation to filter by. Admins must point each config at the correct benefit.

/**
 * Default membership: one trust_wmb row id per worker holding a monthly
 * benefit record for any of the benefits in the as-of month. If a worker
 * has several qualifying rows (e.g. two employers), pick deterministically —
 * use the lowest row id within a benefit; mixed classes require correction.
 *
 * DECISION (dependents-as-subscribers): a covered dependent must appear on
 * the file ONLY as a dependent record under their subscriber — never also as
 * their own standalone subscriber. So relation-sourced rows (non-null
 * `source_relation_id`) are excluded from subscriber selection whenever the
 * relation's subscriber (worker1) also holds their OWN (null-source) row for
 * the same benefit/month, i.e. is a subscriber on this file. Fail-safe: when
 * the subscriber is NOT in the file (or the source relation is dangling),
 * the relation-sourced row is kept as a standalone subscriber so the covered
 * person never silently drops off the file.
 */
export async function wmbPrimaryKeys(
  ctx: TrustProviderEdiContext,
  benefitSiriusIds: readonly string[],
): Promise<string[]> {
  const siriusIds = effectiveBenefitSiriusIds(ctx, benefitSiriusIds);
  const benefitIds = await resolveBenefitIds(ctx, siriusIds);
  const asOfYmd = readAsOfYmd(ctx);
  const asOfYear = Number(asOfYmd.slice(0, 4));
  const asOfMonth = Number(asOfYmd.slice(5, 7));
  const wmbRows = retainCoverage(boundedCoverageRows(await ctx.storage.readOnly.query(async (db) =>
    db
      .select({
        id: trustWmb.id,
        workerId: trustWmb.workerId,
        benefitId: trustWmb.benefitId,
        sourceRelationId: trustWmb.sourceRelationId,
        subscriberWorkerId: workerRelations.worker1,
        employerSiriusId: employers.siriusId,
        employerId: trustWmb.employerId,
        year: trustWmb.year,
        month: trustWmb.month,
      })
      .from(trustWmb)
      .leftJoin(employers, eq(trustWmb.employerId, employers.id))
      .leftJoin(
        workerRelations,
        eq(trustWmb.sourceRelationId, workerRelations.id),
      )
      .where(
        and(
          inArray(trustWmb.benefitId, benefitIds),
          eq(trustWmb.year, asOfYear),
          eq(trustWmb.month, asOfMonth),
        ),
      ).limit(COVERAGE_LIMITS.rows + 1),
    { statementTimeoutMs: COVERAGE_LIMITS.queryMs },
  )), ctx.coverageEvidence, r => r.id);
  // A wizard run has already set conflicting months aside (or refused them).
  // Any other caller reaches this guard with every record still present.
  const months = new Map<string, typeof wmbRows>();
  for (const row of wmbRows) {
    const key = coverageKey(row);
    const group = months.get(key);
    if (group) group.push(row); else months.set(key, [row]);
  }
  for (const group of months.values()) assertUnambiguousMonth(group);
  // Subscribers on this file: workers holding their own (null-source) row
  // for a benefit. Keyed per benefit so multi-benefit runs don't cross-mask.
  const subscriberKeys = new Set(
    wmbRows
      .filter((r) => r.sourceRelationId == null)
      .map((r) => `${r.workerId}|${r.benefitId}`),
  );
  // Exclude dependent (relation-sourced) rows whose subscriber is in the
  // file — those people are emitted as dependent records instead.
  const candidateRows = wmbRows.filter(
    (r) =>
      r.sourceRelationId == null ||
      !r.subscriberWorkerId ||
      !subscriberKeys.has(`${r.subscriberWorkerId}|${r.benefitId}`),
  );
  const byWorker = new Map<string, (typeof wmbRows)[number]>();
  for (const row of candidateRows) {
    const key = `${row.workerId}|${row.benefitId}`;
    const prev = byWorker.get(key);
    if (!prev) {
      byWorker.set(key, row);
      continue;
    }
    if (prev.sourceRelationId !== row.sourceRelationId) {
      throw new Error(`Correction required: ambiguous subscriber/dependent ownership for person ${row.workerId}, benefit ${row.benefitId}, WMB rows ${[prev.id, row.id].sort().join(", ")}. Distinct families cannot be deduplicated.`);
    }
    if (row.id < prev.id) {
      byWorker.set(key, row);
    }
  }
  return Array.from(byWorker.values()).map((r) => r.id).sort();
}

// ---------------------------------------------------------------------------
// Member model (shared processBatch data assembly)
// ---------------------------------------------------------------------------

export interface EdiPostal {
  street: string | null;
  street2?: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
}

export interface EdiPerson {
  ssn: string | null;
  contactId: string;
  /** Worker row id, when available. */
  workerId?: string;
  /** Numeric worker Sirius ID (legacy `field_sirius_id`), when assigned. */
  workerSiriusId: string | null;
  /** Worker Union ID (legacy `field_sirius_id2`), when assigned. */
  unionId?: string | null;
  /** Worker External ID (legacy `field_sirius_id3`), when assigned. */
  externalId?: string | null;
  email: string | null;
  givenName: string | null;
  familyName: string | null;
  middleName: string | null;
  birthDate: unknown;
  /** Raw gender option code (e.g. "M"/"F"); plugins map to their own codes. */
  genderCode: string | null;
  /** Primary active postal address, when present. */
  postal: EdiPostal | null;
  /** Primary active phone number digits source, when present. */
  phoneNumber: string | null;
}

/** EDI-only casing; preserve absent/empty values and never mutate source contacts. */
export function uppercaseEdiText(value: string | null): string | null {
  return value == null ? value : value.toUpperCase();
}

function normalizeEdiPerson<T extends Pick<EdiPerson, "givenName" | "familyName" | "middleName" | "email">>(
  person: T,
): T {
  return {
    ...person,
    givenName: uppercaseEdiText(person.givenName),
    familyName: uppercaseEdiText(person.familyName),
    middleName: uppercaseEdiText(person.middleName),
    email: uppercaseEdiText(person.email),
  };
}

export interface EdiDependent extends EdiPerson {
  coverageStartYmd: string;
  isCobra: boolean;
  relationId: string;
  /** The dependent's own worker id. */
  workerId?: string;
  /** Relation-type Sirius ID (e.g. SP/DP/C/QMSCO). */
  relationSiriusId: string | null;
}

/**
 * S1-migration relation-code taxonomy ruling (2026-08-05, S1 tids 1512–1679):
 *   C=Child, SP=Spouse, SC=Step Child, DP=Domestic Partner,
 *   QMSCO=QMSCO Child, G=Guardian/Protected Person, AC=Adopted Child,
 *   RP=QMSCO Child (RP variant), H=Handicapped Child,
 *   EX=Ex Spouse (S1 code "ES" is RETIRED at import — see docs/s1-migration).
 * `ES` must never appear in a mapping list again: it made ex-spouses look
 * like covered spouses in carrier files. A covered ex-spouse is a data error
 * (should be their own COBRA case) and must never emit spouse-like codes.
 */

/** QMSCO-flavored relation codes: RP is the QMSCO (RP) variant and follows
 * every QMSCO rule (carrier code + no address/email inheritance). */
export function isQmscoRelation(relationSiriusId: string | null): boolean {
  return relationSiriusId === "QMSCO" || relationSiriusId === "RP";
}

/** One subscriber (wmb row) plus their active dependents. */
export interface EdiMemberUnit {
  wmb: typeof trustWmb.$inferSelect;
  /**
   * Sirius ID of the benefit this unit's wmb row belongs to — lets a
   * multi-benefit plugin tell which benefit a member unit came from.
   */
  benefitSiriusId: string | null;
  /** Classification from the historical WMB employer's confirmed Sirius ID. */
  isCobra: boolean;
  /**
   * yyyy-mm-dd first day of the worker's CONTIGUOUS run of monthly records
    * for this benefit, family and COBRA class ending at the wmb month (unfloored — plugins apply
   * their own go-live floors).
   */
  coverageStartYmd: string;
  subscriber: EdiPerson;
  dependents: EdiDependent[];
}

const personColumns = {
  ssn: workers.ssn,
  contactId: contacts.id,
  workerSiriusId: workers.siriusId,
  email: contacts.email,
  givenName: contacts.given,
  familyName: contacts.family,
  middleName: contacts.middle,
  birthDate: contacts.birthDate,
  genderCode: optionsGender.code,
};

/**
 * Materialize a batch of trust_wmb keys into the normalized member model:
 * subscriber demographics/address/phone, covered dependents with their own
 * address/phone, COBRA flag, and contiguous coverage start.
 *
 * Dependents are derived from trust_wmb itself: a dependent is anyone who
 * holds a monthly benefit record for the SAME benefit and month whose
 * `source_relation_id` points at a relation whose worker1 is the
 * subscriber. This keeps the file in lockstep with what the benefits scan
 * actually granted — a relation that looks active but was not granted the
 * benefit does not appear, and a granted dependent always does (even if
 * the relation has since ended). Relation-type codes still come from the
 * relation the WMB row references, so provider role mappings are
 * unchanged. Dependent rows with a dangling source relation are skipped
 * with a warning (null-source rows are treated as subscribers upstream).
 * Order follows the batch's wmb rows; missing workers are skipped.
 */
export async function buildMemberUnits(
  keys: string[],
  ctx: TrustProviderEdiContext,
): Promise<EdiMemberUnit[]> {
  return ctx.storage.readOnly.query(async (db) => {
    // The lookup is unordered; restore the batch's key order so generation
    // (and therefore family order in the file) is deterministic.
    const keyOrder = new Map(keys.map((key, index) => [key, index]));
    const wmbRows = retainCoverage(await db
      .select()
      .from(trustWmb)
      .where(inArray(trustWmb.id, keys)), ctx.coverageEvidence, r => r.id)
      .sort((a, b) => (keyOrder.get(a.id) ?? 0) - (keyOrder.get(b.id) ?? 0));

    const workerIds = Array.from(new Set(wmbRows.map((r) => r.workerId)));
    const benefitIds = Array.from(new Set(wmbRows.map((r) => r.benefitId)));

    // Benefit Sirius IDs so multi-benefit plugins can tell which benefit a
    // unit came from.
    const benefitRows = benefitIds.length
      ? await db
          .select({ id: trustBenefits.id, siriusId: trustBenefits.siriusId })
          .from(trustBenefits)
          .where(inArray(trustBenefits.id, benefitIds))
      : [];
    const siriusByBenefitId = new Map(
      benefitRows.map((b) => [b.id, b.siriusId]),
    );
    // Dependent WMB rows for the batch's benefits/months, keyed to their
    // subscriber via the source relation's worker1. One batched query; the
    // exact (benefit, year, month) match happens in JS since a batch can in
    // principle span months.
    const years = Array.from(new Set(wmbRows.map((r) => r.year)));
    const months = Array.from(new Set(wmbRows.map((r) => r.month)));
    const depWmbRows =
      benefitIds.length && years.length
        ? await db
            .select({
              depWmbId: trustWmb.id,
              employerId: trustWmb.employerId,
              benefitId: trustWmb.benefitId,
              year: trustWmb.year,
              month: trustWmb.month,
              depWorkerId: trustWmb.workerId,
              sourceRelationId: trustWmb.sourceRelationId,
              relationId: workerRelations.id,
              subscriberWorkerId: workerRelations.worker1,
              relationSiriusId: optionsWorkerRelationType.siriusId,
              ...personColumns,
            })
            .from(trustWmb)
            .leftJoin(
              workerRelations,
              eq(trustWmb.sourceRelationId, workerRelations.id),
            )
            .leftJoin(
              optionsWorkerRelationType,
              eq(workerRelations.relationType, optionsWorkerRelationType.id),
            )
            .innerJoin(workers, eq(trustWmb.workerId, workers.id))
            .innerJoin(contacts, eq(workers.contactId, contacts.id))
            .leftJoin(optionsGender, eq(contacts.gender, optionsGender.id))
            .where(
              and(
                inArray(trustWmb.benefitId, benefitIds),
                inArray(trustWmb.year, years),
                inArray(trustWmb.month, months),
                inArray(workerRelations.worker1, workerIds),
                isNotNull(trustWmb.sourceRelationId),
              ),
            ).limit(COVERAGE_LIMITS.rows + 1)
        : [];
    if (depWmbRows.length > COVERAGE_LIMITS.rows) throw new Error("Dependent coverage exceeded its safe resource budget. No partial generation is available.");
    const relevantDeps = retainCoverage(depWmbRows, ctx.coverageEvidence, r => r.depWmbId).filter(dep => wmbRows.some(wmb =>
      dep.subscriberWorkerId === wmb.workerId && dep.benefitId === wmb.benefitId &&
      dep.year === wmb.year && dep.month === wmb.month));
    // Coverage start and COBRA class come from lifecycle events (see
    // coverage-starts.ts): each record below is an anchor, and the database
    // returns one row per anchor from that person's current coverage run.
    // A wizard run resolved them with its evidence; anything it did not
    // anchor (and every caller outside a wizard) is read here, once per batch.
    const known = ctx.coverageEvidence?.starts;
    const anchorIds = [...new Set([...wmbRows.map(r => r.id), ...relevantDeps.map(r => r.depWmbId)])];
    const unresolved = anchorIds.filter(id => !known?.has(id));
    const batchStarts = new Map((unresolved.length ? await readSegmentStarts(db, unresolved, ctx.coverageEvidence?.resolvedAnchorIds) : []).map(start => [start.id, start]));
    const segmentFor = (id: string) => requireSegmentStart(known?.get(id) ?? batchStarts.get(id), id);

    // Resolve alternate worker ID types ("Union ID" for S1 field_sirius_id2,
    // "External ID" for S1 field_sirius_id3) once per batch, matching
    // case-insensitively by name (as the S1 loader does), then fetch all
    // matching worker_ids rows for the batch's workers in a single query.
    const allWorkerIds = Array.from(
      new Set([...workerIds, ...relevantDeps.map((d) => d.depWorkerId)]),
    );
    const idTypeRows = allWorkerIds.length
      ? await db
          .select({ id: optionsWorkerIdType.id, name: optionsWorkerIdType.name })
          .from(optionsWorkerIdType)
      : [];
    let unionIdTypeId: string | null = null;
    let externalIdTypeId: string | null = null;
    for (const row of idTypeRows) {
      const lower = row.name.trim().toLowerCase();
      if (lower === "union id" && !unionIdTypeId) unionIdTypeId = row.id;
      if (lower === "external id" && !externalIdTypeId) externalIdTypeId = row.id;
    }
    const altTypeIds = [unionIdTypeId, externalIdTypeId].filter(
      (id): id is string => !!id,
    );
    const altIdRows =
      altTypeIds.length && allWorkerIds.length
        ? await db
            .select({
              workerId: workerIdsTable.workerId,
              typeId: workerIdsTable.typeId,
              value: workerIdsTable.value,
            })
            .from(workerIdsTable)
            .where(
              and(
                inArray(workerIdsTable.workerId, allWorkerIds),
                inArray(workerIdsTable.typeId, altTypeIds),
              ),
            )
        : [];
    const unionIdByWorker = new Map<string, string>();
    const externalIdByWorker = new Map<string, string>();
    for (const row of altIdRows) {
      if (unionIdTypeId && row.typeId === unionIdTypeId) {
        unionIdByWorker.set(row.workerId, row.value);
      }
      if (externalIdTypeId && row.typeId === externalIdTypeId) {
        externalIdByWorker.set(row.workerId, row.value);
      }
    }

    // subscriberWorkerId|benefitId|year-month → dependent rows.
    const depsBySubscriber = new Map<string, typeof depWmbRows>();
    for (const dep of relevantDeps) {
      if (!dep.relationId || !dep.subscriberWorkerId) {
        // Dangling source relation: the scan granted this row through a
        // relation that no longer exists, so it can't be attached to a
        // subscriber unit. Skip it rather than fail the batch.
        logger.warn(
          "EDI dependent WMB row has a dangling source relation; skipping",
          {
            service: "trust-provider-edi",
            wmbId: dep.depWmbId,
            sourceRelationId: dep.sourceRelationId,
          },
        );
        continue;
      }
      const key = `${dep.subscriberWorkerId}|${dep.benefitId}|${dep.year}-${dep.month}`;
      let list = depsBySubscriber.get(key);
      if (!list) depsBySubscriber.set(key, (list = []));
      list.push(dep);
    }

    async function primaryPostal(contactId: string): Promise<EdiPostal | null> {
      const [postal] = await db
        .select({
          street: contactPostal.street,
          street2: contactPostal.street2,
          city: contactPostal.city,
          state: contactPostal.state,
          postalCode: contactPostal.postalCode,
        })
        .from(contactPostal)
        .where(
          and(
            eq(contactPostal.contactId, contactId),
            eq(contactPostal.isActive, true),
            eq(contactPostal.isPrimary, true),
          ),
        );
      return postal ?? null;
    }
    async function primaryPhone(contactId: string): Promise<string | null> {
      const [phone] = await db
        .select({ phoneNumber: phoneNumbers.phoneNumber })
        .from(phoneNumbers)
        .where(
          and(
            eq(phoneNumbers.contactId, contactId),
            eq(phoneNumbers.isActive, true),
            eq(phoneNumbers.isPrimary, true),
          ),
        );
      return phone?.phoneNumber ?? null;
    }

    const units: EdiMemberUnit[] = [];
    for (const wmb of wmbRows) {
      const [subscriber] = await db
        .select(personColumns)
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .leftJoin(optionsGender, eq(contacts.gender, optionsGender.id))
        .where(eq(workers.id, wmb.workerId));
      if (!subscriber) continue;

      const subscriberPostal = await primaryPostal(subscriber.contactId);
      const subscriberPhone = await primaryPhone(subscriber.contactId);

      // Covered dependents: WMB rows for the same benefit and month whose
      // source relation points back at this subscriber. Deduped by
      // dependent worker (lowest wmb row id wins deterministically).
      const depKey = `${wmb.workerId}|${wmb.benefitId}|${wmb.year}-${wmb.month}`;
      const depRows = (depsBySubscriber.get(depKey) ?? [])
        .slice()
        .sort((a, b) => a.depWmbId.localeCompare(b.depWmbId) || String(a.relationId).localeCompare(String(b.relationId)));
      const dependents: EdiDependent[] = [];
      const seenDepWorkers = new Set<string>();
      for (const dep of depRows) {
        if (depRows.some(other => other.depWorkerId === dep.depWorkerId && other.sourceRelationId !== dep.sourceRelationId)) {
          throw new Error(`Correction required: ambiguous dependent ownership for person ${dep.depWorkerId}, benefit ${dep.benefitId}, coverage month ${dep.year}-${String(dep.month).padStart(2, "0")}. WMB rows ${depRows.filter(other => other.depWorkerId === dep.depWorkerId).map(other => other.depWmbId).join(", ")} belong to distinct family relations.`);
        }
        if (seenDepWorkers.has(dep.depWorkerId)) continue;
        const sameSource = depRows.filter(other => other.depWorkerId === dep.depWorkerId);
        if (new Set(sameSource.map(other => segmentFor(other.depWmbId).isCobra)).size > 1) {
          throw new Error(`Correction required: mixed COBRA/non-COBRA coverage for person ${dep.depWorkerId}, benefit ${dep.benefitId}, coverage month ${dep.year}-${String(dep.month).padStart(2, "0")}. WMB rows ${sameSource.map(other => other.depWmbId).join(", ")}. Correct the conflicting coverage records before regenerating; neither classification takes precedence.`);
        }
        seenDepWorkers.add(dep.depWorkerId);
        dependents.push(normalizeEdiPerson({
          ...segmentFor(dep.depWmbId),
          relationId: dep.relationId!,
          workerId: dep.depWorkerId,
          relationSiriusId: dep.relationSiriusId ?? null,
          ssn: dep.ssn,
          contactId: dep.contactId,
          workerSiriusId: dep.workerSiriusId,
          unionId: unionIdByWorker.get(dep.depWorkerId) ?? null,
          externalId: externalIdByWorker.get(dep.depWorkerId) ?? null,
          email: dep.email,
          givenName: dep.givenName,
          familyName: dep.familyName,
          middleName: dep.middleName,
          birthDate: dep.birthDate,
          genderCode: dep.genderCode,
          postal: await primaryPostal(dep.contactId),
          phoneNumber: await primaryPhone(dep.contactId),
        }));
      }

      units.push({
        wmb,
        benefitSiriusId: siriusByBenefitId.get(wmb.benefitId) ?? null,
        ...segmentFor(wmb.id),
        subscriber: normalizeEdiPerson({
          ...subscriber,
          workerId: wmb.workerId,
          unionId: unionIdByWorker.get(wmb.workerId) ?? null,
          externalId: externalIdByWorker.get(wmb.workerId) ?? null,
          postal: subscriberPostal,
          phoneNumber: subscriberPhone,
        }),
        dependents,
      });
    }
    recordMemberFamilies(units, ctx);
    return units;
  });
}

/** "Given Family" display name used in preview columns. */
export function displayName(p: {
  givenName: string | null;
  familyName: string | null;
}): string {
  return [p.givenName, p.familyName].filter(Boolean).join(" ");
}

/**
 * Return the worker SID required by a carrier file, or fail the report rather
 * than serializing null/blank/"null" into an external identifier column.
 */
export function requireWorkerSiriusId(
  person: Pick<EdiPerson, "workerSiriusId" | "contactId" | "givenName" | "familyName">,
  providerName: string,
): string {
  if (
    person.workerSiriusId == null ||
    !person.workerSiriusId.trim()
  ) {
    const name = displayName(person) || person.contactId;
    throw new Error(
      `${providerName} EDI report cannot be generated: worker "${name}" (${person.contactId}) has no Sirius ID.`,
    );
  }
  return person.workerSiriusId;
}

/** Common postal → row fields (street/city/state/5-digit zip). */
export function postalFields(postal: EdiPostal | null): {
  street: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
} {
  return {
    street: postal?.street ?? "",
    street2: postal?.street2 ?? "",
    city: postal?.city ?? "",
    state: postal?.state ?? "",
    zip: String(postal?.postalCode ?? "").replace(/\D/g, "").slice(0, 5),
  };
}
