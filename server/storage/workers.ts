import { deleteCoverageSpansForWorkers } from "./trust/coverage-span-invalidation";
import { getClient, onAfterCommit, runInTransaction } from './transaction-context';
import { stripWorkerData } from "./workers/row-projection";
import { workers, contacts, employers, workerHours, workerMshDenorm, workerWshDenorm, workerEmploymentDenorm, denorm, trustWmb, workerRelations, type Worker } from "@shared/schema";
import type { WorkerBenefitRoleFilters } from "@shared/worker-benefit-role-filters";
import type { WorkerDirectoryFilters } from "@shared/worker-directory-filters";
import type { WorkerExportGroup } from "@shared/worker-export";
import { eq, sql, and, or, ne, isNull, inArray, type SQL } from "drizzle-orm";
import type { ContactsStorage } from "./contacts";
import { type StorageLoggingConfig } from "./middleware/logging";

import { type ValidationError, createAsyncStorageValidator } from "./utils/validation";
import { parseSSN, validateSSN } from "@shared/utils/ssn";
import { isComponentEnabledSync } from "../services/component-cache";
import { provenanceCreatedDate } from "./system/entity-metadata-order";
import { eventBus, EventType } from "../services/event-bus";
import { tableExists } from "./utils";
import {
  WORKER_MATCH_CONFIG,
  compareMatchScores,
  indexableNameTokens,
  normalizeIdentity,
  scoreWorkerMatch,
  ssnBlockingKeys,
  type WorkerIdentityInput,
  type WorkerMatchConfig,
  type WorkerMatchScore,
} from "../services/worker-match";
import { getCommonNameTokens, loadWorkerMatchExtras, lockWorkerMatchIdentity, refreshWorkerMatchIndex } from "./workers/match-index";
import { SYSTEM_WORKER_ID_TYPES } from "@shared/worker-identity";
import { insertWorkerSsnHistory } from "./workers/ssn-identity";
import { affectedWorkerBenefitRoleHistoryWorkers, enqueueWorkerBenefitRoleHistoryInvalidations } from "./trust/worker-benefit-role-history-invalidation";



export const ssnValidate = createAsyncStorageValidator<{ ssn: string | null; workerId?: string; allowSsaRuleInvalid?: boolean }, never, { ssn: string | null }>(
  async (data) => {
    const errors: ValidationError[] = [];
    
    if (!data.ssn || !data.ssn.trim()) {
      return { ok: true, value: { ssn: null } };
    }
    
    const cleanSSN = data.ssn.trim();
    
    let parsedSSN: string;
    try {
      parsedSSN = parseSSN(cleanSSN);
    } catch (error) {
      errors.push({
        field: 'ssn',
        code: 'INVALID_FORMAT',
        message: error instanceof Error ? error.message : "Invalid SSN format"
      });
      return { ok: false, errors };
    }
    
    // SSA issuance rules (area 000/666/9xx, group 00, serial 0000). Callers
    // that ingest external feeds may opt out via allowSsaRuleInvalid to
    // accept well-formed 9-digit but SSA-rule-invalid values (e.g. ITINs).
    // Parse and duplicate checks always remain blocking.
    if (!data.allowSsaRuleInvalid) {
      const validation = validateSSN(parsedSSN);
      if (!validation.valid) {
        errors.push({
          field: 'ssn',
          code: 'INVALID_SSN',
          message: validation.error || "Invalid SSN"
        });
        return { ok: false, errors };
      }
    }
    
    if (data.workerId) {
      const client = getClient();
      const [existingWorker] = await client
        .select({ id: workers.id })
        .from(workers)
        .where(and(eq(workers.ssn, parsedSSN), ne(workers.id, data.workerId)));
      
      if (existingWorker) {
        errors.push({
          field: 'ssn',
          code: 'DUPLICATE_SSN',
          message: "This SSN is already assigned to another worker"
        });
        return { ok: false, errors };
      }
    }
    
    return { ok: true, value: { ssn: parsedSSN } };
  }
);

/** An incoming identity to find duplicate-worker candidates for. */
export interface WorkerMatchCandidateRow extends WorkerIdentityInput {
  /** Set when the identity IS an existing worker (self and not-duplicate pairs are skipped). */
  workerId?: string | null;
}

export type WorkerMatchCandidateOptions = {
  /** Calendar "today" for DOB validity (defaults to the site's today). */
  today?: string;
  /** Calibration override; defaults to WORKER_MATCH_CONFIG. */
  config?: WorkerMatchConfig;
  /**
   * Whole-database pair scan (the nightly duplicate report). Requires
   * `row.workerId`; only candidates whose id sorts AFTER that worker are
   * considered, so walking every worker scores each pair exactly once, and
   * every flagged candidate is returned (not just the top N).
   */
  pairScan?: boolean;
} & ({ scope: "all"; employerId?: undefined } | { scope: "employer"; employerId: string });

export interface WorkerMatchCandidate {
  workerId: string;
  siriusId: string | null;
  displayName: string | null;
  given: string | null;
  middle: string | null;
  family: string | null;
  birthDate: string | null;
  ssnLast4: string | null;
  score: WorkerMatchScore;
}

export interface WorkerEmployerSummary {
  workerId: string;
  employers: Array<{ id: string; name: string; isHome: boolean }>;
}

export interface WorkerContactExportRow {
  id: string;
  given: string | null;
  family: string | null;
  email: string | null;
  denorm_ms_ids: string[] | null;
  denorm_employer_ids: string[] | null;
  phone_number: string | null;
  address_street: string | null;
  address_street2?: string | null;
  address_city: string | null;
  address_state: string | null;
  address_postal_code: string | null;
}

export interface WorkerCurrentBenefits {
  workerId: string;
  benefits: Array<{ id: string; name: string; typeName: string | null; typeIcon: string | null; color: string | null; employerName: string | null }>;
}

export interface WorkerWithDetails {
  id: string;
  sirius_id: string | null;
  contact_id: string;
  ssn: string | null;
  denorm_ws_id: string | null;
  denorm_job_title: string | null;
  denorm_home_employer_id: string | null;
  denorm_employer_ids: string[] | null;
  contact_name: string | null;
  contact_email: string | null;
  given: string | null;
  middle: string | null;
  family: string | null;
  phone_number: string | null;
  is_primary: boolean | null;
  address_id: string | null;
  address_friendly_name: string | null;
  address_street: string | null;
  address_street2?: string | null;
  address_deliverability?: string | null;
  address_city: string | null;
  address_state: string | null;
  address_postal_code: string | null;
  work_status_name: string | null;
  address_country: string | null;
  address_is_primary: boolean | null;
  benefit_types: string[] | null;
  benefit_ids: string[] | null;
  benefits: Array<{ id: string; name: string; typeName: string; typeIcon: string | null; color: string | null }> | null;
}

