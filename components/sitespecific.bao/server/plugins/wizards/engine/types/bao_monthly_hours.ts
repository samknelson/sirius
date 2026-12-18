import { AsyncLocalStorage } from 'async_hooks';
import { FeedWizard, FeedConfig, FeedData, createMonthlyDateRange, getCurrentMonth, FeedField, ValidationError, type SsnWarning, type ValidationResults } from '../../../../../../../server/plugins/wizards/engine/feed.js';
import { WizardStep, type LaunchArgument } from '../../../../../../../server/plugins/wizards/engine/base.js';
import { getPreviousCalendarMonth } from '../../../../../../../server/plugins/wizards/plugins/monthly-launch-schema';
import { defaultBlankHours } from '../../../../../../../server/plugins/wizards/engine/blank-hours';
import { monthlyHoursFields, monthlyHoursPolicy } from './bao-monthly-hours-policy';
import { storage } from '../../../../../../../server/storage/index.js';
import { WITHHOLDING_CONSUMED } from '../../../../storage/sitespecific/bao/withholding-allocations.js';
import {
  resolveBaoWithholdingAccount,
  WITHHOLDING_ACCOUNT_NONE,
  WITHHOLDING_ACCOUNT_SEVERAL,
} from './bao-withholding-account';
import { logger } from '../../../../../../../server/logger.js';
import { withChargeConfigCache } from '../../../../../../../server/middleware/request-context.js';
import { withChargeBatchCollector } from '../../../../../../../server/plugins/ledger/charge/charge-batch.js';
import type { ManagedProcessRun } from '../../../../../../../server/plugins/wizards/process-run';
import { currentVerifyMode, planRow, readScan, type VerifyMode } from './bao-verify-workers';
import { applyVerifySideEffects } from './bao-verify-effects';
import { WORKER_MATCH_CONFIG } from '../../../../../../worker.duplicates/server/services/worker-match/config';
import { normalizeIdentity, normalizeName, normalizeSsn, type NormalizedIdentity } from '../../../../../../worker.duplicates/server/services/worker-match/normalize';
import { compareMatchScores, scoreWorkerMatch } from '../../../../../../worker.duplicates/server/services/worker-match/score';
import { SCENARIO_STOP_MESSAGES } from '../../../../../../worker.duplicates/server/services/worker-match/scenario';
import { getWorkerMatchSettings } from '../../../../../../worker.duplicates/server/services/worker-match/settings';
import { loadWorkerMatchExtras } from '../../../../../../worker.duplicates/server/storage/workers/match-index';
import { validateSSN } from '@shared/utils/ssn';
import { getTodayYmd } from '@shared/utils/date';
import {
  monthlyUploadWithholdingEnabled,
  uploadLaunchArguments,
  WITHHOLDING_FIELD_ID,
  WITHHOLDING_NOT_COLLECTED_REFUSAL,
} from '../../../../../shared/s1-imported-upload';

/** True when a saved column mapping (either shape) points a column at withholding. */
export function mappingIncludesWithholding(mapping: Record<string, string> | null | undefined): boolean {
  if (!mapping) return false;
  return Object.entries(mapping).some(([key, value]) =>
    value && value !== '_unmapped' && (key === WITHHOLDING_FIELD_ID || value === WITHHOLDING_FIELD_ID));
}
import { getDcRetiredDisabilityRowMode } from '../../../../services/sitespecific/bao/dc-settings.js';

/*
 * BAO helpers that import the storage implementation directly are loaded on
 * first use. This file registers with the component's server modules, which
 * every process (and many unit tests) import eagerly; a static edge here would
 * construct the whole storage layer just by loading the component.
 */
const loadBaoShared = () => import('../../../trust/eligibility/plugins/bao-shared.js');
const loadBaoHourly = () => import('../../../ledger/charge/plugins/sitespecific-bao-hourly.js');
async function isDcFundEmployer(employerId: string): Promise<boolean> {
  const { isDcFundEmployer: check } = await import('../../../../services/sitespecific/bao/dc-grant.js');
  return check(employerId);
}
import {
  findUnreportedGapsBetweenFmlaMonths,
  isRetiredDisabilityStatusOption,
  monthYmd,
} from '../../../../services/sitespecific/bao/dc-eligibility.js';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeStatus(value: string): string {
  return String(value).toLowerCase().replace(/\s+/g, '');
}

export const DOB_PLACEHOLDER_OR_FUTURE_MESSAGE =
  'Date of birth looks like a placeholder or is in the future. Please check your file.';

export const UNMATCHED_INVALID_SSN_MESSAGE =
  "This SSN isn't valid and doesn't match a worker we have. Please correct your file.";

export const SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE = SCENARIO_STOP_MESSAGES.differentPerson;
export const B3_SSN_BELONGS_TO_DIFFERENT_WORKER_MESSAGE = SCENARIO_STOP_MESSAGES.ssnBelongsToDifferentWorker;

export type BaoValidationError = ValidationError & {
  hintWorkerId?: string;
  hintWorkerName?: string;
  hintWorkerSsnLast4?: string | null;
};

export function isPlaceholderOrFutureBirthDate(ymd: string, todayYmd: string = getTodayYmd()): boolean {
  return ymd < WORKER_MATCH_CONFIG.placeholderBirthDateBefore || ymd > todayYmd;
}

// Fund configuration is constant during one validation pass. Never share it
// across runs: re-validation must see a changed setting.
const validationSettings = new AsyncLocalStorage<{
  employerId?: string | null;
  retiredMode?: Awaited<ReturnType<typeof getDcRetiredDisabilityRowMode>>;
  uploadMode?: VerifyMode;
  allowInvalidTaxId?: boolean;
  dobWarnings: SsnWarning[];
  todayYmd: string;
  invalidSsnMatchMemo: Map<string, Promise<boolean>>;
  ssnHolders?: Map<string, { id: string }>;
  holderIdentityMemo: Map<string, Promise<NormalizedIdentity | null>>;
}>();

/** Day-of-month used for the (earlier) Active row when an FMLA month is split. */
export const FMLA_SPLIT_ACTIVE_DAY = 1;
/** Day-of-month used for the FMLA top-up row (later, so the timeline reads "went on FMLA"). */
export const FMLA_SPLIT_FMLA_DAY = 15;

export interface FmlaSplit {
  /** True when the month should be recorded as two rows (Active + FMLA top-up). */
  split: boolean;
  /** Hours recorded as Active (the reported amount when splitting). */
  activeHours: number;
  /** FMLA top-up hours (threshold − reported); 0 when not splitting. */
  fmlaHours: number;
}

/**
 * Pure FMLA split math: an FMLA-status month with reported hours > 0 is
 * split into Active (as reported) + FMLA (top-up to the worker's threshold)
 * ONLY when the threshold resolved and the reported hours fall short of it.
 * At/over threshold, unresolvable threshold, or non-positive hours → record
 * as reported (no split, never a negative top-up).
 */
export function computeFmlaSplit(reportedHours: number, threshold: number, thresholdResolved: boolean): FmlaSplit {
  if (!thresholdResolved || !isFinite(reportedHours) || reportedHours <= 0 || !isFinite(threshold) || threshold <= reportedHours) {
    return { split: false, activeHours: 0, fmlaHours: 0 };
  }
  return { split: true, activeHours: reportedHours, fmlaHours: threshold - reportedHours };
}

/** Parse a withholding value the way processing does ($ and commas stripped). */
export function parseWithholdingAmount(raw: unknown): number {
  return typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[$,]/g, ''));
}

export interface PreviewWorkerRow {
  rowIndex: number;
  ssnMasked: string;
  name: string | null;
  workerId: string | null;
  statusName: string;
  /** Employment status code (e.g. ECHP), when the status resolved. */
  statusCode?: string | null;
  reportedHours: number;
  activeHours: number;
  fmlaHours: number;
  totalHours: number;
  fmlaSplit: boolean;
  threshold: number | null;
  billedAmount: string;
  withholdingAmount: string | null;
  notes: string[];
  /** Held for fund review or removed in Verify Workers: not posted or billed. */
  excluded?: boolean;
  /** Correction previews only: hours currently posted for this employer/month. */
  currentHours?: number | null;
  /** Correction previews only: estimated billing for the posted hours at current rates. */
  currentBilledAmount?: string | null;
  /** Correction previews only: corrected billing minus current billing. */
  billedDifference?: string | null;
}

export interface PreviewResults {
  year: number;
  month: number;
  withholdingMapped: boolean;
  /** True for correction previews: rows carry current-vs-corrected comparison. */
  comparesPosted?: boolean;
  workers: PreviewWorkerRow[];
  totals: {
    workers: number;
    reportedHours: number;
    activeHours: number;
    fmlaHours: number;
    totalHours: number;
    billedAmount: string;
    withholdingTotal: string | null;
    currentHours?: number;
    currentBilledAmount?: string;
    billedDifference?: string;
  };
  completedAt: string;
}

/**
 * BAO Monthly Hours Upload wizard engine.
 *
 * Extends core's feed engine. Employment-status mapping, hours upsert,
 * work-status sync and contact policy belong to this component:
 *
 * - NO benefit-eligibility fields or benefit-grant processing.
 * - Address (line 1, city, state, postal code), phone number, and date of
 *   birth are REQUIRED for every row.
 * - Optional "Employee Withholding Amount" column: when mapped and non-zero,
 *   a stored withholding ALLOCATION is recorded per worker (the worker's EA
 *   on the BAO fund account — from the enabled `bao-hourly` charge plugin
 *   config — is ensured at upload time). No ledger money moves at upload;
 *   worker-side credits are created when an employer payment is posted with
 *   this upload selected as its allocation source (charge plugin
 *   `bao-er-report-to-ee-allocation`). Idempotent per upload+worker; blocked
 *   once the upload's allocations are consumed by a payment.
 * - Every row is checked for a possible existing worker in the Verify
 *   step (see bao-verify-workers.ts). `resolveRowWorker`, `canCreateWorker`
 *   and `afterCreateWorker` apply its decisions: post to a chosen worker,
 *   leave a removed or held row out of hours and charges, create a new worker
 *   and record the "not a duplicate" pairs. With blocking off, unreviewed
 *   rows are processed as before with a warning.
 */
export class BaoMonthlyHoursWizard extends FeedWizard {
  name = 'bao_monthly_hours';
  displayName = 'BAO Monthly Hours Upload';
  description = 'Monthly hours upload for a BAO employer';
  isMonthly = true;
  entityType = 'employer';

  getLaunchArguments(): LaunchArgument[] {
    const { year, month } = getPreviousCalendarMonth();
    return [
      { id: 'year', name: 'Work Year', type: 'year', required: true, description: 'Calendar year in which the hours were worked', defaultValue: year },
      { id: 'month', name: 'Work Month', type: 'month', required: true, description: 'Calendar month in which the hours were worked', defaultValue: month },
    ];
  }

  getStatuses() {
    return [
      { id: 'draft', name: 'Draft', description: 'Initial draft state' },
      { id: 'complete', name: 'Complete', description: 'Feed generation complete' },
    ];
  }

  protected async validateNewWorkerRow(row: Record<string, any>, rowIndex: number): Promise<ValidationError[]> {
    return Object.entries({ addressLine1: 'Address 1', city: 'City', state: 'State', postalCode: 'Postal Code' })
      .filter(([field]) => !String(row[field] ?? '').trim())
      .map(([field, name]) => ({ rowIndex, field, message: `${name} is required when creating a new worker` }));
  }

  protected getEmploymentStatusOptions() { return monthlyHoursPolicy.employmentStatuses(); }
  protected resolveEmploymentStatusOption(value: unknown) { return monthlyHoursPolicy.resolveStatus(value); }
  protected classifyUnmappedRow(index: number, errors: ValidationError[]) { monthlyHoursPolicy.classifyUnmappedRow(index, errors); }
  protected runWithEmployerStatusContext<T>(employerId: string, fn: () => Promise<T>) { return monthlyHoursPolicy.run(employerId, fn); }
  protected syncWorkStatusFromEmployment(workerId: string, status: { id: string; name: string; code: string; employed: boolean }, year: number, month: number) {
    return monthlyHoursPolicy.syncWorkStatus(workerId, status, year, month);
  }
  protected processWorkerContactInfo(workerId: string, row: Record<string, any>) { return monthlyHoursPolicy.processContact(workerId, row); }

  protected ownsSsnValidation(): boolean { return true; }