export interface PaginatedWorkersResult {
  data: Array<Omit<WorkerWithDetails, "ssn">>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface WorkersExportParams extends WorkerBenefitRoleFilters, WorkerDirectoryFilters {
  exportGroups?: WorkerExportGroup[];
  includeSensitive?: boolean;
  ssnFilter?: import("../modules/workers/ssn-filter").WorkerSsnFilter;
  nameIdSearch?: string;
  contactSearch?: string;
  sortBy?: 'lastName' | 'firstName' | 'employer';
  sortOrder?: 'asc' | 'desc';
  employerId?: string;
  employerTypeId?: string;
  bargainingUnitId?: string;
  benefitId?: string;
  hasMultipleEmployers?: boolean;
  contactStatus?: 'all' | 'has_email' | 'missing_email' | 'has_phone' | 'missing_phone' | 'has_address' | 'missing_address' | 'complete' | 'incomplete';
  jobTitle?: string;
  memberStatusId?: string;
  representativeId?: string;
  includeBenefits?: boolean;
}

/** Opaque to the route; values follow the selected sort keys, including NULLs. */
export interface WorkerExportCursor {
  values: Array<string | null>;
}

export interface WorkerExportBatch {
  rows: WorkerWithDetails[];
  nextCursor: WorkerExportCursor | null;
}

export interface WorkersPaginationParams extends WorkerBenefitRoleFilters, WorkerDirectoryFilters {
  ssnFilter?: import("../modules/workers/ssn-filter").WorkerSsnFilter;
  page?: number;
  pageSize?: number;
  nameIdSearch?: string;
  contactSearch?: string;
  sortField?: 'name' | 'email';
  sortBy?: 'lastName' | 'firstName' | 'employer';
  sortOrder?: 'asc' | 'desc';
  // Filters
  employerId?: string;
  employerTypeId?: string;
  bargainingUnitId?: string;
  benefitId?: string;
  contactStatus?: 'all' | 'has_email' | 'missing_email' | 'has_phone' | 'missing_phone' | 'has_address' | 'missing_address' | 'complete' | 'incomplete';
  hasMultipleEmployers?: boolean;
  jobTitle?: string;
  memberStatusId?: string;
  representativeId?: string;
}

export interface WorkerSearchResult {
  workers: Array<{ id: string; siriusId: string | null; displayName: string }>;
  total: number;
}

/**
 * A worker resolved down to the single phone number an SMS to them would
 * actually go to: their contact's ACTIVE PRIMARY number. Workers with no such
 * number are simply absent, so a caller pre-filtering recipients never has to
 * guess which of several numbers the send layer would pick.
 */
export interface WorkerSmsContact {
  workerId: string;
  contactId: string;
  phoneNumber: string;
}

export interface WorkerStorage {
  getAllWorkers(): Promise<Worker[]>;
  /**
   * Backfill anti-join: worker ids that have no `denorm` row for the given
   * config, capped at `limit`. Read-only; used by the denorm backfill sweep to
   * discover workers that still need a (stale) denorm row enqueued.
   */
  findIdsMissingDenorm(configId: string, limit: number): Promise<string[]>;
  /**
   * Widow anti-join (the mirror of {@link findIdsMissingDenorm}): entity ids of
   * `denorm` rows for the given config whose worker no longer exists, capped at
   * `limit`. Read-only; used by the denorm backfill sweep to discover orphaned
   * denorm rows to delete.
   */
  findDenormWidowIds(configId: string, limit: number): Promise<string[]>;
  searchWorkers(query: string, limit?: number): Promise<WorkerSearchResult>;
  getWorkersWithDetails(): Promise<WorkerWithDetails[]>;
  getWorkersWithDetailsPaginated(params: WorkersPaginationParams): Promise<PaginatedWorkersResult>;
  /** Keyset traversal; no transaction/connection is held between batches.
   * A concurrent edit to a sort/filter key can move a row across the cursor;
   * rows with unchanged keys are visited once in deterministic order. */
  getWorkersForExportBatch(params: WorkersExportParams, cursor: WorkerExportCursor | null, limit: number): Promise<WorkerExportBatch>;
  getAllMatchingContactIds(params: Omit<WorkersPaginationParams, 'page' | 'pageSize' | 'sortField'>): Promise<string[]>;
  getWorkersEmployersSummary(): Promise<WorkerEmployerSummary[]>;
  getContactExportDataByIds(workerIdsList: string[]): Promise<WorkerContactExportRow[]>;
  getWorkersCurrentBenefits(month?: number, year?: number): Promise<WorkerCurrentBenefits[]>;
  getWorker(id: string): Promise<Worker | undefined>;
  // Generic, feature-agnostic accessors for the worker's `data` jsonb blob.
  // These know nothing about any particular feature's JSON path; the only
  // legitimate writer is a validated, feature-specific storage namespace that
  // performs an atomic read-modify-write. Do NOT use as a general escape hatch.
  getData(id: string): Promise<Record<string, unknown>>;
  setData(id: string, data: Record<string, unknown>): Promise<void>;
  getWorkerDisplayName(id: string | undefined | null): Promise<string>;
  getWorkerDisplayNames(ids: string[]): Promise<Map<string, string>>;
  getWorkerBySSN(ssn: string): Promise<Worker | undefined>;
  getWorkerIdsBySiriusId(siriusId: string): Promise<string[]>;
  /**
   * Bulk variant of `getWorkerBySSN`: resolve many SSNs in ONE query.
   * Returns a map keyed by the normalized 9-digit SSN. SSNs that fail to
   * parse or match nothing are simply absent from the map (same semantics
   * as the single lookup returning undefined). Used by feed wizards to
   * prefetch worker rows instead of issuing one query per file row.
   */
  getWorkersBySSNs(ssns: string[]): Promise<Map<string, Worker>>;
  /**
   * Duplicate-worker candidates for an incoming identity (build spec A6):
   * one blocking query (same DOB, SSN within one digit, shared uncommon name
   * token), capped at WORKER_MATCH_CONFIG.candidateCap, scored by the match
   * library and returned best first — only flagged outcomes, at most topN.
   * `scope: "employer"` limits candidates to workers with hours at that
   * employer. When `row.workerId` names an existing worker, that worker and
   * every pair recorded in worker_not_duplicate with it are skipped.
   */
  findWorkerMatchCandidates(
    row: WorkerMatchCandidateRow,
    options: WorkerMatchCandidateOptions,
  ): Promise<WorkerMatchCandidate[]>;
  /**
   * Legacy entry point of the upload Verify New Workers step, kept as a thin
   * wrapper over findWorkerMatchCandidates (employer-scoped when an employer
   * is given) until that step moves to the match library directly.
   */
  findPotentialSsnMatches(criteria: {
    given?: string | null;
    family?: string | null;
    birthDate?: string | null;
    employerId?: string | null;
  }): Promise<Array<{
    id: string;
    siriusId: string | null;
    displayName: string | null;
    given: string | null;
    family: string | null;
    birthDate: string | null;
    ssnLast4: string | null;
  }>>;
  getWorkerByContactEmail(email: string): Promise<Worker | undefined>;
  getWorkersByContactEmail(email: string): Promise<Worker[]>;
  getWorkerByContactId(contactId: string): Promise<Worker | undefined>;
  /**
   * Worker ids whose contact has this exact given/family pair after trimming
   * and case-folding. Returns every match so identity callers can reject
   * ambiguous names instead of choosing arbitrarily.
   */
  getWorkerIdsByExactName(given: string, family: string): Promise<string[]>;
  /**
   * Contact and textable number for many workers in one query, for callers
   * assembling an SMS recipient list from worker ids alone. Workers with no
   * contact or no active primary number are left out rather than coming back
   * unreachable. Unordered; key off `workerId`.
   */
  getSmsContactsByWorkerIds(workerIdsList: string[]): Promise<WorkerSmsContact[]>;
  getWorkersByHomeEmployerId(employerId: string): Promise<Array<{
    id: string;
    siriusId: string | null;
    contactId: string;
    displayName: string | null;
    given: string | null;
    family: string | null;
  }>>;
  createWorker(name: string): Promise<Worker>;
  createWorkerWithNameParts(parts: { given: string | null; family: string | null; displayName: string }): Promise<Worker>;
  // Update methods that delegate to contact storage (contact storage already has logging)
  updateWorkerContactName(workerId: string, name: string): Promise<Worker | undefined>;
  updateWorkerContactNameComponents(workerId: string, components: {
    title?: string;
    given?: string;
    middle?: string;
    family?: string;
    generational?: string;
    credentials?: string;
  }): Promise<Worker | undefined>;
  updateWorkerContactEmail(workerId: string, email: string): Promise<Worker | undefined>;
  updateWorkerContactBirthDate(workerId: string, birthDate: string | null): Promise<Worker | undefined>;
  updateWorkerContactGender(workerId: string, gender: string | null, genderNota: string | null): Promise<Worker | undefined>;
  updateWorkerSSN(workerId: string, ssn: string, options?: {
    allowSsaRuleInvalid?: boolean;
    /** SSN history reason (default "edited"; uploads pass "upload"). */
    reason?: "edited" | "upload";
    employerId?: string | null;
  }): Promise<Worker | undefined>;
  updateWorkerBargainingUnit(workerId: string, bargainingUnitId: string | null): Promise<Worker | undefined>;
  deleteWorker(id: string): Promise<boolean>;
  updateWorkerBargainingUnit(workerId: string, bargainingUnitId: string | null): Promise<Worker | undefined>;
  // Worker benefits methods
  getMemberStatusCodesByIndustry(industryId: string, workerIdsList: string[]): Promise<Array<{ workerId: string; code: string }>>;
}

export interface InternalSearchParams extends WorkerDirectoryFilters {
  exportGroups?: WorkerExportGroup[];
  includeSensitive?: boolean;
  ssnFilter?: import("../modules/workers/ssn-filter").WorkerSsnFilter;
  isSubscriber?: WorkerBenefitRoleFilters["isSubscriber"];
  isDependent?: WorkerBenefitRoleFilters["isDependent"];
  subscriberSinceFrom?: WorkerBenefitRoleFilters["subscriberSinceFrom"];
  subscriberSinceThrough?: WorkerBenefitRoleFilters["subscriberSinceThrough"];
  dependentSinceFrom?: WorkerBenefitRoleFilters["dependentSinceFrom"];
  dependentSinceThrough?: WorkerBenefitRoleFilters["dependentSinceThrough"];
  nameIdSearch?: string;
  contactSearch?: string;
  sortOrder?: 'asc' | 'desc';
  sortBy?: 'lastName' | 'firstName' | 'employer';
  employerId?: string;
  employerTypeId?: string;
  bargainingUnitId?: string;
  benefitId?: string;
  benefitIds?: string[];
  contactStatus?: string;
  hasMultipleEmployers?: boolean;
  jobTitle?: string;
  memberStatusId?: string;
  memberStatusIds?: string[];
  representativeId?: string;
  includeBenefits?: boolean;
  page?: number;
  pageSize?: number;
  exportCursor?: WorkerExportCursor | null;
  exportLimit?: number;
}

function exportKeyAfter(
  keys: ReturnType<typeof sql>[],
  cursor: WorkerExportCursor | null,
  descending: boolean,
  nullsLast: boolean[],
): ReturnType<typeof sql> {
  if (!cursor) return sql``;
  if (cursor.values.length !== keys.length) throw new Error("Invalid worker export cursor");
  const equal = (index: number) => sql`${keys[index]} IS NOT DISTINCT FROM ${cursor.values[index]}`;
  const after = (index: number) => {
    const value = cursor.values[index];
    // PostgreSQL's default is ASC NULLS LAST and DESC NULLS FIRST;
    // employer name explicitly uses NULLS LAST in both directions.
    if (value === null) return nullsLast[index] ? sql`FALSE` : sql`${keys[index]} IS NOT NULL`;
    return sql`(${keys[index]} ${descending ? sql`<` : sql`>`} ${value}
      OR ${nullsLast[index] ? sql`${keys[index]} IS NULL` : sql`FALSE`})`;
  };
  let predicate = after(keys.length - 1);
  for (let i = keys.length - 2; i >= 0; i--) {
    predicate = sql`(${after(i)} OR (${equal(i)} AND ${predicate}))`;
  }
  return sql`AND ${predicate}`;
}

interface InternalSearchResult {
  rows: WorkerWithDetails[];
  total?: number;
}

function _buildContactStatusCondition(contactStatus: string | undefined) {
  if (!contactStatus || contactStatus === 'all') return sql``;
  switch (contactStatus) {
    case 'has_email':
      return sql`AND c.email IS NOT NULL AND c.email != ''`;
    case 'missing_email':
      return sql`AND (c.email IS NULL OR c.email = '')`;
    case 'has_phone':
      return sql`AND EXISTS (SELECT 1 FROM contact_phone cp WHERE cp.contact_id = c.id)`;
    case 'missing_phone':
      return sql`AND NOT EXISTS (SELECT 1 FROM contact_phone cp WHERE cp.contact_id = c.id)`;
    case 'has_address':
      return sql`AND EXISTS (SELECT 1 FROM contact_postal ca WHERE ca.contact_id = c.id AND ca.is_active = true)`;
    case 'missing_address':
      return sql`AND NOT EXISTS (SELECT 1 FROM contact_postal ca WHERE ca.contact_id = c.id AND ca.is_active = true)`;
    case 'complete':
      return sql`AND c.email IS NOT NULL AND c.email != '' 
        AND EXISTS (SELECT 1 FROM contact_phone cp WHERE cp.contact_id = c.id)
        AND EXISTS (SELECT 1 FROM contact_postal ca WHERE ca.contact_id = c.id AND ca.is_active = true)`;
    case 'incomplete':
      return sql`AND (
        (c.email IS NULL OR c.email = '')
        OR NOT EXISTS (SELECT 1 FROM contact_phone cp WHERE cp.contact_id = c.id)
        OR NOT EXISTS (SELECT 1 FROM contact_postal ca WHERE ca.contact_id = c.id AND ca.is_active = true)
      )`;
    default:
      return sql``;
  }
}

function periodValue(period: string): number {
  const [year, month] = period.split("-").map(Number);
  return year * 12 + month;
}

/** Shared list/report population, against workers w and contacts c. */
export function buildWorkerPopulationCondition(params: InternalSearchParams, benefitWindow?: { fromMonth: string | null; throughMonth: string | null }) {
  const nameIdSearch = params.nameIdSearch?.trim() ?? '';
  const contactSearch = params.contactSearch?.trim() ?? '';
  const {
    employerId,
    employerTypeId,
    bargainingUnitId,
    benefitId,
    contactStatus,
    hasMultipleEmployers,
    jobTitle,
    memberStatusId,
    representativeId,
    isSubscriber,
    isDependent,
    subscriberSinceFrom,
    subscriberSinceThrough,
    dependentSinceFrom,
    dependentSinceThrough,
  } = params;

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const benefitsEnabled = isComponentEnabledSync('trust.benefits');
  const bargainingUnitsEnabled = isComponentEnabledSync('bargainingunits');
  const politicalEnabled = isComponentEnabledSync('sitespecific.btu.political');

  // Two-field search (mirrors the BTU deployment's split-search change):
  // "Name/ID" terms match name fields, the Sirius ID, and enabled worker-ID
  // values; "Contact" terms match email, phone, and postal address fields.
  // Both fields can be used together (AND). Every term within a field must
  // match (AND), each term against any of that field's columns (OR).
  const buildTermsCondition = (raw: string, buildTerm: (term: string) => ReturnType<typeof sql>) => {
    if (!raw) return sql``;
    const terms = raw.toLowerCase().split(/\s+/).filter(t => t.length > 0);
    if (terms.length === 0) return sql``;
    let combined = buildTerm(terms[0]);
    for (let i = 1; i < terms.length; i++) {
      combined = sql`${combined} AND ${buildTerm(terms[i])}`;
    }
    return sql`AND (${combined})`;
  };

  const nameIdSearchCondition = buildTermsCondition(nameIdSearch, (term) => {
    const pattern = `%${term}%`;
    return sql`(
      LOWER(c.display_name) LIKE ${pattern}
      OR LOWER(c.given) LIKE ${pattern}
      OR LOWER(c.family) LIKE ${pattern}
      OR CAST(w.sirius_id AS TEXT) LIKE ${pattern}
      OR EXISTS (
        SELECT 1 FROM worker_ids wid
        INNER JOIN options_worker_id_type widt ON wid.type_id = widt.id
        WHERE wid.worker_id = w.id
          AND (widt.data->>'showOnLists')::boolean = true
          AND LOWER(wid.value) LIKE ${pattern}
      )
    )`;
  });

  const contactSearchCondition = buildTermsCondition(contactSearch, (term) => {
    const pattern = `%${term}%`;
    const digitsOnly = term.replace(/\D/g, '');
    const phonePattern = digitsOnly.length >= 3 ? `%${digitsOnly}%` : null;
    return sql`(
      LOWER(c.email) LIKE ${pattern}
      OR EXISTS (
        SELECT 1 FROM contact_phone cp
        WHERE cp.contact_id = c.id
          AND cp.is_active = true
          AND (
            LOWER(cp.phone_number) LIKE ${pattern}
            ${phonePattern ? sql`OR REGEXP_REPLACE(cp.phone_number, '[^0-9]', '', 'g') LIKE ${phonePattern}` : sql``}
          )
      )
      OR EXISTS (
        SELECT 1 FROM contact_postal cpo
        WHERE cpo.contact_id = c.id
          AND cpo.is_active = true
          AND (
            LOWER(cpo.street) LIKE ${pattern}
            OR LOWER(cpo.city) LIKE ${pattern}
            OR LOWER(cpo.state) LIKE ${pattern}
            OR cpo.postal_code LIKE ${pattern}
          )
      )
    )`;
  });

  const ssnCondition = params.ssnFilter
    ? params.ssnFilter.mode === "full"
      ? sql`AND regexp_replace(w.ssn, '[^0-9]', '', 'g') = ${params.ssnFilter.digits}`
      : sql`AND right(regexp_replace(w.ssn, '[^0-9]', '', 'g'), 4) = ${params.ssnFilter.digits}`
    : sql``;
  const searchCondition = sql`${nameIdSearchCondition} ${contactSearchCondition} ${ssnCondition}`;

  const selectedEmployers = params.employerIds?.length ? params.employerIds : employerId && employerId !== "all" ? [employerId] : [];
  const selectedEmploymentStatuses = params.employmentStatusIds ?? [];
  const idList = (ids: string[]) => sql.join(ids.map(id => sql`${id}`), sql`, `);
  // The employment payload has no status: test the latest hours row for the
  // selected employer, never an older row or a different employer's status.
  const employerCondition = selectedEmployers.length
    ? sql`AND EXISTS (
        SELECT 1 FROM (
          SELECT DISTINCT ON (wh.employer_id) wh.employer_id, wh.employment_status_id
          FROM worker_hours wh
          WHERE wh.worker_id = w.id AND wh.employer_id IN (${idList(selectedEmployers)})
          ORDER BY wh.employer_id, wh.year DESC, wh.month DESC, wh.day DESC, wh.id DESC
        ) latest
        LEFT JOIN options_employment_status es ON es.id = latest.employment_status_id
        WHERE ${params.employmentMode === "current" ? sql`es.employed = true`
          : (params.employmentMode === "custom" || !params.employmentMode) && selectedEmploymentStatuses.length
            ? sql`(latest.employment_status_id IN (${idList(selectedEmploymentStatuses)})
                ${selectedEmploymentStatuses.includes("none") ? sql`OR latest.employment_status_id IS NULL` : sql``})`
            : sql`true`}
      )`
    : sql``;

  const employerTypeCondition = employerTypeId
    ? sql`AND EXISTS (
        SELECT 1 FROM worker_employment_denorm wed
        JOIN employers e ON e.id = wed.employer_id
        WHERE wed.worker_id = w.id
        AND e.type_id = ${employerTypeId}
      )`
    : sql``;

  const selectedUnits = params.bargainingUnitIds?.length ? params.bargainingUnitIds : bargainingUnitId && bargainingUnitId !== "all" ? [bargainingUnitId] : [];
  const bargainingUnitCondition = (selectedUnits.length && bargainingUnitsEnabled)
    ? sql`AND (w.bargaining_unit_id IN (${idList(selectedUnits)})
        ${selectedUnits.includes("none") ? sql`OR w.bargaining_unit_id IS NULL` : sql``})`
    : sql``;

  const selectedBenefits = params.benefitIds?.length ? params.benefitIds : benefitId && benefitId !== "all" ? [benefitId] : [];
  const benefitCondition = (selectedBenefits.length && benefitsEnabled)
    ? sql`AND EXISTS (
        SELECT 1 FROM trust_wmb wmb
        WHERE wmb.worker_id = w.id
        AND wmb.benefit_id IN (${sql.join(selectedBenefits.map(id => sql`${id}`), sql`, `)})
        ${benefitWindow ? sql`
          ${benefitWindow.fromMonth ? sql`AND (wmb.year, wmb.month) >= (${Number(benefitWindow.fromMonth.slice(0, 4))}, ${Number(benefitWindow.fromMonth.slice(5, 7))})` : sql``}
          ${benefitWindow.throughMonth ? sql`AND (wmb.year, wmb.month) <= (${Number(benefitWindow.throughMonth.slice(0, 4))}, ${Number(benefitWindow.throughMonth.slice(5, 7))})` : sql``}
        ` : sql`AND wmb.month = ${currentMonth} AND wmb.year = ${currentYear}`}
      )`
    : sql``;

  const contactStatusCondition = _buildContactStatusCondition(contactStatus);

  const multipleEmployersCondition = hasMultipleEmployers
    ? sql`AND (SELECT COUNT(*) FROM worker_employment_denorm wed WHERE wed.worker_id = w.id) > 1`
    : sql``;

  const jobTitleCondition = jobTitle
    ? sql`AND EXISTS (
        SELECT 1 FROM worker_employment_denorm wed
        WHERE wed.worker_id = w.id AND wed.home = true
        AND LOWER(wed.job_title) LIKE ${`%${jobTitle.toLowerCase()}%`}
      )`
    : sql``;

  const selectedStatuses = params.memberStatusIds?.length ? params.memberStatusIds : memberStatusId && memberStatusId !== "all" ? [memberStatusId] : [];
  const memberStatusCondition = selectedStatuses.length && isComponentEnabledSync("cardcheck")
    ? sql`AND (
      ${selectedStatuses.includes('none') ? sql`NOT EXISTS (SELECT 1 FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id)` : sql`false`}
      OR EXISTS (SELECT 1 FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id
        AND wmd.ms_id IN (${sql.join(selectedStatuses.map(id => sql`${id}`), sql`, `)}))
    )`
    : sql``;

  const selectedRepresentatives = params.representativeIds?.length ? params.representativeIds : representativeId && representativeId !== "all" ? [representativeId] : [];
  const representativeCondition = (selectedRepresentatives.length && politicalEnabled)
    ? sql`AND EXISTS (
        SELECT 1 FROM sitespecific_btu_political_worker_reps pwr
        WHERE pwr.worker_id = w.id
        AND pwr.official_id IN (${idList(selectedRepresentatives)})
      )`
    : sql``;

  const workStatusCondition = params.workStatusIds?.length || params.workStatusActive
    ? sql`AND (
        ${params.workStatusIds?.length ? sql`(
          EXISTS (SELECT 1 FROM worker_wsh_denorm ws WHERE ws.worker_id = w.id AND ws.ws_id IN (${idList(params.workStatusIds)}))
          ${params.workStatusIds.includes("none") ? sql`OR NOT EXISTS (SELECT 1 FROM worker_wsh_denorm ws WHERE ws.worker_id = w.id)` : sql``}
        )` : sql`true`}
        AND ${params.workStatusActive ? sql`(
          ${params.workStatusActive === "no" ? sql`NOT` : sql``} EXISTS (
            SELECT 1 FROM worker_wsh_denorm ws JOIN options_worker_ws opt ON opt.id = ws.ws_id
            WHERE ws.worker_id = w.id AND opt.data->>'isActive' = 'true'
          ))` : sql`true`}
      )`
    : sql``;

  const stewardCondition = params.isSteward && isComponentEnabledSync("worker.steward")
    ? sql`AND ${params.isSteward === "no" ? sql`NOT` : sql``} EXISTS (
        SELECT 1 FROM worker_steward_assignments sa WHERE sa.worker_id = w.id
      )`
    : sql``;
  const fieldRepCondition = params.fieldRepIds?.length && isComponentEnabledSync("sitespecific.btu")
    ? sql`AND EXISTS (
        SELECT 1 FROM btu_territory_workers tw
        JOIN btu_territory_reps tr ON tr.territory_id = tw.territory_id
        WHERE tw.worker_id = w.id AND tr.contact_id IN (${idList(params.fieldRepIds)})
      )`
    : sql``;

  // The role-history denorm is a one-row worker summary. Use an EXISTS
  // predicate rather than a join so the list, count, IDs, and export paths all
  // retain one row per worker. In particular, "no" means an explicit false
  // summary value; a missing summary row must not count as false.
  const roleFilterEnabled =
    benefitsEnabled &&
    ((isSubscriber === "yes" || isSubscriber === "no") ||
      (isDependent === "yes" || isDependent === "no") ||
      subscriberSinceFrom !== undefined ||
      subscriberSinceThrough !== undefined ||
      dependentSinceFrom !== undefined ||
      dependentSinceThrough !== undefined);
  const roleSubscriberCondition =
    isSubscriber === "yes" || isSubscriber === "no"
      ? sql`AND wbrh.subscriber = ${isSubscriber === "yes"}`
      : sql``;
  const roleDependentCondition =
    isDependent === "yes" || isDependent === "no"
      ? sql`AND wbrh.dependent = ${isDependent === "yes"}`
      : sql``;
  const subscriberPeriod = sql`wbrh.subscriber_year * 12 + wbrh.subscriber_month`;
  const dependentPeriod = sql`wbrh.dependent_year * 12 + wbrh.dependent_month`;
  const subscriberSinceCondition = sql`
    ${subscriberSinceFrom !== undefined
      ? sql`AND ${subscriberPeriod} >= ${periodValue(subscriberSinceFrom)}`
      : sql``}
    ${subscriberSinceThrough !== undefined
      ? sql`AND ${subscriberPeriod} <= ${periodValue(subscriberSinceThrough)}`
      : sql``}
  `;
  const dependentSinceCondition = sql`
    ${dependentSinceFrom !== undefined
      ? sql`AND ${dependentPeriod} >= ${periodValue(dependentSinceFrom)}`
      : sql``}
    ${dependentSinceThrough !== undefined
      ? sql`AND ${dependentPeriod} <= ${periodValue(dependentSinceThrough)}`
      : sql``}
  `;
  const roleCondition = roleFilterEnabled
    ? sql`AND EXISTS (
        SELECT 1
        FROM worker_benefit_role_history_denorm wbrh
        WHERE wbrh.worker_id = w.id
        ${roleSubscriberCondition}
        ${roleDependentCondition}
        ${subscriberSinceCondition}
        ${dependentSinceCondition}
      )`
    : sql``;

  return sql`${searchCondition} ${employerCondition} ${employerTypeCondition} ${bargainingUnitCondition} ${benefitCondition} ${contactStatusCondition} ${multipleEmployersCondition} ${jobTitleCondition} ${memberStatusCondition} ${representativeCondition} ${workStatusCondition} ${stewardCondition} ${fieldRepCondition} ${roleCondition}`;
}

async function _searchWorkers(params: InternalSearchParams): Promise<InternalSearchResult> {
  const client = getClient();
  const sortOrder = params.sortOrder ?? 'asc';
  const sortBy = params.sortBy ?? 'lastName';
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const benefitsEnabled = isComponentEnabledSync('trust.benefits');
  const bargainingUnitsEnabled = isComponentEnabledSync('bargainingunits');
  const allConditions = buildWorkerPopulationCondition(params);

  const isPaginated = params.page !== undefined && params.pageSize !== undefined;
  const isExportBatch = params.exportLimit !== undefined;
  const selectedOutput = (group: WorkerExportGroup) => !isExportBatch || !params.exportGroups || params.exportGroups.includes(group);
  const contactOutput = selectedOutput("contact");
  const employmentOutput = selectedOutput("employment");
  const membershipOutput = selectedOutput("membership");
  let total: number | undefined;

  if (isPaginated) {
    const countResult = await client.execute(sql`
      SELECT COUNT(*) as total
      FROM workers w
      INNER JOIN contacts c ON w.contact_id = c.id
      WHERE 1=1 ${allConditions}
    `);
    total = parseInt((countResult.rows[0] as any).total, 10);
  }

  const orderDirection = sortOrder === 'desc' ? sql`DESC` : sql`ASC`;

  let orderByClause;
  if (sortBy === 'firstName') {
    orderByClause = sql`ORDER BY c.given ${orderDirection}, c.family ${orderDirection}, w.id ${orderDirection}`;
  } else if (sortBy === 'employer') {
    orderByClause = sql`ORDER BY (
      SELECT MIN(e.name) FROM employers e
      JOIN worker_employment_denorm wed ON e.id = wed.employer_id
      WHERE wed.worker_id = w.id
    ) ${orderDirection} NULLS LAST, c.family ${orderDirection}, c.given ${orderDirection}, w.id ${orderDirection}`;
  } else {
    orderByClause = sql`ORDER BY c.family ${orderDirection}, c.given ${orderDirection}, w.id ${orderDirection}`;
  }

  const employerSort = sql`(
    SELECT MIN(e.name) FROM employers e
    JOIN worker_employment_denorm wed ON e.id = wed.employer_id
    WHERE wed.worker_id = w.id
  )`;
  const exportKeys = sortBy === 'employer'
    ? [employerSort, sql`c.family`, sql`c.given`, sql`w.id`]
    : sortBy === 'firstName'
      ? [sql`c.given`, sql`c.family`, sql`w.id`]
      : [sql`c.family`, sql`c.given`, sql`w.id`];
  const exportNullsLast = exportKeys.map((_, i) => sortBy === 'employer' && i === 0 ? true : sortOrder !== 'desc');
  const keyAlias = (i: number) => sql.raw(`sort${i}`);
  const exportSelection = isExportBatch ? sql`
    WITH selected AS MATERIALIZED (
      SELECT w.id, ${sql.join(exportKeys.map((key, i) => sql`${key} AS ${keyAlias(i)}`), sql`, `)}
      FROM workers w
      INNER JOIN contacts c ON w.contact_id = c.id
      WHERE 1=1 ${allConditions}
      ${exportKeyAfter(exportKeys, params.exportCursor ?? null, sortOrder === 'desc', exportNullsLast)}
      ORDER BY ${sql.join(exportKeys.map((_, i) =>
        sql`${keyAlias(i)} ${orderDirection} ${exportNullsLast[i] ? sql`NULLS LAST` : sql`NULLS FIRST`}`), sql`, `)}
      LIMIT ${params.exportLimit}
    )
  ` : sql``;
  const exportSortColumns = isExportBatch
    ? sql`, ${sql.join(exportKeys.map((_, i) => sql`selected.${keyAlias(i)} AS ${sql.raw(`export_sort${i}`)}`), sql`, `)}`
    : sql``;
  const exportJoin = isExportBatch ? sql`INNER JOIN selected ON selected.id = w.id` : sql``;
  const exportOrder = isExportBatch
    ? sql`ORDER BY ${sql.join(exportKeys.map((_, i) =>
      sql`selected.${keyAlias(i)} ${orderDirection} ${exportNullsLast[i] ? sql`NULLS LAST` : sql`NULLS FIRST`}`), sql`, `)}`
    : orderByClause;

  const bargainingUnitColumns = bargainingUnitsEnabled && membershipOutput
    ? sql`bu.sirius_id as bargaining_unit_code, bu.name as bargaining_unit_name,`
    : sql`NULL::integer as bargaining_unit_code, NULL::text as bargaining_unit_name,`;

  const bargainingUnitJoin = bargainingUnitsEnabled && membershipOutput
    ? sql`LEFT JOIN bargaining_units bu ON w.bargaining_unit_id = bu.id`
    : sql``;

  const benefitColumns = benefitsEnabled && params.includeBenefits !== false
    ? sql`
        COALESCE(
          (
            SELECT json_agg(DISTINCT bt.name)
            FROM trust_wmb wmb
            INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
            INNER JOIN options_trust_benefit_type bt ON tb.benefit_type = bt.id
            WHERE wmb.worker_id = w.id
              AND tb.is_active = true
              AND wmb.month = ${currentMonth}
              AND wmb.year = ${currentYear}
          ),
          '[]'::json
        ) as benefit_types,
        COALESCE(
          (
            SELECT json_agg(DISTINCT wmb.benefit_id)
            FROM trust_wmb wmb
            INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
            WHERE wmb.worker_id = w.id
              AND tb.is_active = true
              AND wmb.month = ${currentMonth}
              AND wmb.year = ${currentYear}
          ),
          '[]'::json
        ) as benefit_ids,
        COALESCE(
          (
            SELECT json_agg(obj ORDER BY seq NULLS LAST, nm)
            FROM (
              SELECT DISTINCT
                jsonb_build_object(
                  'id', tb.id,
                  'name', tb.name,
                  'typeName', bt.name,
                  'typeIcon', bt.data->>'icon',
                  'color', color_option.color
                ) AS obj,
                bt.sequence AS seq,
                tb.name AS nm
              FROM trust_wmb wmb
              INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
              INNER JOIN options_trust_benefit_type bt ON tb.benefit_type = bt.id
              LEFT JOIN options_color color_option ON tb.color_option_id = color_option.id
              WHERE wmb.worker_id = w.id
                AND tb.is_active = true
                AND tb.show_on_worker_list = true
                AND wmb.month = ${currentMonth}
                AND wmb.year = ${currentYear}
            ) sub
          ),
          '[]'::json
        ) as benefits`
    : sql`
        '[]'::json as benefit_types,
        '[]'::json as benefit_ids,
        '[]'::json as benefits`;

  const paginationClause = isPaginated
    ? sql`LIMIT ${params.pageSize} OFFSET ${(params.page! - 1) * params.pageSize!}`
    : sql``;

  const result = await client.execute(sql`
    ${exportSelection}
    SELECT 
      w.id,
      w.sirius_id,
      w.contact_id,
      ${isExportBatch && (!params.includeSensitive || params.ssnFilter) ? sql`NULL::text` : sql`w.ssn`} AS ssn,
      wwd.ws_id AS denorm_ws_id,
      ${employmentOutput ? sql`(SELECT wed.job_title FROM worker_employment_denorm wed WHERE wed.worker_id = w.id AND wed.home = true LIMIT 1)` : sql`NULL::text`} AS denorm_job_title,
      ${employmentOutput ? sql`(SELECT wed.employer_id FROM worker_employment_denorm wed WHERE wed.worker_id = w.id AND wed.home = true LIMIT 1)` : sql`NULL::varchar`} AS denorm_home_employer_id,
      ${employmentOutput ? sql`(SELECT array_agg(wed.employer_id) FROM worker_employment_denorm wed WHERE wed.worker_id = w.id)` : sql`NULL::varchar[]`} AS denorm_employer_ids,
      ${membershipOutput ? sql`(SELECT array_agg(wmd.ms_id) FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id)` : sql`NULL::varchar[]`} AS denorm_ms_ids,
      w.bargaining_unit_id,
      c.display_name as contact_name,
      ${contactOutput ? sql`c.email` : sql`NULL::text`} as contact_email,
      c.given,
      c.middle,
      c.family,
      p.phone_number,
      p.is_primary,
      a.id as address_id,
      a.friendly_name as address_friendly_name,
      a.street as address_street,
      a.street2 as address_street2,
      a.deliverability_status as address_deliverability,
      a.city as address_city,
      a.state as address_state,
      a.postal_code as address_postal_code,
      a.country as address_country,
      a.is_primary as address_is_primary,
      ws.name as work_status_name,
      ${bargainingUnitColumns}
      ${benefitColumns}
      ${exportSortColumns}
    FROM workers w
    ${exportJoin}
    INNER JOIN contacts c ON w.contact_id = c.id
    LEFT JOIN worker_wsh_denorm wwd ON wwd.worker_id = w.id
    LEFT JOIN options_worker_ws ws ON ws.id = wwd.ws_id
    ${bargainingUnitJoin}
    -- Primary first, then oldest, for both laterals. "Oldest" now comes from
    -- the record's provenance created date — seeded from the retired
    -- created_at columns these used to read — so each list row shows the same
    -- number and address it did before. A record whose provenance has not
    -- landed sorts last rather than first, and the id keeps the order total.
    LEFT JOIN LATERAL (
      SELECT cp.phone_number, cp.is_primary
      FROM contact_phone cp
      WHERE ${contactOutput} AND cp.contact_id = c.id
      ORDER BY cp.is_primary DESC NULLS LAST,
        ${provenanceCreatedDate("contact_phone", sql`cp.id`)} ASC NULLS LAST,
        cp.id ASC
      LIMIT 1
    ) p ON true
    LEFT JOIN LATERAL (
      SELECT cpo.id, cpo.friendly_name, cpo.street, cpo.street2, cpo.city, cpo.state, cpo.postal_code, cpo.country, cpo.is_primary, cpo.deliverability_status
      FROM contact_postal cpo
      WHERE ${contactOutput} AND cpo.contact_id = c.id AND cpo.is_active = true
      ORDER BY cpo.is_primary DESC NULLS LAST,
        ${provenanceCreatedDate("contact_postal", sql`cpo.id`)} ASC NULLS LAST,
        cpo.id ASC
      LIMIT 1
    ) a ON true
    WHERE 1=1 ${isExportBatch ? sql`` : allConditions}
    ${exportOrder}
    ${paginationClause}
  `);

  return {
    rows: result.rows as unknown as WorkerWithDetails[],
    total,
  };
}

// Strip the internal `data` jsonb blob from a worker row before it leaves the
// storage layer. `data` (beneficiary PII, etc.) must never ride along on generic
// worker responses; it is only exposed via the dedicated getData/baoBeneficiaries
// paths. Applied to every method that returns a worker row to callers.

export function createWorkerStorage(contactsStorage: ContactsStorage): WorkerStorage {
  const storage = {
    async getAllWorkers(): Promise<Worker[]> {
      const client = getClient();
      const rows = await client.select().from(workers);
      return rows.map(stripWorkerData);
    },

    async findIdsMissingDenorm(configId: string, limit: number): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ id: workers.id })
        .from(workers)
        .leftJoin(
          denorm,
          and(eq(denorm.entityId, workers.id), eq(denorm.configId, configId)),
        )
        .where(isNull(denorm.id))
        .limit(limit);
      return rows.map((r) => r.id);
    },

    async findDenormWidowIds(configId: string, limit: number): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ entityId: denorm.entityId })
        .from(denorm)
        .leftJoin(workers, eq(workers.id, denorm.entityId))
        .where(and(eq(denorm.configId, configId), isNull(workers.id)))
        .limit(limit);
      return rows.map((r) => r.entityId);
    },

    async searchWorkers(query: string, limit: number = 10): Promise<WorkerSearchResult> {
      const client = getClient();
      const trimmedQuery = query.trim();
      const results = await client
        .select({
          id: workers.id,
          siriusId: workers.siriusId,
          displayName: contacts.displayName,
        })
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .where(or(
          eq(workers.siriusId, trimmedQuery),
          sql`${contacts.displayName} ILIKE ${'%' + trimmedQuery + '%'}`,
        ))
        .orderBy(contacts.displayName)
        .limit(limit);
      
      return {
        workers: results.map(r => ({
          id: r.id,
          siriusId: r.siriusId,
          displayName: r.displayName || "Unnamed worker",
        })),
        total: results.length,
      };
    },

    async getWorkersWithDetails(): Promise<WorkerWithDetails[]> {
      const { rows } = await _searchWorkers({});
      return rows;
    },

    async getWorkersWithDetailsPaginated(params: WorkersPaginationParams): Promise<PaginatedWorkersResult> {
      const page = params.page ?? 1;
      const pageSize = params.pageSize ?? 50;

      const { rows, total } = await _searchWorkers({
        ...params,
        ssnFilter: params.ssnFilter,
        nameIdSearch: params.nameIdSearch,
        contactSearch: params.contactSearch,
        sortOrder: params.sortOrder,
        sortBy: params.sortBy,
        employerId: params.employerId,
        employerTypeId: params.employerTypeId,
        bargainingUnitId: params.bargainingUnitId,
        benefitId: params.benefitId,
        contactStatus: params.contactStatus,
        hasMultipleEmployers: params.hasMultipleEmployers,
        jobTitle: params.jobTitle,
        memberStatusId: params.memberStatusId,
        representativeId: params.representativeId,
        isSubscriber: params.isSubscriber,
        isDependent: params.isDependent,
        subscriberSinceFrom: params.subscriberSinceFrom,
        subscriberSinceThrough: params.subscriberSinceThrough,
        dependentSinceFrom: params.dependentSinceFrom,
        dependentSinceThrough: params.dependentSinceThrough,
        page,
        pageSize,
      });

      return {
        data: rows.map(({ ssn: _ssn, ...worker }) => worker),
        total: total!,
        page,
        pageSize,
        totalPages: Math.ceil(total! / pageSize),
      };
    },

    async getWorkersForExportBatch(params: WorkersExportParams, cursor: WorkerExportCursor | null, limit: number): Promise<WorkerExportBatch> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Invalid worker export batch size");
      // The route's timer cannot cancel a query already running on a pooled
      // connection. SET LOCAL confines the server-side deadline to this batch
      // and releases the connection on timeout/rollback.
      const { rows } = await runInTransaction(async () => {
        await getClient().execute(sql`SET LOCAL statement_timeout = '85s'`);
        return _searchWorkers({
        ...params,
        ssnFilter: params.ssnFilter,
        nameIdSearch: params.nameIdSearch,
        contactSearch: params.contactSearch,
        sortBy: params.sortBy,
        sortOrder: params.sortOrder,
        employerId: params.employerId,
        employerTypeId: params.employerTypeId,
        bargainingUnitId: params.bargainingUnitId,
        benefitId: params.benefitId,
        contactStatus: params.contactStatus,
        hasMultipleEmployers: params.hasMultipleEmployers,
        jobTitle: params.jobTitle,
        memberStatusId: params.memberStatusId,
        representativeId: params.representativeId,
        isSubscriber: params.isSubscriber,
        isDependent: params.isDependent,
        subscriberSinceFrom: params.subscriberSinceFrom,
        subscriberSinceThrough: params.subscriberSinceThrough,
        dependentSinceFrom: params.dependentSinceFrom,
        dependentSinceThrough: params.dependentSinceThrough,
        includeBenefits: params.includeBenefits,
        exportCursor: cursor,
        exportLimit: limit,
        });
      });
      const keyCount = params.sortBy === 'employer' ? 4 : 3;
      const last = rows.at(-1) as (WorkerWithDetails & Record<string, string | null>) | undefined;
      return {
        rows: rows.map(row => {
          const copy = { ...row } as WorkerWithDetails & Record<string, unknown>;
          for (let i = 0; i < keyCount; i++) delete copy[`export_sort${i}`];
          return copy;
        }),
        nextCursor: last
          ? { values: Array.from({ length: keyCount }, (_, i) => last[`export_sort${i}`]) }
          : null,
      };
    },

    async getAllMatchingContactIds(params: Omit<WorkersPaginationParams, 'page' | 'pageSize' | 'sortField'>): Promise<string[]> {
      const { rows } = await _searchWorkers({
        ...params,
        ssnFilter: params.ssnFilter,
        nameIdSearch: params.nameIdSearch,
        contactSearch: params.contactSearch,
        sortOrder: params.sortOrder,
        sortBy: params.sortBy,
        employerId: params.employerId,
        employerTypeId: params.employerTypeId,
        bargainingUnitId: params.bargainingUnitId,
        benefitId: params.benefitId,
        contactStatus: params.contactStatus,
        hasMultipleEmployers: params.hasMultipleEmployers,
        jobTitle: params.jobTitle,
        memberStatusId: params.memberStatusId,
        representativeId: params.representativeId,
        isSubscriber: params.isSubscriber,
        isDependent: params.isDependent,
        subscriberSinceFrom: params.subscriberSinceFrom,
        subscriberSinceThrough: params.subscriberSinceThrough,
        dependentSinceFrom: params.dependentSinceFrom,
        dependentSinceThrough: params.dependentSinceThrough,
      });
      const seen = new Set<string>();
      const ordered: string[] = [];
      for (const r of rows) {
        if (r.contact_id && !seen.has(r.contact_id)) {
          seen.add(r.contact_id);
          ordered.push(r.contact_id);
        }
      }
      return ordered;
    },

    async getContactExportDataByIds(workerIdsList: string[]): Promise<WorkerContactExportRow[]> {
      if (workerIdsList.length === 0) return [];
      const client = getClient();
      const result = await client.execute(sql`
        SELECT
          w.id,
          c.given,
          c.family,
          c.email,
          (SELECT array_agg(wmd.ms_id) FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id) AS denorm_ms_ids,
          (SELECT array_agg(wed.employer_id) FROM worker_employment_denorm wed WHERE wed.worker_id = w.id) AS denorm_employer_ids,
          (SELECT cp2.phone_number FROM contact_phone cp2 WHERE cp2.contact_id = c.id AND cp2.is_active = true ORDER BY cp2.is_primary DESC NULLS LAST LIMIT 1) as phone_number,
          (SELECT cpo.street FROM contact_postal cpo WHERE cpo.contact_id = c.id AND cpo.is_active = true ORDER BY cpo.is_primary DESC NULLS LAST LIMIT 1) as address_street,
          (SELECT cpo.street2 FROM contact_postal cpo WHERE cpo.contact_id = c.id AND cpo.is_active = true ORDER BY cpo.is_primary DESC NULLS LAST LIMIT 1) as address_street2,
          (SELECT cpo.city FROM contact_postal cpo WHERE cpo.contact_id = c.id AND cpo.is_active = true ORDER BY cpo.is_primary DESC NULLS LAST LIMIT 1) as address_city,
          (SELECT cpo.state FROM contact_postal cpo WHERE cpo.contact_id = c.id AND cpo.is_active = true ORDER BY cpo.is_primary DESC NULLS LAST LIMIT 1) as address_state,
          (SELECT cpo.postal_code FROM contact_postal cpo WHERE cpo.contact_id = c.id AND cpo.is_active = true ORDER BY cpo.is_primary DESC NULLS LAST LIMIT 1) as address_postal_code
        FROM workers w
        INNER JOIN contacts c ON w.contact_id = c.id
        WHERE w.id = ANY(${workerIdsList})
      `);
      return (result.rows as Array<{
        id: string;
        given: string | null;
        family: string | null;
        email: string | null;
        denorm_ms_ids: string[] | null;
        denorm_employer_ids: string[] | null;
        phone_number: string | null;
        address_street: string | null;
        address_street2: string | null;
        address_city: string | null;
        address_state: string | null;
        address_postal_code: string | null;
      }>).map(row => ({
        id: row.id,
        given: row.given,
        family: row.family,
        email: row.email,
        denorm_ms_ids: row.denorm_ms_ids,
        denorm_employer_ids: row.denorm_employer_ids,
        phone_number: row.phone_number,
        address_street: row.address_street,
        address_street2: row.address_street2,
        address_city: row.address_city,
        address_state: row.address_state,
        address_postal_code: row.address_postal_code,
      }));
    },

    async getWorkersEmployersSummary(): Promise<WorkerEmployerSummary[]> {
      const client = getClient();
      const result = await client.execute(sql`
        WITH latest_hours AS (
          SELECT DISTINCT ON (worker_id, employer_id)
            worker_id,
            employer_id,
            employment_status_id,
            home
          FROM worker_hours
          ORDER BY worker_id, employer_id, year DESC, month DESC, day DESC
        )
        SELECT 
          w.id as worker_id,
          COALESCE(
            json_agg(
              DISTINCT jsonb_build_object(
                'id', e.id,
                'name', e.name,
                'isHome', COALESCE(lh.home, false),
                'employmentStatusId', es.id,
                'employmentStatusName', es.name,
                'employmentStatusCode', es.code,
                'employmentStatusEmployed', es.employed,
                'employmentStatusColor', es.data->>'color',
                'employerTypeId', et.id,
                'employerTypeName', et.name,
                'employerTypeIcon', et.data->>'icon'
              )
            ) FILTER (WHERE e.id IS NOT NULL),
            '[]'::json
          ) as employers
        FROM workers w
        LEFT JOIN latest_hours lh ON w.id = lh.worker_id
        LEFT JOIN employers e ON lh.employer_id = e.id
        LEFT JOIN options_employment_status es ON lh.employment_status_id = es.id
        LEFT JOIN options_employer_type et ON e.type_id = et.id
        GROUP BY w.id
      `);
      
      return result.rows.map((row: any) => ({
        workerId: row.worker_id,
        employers: row.employers || []
      }));
    },

    async getWorkersCurrentBenefits(month?: number, year?: number): Promise<WorkerCurrentBenefits[]> {
      const client = getClient();
      const now = new Date();
      const currentMonth = month ?? (now.getMonth() + 1);
      const currentYear = year ?? now.getFullYear();

      const result = await client.execute(sql`
        SELECT 
          w.id as worker_id,
          COALESCE(
            (
              SELECT json_agg(benefit_data ORDER BY type_seq NULLS LAST, benefit_name)
              FROM (
                SELECT DISTINCT ON (tb.id, e.id)
                  jsonb_build_object(
                    'id', tb.id,
                    'name', tb.name,
                    'typeName', tbt.name,
                    'typeIcon', tbt.data->>'icon',
                    'color', color_option.color,
                    'employerName', e.name
                  ) as benefit_data,
                  tbt.sequence as type_seq,
                  tb.name as benefit_name
                FROM trust_wmb wmb
                INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
                LEFT JOIN options_trust_benefit_type tbt ON tb.benefit_type = tbt.id
                LEFT JOIN options_color color_option ON tb.color_option_id = color_option.id
                LEFT JOIN employers e ON wmb.employer_id = e.id
                WHERE wmb.worker_id = w.id
                  AND wmb.month = ${currentMonth}
                  AND wmb.year = ${currentYear}
                ORDER BY tb.id, e.id
              ) benefit_rows
            ),
            '[]'::json
          ) as benefits
        FROM workers w
      `);
      
      return result.rows.map((row: any) => ({
        workerId: row.worker_id,
        benefits: Array.isArray(row.benefits) ? row.benefits : []
      }));
    },

    async getWorker(id: string): Promise<Worker | undefined> {
      const client = getClient();
      const [worker] = await client.select().from(workers).where(eq(workers.id, id));
      if (!worker) return undefined;
      const msRows = await client
        .select({ msId: workerMshDenorm.msId })
        .from(workerMshDenorm)
        .where(eq(workerMshDenorm.workerId, id));
      const [wsRow] = await client
        .select({ wsId: workerWshDenorm.wsId })
        .from(workerWshDenorm)
        .where(eq(workerWshDenorm.workerId, id));
      const empRows = await client
        .select({
          employerId: workerEmploymentDenorm.employerId,
          home: workerEmploymentDenorm.home,
          jobTitle: workerEmploymentDenorm.jobTitle,
        })
        .from(workerEmploymentDenorm)
        .where(eq(workerEmploymentDenorm.workerId, id));
      const homeRow = empRows.find((r) => r.home);
      return {
        ...stripWorkerData(worker),
        denormMsIds: msRows.length > 0 ? msRows.map((r) => r.msId) : null,
        denormWsId: wsRow?.wsId ?? null,
        denormHomeEmployerId: homeRow?.employerId ?? null,
        denormEmployerIds: empRows.length > 0 ? empRows.map((r) => r.employerId) : null,
        denormJobTitle: homeRow?.jobTitle ?? null,
      };
    },

    async getData(id: string): Promise<Record<string, unknown>> {
      const client = getClient();
      const [row] = await client
        .select({ data: workers.data })
        .from(workers)
        .where(eq(workers.id, id));
      if (!row) {
        throw new Error("WORKER_NOT_FOUND");
      }
      const data = row.data;
      return data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    },

    async setData(id: string, data: Record<string, unknown>): Promise<void> {
      const client = getClient();
      const result = await client
        .update(workers)
        .set({ data })
        .where(eq(workers.id, id))
        .returning({ id: workers.id });
      if (result.length === 0) {
        throw new Error("WORKER_NOT_FOUND");
      }
    },

    async getWorkerDisplayName(id: string | undefined | null): Promise<string> {
      if (!id) return '';
      const client = getClient();
      const [row] = await client
        .select({
          displayName: contacts.displayName,
          given: contacts.given,
          family: contacts.family,
        })
        .from(workers)
        .leftJoin(contacts, eq(workers.contactId, contacts.id))
        .where(eq(workers.id, id));
      if (!row) return id;
      const composed = [row.given, row.family].filter(Boolean).join(' ').trim();
      return composed || row.displayName || id;
    },

    async getWorkerDisplayNames(ids: string[]): Promise<Map<string, string>> {
      const uniqueIds = Array.from(new Set(ids));
      const names = new Map<string, string>(uniqueIds.map((id) => [id, id]));
      if (uniqueIds.length === 0) return names;
      const client = getClient();
      for (let offset = 0; offset < uniqueIds.length; offset += 500) {
        const idChunk = uniqueIds.slice(offset, offset + 500);
        const rows = await client
          .select({
            id: workers.id,
            displayName: contacts.displayName,
            given: contacts.given,
            family: contacts.family,
          })
          .from(workers)
          .leftJoin(contacts, eq(workers.contactId, contacts.id))
          .where(inArray(workers.id, idChunk));
        for (const row of rows) {
          const composed = [row.given, row.family].filter(Boolean).join(' ').trim();
          names.set(row.id, composed || row.displayName || row.id);
        }
      }
      return names;
    },

    async getWorkerBySSN(ssn: string): Promise<Worker | undefined> {
      const client = getClient();
      // Parse SSN to normalize format before lookup
      const { parseSSN } = await import('@shared/utils/ssn');
      let normalizedSSN: string;
      try {
        normalizedSSN = parseSSN(ssn);
      } catch (error) {
        // If SSN can't be parsed, it won't match anything in the database
        return undefined;
      }
      
      // Use SQL to strip non-digits from database column for comparison
      // This allows matching both normalized SSNs (123456789) and legacy dashed SSNs (123-45-6789)
      const [worker] = await client
        .select()
        .from(workers)
        .where(sql`regexp_replace(${workers.ssn}, '[^0-9]', '', 'g') = ${normalizedSSN}`);
      
      return worker ? stripWorkerData(worker) : undefined;
    },

    async getWorkerIdsBySiriusId(siriusId: string): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ id: workers.id })
        .from(workers)
        .where(eq(workers.siriusId, siriusId));
      return rows.map(row => row.id);
    },

    async getWorkersBySSNs(ssns: string[]): Promise<Map<string, Worker>> {
      const result = new Map<string, Worker>();
      const { parseSSN } = await import('@shared/utils/ssn');
      const normalized = new Set<string>();
      for (const raw of ssns) {
        try {
          normalized.add(parseSSN(raw));
        } catch {
          // Unparseable SSNs match nothing — same as the single lookup.
        }
      }
      if (normalized.size === 0) return result;
      const client = getClient();
      const values = Array.from(normalized);
      // Same normalized comparison as getWorkerBySSN, in one query.
      // (`IN (${sql.join(...)})` — `= ANY(${array})` is unreliable here.)
      const rows = await client
        .select()
        .from(workers)
        .where(sql`regexp_replace(${workers.ssn}, '[^0-9]', '', 'g') IN (${sql.join(values.map((v) => sql`${v}`), sql`, `)})`);
      for (const row of rows) {
        const key = (row.ssn || '').replace(/[^0-9]/g, '');
        result.set(key, stripWorkerData(row) as Worker);
      }
      return result;
    },

    async findWorkerMatchCandidates(
      row: WorkerMatchCandidateRow,
      options: WorkerMatchCandidateOptions,
    ): Promise<WorkerMatchCandidate[]> {
      const config = options.config ?? WORKER_MATCH_CONFIG;
      const employerId = options.scope === "employer" ? options.employerId?.trim() || null : null;
      if (options.scope === "employer" && !employerId) {
        throw new Error("findWorkerMatchCandidates: scope \"employer\" requires an employerId");
      }
      const incoming = normalizeIdentity(row, { today: options.today, config });
      const ssnKeys = ssnBlockingKeys(incoming.ssn);
      const common = await getCommonNameTokens();
      // Short and very common tokens never drive the name block on their
      // own; a candidate sharing only those is still found through the DOB
      // block when the date of birth matches.
      const tokens = indexableNameTokens(incoming.tokens, config).filter((t) => !common.has(t));
      if (!incoming.birthDate && ssnKeys.length === 0 && tokens.length === 0 && !incoming.ssnDigits) return [];

      const blocks: SQL[] = [];
      if (incoming.birthDate) {
        blocks.push(sql`SELECT w.id AS worker_id, 2 AS weight FROM workers w
          JOIN contacts c ON c.id = w.contact_id WHERE c.birth_date = ${incoming.birthDate}`);
      }
      if (ssnKeys.length) {
        blocks.push(sql`SELECT worker_id, 3 AS weight FROM worker_ssn_keys
          WHERE key IN (${sql.join(ssnKeys.map((k) => sql`${k}`), sql`, `)})`);
      }
      if (tokens.length) {
        blocks.push(sql`SELECT worker_id, 1 AS weight FROM worker_name_tokens
          WHERE token IN (${sql.join(tokens.map((t) => sql`${t}`), sql`, `)})`);
      }
      // v2 section 7: an exact hit on a system id value (Reported SSN
      // (unconfirmed), Incorrectly reported SSN, Previous SSN, Alternate tax
      // ID) counts like an SSN match. Values are stored as nine digits.
      if (incoming.ssnDigits) {
        blocks.push(sql`SELECT worker_id, 4 AS weight FROM worker_ids
          WHERE value = ${incoming.ssnDigits}
            AND type_id IN (${sql.join(SYSTEM_WORKER_ID_TYPES.map((t) => sql`${t.id}`), sql`, `)})`);
      }
      const selfId = row.workerId ?? null;
      if (options.pairScan && !selfId) {
        throw new Error("findWorkerMatchCandidates: pairScan requires row.workerId");
      }
      const result = await getClient().execute(sql`
        WITH hits AS (${sql.join(blocks, sql` UNION ALL `)}),
        ranked AS (SELECT worker_id, SUM(weight) AS strength FROM hits GROUP BY worker_id)
        SELECT w.id, w.sirius_id, w.ssn, c.display_name, c.given, c.middle, c.family,
               c.birth_date::text AS birth_date
        FROM ranked r
        JOIN workers w ON w.id = r.worker_id
        JOIN contacts c ON c.id = w.contact_id
        WHERE TRUE
          ${employerId
            ? sql`AND EXISTS (SELECT 1 FROM worker_hours wh WHERE wh.worker_id = w.id AND wh.employer_id = ${employerId})`
            : sql``}
          ${options.pairScan ? sql`AND w.id > ${selfId}` : sql``}
          ${selfId
            ? sql`AND w.id <> ${selfId}
                AND NOT EXISTS (SELECT 1 FROM worker_not_duplicate nd
                  WHERE nd.worker_a_id = LEAST(w.id, ${selfId}::varchar)
                    AND nd.worker_b_id = GREATEST(w.id, ${selfId}::varchar))`
            : sql``}
        ORDER BY r.strength DESC, w.id
        LIMIT ${config.candidateCap}
      `);
      const rows = result.rows as Array<{
        id: string;
        sirius_id: string | null;
        ssn: string | null;
        display_name: string | null;
        given: string | null;
        middle: string | null;
        family: string | null;
        birth_date: string | null;
      }>;

      const extras = await loadWorkerMatchExtras(rows.map((r) => r.id));
      const scored: WorkerMatchCandidate[] = [];
      for (const r of rows) {
        const extra = extras.get(r.id);
        const existing = normalizeIdentity(
          { given: r.given, middle: r.middle, family: r.family, ssn: r.ssn, birthDate: r.birth_date,
            aliases: extra?.aliases, altSsns: extra?.altSsns },
          { today: options.today, config },
        );
        const score = scoreWorkerMatch(incoming, existing, config);
        if (score.level === "none") continue;
        const digits = (r.ssn || "").replace(/\D/g, "");
        scored.push({
          workerId: r.id,
          siriusId: r.sirius_id,
          displayName: r.display_name,
          given: r.given,
          middle: r.middle,
          family: r.family,
          birthDate: r.birth_date,
          ssnLast4: digits.length >= 4 ? digits.slice(-4) : null,
          score,
        });
      }
      scored.sort((a, b) => compareMatchScores(a.score, b.score));
      return options.pairScan ? scored : scored.slice(0, config.topN);
    },

    async findPotentialSsnMatches(criteria: {
      given?: string | null;
      family?: string | null;
      birthDate?: string | null;
      employerId?: string | null;
    }) {
      const employerId = criteria.employerId?.trim() || null;
      const candidates = await storage.findWorkerMatchCandidates(
        { given: criteria.given, family: criteria.family, birthDate: criteria.birthDate },
        employerId ? { scope: "employer", employerId } : { scope: "all" },
      );
      return candidates.map((c) => ({
        id: c.workerId,
        siriusId: c.siriusId,
        displayName: c.displayName,
        given: c.given,
        family: c.family,
        birthDate: c.birthDate,
        ssnLast4: c.ssnLast4,
      }));
    },

    async getWorkerByContactEmail(email: string): Promise<Worker | undefined> {
      const client = getClient();
      const [result] = await client
        .select({
          id: workers.id,
          siriusId: workers.siriusId,
          contactId: workers.contactId,
          ssn: workers.ssn,
          bargainingUnitId: workers.bargainingUnitId,
        })
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .where(sql`LOWER(${contacts.email}) = LOWER(${email})`);

      if (!result) return undefined;
      const [wsRow] = await client
        .select({ wsId: workerWshDenorm.wsId })
        .from(workerWshDenorm)
        .where(eq(workerWshDenorm.workerId, result.id));
      const empRows = await client
        .select({
          employerId: workerEmploymentDenorm.employerId,
          home: workerEmploymentDenorm.home,
          jobTitle: workerEmploymentDenorm.jobTitle,
        })
        .from(workerEmploymentDenorm)
        .where(eq(workerEmploymentDenorm.workerId, result.id));
      const homeRow = empRows.find((r) => r.home);
      return {
        ...result,
        denormWsId: wsRow?.wsId ?? null,
        denormHomeEmployerId: homeRow?.employerId ?? null,
        denormEmployerIds: empRows.length > 0 ? empRows.map((r) => r.employerId) : null,
        denormJobTitle: homeRow?.jobTitle ?? null,
      };
    },

    async getWorkersByContactEmail(email: string): Promise<Worker[]> {
      const client = getClient();
      const baseRows = await client
        .select({
          id: workers.id,
          siriusId: workers.siriusId,
          contactId: workers.contactId,
          ssn: workers.ssn,
          bargainingUnitId: workers.bargainingUnitId,
        })
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .where(sql`LOWER(${contacts.email}) = LOWER(${email})`);

      // Denorm fields are no longer physical columns on `workers`; they are
      // derived from the per-worker denorm tables (see shared/schema.ts).
      return Promise.all(
        baseRows.map(async (result) => {
          const msRows = await client
            .select({ msId: workerMshDenorm.msId })
            .from(workerMshDenorm)
            .where(eq(workerMshDenorm.workerId, result.id));
          const [wsRow] = await client
            .select({ wsId: workerWshDenorm.wsId })
            .from(workerWshDenorm)
            .where(eq(workerWshDenorm.workerId, result.id));
          const empRows = await client
            .select({
              employerId: workerEmploymentDenorm.employerId,
              home: workerEmploymentDenorm.home,
              jobTitle: workerEmploymentDenorm.jobTitle,
            })
            .from(workerEmploymentDenorm)
            .where(eq(workerEmploymentDenorm.workerId, result.id));
          const homeRow = empRows.find((r) => r.home);
          return {
            ...result,
            denormMsIds: msRows.length > 0 ? msRows.map((r) => r.msId) : null,
            denormWsId: wsRow?.wsId ?? null,
            denormHomeEmployerId: homeRow?.employerId ?? null,
            denormEmployerIds: empRows.length > 0 ? empRows.map((r) => r.employerId) : null,
            denormJobTitle: homeRow?.jobTitle ?? null,
          };
        }),
      );
    },

    async getWorkerByContactId(contactId: string): Promise<Worker | undefined> {
      const client = getClient();
      const [worker] = await client
        .select()
        .from(workers)
        .where(eq(workers.contactId, contactId));
      return worker ? stripWorkerData(worker) : undefined;
    },

    async getWorkerIdsByExactName(given: string, family: string): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ id: workers.id })
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .where(and(
          sql`lower(btrim(${contacts.given})) = lower(btrim(${given}))`,
          sql`lower(btrim(${contacts.family})) = lower(btrim(${family}))`,
        ));
      return rows.map((row) => row.id);
    },

    async getSmsContactsByWorkerIds(workerIdsList: string[]): Promise<WorkerSmsContact[]> {
      if (workerIdsList.length === 0) return [];
      const client = getClient();
      // Same lateral pick as every other SMS pre-filter in the app: the
      // active primary number, oldest first as the tiebreak, so this read and
      // the send layer agree on the number the message goes to. "Oldest" is
      // the record's provenance created date, seeded from the retired
      // `contact_phone.created_at`, so the number picked is the one this read
      // has always picked; a number with no provenance yet sorts last and the
      // id settles the rest.
      const result = await client.execute(sql`
        SELECT
          w.id as "workerId",
          c.id as "contactId",
          ph.phone_number as "phoneNumber"
        FROM workers w
        INNER JOIN contacts c ON w.contact_id = c.id
        INNER JOIN LATERAL (
          SELECT p.phone_number
          FROM contact_phone p
          WHERE p.contact_id = c.id
            AND p.is_active = true
            AND p.is_primary = true
          ORDER BY ${provenanceCreatedDate("contact_phone", sql`p.id`)} ASC NULLS LAST, p.id ASC
          LIMIT 1
        ) ph ON true
        WHERE w.id IN (${sql.join(workerIdsList.map((id) => sql`${id}`), sql`, `)})
      `);
      return result.rows as unknown as WorkerSmsContact[];
    },

    async getWorkersByHomeEmployerId(employerId: string): Promise<Array<{
      id: string;
      siriusId: string | null;
      contactId: string;
      displayName: string | null;
      given: string | null;
      family: string | null;
    }>> {
      const client = getClient();
      const result = await client
        .select({
          id: workers.id,
          siriusId: workers.siriusId,
          contactId: workers.contactId,
          displayName: contacts.displayName,
          given: contacts.given,
          family: contacts.family,
        })
        .from(workers)
        .innerJoin(contacts, eq(workers.contactId, contacts.id))
        .innerJoin(
          workerEmploymentDenorm,
          and(
            eq(workerEmploymentDenorm.workerId, workers.id),
            eq(workerEmploymentDenorm.home, true),
          ),
        )
        .where(eq(workerEmploymentDenorm.employerId, employerId))
        .orderBy(contacts.family, contacts.given);
      return result;
    },

    async createWorker(name: string): Promise<Worker> {
      // For simple name input, parse into given/family names
      const nameParts = name.trim().split(' ');
      const given = nameParts[0] || '';
      const family = nameParts.slice(1).join(' ') || '';
      
      // Contact, worker and duplicate-match index commit together.
      const worker = await runInTransaction(async () => {
        const contact = await contactsStorage.createContact({
          given: given || null,
          family: family || null,
          displayName: name,
        });
        const [created] = await getClient()
          .insert(workers)
          .values({ contactId: contact.id })
          .returning();
        await refreshWorkerMatchIndex([created.id]);
        return created;
      });
      
      return stripWorkerData(worker);
    },

    async createWorkerWithNameParts(parts: { given: string | null; family: string | null; displayName: string }): Promise<Worker> {
      const worker = await runInTransaction(async () => {
        const contact = await contactsStorage.createContact({
          given: parts.given || null,
          family: parts.family || null,
          displayName: parts.displayName,
        });
        const [created] = await getClient()
          .insert(workers)
          .values({ contactId: contact.id })
          .returning();
        await refreshWorkerMatchIndex([created.id]);
        return created;
      });

      return stripWorkerData(worker);
    },

    async updateWorkerContactName(workerId: string, name: string): Promise<Worker | undefined> {
      const client = getClient();
      // Get the current worker to find its contact
      const [currentWorker] = await client.select().from(workers).where(eq(workers.id, workerId));
      if (!currentWorker) {
        return undefined;
      }
      
      // Update the contact's name using contact storage
      await contactsStorage.updateName(currentWorker.contactId, name);
      
      return stripWorkerData(currentWorker);
    },

    async updateWorkerContactNameComponents(
      workerId: string,
      components: {
        title?: string;
        given?: string;
        middle?: string;
        family?: string;
        generational?: string;
        credentials?: string;
      }
    ): Promise<Worker | undefined> {
      const client = getClient();
      // Get the current worker to find its contact
      const [currentWorker] = await client.select().from(workers).where(eq(workers.id, workerId));
      if (!currentWorker) {
        return undefined;
      }
      
      // Update the contact's name components using contact storage
      await contactsStorage.updateNameComponents(currentWorker.contactId, components);
      
      return stripWorkerData(currentWorker);
    },

    async updateWorkerContactEmail(workerId: string, email: string): Promise<Worker | undefined> {
      const client = getClient();
      // Get the current worker to find its contact
      const [currentWorker] = await client.select().from(workers).where(eq(workers.id, workerId));
      if (!currentWorker) {
        return undefined;
      }
      
      // Update the contact's email using contact storage
      await contactsStorage.updateEmail(currentWorker.contactId, email);
      
      return stripWorkerData(currentWorker);
    },

    async updateWorkerContactBirthDate(workerId: string, birthDate: string | null): Promise<Worker | undefined> {
      const client = getClient();
      // Get the current worker to find its contact
      const [currentWorker] = await client.select().from(workers).where(eq(workers.id, workerId));
      if (!currentWorker) {
        return undefined;
      }
      
      // Update the contact's birth date using contact storage
      await contactsStorage.updateBirthDate(currentWorker.contactId, birthDate);
      
      return stripWorkerData(currentWorker);
    },

    async updateWorkerContactGender(workerId: string, gender: string | null, genderNota: string | null): Promise<Worker | undefined> {
      const client = getClient();
      // Get the current worker to find its contact
      const [currentWorker] = await client.select().from(workers).where(eq(workers.id, workerId));
      if (!currentWorker) {
        return undefined;
      }
      
      // Update the contact's gender using contact storage
      await contactsStorage.updateGender(currentWorker.contactId, gender, genderNota);
      
      return stripWorkerData(currentWorker);
    },

    async updateWorkerSSN(workerId: string, ssn: string, options?: { allowSsaRuleInvalid?: boolean; reason?: "edited" | "upload"; employerId?: string | null }): Promise<Worker | undefined> {
      const validated = await ssnValidate.validateOrThrow({ ssn, workerId, allowSsaRuleInvalid: options?.allowSsaRuleInvalid });
      
      // The SSN and its duplicate-match keys commit together.
      const updatedWorker = await runInTransaction(async () => {
        await lockWorkerMatchIdentity([workerId]);
        const [before] = await getClient().select({ ssn: workers.ssn }).from(workers).where(eq(workers.id, workerId));
        const [row] = await getClient()
          .update(workers)
          .set({ ssn: validated.ssn })
          .where(eq(workers.id, workerId))
          .returning();
        if (row) {
          // Every actual-SSN change is recorded with the change (v2 §7).
          if ((before?.ssn ?? null) !== (row.ssn ?? null)) {
            await insertWorkerSsnHistory({
              workerId, oldSsn: before?.ssn ?? null, newSsn: row.ssn,
              reason: options?.reason ?? "edited", employerId: options?.employerId ?? null,
            });
          }
          await refreshWorkerMatchIndex([row.id]);
        }
        return row;
      });
      
      return updatedWorker ? stripWorkerData(updatedWorker) : undefined;
    },

    async updateWorkerBargainingUnit(workerId: string, bargainingUnitId: string | null): Promise<Worker | undefined> {
      const client = getClient();
      // Normalize empty string to null
      const normalizedId = bargainingUnitId && bargainingUnitId.trim() ? bargainingUnitId.trim() : null;
      
      const [updatedWorker] = await client
        .update(workers)
        .set({ bargainingUnitId: normalizedId })
        .where(eq(workers.id, workerId))
        .returning();
      
      return updatedWorker ? stripWorkerData(updatedWorker) : undefined;
    },

    async deleteWorker(id: string): Promise<boolean> {
      return runInTransaction(async () => {
        const client = getClient();
        // Read the contact id only to establish the global delete lock order.
        // Contact deletion locks contact -> worker, so worker deletion must do
        // the same (never worker -> contact) to avoid a concurrent-delete
        // deadlock.
        const [worker] = await client.select().from(workers).where(eq(workers.id, id));
        if (!worker) {
          return false;
        }
        await client.execute(sql`
          SELECT id FROM contacts WHERE id = ${worker.contactId} FOR UPDATE
        `);
        // This conflicts with FK KEY SHARE acquired by concurrent WMB and
        // relation inserts, so every cascade survivor is visible in the
        // snapshot below before the worker can be removed.
        const lockedWorker = await client.execute(sql`
          SELECT id FROM workers WHERE id = ${id} FOR UPDATE
        `);
        // A concurrent contact deletion may have cascaded this worker while we
        // waited for the contact lock.
        if (lockedWorker.rows.length === 0) return false;

        // A worker delete cascades relationships and its WMB rows. Snapshot
        // every surviving counterpart plus WMB receiver/grantor before the
        // FK actions erase the relation direction or convert source ids to
        // NULL. Deployments without the optional relation table still delete
        // safely and simply have no surviving relationship fan-out.
        const affectedWorkers = new Set<string>();
        if (await tableExists("worker_relations")) {
          const relations = await client
            .select({
              id: workerRelations.id,
              worker1: workerRelations.worker1,
              worker2: workerRelations.worker2,
            })
            .from(workerRelations)
            .where(or(eq(workerRelations.worker1, id), eq(workerRelations.worker2, id)));
          relations.forEach((relation) => {
            if (relation.worker1 !== id) affectedWorkers.add(relation.worker1);
            if (relation.worker2 !== id) affectedWorkers.add(relation.worker2);
          });
          const relationIds = relations.map((relation) => relation.id);
          if (relationIds.length) {
            const wmbSources = await client
              .select({ workerId: trustWmb.workerId, sourceRelationId: trustWmb.sourceRelationId })
              .from(trustWmb)
              .where(inArray(trustWmb.sourceRelationId, relationIds));
            (await affectedWorkerBenefitRoleHistoryWorkers(wmbSources))
              .filter((workerId) => workerId !== id)
              .forEach((workerId) => affectedWorkers.add(workerId));
          }
        }

        // Delete the worker first.
        const result = await client.delete(workers).where(eq(workers.id, id)).returning();

        // If worker was deleted, also delete the corresponding contact using contact storage
        if (result.length > 0) {
          await deleteCoverageSpansForWorkers([id]);
          await enqueueWorkerBenefitRoleHistoryInvalidations([...affectedWorkers]);
          await contactsStorage.deleteContact(worker.contactId);
          // Announce the deletion once it is durable, so the areas that hang off
          // a worker with no foreign key (notes, file attachments) clean up now
          // rather than waiting for their nightly sweep. Best-effort: a failed
          // emit or handler never fails the delete.
          onAfterCommit(() => {
            void eventBus.emit(EventType.WORKER_DELETE_AFTER, { workerId: id });
          });
        }

        return result.length > 0;
      });
    },

    async getMemberStatusCodesByIndustry(industryId: string, workerIdsList: string[]): Promise<Array<{ workerId: string; code: string }>> {
      if (workerIdsList.length === 0) return [];
      const client = getClient();
      const result = await client.execute(sql`
        SELECT w.id AS "workerId", ms.code AS "code"
        FROM workers w
        CROSS JOIN LATERAL (
          SELECT ms.code
          FROM worker_msh_denorm wmd
          INNER JOIN options_worker_ms ms ON ms.id = wmd.ms_id AND ms.industry_id = ${industryId}
          WHERE wmd.worker_id = w.id
          LIMIT 1
        ) ms
        WHERE w.id IN (${sql.join(workerIdsList.map((id) => sql`${id}`), sql`, `)})
      `);
      const rows = result.rows as unknown as Array<{ workerId: string; code: string | null }>;
      return rows
        .filter((r): r is { workerId: string; code: string } => r.code !== null)
        .map((r) => ({ workerId: r.workerId, code: r.code }));
    },
  };

  return storage;
}