  /**
   * Clear downstream Verify Workers and Preview results whenever a new file is
   * uploaded, while preserving `newWorkerDecisions` so decisions on untouched
   * rows (matched by `rowKey`) survive the next scan.
   */
  private async clearDownstreamVerifyAndPreview(wizardId: string): Promise<void> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) return;
    const data = (wizard.data && typeof wizard.data === 'object' ? { ...(wizard.data as Record<string, any>) } : {}) as Record<string, any>;
    let changed = false;
    if ('verifyNewWorkers' in data) { delete data.verifyNewWorkers; changed = true; }
    if ('previewResults' in data) { delete data.previewResults; changed = true; }
    if (data.progress && typeof data.progress === 'object') {
      const progress = { ...data.progress };
      if ('verify' in progress) { delete progress.verify; changed = true; }
      if ('preview' in progress) { delete progress.preview; changed = true; }
      data.progress = progress;
    }
    if (changed) {
      await storage.wizards.update(wizardId, { data });
    }
  }

  override async associateFile(wizardId: string, fileData: any): Promise<any> {
    const file = await super.associateFile(wizardId, fileData);
    await this.clearDownstreamVerifyAndPreview(wizardId);
    return file;
  }

  async validateFeedData(wizardId: string, batchSize = 100, onProgress?: (progress: { processed: number; total: number; validRows: number; invalidRows: number }) => void, runId?: string): Promise<ValidationResults> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) throw new Error('Wizard not found');
    const results = await monthlyHoursPolicy.run(wizard.entityId || '', () =>
      validationSettings.run(
        {
          employerId: wizard.entityId ?? null,
          dobWarnings: [],
          todayYmd: getTodayYmd(),
          invalidSsnMatchMemo: new Map(),
          holderIdentityMemo: new Map(),
        },
        () => super.validateFeedData(wizardId, batchSize, onProgress, runId),
      ));
    await this.clearDownstreamVerifyAndPreview(wizardId);
    return results;
  }

  protected async prepareValidationRows(rows: Record<string, any>[], mode: 'create' | 'update'): Promise<void> {
    await super.prepareValidationRows(rows, mode);
    const settings = validationSettings.getStore();
    if (!settings) return;
    if (typeof storage.workers?.getWorkersBySSNs !== 'function') return;
    const validSsns: string[] = [];
    for (const row of rows) {
      const rawSsn = row.ssn !== undefined && row.ssn !== null ? String(row.ssn).trim() : '';
      if (!rawSsn) continue;
      const digits = rawSsn.replace(/\D/g, '');
      const padded = digits.length > 0 && digits.length <= 9 ? digits.padStart(9, '0') : null;
      const normalizedSsn = normalizeSsn(padded);
      if (normalizedSsn && validateSSN(normalizedSsn).valid) {
        validSsns.push(normalizedSsn);
      }
    }
    if (validSsns.length > 0) {
      settings.ssnHolders = await storage.workers.getWorkersBySSNs(validSsns);
    } else {
      settings.ssnHolders = new Map();
    }
  }

  protected finalizeValidationResults(results: ValidationResults): void {
    monthlyHoursPolicy.finalizeValidation(results);
    super.finalizeValidationResults(results);
    const settings = validationSettings.getStore();
    if (settings && settings.dobWarnings.length > 0) {
      results.dobWarnings = settings.dobWarnings;
    }
  }

  /**
   * A raw uploaded date as BAO processing reads it (two-digit years, Excel
   * serials, ISO, slash dates), or null when blank or not a date. For callers
   * outside the wizard that hold a raw row, e.g. Identity Review.
   */
  normalizeUploadedDate(value: unknown): string | null {
    try {
      return this.parseDate(typeof value === 'string' ? value.trim() : value);
    } catch {
      return null;
    }
  }

  /**
   * BAO employer files commonly use slash-delimited two-digit birth years.
   * Keep this expansion local to this wizard, then delegate to the shared
   * parser so canonical formatting and existing formats remain unchanged.
   */
  protected parseDate(dateValue: unknown): string | null {
    if (typeof dateValue === 'string') {
      const trimmed = dateValue.trim();
      const shortYearMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
      if (shortYearMatch) {
        const [, month, day, shortYear] = shortYearMatch;
        const yy = parseInt(shortYear, 10);
        const year = yy <= 29 ? 2000 + yy : 1900 + yy;
        return super.parseDate(`${month}/${day}/${year}`);
      }
    }

    try {
      return super.parseDate(dateValue);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Invalid calendar date:')) {
        throw error;
      }
      throw new Error(
        `Invalid date format: ${dateValue}. Supported formats: M/D/YY, MM/DD/YY, M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, or Excel serial number`,
      );
    }
  }

  getFields(): FeedField[] {
    const parentFields = monthlyHoursFields.map(field => ({ ...field }));
    const requiredOverrides = new Set([
      'dateOfBirth',
      'phoneNumber',
      'addressLine1',
      'city',
      'state',
      'postalCode',
    ]);

    const fields = parentFields
      .map((f) => {
        if (requiredOverrides.has(f.id)) {
          return {
            ...f,
            required: true,
            description: f.id === 'dateOfBirth'
              ? 'Worker date of birth (M/D/YY, MM/DD/YY, M/D/YYYY, MM/DD/YYYY, or YYYY-MM-DD)'
              : (f.description || f.name).replace(/\s*\(optional\)\s*$/i, ''),
          };
        }
        return f;
      });

    fields.push({
      id: 'withholdingAmount',
      name: 'Employee Withholding Amount',
      type: 'number',
      required: false,
      description:
        'Optional dollar amount withheld from the employee, recorded as a payment allocated on the worker\u2019s behalf for the work month',
      displayOrder: 16,
    });

    return fields;
  }

  /**
   * Whether this upload collects employee withholding. Corrections override
   * this to never collect it, migrated or not.
   */
  collectsWithholding(data: unknown): boolean {
    return monthlyUploadWithholdingEnabled(data);
  }

  /** Correction previews compare corrected rows with the hours already posted. */
  protected previewComparesPosted(): boolean {
    return false;
  }

  /**
   * The Map field list for one upload: withholding is offered only on
   * uploads that collect it (see `monthlyUploadWithholdingEnabled`).
   */
  getFieldsFor(data: unknown): FeedField[] {
    const fields = this.getFields();
    return this.collectsWithholding(data)
      ? fields
      : fields.filter((f) => f.id !== WITHHOLDING_FIELD_ID);
  }

  /**
   * Every validate/verify/preview/process path reads rows here, so a saved
   * withholding mapping on an upload that does not collect withholding is
   * refused once, before any of them can use it.
   */
  async loadMappedRows(wizardId: string): ReturnType<FeedWizard['loadMappedRows']> {
    const loaded = await super.loadMappedRows(wizardId);
    if (!this.collectsWithholding(loaded.wizardData) &&
        mappingIncludesWithholding(loaded.wizardData?.columnMapping)) {
      throw new Error(WITHHOLDING_NOT_COLLECTED_REFUSAL);
    }
    return loaded;
  }

  getSteps(): WizardStep[] {
    return [
      { id: 'upload', name: 'Upload', description: 'Upload data file' },
      { id: 'map', name: 'Map', description: 'Map fields to schema' },
      { id: 'validate', name: 'Validate', description: 'Validate data integrity' },
      { id: 'verify', name: 'Verify New Workers', description: 'Confirm or reject creation of unknown-SSN workers' },
      { id: 'preview', name: 'Preview', description: 'Preview per-worker hours, billing, and withholding before processing' },
      { id: 'process', name: 'Process', description: 'Process and transform data' },
      { id: 'review', name: 'Review', description: 'Review results' },
    ];
  }

  /** Validate BAO-specific amount fields before the Process step. */
  async validateRow(row: Record<string, any>, rowIndex: number, mode: 'create' | 'update'): Promise<ValidationError[]> {
    row.numberOfHours = defaultBlankHours(row.numberOfHours);
    const errors = await super.validateRow(row, rowIndex, mode);
    if (row.employmentStatus !== undefined && row.employmentStatus !== null && row.employmentStatus !== '') {
      await monthlyHoursPolicy.validateStatus(row, rowIndex, errors, await this.getEmploymentStatusOptions());
    }

    // Withholding amount must parse the same way processing parses it
    // ($ and commas allowed) and cannot be negative. Remove any parent
    // "must be a number" error for values processing would accept.
    const rawWh = row.withholdingAmount;
    if (rawWh !== undefined && rawWh !== null && String(rawWh).trim() !== '') {
      const amount = parseWithholdingAmount(rawWh);
      for (let i = errors.length - 1; i >= 0; i--) {
        if (errors[i].field === 'withholdingAmount' && isFinite(amount) && amount >= 0) {
          errors.splice(i, 1);
        }
      }
      if (!isFinite(amount)) {
        errors.push({
          rowIndex,
          field: 'withholdingAmount',
          message: `Invalid withholding amount: ${rawWh}`,
          value: rawWh,
        });
      } else if (amount < 0) {
        errors.push({
          rowIndex,
          field: 'withholdingAmount',
          message: `Withholding amount cannot be negative: ${rawWh}`,
          value: rawWh,
        });
      }
    }

    // Hours must be a finite number (blank was already coerced to 0 by the
    // parent) and cannot be negative.
    const rawHours = row.numberOfHours;
    if (rawHours !== undefined && rawHours !== null && String(rawHours).trim() !== '') {
      const hours = typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours));
      if (isFinite(hours) && hours < 0) {
        errors.push({
          rowIndex,
          field: 'numberOfHours',
          message: `Number of Hours cannot be negative: ${rawHours}`,
          value: rawHours,
        });
      }
    }

    // Retired employer-reported Disability rows: per fund configuration the
    // upload either REJECTS the row (validation error — nothing is written)
    // or FLAGS it for review (surfaced in Preview; the row is otherwise
    // recorded exactly as reported — employer data is never rewritten, and
    // LOA is never translated).
    if (row.employmentStatus) {
      try {
        const option = await this.resolveEmploymentStatusOption(row.employmentStatus);
        if (option && isRetiredDisabilityStatusOption(option)) {
          const settings = validationSettings.getStore();
          const mode = settings
            ? (settings.retiredMode ??= await getDcRetiredDisabilityRowMode())
            : await getDcRetiredDisabilityRowMode();
          if (mode === 'reject') {
            errors.push({
              rowIndex,
              field: 'employmentStatus',
              message:
                'The employer-reported "Disability" status is retired and this fund is configured to reject it — Disability Credit is handled through DC cases, not employer hours uploads',
              value: row.employmentStatus,
            });
          }
        }
      } catch {
        // Unresolvable status is reported by the parent's own validation.
      }
    }

    // Placeholder (before 1901-01-01, e.g. 1900-01-01) or future dates of birth:
    // warning in post_and_flag (or unset mode), blocking error in stop_and_resolve.
    if (row.dateOfBirth !== undefined && row.dateOfBirth !== null && String(row.dateOfBirth).trim() !== ''
      && !errors.some((e) => e.field === 'dateOfBirth')) {
      const parsedDob = this.normalizeUploadedDate(row.dateOfBirth);
      const settings = validationSettings.getStore();
      if (parsedDob && isPlaceholderOrFutureBirthDate(parsedDob, settings?.todayYmd)) {
        const uploadMode = settings
          ? (settings.uploadMode !== undefined ? settings.uploadMode : (settings.uploadMode = await currentVerifyMode()))
          : await currentVerifyMode();
        if (uploadMode === 'stop_and_resolve') {
          errors.push({
            rowIndex,
            field: 'dateOfBirth',
            message: DOB_PLACEHOLDER_OR_FUTURE_MESSAGE,
            value: row.dateOfBirth,
          });
        } else if (settings) {
          settings.dobWarnings.push({
            rowIndex,
            value: row.dateOfBirth,
            message: DOB_PLACEHOLDER_OR_FUTURE_MESSAGE,
          });
        }
      }
    }

    // Unmatched invalid SSN / ITIN / placeholder SSN: reject at validation in
    // every upload mode unless workerMatch.allowInvalidTaxId is turned on.
    // Matched rows (by alternate/system ID or strong name+DOB) pass validation
    // and continue to Verify/Process as Scenario C.
    const rawSsn = row.ssn !== undefined && row.ssn !== null ? String(row.ssn).trim() : '';
    if (rawSsn !== '' && !errors.some((e) => e.field === 'ssn')) {
      const digits = rawSsn.replace(/\D/g, '');
      const padded = digits.length > 0 && digits.length <= 9 ? digits.padStart(9, '0') : null;
      const normalizedSsn = normalizeSsn(padded);
      const isValidSsn = !!normalizedSsn && validateSSN(normalizedSsn).valid;
      if (!isValidSsn) {
        const settings = validationSettings.getStore();
        const allowInvalidTaxId = settings
          ? (settings.allowInvalidTaxId ??= (await getWorkerMatchSettings()).allowInvalidTaxId)
          : (await getWorkerMatchSettings()).allowInvalidTaxId;
        if (!allowInvalidTaxId) {
          const firstName = row.firstName?.toString().trim() || null;
          const lastName = row.lastName?.toString().trim() || null;
          const parsedDob = row.dateOfBirth !== undefined && row.dateOfBirth !== null && String(row.dateOfBirth).trim() !== ''
            ? this.normalizeUploadedDate(row.dateOfBirth)
            : null;
          const checkMatch = async (): Promise<boolean> => {
            const candidates = await storage.workers.findWorkerMatchCandidates(
              { given: firstName, family: lastName, ssn: padded, birthDate: parsedDob },
              { scope: 'all', today: settings?.todayYmd },
            );
            return candidates.some((c) =>
              c.score.ssnSource === 'incorrectly_reported'
              || c.score.ssnSource === 'previous'
              || c.score.ssnSource === 'alt_tax_id'
              || (c.score.level === 'strong' && c.score.ssnSource === 'actual'),
            );
          };
          let matchesExisting: boolean;
          if (settings) {
            const normalized = normalizeName({ given: firstName, family: lastName });
            const memoKey = JSON.stringify([padded, normalized.given, normalized.family, parsedDob]);
            let pending = settings.invalidSsnMatchMemo.get(memoKey);
            if (!pending) {
              pending = checkMatch().catch((err) => {
                settings.invalidSsnMatchMemo.delete(memoKey);
                throw err;
              });
              settings.invalidSsnMatchMemo.set(memoKey, pending);
            }
            matchesExisting = await pending;
          } else {
            matchesExisting = await checkMatch();
          }
          if (!matchesExisting) {
            errors.push({
              rowIndex,
              field: 'ssn',
              message: UNMATCHED_INVALID_SSN_MESSAGE,
              value: padded ? `${padded.slice(0, 3)}-${padded.slice(3, 5)}-${padded.slice(5)}` : row.ssn,
            });
          }
        }
      } else if (normalizedSsn) {
        // B3 and D8 hard rejects: in EVERY upload mode (null, post_and_flag,
        // stop_and_resolve), if the uploaded SSN belongs to an existing worker X
        // whose name and DOB both differ from the row (and no other worker holds
        // this SSN as an accepted alternate ID), reject the row at validation.
        const settings = validationSettings.getStore();
        let holderId: string | null = null;
        if (settings?.ssnHolders) {
          holderId = settings.ssnHolders.get(normalizedSsn)?.id ?? null;
        } else if (typeof storage.workers?.getWorkersBySSNs === 'function') {
          const fetched = await storage.workers.getWorkersBySSNs([normalizedSsn]);
          holderId = fetched.get(normalizedSsn)?.id ?? null;
        }
        if (holderId && typeof storage.workerIdentityReview?.loadWorkerIdentities === 'function') {
          const loadHolderIdentity = async (): Promise<NormalizedIdentity | null> => {
            const [identMap, extrasMap] = await Promise.all([
              storage.workerIdentityReview.loadWorkerIdentities([holderId!]),
              loadWorkerMatchExtras([holderId!]).catch(() => new Map()),
            ]);
            const w = identMap.get(holderId!);
            if (!w) return null;
            const extra = extrasMap.get(holderId!);
            return normalizeIdentity(
              {
                given: w.given,
                middle: w.middle,
                family: w.family,
                ssn: w.ssn,
                birthDate: w.birthDate,
                aliases: extra?.aliases,
                altSsns: extra?.altSsns,
              },
              { today: settings?.todayYmd },
            );
          };
          let holderIdentity: NormalizedIdentity | null;
          if (settings) {
            let pending = settings.holderIdentityMemo.get(holderId);
            if (!pending) {
              pending = loadHolderIdentity().catch((err) => {
                settings.holderIdentityMemo.delete(holderId!);
                throw err;
              });
              settings.holderIdentityMemo.set(holderId, pending);
            }
            holderIdentity = await pending;
          } else {
            holderIdentity = await loadHolderIdentity();
          }
          if (holderIdentity) {
            const firstName = row.firstName?.toString().trim() || null;
            const lastName = row.lastName?.toString().trim() || null;
            const parsedDob = row.dateOfBirth !== undefined && row.dateOfBirth !== null && String(row.dateOfBirth).trim() !== ''
              ? this.normalizeUploadedDate(row.dateOfBirth)
              : null;
            const incoming = normalizeIdentity(
              { given: firstName, family: lastName, ssn: normalizedSsn, birthDate: parsedDob },
              { today: settings?.todayYmd },
            );
            const holderScore = scoreWorkerMatch(incoming, holderIdentity);
            if (holderScore.name === 'none' && holderScore.dob === 'different') {
              const candidates = typeof storage.workers?.findWorkerMatchCandidates === 'function'
                ? await storage.workers.findWorkerMatchCandidates(
                    { given: firstName, family: lastName, ssn: normalizedSsn, birthDate: parsedDob },
                    { scope: 'all', today: settings?.todayYmd },
                  )
                : [];
              const acceptedAltHit = candidates.some(
                (c) =>
                  c.workerId !== holderId &&
                  (c.score.ssnSource === 'incorrectly_reported' ||
                    c.score.ssnSource === 'previous' ||
                    c.score.ssnSource === 'alt_tax_id'),
              );
              if (!acceptedAltHit) {
                const isB3 = candidates.some(
                  (c) =>
                    c.workerId !== holderId &&
                    c.score.level === 'strong' &&
                    c.score.ssnSource === 'actual' &&
                    c.score.dob === 'exact',
                );
                let message: string = isB3
                  ? B3_SSN_BELONGS_TO_DIFFERENT_WORKER_MESSAGE
                  : SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE;
                const hintMeta: Pick<BaoValidationError, 'hintWorkerId' | 'hintWorkerName' | 'hintWorkerSsnLast4'> = {};
                const employerId = settings?.employerId ?? null;
                if (!isB3 && employerId && typeof storage.workerIdentityReview?.workersReportedByEmployer === 'function') {
                  const nameDobMatches = candidates
                    .filter(
                      (c) =>
                        c.workerId !== holderId &&
                        (c.score.level === 'strong' || c.score.level === 'medium') &&
                        c.score.name !== 'none' &&
                        c.score.dob !== 'different' &&
                        c.score.dob !== 'missing',
                    )
                    .sort((a, b) => compareMatchScores(a.score, b.score));
                  if (nameDobMatches.length > 0) {
                    const reported = await storage.workerIdentityReview.workersReportedByEmployer(
                      employerId,
                      nameDobMatches.map((c) => c.workerId),
                    );
                    const hintCandidate = nameDobMatches.find((c) => reported.has(c.workerId));
                    if (hintCandidate) {
                      const hintIdentMap = await storage.workerIdentityReview.loadWorkerIdentities([hintCandidate.workerId]);
                      const hintWorker = hintIdentMap.get(hintCandidate.workerId);
                      if (hintWorker) {
                        const hintName =
                          hintWorker.displayName ||
                          [hintWorker.given, hintWorker.family].filter(Boolean).join(' ') ||
                          null;
                        const hintDigits = String(hintWorker.ssn ?? '').replace(/\D/g, '');
                        const hintLast4 = hintDigits.length >= 4 ? hintDigits.slice(-4) : null;
                        if (hintName) {
                          const who = hintLast4 ? `${hintName}, SSN ending ${hintLast4}` : hintName;
                          message = `${SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE} A worker you report, ${who}, has this name and date of birth. Did you mean their SSN?`;
                          hintMeta.hintWorkerId = hintCandidate.workerId;
                          hintMeta.hintWorkerName = hintName;
                          hintMeta.hintWorkerSsnLast4 = hintLast4;
                        }
                      }
                    }
                  }
                }
                const err: BaoValidationError = {
                  rowIndex,
                  field: 'ssn',
                  message,
                  value: `***-**-${normalizedSsn.slice(-4)}`,
                  ...hintMeta,
                };
                errors.push(err);
              }
            }
          }
        }
      }
    }

    this.classifyUnmappedRow(rowIndex, errors);
    return errors;
  }

  /**
   * Upload-review gap check for one worker: months strictly between the
   * worker's FMLA months (existing canonical hours plus the month being
   * uploaded) that have NO reported hours rows at all. Read-only; memoized
   * per preview run in `_fmlaGapMemo` (cleared per computePreview call via
   * fresh Map created lazily keyed by worker).
   */
  private readonly _fmlaGapMemo = new Map<string, Promise<string[]>>();

  protected async findFmlaGapMonths(workerId: string, uploadYear: number, uploadMonth: number): Promise<string[]> {
    const memoKey = `${workerId}|${uploadYear}-${uploadMonth}`;
    const memoized = this._fmlaGapMemo.get(memoKey);
    if (memoized) return memoized;
    const promise = (async () => {
      const allHours = await storage.workerHours.getWorkerHours(workerId);
      const options = await this.getEmploymentStatusOptions();
      const fmlaIds = new Set(options.filter((o) => this.isFmlaOption(o)).map((o) => o.id));
      const fmlaMonths = new Set<string>();
      const reportedMonths = new Set<string>();
      for (const h of allHours as Array<{ year: number; month: number; employmentStatusId: string; hours: number | null }>) {
        const ym = monthYmd(h.year, h.month);
        reportedMonths.add(ym);
        if (fmlaIds.has(h.employmentStatusId) && (h.hours ?? 0) > 0) {
          fmlaMonths.add(ym);
        }
      }
      // The month being uploaded is an FMLA month too (this is called from an
      // FMLA row) and is by definition reported.
      const uploadYm = monthYmd(uploadYear, uploadMonth);
      fmlaMonths.add(uploadYm);
      reportedMonths.add(uploadYm);
      return findUnreportedGapsBetweenFmlaMonths(
        Array.from(fmlaMonths),
        Array.from(reportedMonths),
      );
    })();
    promise.catch(() => {});
    this._fmlaGapMemo.set(memoKey, promise);
    // Bound the memo: preview runs are per-request; avoid unbounded growth.
    if (this._fmlaGapMemo.size > 5000) this._fmlaGapMemo.clear();
    return promise;
  }

  /** True when this employment-status option is the FMLA status. */
  private isFmlaOption(option: { name: string; code: string }): boolean {
    return normalizeStatus(option.name) === 'fmla' || normalizeStatus(option.code || '') === 'fmla';
  }

  /** Find the "Active" employment-status option (by name, falling back to code `default`). */
  private async findActiveOption(): Promise<{ id: string; name: string; code: string; employed: boolean } | undefined> {
    const options = await this.getEmploymentStatusOptions();
    return (
      options.find((o) => normalizeStatus(o.name) === 'active') ||
      options.find((o) => normalizeStatus(o.code || '') === 'active') ||
      options.find((o) => normalizeStatus(o.code || '') === 'default')
    );
  }

  /**
   * Resolve the FMLA split for a worker-month: threshold as-of the last day
   * of the reporting month via the shared BAO threshold resolution
   * (employer → industry → member status). Unresolvable threshold → no split.
   */
  private async resolveFmlaSplit(
    workerId: string,
    employerId: string,
    year: number,
    month: number,
    reportedHours: number,
  ): Promise<FmlaSplit & { threshold: number | null }> {
    const { lastDayOfMonthYmd, resolveBaoThreshold } = await loadBaoShared();
    const asOfYmd = lastDayOfMonthYmd(year, month);
    const { threshold, resolved } = await resolveBaoThreshold(workerId, employerId, asOfYmd, 0);
    const split = computeFmlaSplit(reportedHours, threshold, resolved);
    return { ...split, threshold: resolved ? threshold : null };
  }

  /**
   * Per-wizardId cache of existing (employer, year, month) hours rows,
   * pre-fetched once before the processing loop begins. The `dirty` set
   * tracks workers that have already had reconcile+upsert run during this
   * pass; a duplicate SSN whose worker is dirty gets a fresh targeted query
   * so it sees rows written by its first occurrence. Keyed by wizardId so
   * concurrent uploads don't collide. Cleared in `processFeedData` finally.
   */
  private readonly _monthHoursRunCache = new Map<
    string,
    {
      rows: Map<string, Array<{ id: string; day: number }>>;
      dirty: Set<string>;
    }
  >();

  /**
   * Mark a worker as having been fully processed (reconcile + upsert done)
   * within the current run so its next reconcile re-queries actual DB state.
   */
  private _markWorkerDirty(wizardId: string | undefined, workerId: string): void {
    if (wizardId) {
      this._monthHoursRunCache.get(wizardId)?.dirty.add(workerId);
    }
  }

  /**
   * Reconcile the full worker/employer/month row set: delete every existing
   * hours row whose day is not in `keepDays` (stale FMLA top-ups, legacy
   * multi-day/manual rows) BEFORE the upserts write the intended rows, so the
   * month never carries duplicate hours. `deleteWorkerHours` executes the
   * charge plugins with hours:0 for each removed row, reversing its charges.
   *
   * Cache usage during a run:
   * - First occurrence of a worker: O(1) lookup in the pre-fetch cache.
   * - Duplicate SSN (worker already dirty): issues a targeted
   *   `getWorkerHoursForMonth` query so it sees rows written by the earlier
   *   occurrence — far cheaper than the original full scan but correct.
   * - No cache (called outside a run): targeted query as fallback.
   * - New worker (absent from cache, not dirty): treated as having no prior
   *   rows — correct since none exist yet.
   */
  private async reconcileMonthRows(
    workerId: string,
    employerId: string,
    year: number,
    month: number,
    keepDays: number[],
    wizardId?: string,
  ): Promise<void> {
    const keep = new Set(keepDays);

    const runCache = wizardId ? this._monthHoursRunCache.get(wizardId) : undefined;
    let existingRows: Array<{ id: string; day: number }>;

    if (runCache) {
      if (runCache.dirty.has(workerId)) {
        // Duplicate SSN: re-query to see rows written by the earlier
        // occurrence and refresh the cache entry for subsequent deletes.
        existingRows = await storage.workerHours.getWorkerHoursForMonth(workerId, employerId, year, month);
        runCache.rows.set(workerId, existingRows.slice());
      } else {
        // First occurrence: use the O(1) pre-fetch snapshot.
        existingRows = runCache.rows.get(workerId) ?? [];
      }
    } else {
      // No run cache (outside processFeedData): targeted query, never the
      // expensive all-employers/all-months full scan.
      existingRows = await storage.workerHours.getWorkerHoursForMonth(workerId, employerId, year, month);
    }

    const stale = existingRows.filter((r) => !keep.has(r.day ?? 1));
    for (const r of stale) {
      await storage.workerHours.deleteWorkerHours(r.id);
      // Keep the in-memory cache coherent within this reconcile call.
      if (runCache) {
        const workerRows = runCache.rows.get(workerId);
        if (workerRows) {
          const idx = workerRows.findIndex((x) => x.id === r.id);
          if (idx >= 0) workerRows.splice(idx, 1);
        }
      }
    }
  }

  /**
   * FMLA split: a row whose status resolves to FMLA with reported hours > 0
   * becomes TWO hours rows — the reported amount as Active (dated day 1) plus
   * an FMLA row topping up to the worker's threshold (dated day 15) — so
   * billing can distinguish Active vs FMLA hours per fund. When the reported
   * hours already meet/exceed the threshold, the threshold can't be resolved,
   * or no Active status option exists, the month is recorded as reported
   * (single row, parent behavior) and any stale top-up row is removed.
   */
  protected async processWorkerHours(workerId: string, row: Record<string, any>, wizard: any): Promise<void> {
    const employerId = wizard.entityId;
    const wizardData = (wizard.data as any) || {};
    const launchArguments = uploadLaunchArguments(wizardData);
    const year = typeof launchArguments.year === 'number' ? launchArguments.year : parseInt(String(launchArguments.year), 10);
    const month = typeof launchArguments.month === 'number' ? launchArguments.month : parseInt(String(launchArguments.month), 10);

    const rawHours = row.numberOfHours;
    const isBlankHours = rawHours === undefined || rawHours === null || rawHours === '';
    const hours = isBlankHours ? 0 : typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours));

    // Decide whether the FMLA split applies; anything unusual falls back to
    // the parent's single-row behavior (which re-validates everything).
    let splitPlan:
      | { activeOption: { id: string }; fmlaOption: { id: string; name: string; code: string; employed: boolean }; activeHours: number; fmlaHours: number }
      | null = null;
    if (
      employerId &&
      isFinite(year) &&
      isFinite(month) &&
      isFinite(hours) &&
      hours > 0 &&
      row.employmentStatus
    ) {
      const option = await this.resolveEmploymentStatusOption(row.employmentStatus);
      if (option && this.isFmlaOption(option)) {
        const split = await this.resolveFmlaSplit(workerId, employerId, year, month, hours);
        if (split.split) {
          const activeOption = await this.findActiveOption();
          if (activeOption) {
            splitPlan = { activeOption, fmlaOption: option, activeHours: split.activeHours, fmlaHours: split.fmlaHours };
          } else {
            logger.warn('BAO FMLA split skipped: no Active employment-status option found', {
              service: 'wizard-bao-monthly-hours',
              wizardId: wizard.id,
              workerId,
            });
          }
        }
      }
    }

    // Mark dirty in a finally so that even a partial write (upserts completed
    // but syncWorkStatusFromEmployment or another later step throws) leaves
    // the worker marked dirty. Any subsequent duplicate-SSN row then
    // re-queries current DB state rather than reading the stale pre-fetch
    // snapshot, preventing leftover FMLA top-up rows.
    try {
      if (!splitPlan) {
        // Record as reported (single day-1 row) and remove every other row in
        // the month (e.g. a stale FMLA top-up from a prior split upload).
        if (employerId && isFinite(year) && isFinite(month)) {
          await this.reconcileMonthRows(workerId, employerId, year, month, [FMLA_SPLIT_ACTIVE_DAY], wizard.id);
        }
        await this.processReportedHours(workerId, row, wizard);
        return;
      }

      const jobTitle = row.jobTitle?.toString().trim() || null;

      // Only the day-1 Active and day-15 FMLA rows may survive for the month.
      await this.reconcileMonthRows(workerId, employerId, year, month, [FMLA_SPLIT_ACTIVE_DAY, FMLA_SPLIT_FMLA_DAY], wizard.id);

      // Active row (reported hours), dated earlier in the month.
      // skipHomeEmployerEvent: FMLA splits never set the `home` flag, so the
      // 2 × deriveHomeEmployerId queries per upsert are always a no-op.
      await storage.workerHours.upsertWorkerHours({
        workerId,
        employerId,
        employmentStatusId: splitPlan.activeOption.id,
        year,
        month,
        day: FMLA_SPLIT_ACTIVE_DAY,
        hours: splitPlan.activeHours,
        jobTitle,
      }, { skipHomeEmployerEvent: true });

      // FMLA top-up row, dated later so the timeline shows the FMLA transition.
      await storage.workerHours.upsertWorkerHours({
        workerId,
        employerId,
        employmentStatusId: splitPlan.fmlaOption.id,
        year,
        month,
        day: FMLA_SPLIT_FMLA_DAY,
        hours: splitPlan.fmlaHours,
        jobTitle,
      }, { skipHomeEmployerEvent: true });

      logger.info('BAO FMLA split recorded', {
        service: 'wizard-bao-monthly-hours',
        wizardId: wizard.id,
        workerId,
        year,
        month,
        activeHours: splitPlan.activeHours,
        fmlaHours: splitPlan.fmlaHours,
      });

      // Work status syncs from the REPORTED (FMLA) status.
      await this.syncWorkStatusFromEmployment(workerId, splitPlan.fmlaOption, year, month);
    } finally {
      // Always mark dirty after any reconcile/write attempt, successful or
      // not, so duplicate-SSN rows always re-read current DB state.
      this._markWorkerDirty(wizard.id, workerId);
    }
  }

  /**
   * Read-only Preview computation: per-worker hour totals with the
   * Active/FMLA breakout after the FMLA bump, the amount that WOULD be
   * billed (effective employer rates × billed-status rules of the enabled
   * `bao-hourly` charge configs), and the expected employee withholding when
   * that column is mapped. Persists nothing.
   */
  async computePreview(wizardId: string, dataOverride?: Record<string, unknown>): Promise<PreviewResults> {
    const loaded = await this.loadMappedRows(wizardId);
    const { wizard, mappedRows } = loaded;
    // Verify Workers previews a scan it has not saved yet (impact panels).
    const wizardData = dataOverride ? { ...(loaded.wizardData || {}), ...dataOverride } : loaded.wizardData;
    const employerId = wizard.entityId;
    if (!employerId) {
      throw new Error('Wizard is not linked to an employer');
    }
    if (await isDcFundEmployer(employerId)) {
      throw new Error(
        'This employer is the Disability Credit fund attribution record — employer hours uploads are not allowed for it',
      );
    }
    const launchArguments = uploadLaunchArguments(wizardData);
    const year = typeof launchArguments.year === 'number' ? launchArguments.year : parseInt(String(launchArguments.year), 10);
    const month = typeof launchArguments.month === 'number' ? launchArguments.month : parseInt(String(launchArguments.month), 10);
    if (!isFinite(year) || !isFinite(month) || month < 1 || month > 12) {
      throw new Error('Year and month are required in wizard launch arguments');
    }

    const columnMapping = (wizardData?.columnMapping || {}) as Record<string, string>;
    const withholdingMapped = this.collectsWithholding(wizardData) &&
      mappingIncludesWithholding(columnMapping);

    // Billing configs: enabled bao-hourly configs with an account; employer
    // configs override globals targeting the same account (matches the charge
    // executor's merge).
    type ChargeSub = { account?: string | null; employerId?: string | null } | null;
    const allConfigs = await storage.pluginConfigs.search('charge', { pluginId: 'bao-hourly', enabled: true });
    const withAccount = allConfigs.filter((c) => (c.subsidiary as ChargeSub)?.account);
    const employerConfigs = withAccount.filter((c) => (c.subsidiary as ChargeSub)?.employerId === employerId);
    const globalConfigs = withAccount.filter((c) => !(c.subsidiary as ChargeSub)?.employerId);
    const overriddenAccounts = new Set(employerConfigs.map((c) => (c.subsidiary as ChargeSub)!.account));
    const billingConfigs = [
      ...employerConfigs,
      ...globalConfigs.filter((c) => !overriddenAccounts.has((c.subsidiary as ChargeSub)!.account)),
    ].map((c) => ({
      account: (c.subsidiary as ChargeSub)!.account as string,
      settings: ((c.config as any).data ?? {}) as { billedEmploymentStatusIds?: string[]; nonBilledEmploymentStatusIds?: string[] },
    }));

    // Effective-rate cache keyed by account + as-of date.
    const rateCache = new Map<string, number>();
    const getRate = async (account: string, asOfYmd: string): Promise<number> => {
      const key = `${account}|${asOfYmd}`;
      if (rateCache.has(key)) return rateCache.get(key)!;
      const rateRow = await storage.baoEmployerRates.getEffectiveRate(employerId, account, asOfYmd);
      const rate = rateRow ? parseFloat(rateRow.rate) : 0;
      const value = Number.isFinite(rate) ? rate : 0;
      rateCache.set(key, value);
      return value;
    };

    const { isStatusBilled } = await loadBaoHourly();
    const billFor = async (statusId: string, hours: number, day: number): Promise<number> => {
      if (!hours) return 0;
      const asOfYmd = `${year}-${pad2(month)}-${pad2(day)}`;
      let total = 0;
      for (const cfg of billingConfigs) {
        if (!isStatusBilled(cfg.settings, statusId)) continue;
        total += hours * (await getRate(cfg.account, asOfYmd));
      }
      return total;
    };

    // Bulk-resolve every SSN in the file in ONE query (previously one
    // worker lookup per row).
    const allSsns = mappedRows
      .map((r) => r.ssn?.toString().trim())
      .filter((s): s is string => !!s);
    const workersBySsn = await storage.workers.getWorkersBySSNs(allSsns);

    // Corrections: what is posted now for this employer/month, per worker.
    const comparesPosted = this.previewComparesPosted();
    const posted = comparesPosted
      ? await storage.workerHours.getPostedHoursForEmployerMonth(employerId, year, month)
      : null;
    const postedFor = async (workerId: string | null): Promise<{ hours: number; billed: number }> => {
      let hours = 0;
      let billed = 0;
      for (const r of (workerId && posted?.get(workerId)) || []) {
        hours += r.hours;
        billed += await billFor(r.employmentStatusId, r.hours, r.day || 1);
      }
      return { hours, billed };
    };

    return this.runWithEmployerStatusContext(employerId, async () => {
      const bySsn = new Map<string, PreviewWorkerRow>();
      const keyByRowIndex = new Map<number, string>();

      for (let i = 0; i < mappedRows.length; i++) {
        const row = mappedRows[i];
        const rawSsn = row.ssn?.toString().trim();
        const digits = (rawSsn || '').replace(/\D/g, '');
        const padded = digits.length > 0 && digits.length <= 9 ? digits.padStart(9, '0') : null;
        const plan = planRow(wizardData, i);
        // A stopped row cannot be processed yet, but its figures are shown
        // for the outcome Verify proposes (its provisional decision).
        const proposed = plan?.action === 'block' ? plan.row.provisional : null;
        const useWorkerId = plan?.action === 'use' ? plan.workerId
          : proposed?.action === 'attach' && proposed.workerId ? proposed.workerId : null;
        const creates = plan?.action === 'create' || proposed?.action === 'create';
        const createsWithoutSsn = plan?.action === 'create' ? plan.withoutSsn : !!proposed?.createWithoutSsn;
        const chosen = useWorkerId ? await storage.workers.getWorker(useWorkerId) : undefined;
        // An explicit create never posts to the SSN's existing holder.
        const worker = chosen ?? (!creates && padded ? workersBySsn.get(padded) : undefined);
        // Every existing worker is keyed by worker id, however the row
        // reached it (own SSN or a Verify decision): Process replaces that
        // worker's month with the later row, so Preview must count it once.
        // A row Verify creates a worker for has no SSN owner yet; one created
        // without an actual SSN never shares a key with another row.
        const sameFileKey = plan?.action === 'same_file_row' ? keyByRowIndex.get(plan.sameFileTargetRowIndex) : undefined;
        const key = sameFileKey
          ?? (worker ? `worker-${worker.id}`
            : creates && (createsWithoutSsn || (padded && bySsn.has(padded))) ? `row-${i}` : padded ?? `row-${i}`);
        keyByRowIndex.set(i, key);

        const notes: string[] = [];
        if (plan?.action === 'use') notes.push(plan.message);
        if (plan?.action === 'create') notes.push(plan.message);
        if (plan?.action === 'block') notes.push(`${plan.message} (Process is refused until then)`);
        if (plan?.action === 'warn') notes.push(plan.warning.replace(/^warning: /, ''));
        if (bySsn.has(key)) {
          notes.push('Same worker as an earlier row — later row replaces earlier one (matches processing behavior)');
        }

        const name = [row.firstName, row.lastName].map((v) => v?.toString().trim()).filter(Boolean).join(' ') || null;
        const ssnMasked = padded ? `***-**-${padded.slice(-4)}` : '(invalid SSN)';

        const rawHours = row.numberOfHours;
        const isBlankHours = rawHours === undefined || rawHours === null || rawHours === '';
        const reportedHours = isBlankHours ? 0 : typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours));
        const hours = isFinite(reportedHours) ? reportedHours : 0;

        const option = row.employmentStatus ? await this.resolveEmploymentStatusOption(row.employmentStatus) : undefined;
        const statusName = option?.name ?? String(row.employmentStatus ?? '');
        const statusCode = (option as { code?: string | null } | undefined)?.code ?? null;
        if (!option) {
          notes.push(`Employment status "${row.employmentStatus}" could not be resolved`);
        }

        const workerId = worker?.id ?? null;
        if (!worker) {
          notes.push('New worker (will be created during processing)');
        }

        // Retired Disability rows in FLAG mode surface here for review (in
        // reject mode the Validate step already blocked them). The row's
        // data is still recorded exactly as reported.
        if (option && isRetiredDisabilityStatusOption(option)) {
          notes.push(
            'Retired "Disability" status — flagged for Disability Credit review (data recorded as reported)',
          );
        }

        // Upload review: after an FMLA row, call out unreported gap months —
        // months between this worker's FMLA months (including this upload's
        // month) with no reported hours at all.
        if (option && this.isFmlaOption(option) && worker) {
          const gaps = await this.findFmlaGapMonths(worker.id, year, month);
          if (gaps.length > 0) {
            notes.push(`Unreported gap month(s) between FMLA months: ${gaps.join(', ')}`);
          }
        }

        // FMLA split (mirrors processing exactly).
        let activeHours = 0;
        let fmlaHours = 0;
        let fmlaSplit = false;
        let threshold: number | null = null;
        let billedAmount = 0;

        if (option && this.isFmlaOption(option) && hours > 0) {
          if (worker) {
            const split = await this.resolveFmlaSplit(worker.id, employerId, year, month, hours);
            threshold = split.threshold;
            if (split.split && (await this.findActiveOption())) {
              fmlaSplit = true;
              activeHours = split.activeHours;
              fmlaHours = split.fmlaHours;
            }
          }
          if (!fmlaSplit) {
            if (threshold === null) {
              // A brand-new worker is created by processing with NO
              // member-status history, so resolveBaoThreshold cannot resolve
              // and processing deterministically records hours as reported —
              // this preview matches that exactly.
              notes.push(
                worker
                  ? 'FMLA threshold could not be resolved — hours will be recorded as reported'
                  : 'New worker has no member-status history, so no FMLA threshold can resolve — hours will be recorded as reported (no split)',
              );
            } else {
              notes.push('Reported FMLA hours meet or exceed the threshold — recorded as reported');
            }
          }
        }

        if (fmlaSplit && option) {
          const activeOption = (await this.findActiveOption())!;
          billedAmount =
            (await billFor(activeOption.id, activeHours, FMLA_SPLIT_ACTIVE_DAY)) +
            (await billFor(option.id, fmlaHours, FMLA_SPLIT_FMLA_DAY));
        } else if (option) {
          billedAmount = await billFor(option.id, hours, 1);
        }

        // Withholding (only when the column is mapped and the value parses).
        let withholdingAmount: string | null = null;
        if (withholdingMapped) {
          const rawWh = row.withholdingAmount;
          if (rawWh !== undefined && rawWh !== null && String(rawWh).trim() !== '') {
            const amount = parseWithholdingAmount(rawWh);
            if (isFinite(amount) && amount >= 0) {
              withholdingAmount = amount.toFixed(2);
            } else {
              notes.push(`Invalid withholding amount: ${rawWh}`);
            }
          }
        }

        const totalHours = fmlaSplit ? activeHours + fmlaHours : hours;
        const comparison = comparesPosted ? await postedFor(workerId) : null;
        bySsn.set(key, {
          rowIndex: i,
          ssnMasked,
          name,
          workerId,
          statusName,
          statusCode,
          reportedHours: hours,
          activeHours: fmlaSplit ? activeHours : hours,
          fmlaHours,
          totalHours,
          fmlaSplit,
          threshold,
          billedAmount: billedAmount.toFixed(2),
          withholdingAmount,
          notes,
          ...(comparison ? {
            currentHours: comparison.hours,
            currentBilledAmount: comparison.billed.toFixed(2),
            billedDifference: (billedAmount - comparison.billed).toFixed(2),
          } : {}),
        });
      }

      const workers = Array.from(bySsn.values()).sort((a, b) => a.rowIndex - b.rowIndex);
      const sum = (fn: (w: PreviewWorkerRow) => number) => workers.reduce((acc, w) => acc + fn(w), 0);
      const withholdingTotal = withholdingMapped
        ? sum((w) => (w.withholdingAmount ? parseFloat(w.withholdingAmount) : 0)).toFixed(2)
        : null;

      return {
        year,
        month,
        withholdingMapped,
        ...(comparesPosted ? { comparesPosted: true } : {}),
        workers,
        totals: {
          workers: workers.filter((w) => !w.excluded).length,
          reportedHours: sum((w) => w.reportedHours),
          activeHours: sum((w) => w.activeHours),
          fmlaHours: sum((w) => w.fmlaHours),
          totalHours: sum((w) => w.totalHours),
          billedAmount: sum((w) => parseFloat(w.billedAmount)).toFixed(2),
          withholdingTotal,
          ...(comparesPosted ? {
            currentHours: sum((w) => w.currentHours ?? 0),
            currentBilledAmount: sum((w) => parseFloat(w.currentBilledAmount ?? '0')).toFixed(2),
            billedDifference: sum((w) => parseFloat(w.billedDifference ?? '0')).toFixed(2),
          } : {}),
        },
        completedAt: new Date().toISOString(),
      };
    });
  }

  async generateFeed(config: FeedConfig, data: any): Promise<FeedData> {
    const launchArgs = uploadLaunchArguments(data);
    const { year, month } =
      launchArgs.year && launchArgs.month
        ? { year: launchArgs.year, month: launchArgs.month }
        : data.period || getCurrentMonth();

    const dateRange = createMonthlyDateRange(year, month);
    const recordCount = await this.getRecordCount({ dateRange });

    return {
      recordCount,
      generatedAt: new Date(),
      filters: { year, month },
      outputPath: this.formatOutputFilename(`bao_monthly_hours_${year}_${month}`, config.outputFormat || 'csv'),
    };
  }

  async generateRecords(_year: number, _month: number): Promise<any[]> {
    return [];
  }

  /**
   * Override to bulk-pre-fetch existing hours for the upload's
   * (employer, year, month) before the row loop begins, so every
   * `reconcileMonthRows` call during the loop reads from the in-memory cache
   * rather than issuing an individual DB query per worker. The cache is
   * stored in `_monthHoursRunCache` keyed by wizardId and cleared in a
   * finally block once the run finishes, even on errors.
   *
   * Why this is safe: the pre-fetch snapshot is taken before any writes;
   * the cache is updated as stale rows are deleted (so a duplicate SSN in
   * the file sees an already-reconciled state on its second pass). New
   * workers simply have no cache entry — correct, since they have no prior
   * rows to remove.
   */
  private async processReportedHours(workerId: string, row: Record<string, any>, wizard: any): Promise<void> {
    const rawHours = defaultBlankHours(row.numberOfHours);
    const hours = typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours));
    if (!isFinite(hours)) throw new Error(`Invalid hours value: ${rawHours}`);
    const statusValue = row.employmentStatus;
    if (!statusValue || statusValue === '') throw new Error('Employment status is required when hours are provided');
    const employerId = wizard.entityId;
    if (!employerId) throw new Error('Wizard is not linked to an employer');
    const { year: yearValue, month: monthValue } = wizard.data?.launchArguments || {};
    if (yearValue === undefined || yearValue === null || monthValue === undefined || monthValue === null) {
      throw new Error('Year and month are required in wizard launch arguments');
    }
    const year = typeof yearValue === 'number' ? yearValue : parseInt(String(yearValue), 10);
    const month = typeof monthValue === 'number' ? monthValue : parseInt(String(monthValue), 10);
    if (!isFinite(year) || !isFinite(month) || year < 2000 || year > 2100 || month < 1 || month > 12) {
      throw new Error(`Invalid year/month in wizard launch arguments: ${yearValue}/${monthValue}`);
    }
    const status = await this.resolveEmploymentStatusOption(statusValue);
    if (!status) throw new Error(`Employment status "${statusValue}" not found; verify name, code, or ID`);
    await storage.workerHours.upsertWorkerHours({
      workerId, employerId, employmentStatusId: status.id, year, month, hours,
      jobTitle: row.jobTitle?.toString().trim() || null,
    }, { skipHomeEmployerEvent: true });
    await this.syncWorkStatusFromEmployment(workerId, status, year, month);
  }

  async processFeedData(
    wizardId: string,
    batchSize: number = 100,
    onProgress?: (progress: {
      processed: number;
      total: number;
      createdCount: number;
      updatedCount: number;
      successCount: number;
      failureCount: number;
      currentRow?: { index: number; status: 'success' | 'error'; error?: string };
      phase?: string;
      phaseMessage?: string;
    }) => void,
    processRun?: ManagedProcessRun,
  ): Promise<import('../../../../../../../server/plugins/wizards/engine/feed.js').ProcessResults> {
    processRun?.assertOwned();
    // Pull enough wizard state to pre-fetch.
    const wizard = await storage.wizards.getById(wizardId);
    const employerId = wizard?.entityId;
    // The Fund/DC pseudo-employer never receives employer hours uploads —
    // its hours are written exclusively by the DC grant workflow.
    if (employerId && (await isDcFundEmployer(employerId))) {
      throw new Error(
        'This employer is the Disability Credit fund attribution record — employer hours uploads are not allowed for it',
      );
    }
    if (employerId) {
      const launchArguments = uploadLaunchArguments(wizard?.data);
      const year =
        typeof launchArguments.year === 'number'
          ? launchArguments.year
          : parseInt(String(launchArguments.year), 10);
      const month =
        typeof launchArguments.month === 'number'
          ? launchArguments.month
          : parseInt(String(launchArguments.month), 10);
      if (isFinite(year) && isFinite(month) && month >= 1 && month <= 12) {
        // One query for all workers in this (employer, year, month) — replaces
        // the 500 individual getWorkerHours(workerId) full-scans that the old
        // reconcileMonthRows called per row.
        const bulk = await storage.workerHours.getWorkerHoursForEmployerMonth(employerId, year, month);
        this._monthHoursRunCache.set(wizardId, { rows: bulk, dirty: new Set() });
      }
    }
    this._createdWorkersByRow.set(wizardId, new Map());
    try {
      // withChargeBatchCollector defers all ledger entry INSERTs produced by
      // executeChargePlugins during the loop into a single bulk INSERT at the
      // end, replacing N per-row writes with one statement. Options and
      // employer mappings are cached only inside this upload's policy context.
      return await monthlyHoursPolicy.run(employerId || '', () => withChargeConfigCache(() =>
        processRun
          ? withChargeBatchCollector(collector => super.processFeedData(wizardId, batchSize, onProgress, {
              ...processRun,
              finalizeCharges: async () => { processRun.assertOwned(); await collector.flush(true); processRun.assertOwned(); },
            }), { strict: true, assertOwned: processRun.assertOwned })
          : withChargeBatchCollector(() => super.processFeedData(wizardId, batchSize, onProgress)),
      ));
    } finally {
      this._monthHoursRunCache.delete(wizardId);
      this._createdWorkersByRow.delete(wizardId);
    }
  }

  /** Row-index -> resolved workerId for the active processFeedData run (Item 1 same-file linking). */
  private _createdWorkersByRow = new Map<string, Map<number, string>>();

  /**
   * Feed-processing hook (duck-typed from `processFeedData`): the Verify
   * Workers plan for one row, applied before its SSN is looked up. Returns
   * undefined when Verify has nothing to say about the row.
   */
  protected async resolveRowWorker(rowIndex: number, _row: Record<string, any>, wizard: any): Promise<
    { workerId: string; message?: string } | { create: true; withoutSsn: boolean; message?: string }
    | { block: string } | { warning: string } | undefined
  > {
    const plan = planRow((wizard?.data as any) || {}, rowIndex);
    if (!plan) return undefined;
    if (plan.action === 'block') return { block: plan.message };
    if (plan.action === 'warn') return { warning: plan.warning };
    if (plan.action === 'use') return { workerId: plan.workerId, message: plan.message };
    if (plan.action === 'same_file_row') {
      const targetWorkerId = this._createdWorkersByRow.get(wizard.id)?.get(plan.sameFileTargetRowIndex);
      if (!targetWorkerId) {
        return { block: `Row ${plan.sameFileTargetRowIndex + 1} did not create a worker to attach this row to.` };
      }
      return { workerId: targetWorkerId, message: plan.message };
    }
    return { create: true, withoutSsn: plan.withoutSsn, message: plan.message };
  }

  /**
   * Feed-processing hook (duck-typed from `processFeedData`): gate creation
   * of a worker whose SSN is unknown. A row scanned by Verify Workers
   * follows its plan; uploads prepared before the Verify step existed keep
   * their SSN-keyed "confirm"/"reject" decisions.
   */
  protected async canCreateWorker(ssn: string, _row: Record<string, any>, wizard: any, rowIndex?: number): Promise<string | void> {
    const data = (wizard.data as any) || {};
    if (rowIndex !== undefined) {
      const plan = planRow(data, rowIndex);
      if (plan?.action === 'block') throw new Error(plan.message);
      if (plan) return;
    }
    const digits = String(ssn || '').replace(/\D/g, '');
    const legacy = (data.newWorkerDecisions || {})[digits];
    if (legacy === 'confirm') return;
    if (legacy === 'reject') {
      throw new Error('Worker creation was rejected in the Verify New Workers step');
    }
    if (readScan(data)) return; // scanned, no match: nothing to warn about
    return 'warning: new worker created without review in the Verify New Workers step';
  }

  /**
   * Feed-processing hook (duck-typed from `processFeedData`): once a row's
   * worker is known (found, attached or created), apply the Verify Workers
   * decision's identity side effects — the alias (scenario D), the Reported
   * SSN (unconfirmed) / Alternate tax ID (A, C, B without a document), the
   * documented SSN replacement (B) — and open the row's Worker Identity
   * Review item. A side effect that cannot be applied (e.g. the alternate ID
   * already belongs to another worker) never fails the row: the hours have
   * posted, so the row goes to review with the problem named. Returns those
   * problems for the row's result message.
   */
  protected async afterRowWorker(workerId: string, rowIndex: number, row: Record<string, any>, wizard: any, isNewWorker: boolean): Promise<string[]> {
    this._createdWorkersByRow.get(wizard.id)?.set(rowIndex, workerId);
    const plan = planRow((wizard?.data as any) || {}, rowIndex);
    if (!plan || (plan.action !== 'use' && plan.action !== 'create' && plan.action !== 'same_file_row')) return [];
    const problems = await applyVerifySideEffects(
      plan.action === 'same_file_row' ? { ...plan, action: 'use', workerId } : plan,
      { workerId, rowIndex, row, wizardId: wizard.id, employerId: wizard.entityId ?? null, isNewWorker },
    );
    if (plan.action === 'create' && typeof plan.notDuplicateWithRowIndex === 'number') {
      const earlierWorkerId = this._createdWorkersByRow.get(wizard.id)?.get(plan.notDuplicateWithRowIndex);
      if (earlierWorkerId && earlierWorkerId !== workerId) {
        try {
          await storage.workerIdentityReview.recordNotDuplicate(
            earlierWorkerId,
            workerId,
            plan.decidedBy ?? null,
            `Staff marked Row ${rowIndex + 1} and Row ${plan.notDuplicateWithRowIndex + 1} as separate new workers in Verify Workers`,
          );
        } catch (err) {
          problems.push(`could not record not-a-duplicate pair (${(err as Error).message})`);
        }
      }
    }
    return problems;
  }

  /**
   * Per-wizard-run memo of the withholding fund-account resolution (the
   * wizard object identity is stable for the duration of one processFeedData
   * run). Stores the settled promise so a resolution error re-throws
   * identically for every row.
   */
  private withholdingAccountMemo = new WeakMap<object, Promise<string>>();

  /**
   * Fund account: taken from the enabled BAO hourly charge-plugin config with
   * "Holds contribution withholding" (`withholdingAccount`) enabled.
   * Prefer a qualifying config scoped to THIS employer; fall back to a global
   * config. Ambiguity (multiple qualifying candidates at the winning scope) is
   * an explicit error rather than a silent first-match pick.
   */
  private resolveWithholdingAccountId(wizard: object, employerId: string): Promise<string> {
    const memo = this.withholdingAccountMemo.get(wizard);
    if (memo) return memo;
    const promise = (async () => {
      const resolution = await resolveBaoWithholdingAccount(employerId);
      if (!resolution.ok) {
        throw new Error(resolution.reason === 'none' ? WITHHOLDING_ACCOUNT_NONE : WITHHOLDING_ACCOUNT_SEVERAL);
      }
      return resolution.accountId;
    })();
    // Avoid an unhandled-rejection warning when a row is never processed
    // after a failed resolution.
    promise.catch(() => {});
    this.withholdingAccountMemo.set(wizard, promise);
    return promise;
  }

  /**
   * Feed-processing hook (duck-typed from `processFeedData`): record the
   * optional Employee Withholding Amount as a stored withholding ALLOCATION
   * (upload/worker/month/worker-EA/amount). The worker's EA is ensured at
   * upload time; no ledger payment or entry is created here. Idempotent per
   * upload+worker; once a payment has consumed this upload's allocations,
   * any change is rejected with a clear per-row error.
   */
  protected async processWorkerPayments(workerId: string, row: Record<string, any>, wizard: any): Promise<void> {
    // Uploads that do not collect withholding never store an allocation.
    if (!this.collectsWithholding(wizard?.data)) return;
    const raw = row.withholdingAmount;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return;
    }

    const amount = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[$,]/g, ''));
    if (!isFinite(amount)) {
      throw new Error(`Invalid withholding amount: ${raw}`);
    }
    if (amount < 0) {
      throw new Error(`Withholding amount cannot be negative: ${raw}`);
    }

    const launchArguments = uploadLaunchArguments(wizard.data);
    const year = typeof launchArguments.year === 'number' ? launchArguments.year : parseInt(String(launchArguments.year), 10);
    const month = typeof launchArguments.month === 'number' ? launchArguments.month : parseInt(String(launchArguments.month), 10);
    if (!isFinite(year) || !isFinite(month) || month < 1 || month > 12) {
      throw new Error('Year and month are required in wizard launch arguments for withholding processing');
    }

    const ym = `${year}-${pad2(month)}`;
    const statementYmd = `${ym}-01`;

    const employerId = wizard.entityId;
    if (!employerId) {
      throw new Error('Wizard is not linked to an employer');
    }
    // The fund-account resolution is invariant across a processing run, so
    // it is memoized per wizard object (one config search per run instead of
    // one per row with a withholding value). A resolution failure is cached
    // as a rejected promise so every row fails with the SAME error the
    // per-row search used to throw.
    const accountId = await this.resolveWithholdingAccountId(wizard, employerId);

    try {
      if (amount === 0) {
        // Withholding dropped to zero on re-upload: remove any stored
        // allocation (blocked when already consumed by a payment).
        await storage.baoWithholdingAllocations.removeForWizardWorker(wizard.id, workerId);
        return;
      }

      // Ensure the worker's EA exists at upload time, then upsert the stored
      // allocation. No ledger payment/entry is created here — money is only
      // recognized when an employer payment consumes this upload.
      const ea = await storage.ledger.ea.getOrCreate('worker', workerId, accountId);
      const amountStr = amount.toFixed(2);
      await storage.baoWithholdingAllocations.upsert({
        wizardId: wizard.id,
        employerId,
        year,
        month,
        workerId,
        workerEaId: ea.id,
        amount: amountStr,
        data: { ym, statementYmd },
      });
      logger.info('BAO withholding allocation stored', {
        service: 'wizard-bao-monthly-hours',
        wizardId: wizard.id,
        workerId,
        ym,
        amount: amountStr,
      });
    } catch (err) {
      if (err instanceof Error && err.message === WITHHOLDING_CONSUMED) {
        throw new Error(
          `This upload's withholding for ${ym} has already been consumed by a payment; ` +
            'void that payment before changing withholding amounts',
        );
      }
      throw err;
    }
  }
}

export const baoMonthlyHours = new BaoMonthlyHoursWizard();

export const DUPLICATE_SSN_IN_CORRECTION = 'The same SSN appears more than once in this correction file';

/**
 * BAO Monthly Hours Correction engine. A row is the worker's corrected total
 * for the month: Process replaces only the listed workers' hours for the
 * employer/month (same per-worker replace and FMLA split as the monthly
 * upload) and charges post the difference. Corrections never collect
 * withholding and never read or write withholding allocations, including
 * the original upload's. The same SSN twice in one file is an error.
 */
export class BaoMonthlyHoursCorrectionWizard extends BaoMonthlyHoursWizard {
  name = 'bao_monthly_hours_correction';
  displayName = 'BAO Monthly Hours Correction';
  description = 'Correction to a completed BAO monthly hours upload';

  private readonly duplicateRows = new AsyncLocalStorage<Set<number>>();

  collectsWithholding(_data: unknown): boolean {
    return false;
  }

  protected previewComparesPosted(): boolean {
    return true;
  }

  getSteps(): WizardStep[] {
    return super.getSteps().map((s) => s.id === 'preview'
      ? { ...s, description: 'Compare posted hours with corrected hours and the billing difference before processing' }
      : s);
  }

  async validateFeedData(wizardId: string, batchSize = 100, onProgress?: (progress: { processed: number; total: number; validRows: number; invalidRows: number }) => void, runId?: string): Promise<ValidationResults> {
    return this.duplicateRows.run(new Set(), () => super.validateFeedData(wizardId, batchSize, onProgress, runId));
  }

  protected async prepareValidationRows(rows: Record<string, any>[], mode: 'create' | 'update'): Promise<void> {
    await super.prepareValidationRows(rows, mode);
    const duplicates = this.duplicateRows.getStore();
    if (!duplicates) return;
    const seen = new Map<string, number>();
    rows.forEach((row, index) => {
      const digits = String(row.ssn ?? '').replace(/\D/g, '');
      if (!digits || digits.length > 9) return;
      const padded = digits.padStart(9, '0');
      const first = seen.get(padded);
      if (first === undefined) seen.set(padded, index);
      else { duplicates.add(first); duplicates.add(index); }
    });
  }

  async validateRow(row: Record<string, any>, rowIndex: number, mode: 'create' | 'update'): Promise<ValidationError[]> {
    const errors = await super.validateRow(row, rowIndex, mode);
    if (this.duplicateRows.getStore()?.has(rowIndex)) {
      errors.push({ rowIndex, field: 'ssn', message: DUPLICATE_SSN_IN_CORRECTION, value: row.ssn });
      this.classifyUnmappedRow(rowIndex, errors);
    }
    return errors;
  }
}

export const baoMonthlyHoursCorrection = new BaoMonthlyHoursCorrectionWizard();