/**
 * Logging configuration for worker storage operations
 * 
 * Note: createWorker and deleteWorker are logged at the worker level because they involve 
 * both worker and contact records, providing a clear entry point for tracking worker lifecycle.
 * 
 * Contact-related update methods (updateWorkerContactName, updateWorkerContactEmail, etc.) 
 * are not logged at the worker level to avoid redundant entries - they are logged via the 
 * contact storage module.
 */
export const workerLoggingConfig: StorageLoggingConfig<WorkerStorage> = {
  module: 'workers',
  table: 'workers',
  methods: {
    createWorker: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new worker',
      getHostEntityId: (args, result) => result?.id,
      after: async (args, result, storage) => {
        const client = getClient();
        const [contact] = await client.select().from(contacts).where(eq(contacts.id, result.contactId));
        return {
          worker: result,
          contact: contact,
          metadata: {
            inputName: args[0],
            workerId: result.id,
            contactId: result.contactId,
            siriusId: result.siriusId,
            note: 'Worker creation also created an associated contact record (logged separately in contacts module)'
          }
        };
      }
    },
    createWorkerWithNameParts: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new worker',
      getHostEntityId: (args, result) => result?.id,
      after: async (args, result, storage) => {
        const client = getClient();
        const [contact] = await client.select().from(contacts).where(eq(contacts.id, result.contactId));
        return {
          worker: result,
          contact: contact,
          metadata: {
            inputParts: args[0],
            workerId: result.id,
            contactId: result.contactId,
            siriusId: result.siriusId,
            note: 'Worker creation also created an associated contact record (logged separately in contacts module)'
          }
        };
      },
      getDescription: async (args) => `Created worker "${args[0]?.displayName ?? ''}"`
    },
    deleteWorker: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => beforeState?.worker?.id || args[0],
      before: async (args, storage) => {
        const worker = await storage.getWorker(args[0]);
        if (!worker) {
          return null;
        }
        
        const client = getClient();
        const [contact] = await client.select().from(contacts).where(eq(contacts.id, worker.contactId));
        return {
          worker: worker,
          contact: contact,
          metadata: {
            workerId: worker.id,
            contactId: worker.contactId,
            siriusId: worker.siriusId,
            note: 'Worker deletion will also delete the associated contact record (logged separately in contacts module)'
          }
        };
      },
      after: async (args, result, storage) => {
        return {
          deleted: result,
          workerId: args[0],
          metadata: {
            note: 'Worker and associated contact successfully deleted'
          }
        };
      }
    },
    setData: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      getDescription: () => 'Updated worker data',
    }
  }
};

