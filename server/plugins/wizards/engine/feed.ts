import { BaseWizard, WizardStep, WizardStatus, createStandardStatuses } from './base.js';
import { storage } from '../../../storage/index.js';
import { FEED_UPLOAD_MIME_TYPES } from "../../../../shared/feed-upload-mime";
import type { InsertFile, File } from '@shared/schema';
import { parse as parseCSV } from 'csv-parse/sync';
import { stringify as stringifyCSV } from 'csv-stringify/sync';
import * as XLSX from 'xlsx';
import {
  createWizardAttachment, downloadWizardAttachment, listWizardAttachments,
  removeWizardAttachment, getWizardAttachment,
} from '../attachments.js';
import { parseSSN, validateSSN } from '@shared/utils/ssn';
import { logger } from '../../../logger.js';
import { ValidationPhaseError } from '../validation-diagnostics';
import type { ManagedProcessRun } from '../process-run';
import {
  getEnvironmentVariable,
  registerEnvironmentVariable,
} from '../../../config/env-registry';

registerEnvironmentVariable({
  name: 'FEED_PROFILE',
  description: 'Set to any non-empty value to log coarse feed-wizard step timings.',
  secret: false,
  category: 'core',
  changeTakesEffect: 'immediate',
});

/**
 * Cache of parsed upload rows keyed by file id. File contents are immutable
 * (re-uploading always creates a NEW files row and `associateFile` clears
 * downstream state), so entries never go stale; the cap only bounds memory.
 * Cached rows are the post-`filterEmptyColumns` raw rows — column mapping
 * and header handling are applied per call (cheap, in-memory) so a mapping
 * change never needs invalidation either. Callers must treat the cached
 * arrays as read-only.
 */
const parsedRowsCache = new Map<string, any[][]>();
const PARSED_ROWS_CACHE_MAX = 8;

function getCachedParsedRows(fileId: string): any[][] | undefined {
  const hit = parsedRowsCache.get(fileId);
  if (hit) {
    // Refresh recency (Map preserves insertion order).
    parsedRowsCache.delete(fileId);
    parsedRowsCache.set(fileId, hit);
  }
  return hit;
}

function setCachedParsedRows(fileId: string, rows: any[][]): void {
  if (parsedRowsCache.size >= PARSED_ROWS_CACHE_MAX && !parsedRowsCache.has(fileId)) {
    const oldest = parsedRowsCache.keys().next().value;
    if (oldest !== undefined) parsedRowsCache.delete(oldest);
  }
  parsedRowsCache.set(fileId, rows);
}

/** Coarse step timing, logged only when FEED_PROFILE is set. */
function feedProfile(label: string, startedAtMs: number, extra?: Record<string, unknown>): void {
  if (!getEnvironmentVariable('FEED_PROFILE')) return;
  logger.info(`feed-profile ${label}`, {
    service: 'feed-wizard-profile',
    durationMs: Date.now() - startedAtMs,
    ...extra,
  });
}

/**
 * Filter out completely empty columns from parsed rows
 * A column is considered empty if all cells in that column are null, undefined, or empty string
 */
export function filterEmptyColumns(rows: any[][]): any[][] {
  if (rows.length === 0) return rows;
  
  const maxCols = Math.max(...rows.map(row => row.length));
  const nonEmptyColIndices: number[] = [];
  
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const hasData = rows.some(row => {
      const cell = row[colIdx];
      return cell !== null && cell !== undefined && cell !== '';
    });
    if (hasData) {
      nonEmptyColIndices.push(colIdx);
    }
  }
  
  // Filter rows to only include non-empty columns
  return rows.map(row => nonEmptyColIndices.map(colIdx => row[colIdx] ?? ''));
}

function isOldMappingFormat(mapping: Record<string, string>): boolean {
  const keys = Object.keys(mapping);
  return keys.length > 0 && keys.every(k => k.startsWith('col_'));
}

export function normalizeColumnMapping(mapping: Record<string, string>): Record<string, string> {
  if (isOldMappingFormat(mapping)) {
    return mapping;
  }
  const converted: Record<string, string> = {};
  Object.entries(mapping).forEach(([fieldId, colKey]) => {
    if (colKey && colKey !== '_unmapped') {
      converted[colKey] = fieldId;
    }
  });
  return converted;
}

export function validateMappingDuplicates(rawMapping: Record<string, string>): void {
  if (isOldMappingFormat(rawMapping)) {
    const fieldIds = Object.values(rawMapping).filter(id => id && id !== '_unmapped');
    const duplicates = fieldIds.filter((id, index) => fieldIds.indexOf(id) !== index);
    if (duplicates.length > 0) {
      const uniqueDuplicates = Array.from(new Set(duplicates));
      throw new Error(`Column mapping contains duplicate field assignments: ${uniqueDuplicates.join(', ')}. Please return to the Map step and ensure each field is mapped only once.`);
    }
  } else {
    const colKeys = Object.values(rawMapping).filter(v => v && v !== '_unmapped');
    const duplicates = colKeys.filter((col, index) => colKeys.indexOf(col) !== index);
    if (duplicates.length > 0) {
      throw new Error(`Column mapping contains duplicate column assignments. The same file column has been mapped to multiple fields. Please return to the Map step and fix the duplicates.`);
    }
  }
}

export interface FeedConfig {
  outputFormat?: 'csv' | 'json' | 'excel';
  includeHeaders?: boolean;
  dateRange?: {
    start: Date;
    end: Date;
  };
}

export interface BenefitFieldConfig {
  fieldId: string; // The field ID from the column mapping (e.g., 'benefit_1')
  benefitId: string; // The trust benefit ID to create WMB records for
  benefitName?: string; // Display name of the benefit (for UI)
}

export interface FeedData {
  recordCount?: number;
  generatedAt?: Date;
  filters?: Record<string, any>;
  outputPath?: string;
  uploadedFileId?: string;
  columnMapping?: Record<string, string>; // Maps source columns to field IDs
  hasHeaders?: boolean; // Whether the first row contains headers
  mode?: 'create' | 'update'; // Whether this feed creates new records or updates existing ones
  validationResults?: ValidationResults;
  processResults?: ProcessResults;
  benefitConfig?: BenefitFieldConfig[]; // Configuration for benefit eligibility fields
}

export interface ValidationError {
  rowIndex: number;
  field: string;
  message: string;
  value?: any;
}

export interface SsnWarning {
  rowIndex: number;
  value?: any;
  message: string;
}

export interface ValidationResults {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: ValidationError[];
  errorSummary: Record<string, number>;
  unmappedStatuses?: string[];
  ssnWarnings?: SsnWarning[];
  dobWarnings?: SsnWarning[];
  completedAt?: Date;
  diagnostics?: { loadParseMapMs: number; lookupMs: number; rowValidationMs: number };
}

export interface ProcessError {
  rowIndex: number;
  message: string;
  data?: Record<string, any>;
}

export interface RowResult {
  hasIssues?: boolean;
  rowIndex: number;
  /** 'skipped': deliberately left out of this upload (e.g. held for review); not a failure. */
  status: 'success' | 'error' | 'skipped';
  message: string;
}

export interface BenefitSummary {
  benefitId: string;
  benefitName: string;
  count: number;
}

export interface ChargesSummary {
  count: number;
  totalAmount: string;
}

export interface ProcessResults {
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  successCount: number;
  failureCount: number;
  /** Rows deliberately left out (held for review or removed); absent when none. */
  skippedCount?: number;
  errors: ProcessError[]; // Legacy - derived from rowResults for backward compatibility
  rowResults: RowResult[]; // Detailed results for each row
  resultsFileId?: string; // ID of the generated results CSV file
  completedAt?: Date;
  benefitsSummary?: BenefitSummary[]; // Summary of benefits created by type
  chargesSummary?: ChargesSummary; // Summary of charges generated
  inactivityScan?: {
    ran: boolean;
    scanned: number;
    deactivated: number;
    alreadyInactive: number;
    stillActive: number;
    errors: string[];
    details: unknown[];
  };
}

export interface FeedField {
  id: string;
  name: string;
  type: 'string' | 'number' | 'date' | 'benefit';
  required: boolean; // Required in all cases
  requiredForCreate?: boolean; // Required only when creating new records
  requiredForUpdate?: boolean; // Required only when updating existing records
  description?: string;
  format?: 'ssn' | 'date' | 'currency' | 'phone' | 'email';
  options?: string[];
  maxLength?: number;
  pattern?: string;
  displayOrder?: number;
  isBenefitEligibility?: boolean; // Whether this field indicates benefit eligibility
}

function assertRealCalendarDate(
  year: number,
  month: number,
  day: number,
  originalValue: unknown,
): void {
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() + 1 !== month ||
    parsed.getDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${originalValue}`);
  }
}

const ADDRESS_FIELD_IDS = new Set(['addressLine1', 'addressLine2', 'city', 'state', 'postalCode']);

export abstract class FeedWizard extends BaseWizard {
  isFeed: boolean = true;

  /** Run-local, read-only lookup preparation; subclasses must not mutate rows here. */
  protected async prepareValidationRows(_rows: Record<string, any>[], _mode: 'create' | 'update'): Promise<void> {}

  protected finalizeValidationResults(_results: ValidationResults): void {}

  /**
   * Get field definitions for this feed wizard (optional)
   * Override in subclasses that support field mapping
   */
  getFields?(): FeedField[];

  /**
   * Validate a single row of data
   * Override in subclasses to implement specific validation logic
   * @param row The data row as a key-value object (after column mapping)
   * @param rowIndex The row number (0-based, excluding headers if present)
   * @param mode The feed mode ('create' or 'update')
   * @returns Array of validation errors for this row
   */
  async validateRow(row: Record<string, any>, rowIndex: number, mode: 'create' | 'update'): Promise<ValidationError[]> {
    const errors: ValidationError[] = [];
    const fields = this.getFields?.() || [];

    for (const field of fields) {
      const value = row[field.id];
      // Address processing uses toString().trim(); check the same emptiness
      // here without rewriting the input or changing non-address validation.
      const isEmpty = value === null || value === undefined || value === '' ||
        (ADDRESS_FIELD_IDS.has(field.id) && value.toString().trim() === '');

      // Check required fields
      const isRequired = field.required || 
        (mode === 'create' && field.requiredForCreate) || 
        (mode === 'update' && field.requiredForUpdate);

      if (isRequired && isEmpty) {
        errors.push({
          rowIndex,
          field: field.id,
          message: `${field.name} is required`,
          value
        });
        continue;
      }

      if (isEmpty) continue;

      // Type validation
      if (field.type === 'number' && isNaN(Number(value))) {
        errors.push({
          rowIndex,
          field: field.id,
          message: `${field.name} must be a number`,
          value
        });
        continue;
      }

      if (field.type === 'date') {
        try {
          row[field.id] = this.parseDate(value);
        } catch (error) {
          errors.push({
            rowIndex,
            field: field.id,
            message: error instanceof Error ? error.message : 'Invalid date format',
            value,
          });
          continue;
        }
      }

      // SSN validation using centralized utility
      if (field.format === 'ssn') {
        try {
          // Parse SSN to normalize format
          const parsed = parseSSN(String(value));
          // Validate SSN according to SSA rules
          const validation = validateSSN(parsed);
          if (!validation.valid) {
            errors.push({
              rowIndex,
              field: field.id,
              message: validation.error || 'Invalid SSN',
              value
            });
          } else {
            // Store the normalized SSN back into the row for downstream processing
            row[field.id] = parsed;
          }
        } catch (error) {
          errors.push({
            rowIndex,
            field: field.id,
            message: error instanceof Error ? error.message : 'Invalid SSN format',
            value
          });
        }
      }

      // Max length validation
      if (field.maxLength && String(value).length > field.maxLength) {
        errors.push({
          rowIndex,
          field: field.id,
          message: `${field.name} exceeds maximum length of ${field.maxLength}`,
          value: String(value).substring(0, 20) + '...'
        });
      }

      // Pattern validation
      if (field.pattern && !field.format) {
        const regex = new RegExp(field.pattern);
        if (!regex.test(String(value))) {
          errors.push({
            rowIndex,
            field: field.id,
            message: `${field.name} does not match required pattern`,
            value
          });
        }
      }
    }

    return errors;
  }

  /**
   * Process validation in batches with progress tracking
   * @param wizardId The wizard instance ID
   * @param batchSize Number of rows to process per batch (default: 100)
   * @param onProgress Callback for progress updates
   * @returns Validation results
   */
  async validateFeedData(
    wizardId: string,
    batchSize: number = 100,
    onProgress?: (progress: { processed: number; total: number; validRows: number; invalidRows: number }) => void,
    runId?: string,
  ): Promise<ValidationResults> {
    // Single shared download/parse/map path (cached by file id) — this used
    // to duplicate the parsing logic inline.
    const tValidate = Date.now();
    const loaded = await this.loadMappedRows(wizardId).catch(error => {
      throw new ValidationPhaseError('load-parse-map', error);
    });
    const { mappedRows } = loaded;
    const loadParseMapMs = Date.now() - tValidate;
    feedProfile('validateFeedData:load-parse-map', tValidate, { rows: mappedRows.length });
    const mode = loaded.mode as 'create' | 'update';
    const tLookups = Date.now();
    await this.prepareValidationRows(mappedRows, mode).catch(error => {
      throw new ValidationPhaseError('lookups', error);
    });
    const lookupMs = Date.now() - tLookups;
    feedProfile('validateFeedData:lookups', tLookups, { rows: mappedRows.length, mode });
    const tRows = Date.now();

    const totalRows = mappedRows.length;
    let validRows = 0;
    let invalidRows = 0;
    const allErrors: ValidationError[] = [];
    const errorCounts: Record<string, number> = {};
    const errorLimitPerType = 12;

    for (let i = 0; i < totalRows; i += batchSize) {
      const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
      
      // Validate each row in the batch
      for (let j = 0; j < batch.length; j++) {
        const rowIndex = i + j;
        const row = batch[j];
        const rowErrors = await this.validateRow(row, rowIndex, mode).catch(error => {
          throw new ValidationPhaseError('rows', error);
        });

        if (rowErrors.length === 0) {
          validRows++;
        } else {
          invalidRows++;
          
          // Add errors with limiting per type
          for (const error of rowErrors) {
            const errorKey = `${error.field}:${error.message}`;
            errorCounts[errorKey] = (errorCounts[errorKey] || 0) + 1;
            
            // Only store first 12 of each error type
            if (errorCounts[errorKey] <= errorLimitPerType) {
              allErrors.push(error);
            }
          }
        }
      }

      // Report progress
      if (onProgress) {
        onProgress({
          processed: Math.min(i + batchSize, totalRows),
          total: totalRows,
          validRows,
          invalidRows
        });
      }
      // Awaiting already-resolved row promises does not let timers or I/O run.
      // Yield between bounded batches so polling and heartbeat timers can run.
      await new Promise<void>(resolve => setImmediate(resolve));
    }

    // Build error summary
    const errorSummary: Record<string, number> = {};
    for (const error of allErrors) {
      const key = `${error.field}: ${error.message}`;
      errorSummary[key] = (errorSummary[key] || 0) + 1;
    }

    const results: ValidationResults = {
      totalRows,
      validRows,
      invalidRows,
      errors: allErrors,
      errorSummary,
      completedAt: new Date(),
      diagnostics: { loadParseMapMs, lookupMs, rowValidationMs: Date.now() - tRows },
    };
    feedProfile('validateFeedData:rows', tRows, { rows: totalRows });
    this.finalizeValidationResults(results);

    // Dispatcher runs commit final results WITH their terminal status. Direct
    // engine callers still save results, but only after subclass reconciliation.
    if (!runId) {
      const saved = await storage.wizards.mergeData(wizardId, { validationResults: results });
      if (!saved) throw new Error('Validation results could not be saved');
    }
    feedProfile(runId ? 'validateFeedData:computed' : 'validateFeedData:total-persisted', tValidate, { rows: totalRows });

    return results;
  }

  /**
   * Parse various date formats and convert to YYYY-MM-DD
   * Handles: string dates (M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, etc.), 
   * Excel serial numbers (days since 1900-01-01), and Date objects
   */
  protected parseDate(dateValue: unknown): string | null {
    if (dateValue === null || dateValue === undefined) {
      return null;
    }

    // Handle Date objects directly (XLSX may return these)
    if (dateValue instanceof Date) {
      if (isNaN(dateValue.getTime())) {
        throw new Error(`Invalid date value`);
      }
      const year = dateValue.getFullYear();
      const month = String(dateValue.getMonth() + 1).padStart(2, '0');
      const day = String(dateValue.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    // Handle Excel serial date numbers
    // Excel's 1900 date system counts serial 1 = 1900-01-01 and erroneously
    // includes a nonexistent 1900-02-29 at serial 60:
    //   - serial 1..59: 1899-12-31 + serial days (1900-01-01 .. 1900-02-28)
    //   - serial 60:    invalid (nonexistent 1900-02-29)
    //   - serial 61+:   1899-12-30 + serial days (1900-03-01 ..)
    if (typeof dateValue === 'number' || (typeof dateValue === 'string' && /^\d+(\.\d+)?$/.test(dateValue.trim()))) {
      const serial = typeof dateValue === 'number' ? dateValue : parseFloat(dateValue);
      
      // Reasonable range for Excel dates (1900-01-01 to ~2100)
      if (serial >= 1 && serial <= 73050) {
        const wholeDays = Math.floor(serial);
        if (wholeDays === 60) {
          throw new Error(`Invalid calendar date: ${dateValue}`);
        }
        const excelEpochMs = wholeDays <= 59
          ? Date.UTC(1899, 11, 31) // Dec 31, 1899 + 1 = 1900-01-01
          : Date.UTC(1899, 11, 30); // Dec 30, 1899 + 61 = 1900-03-01
        const parsed = new Date(excelEpochMs + wholeDays * 24 * 60 * 60 * 1000);
        
        if (!isNaN(parsed.getTime())) {
          const year = parsed.getUTCFullYear();
          const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
          const day = String(parsed.getUTCDate()).padStart(2, '0');
          return `${year}-${month}-${day}`;
        }
      }
    }

    // Handle string date formats
    if (typeof dateValue !== 'string') {
      throw new Error(`Invalid date format: ${dateValue}. Expected string, number, or Date.`);
    }

    const trimmed = dateValue.trim();
    if (trimmed === '') {
      return null;
    }
    
    // Already in YYYY-MM-DD format
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const [, year, month, day] = isoMatch;
      assertRealCalendarDate(
        parseInt(year, 10),
        parseInt(month, 10),
        parseInt(day, 10),
        dateValue,
      );
      return trimmed;
    }

    // Try to parse common formats
    let parsed: Date | null = null;

    // M/D/YYYY or MM/DD/YYYY (e.g., 6/8/1955, 01/02/2015)
    const mdyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (mdyMatch) {
      const [, month, day, year] = mdyMatch;
      const numericYear = parseInt(year, 10);
      const numericMonth = parseInt(month, 10);
      const numericDay = parseInt(day, 10);
      assertRealCalendarDate(numericYear, numericMonth, numericDay, dateValue);
      parsed = new Date(numericYear, numericMonth - 1, numericDay);
    }

    // M-D-YYYY or MM-DD-YYYY
    const mdyDashMatch = trimmed.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (mdyDashMatch) {
      const [, month, day, year] = mdyDashMatch;
      const numericYear = parseInt(year, 10);
      const numericMonth = parseInt(month, 10);
      const numericDay = parseInt(day, 10);
      assertRealCalendarDate(numericYear, numericMonth, numericDay, dateValue);
      parsed = new Date(numericYear, numericMonth - 1, numericDay);
    }

    // YYYY/MM/DD
    const ymdMatch = trimmed.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
    if (ymdMatch) {
      const [, year, month, day] = ymdMatch;
      const numericYear = parseInt(year, 10);
      const numericMonth = parseInt(month, 10);
      const numericDay = parseInt(day, 10);
      assertRealCalendarDate(numericYear, numericMonth, numericDay, dateValue);
      parsed = new Date(numericYear, numericMonth - 1, numericDay);
    }

    if (!parsed || isNaN(parsed.getTime())) {
      throw new Error(`Invalid date format: ${dateValue}. Supported formats: M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, or Excel serial number`);
    }

    // Convert to YYYY-MM-DD
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    
    return `${year}-${month}-${day}`;
  }

  /**
   * Download the uploaded file for a wizard, parse it, and apply the saved
   * column mapping. Shared by `processFeedData` and by steps (e.g. a
   * verify-new-workers step) that need the mapped rows WITHOUT mutating
   * anything.
   */
  async loadMappedRows(wizardId: string): Promise<{
    wizard: NonNullable<Awaited<ReturnType<typeof storage.wizards.getById>>>;
    wizardData: any;
    file: NonNullable<Awaited<ReturnType<typeof storage.files.getById>>>;
    rawRows: any[];
    hasHeaders: boolean;
    mode: string;
    mappedRows: Record<string, any>[];
  }> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) {
      throw new Error('Wizard not found');
    }

    const wizardData = wizard.data as any;
    const fileId = wizardData?.uploadedFileId;
    const rawColumnMapping: Record<string, string> = wizardData?.columnMapping || {};
    validateMappingDuplicates(rawColumnMapping);
    const columnMapping = normalizeColumnMapping(rawColumnMapping);
    const hasHeaders = wizardData?.hasHeaders ?? true;
    const mode = (wizardData?.mode || 'create') as 'create' | 'update';

    if (!fileId) {
      throw new Error('No uploaded file found');
    }

    // Resolve scoped ownership before consulting the process cache: a file id
    // from another wizard must never reuse already-parsed bytes.
    const file = await getWizardAttachment(fileId, wizardId);
    if (!file) {
      throw new Error('File not found');
    }

    // Parse once, reuse everywhere: the file's parsed rows are cached by
    // file id, so validate/verify/preview/process after the first load skip
    // the download + parse entirely.
    let rawRows: any[][] | undefined = getCachedParsedRows(file.id);
    if (!rawRows) {
      const t0 = Date.now();
      const buffer = await downloadWizardAttachment(file.id, wizardId);
      const tParse = Date.now();

      if (file.mimeType === 'text/csv') {
        rawRows = parseCSV(buffer, {
          columns: false,
          skip_empty_lines: true,
          relax_column_count: true
        });
      } else if (file.mimeType?.includes('spreadsheet') || file.mimeType?.includes('excel')) {
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
      } else {
        throw new Error('Unsupported file type');
      }

      rawRows = filterEmptyColumns(rawRows!);
      setCachedParsedRows(file.id, rawRows);
      feedProfile('loadMappedRows:download+parse', t0, { downloadMs: tParse - t0, fileId: file.id, rows: rawRows.length });
    }

    const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;

    const mappedRows = dataRows.map((row: any[]) => {
      const mapped: Record<string, any> = {};
      Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
        if (fieldId && fieldId !== '_unmapped') {
          const colIndex = parseInt(sourceCol.replace('col_', ''));
          mapped[fieldId] = row[colIndex];
        }
      });
      return mapped;
    });

    return { wizard, wizardData, file, rawRows, hasHeaders, mode, mappedRows };
  }

  /**
   * Process validated feed data to create/update workers
   * @param wizardId The wizard instance ID
   * @param batchSize Number of rows to process per batch (default: 100)
   * @param onProgress Callback for progress updates
   * @returns Processing results
   */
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
    }) => void,
    processRun?: ManagedProcessRun,
  ): Promise<ProcessResults> {
    processRun?.assertOwned();
    processRun?.phase("load");
    const { wizard, wizardData, file, rawRows, hasHeaders, mode, mappedRows } =
      await this.loadMappedRows(wizardId);

    const validationResults = wizardData?.validationResults;
    if (!validationResults) {
      throw new Error('No validation results found. Please validate the data first.');
    }

    const tProcess = Date.now();

    // Prefetch existing workers for every SSN in the file in ONE query
    // (instead of a per-row lookup). Rows whose SSN is absent from the map
    // are new workers; the map is kept current as workers are created so a
    // duplicate SSN later in the file resolves to the just-created worker —
    // identical to the old per-row lookup behavior.
    const allSsns: string[] = [];
    for (const row of mappedRows) {
      const raw = row.ssn?.toString().trim();
      if (raw) allSsns.push(raw);
    }
    const workersBySsn = await storage.workers.getWorkersBySSNs(allSsns);
    processRun?.phase("rows");
    feedProfile('processFeedData:ssn-prefetch', tProcess, { ssns: allSsns.length, matched: workersBySsn.size });
    const lookupWorker = (normalizedSsn: string) => workersBySsn.get(normalizedSsn.replace(/[^0-9]/g, ''));

    // Process in batches
    const totalRows = mappedRows.length;
    let createdCount = 0;
    let updatedCount = 0;
    let failureCount = 0;
    let skippedCount = 0;
    const allErrors: ProcessError[] = [];
    const rowResults: RowResult[] = [];
    
    // Track all created benefits for summary aggregation
    const allCreatedBenefits: Array<{ benefitId: string; benefitName: string; wmbId: string }> = [];

    for (let i = 0; i < totalRows; i += batchSize) {
      const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
      
      // Process each row in the batch
      for (let j = 0; j < batch.length; j++) {
        // Outside the row-error catch: lease loss stops the loop, it is not
        // a row validation failure. An already in-flight mutation is not undone.
        processRun?.assertOwned();
        const rowIndex = i + j;
        const row = batch[j];
        
        try {
          // Extract worker data from row
          const rawSSN = row.ssn?.toString().trim();
          const firstName = row.firstName?.toString().trim();
          const lastName = row.lastName?.toString().trim();
          const rawBirthDate = row.dateOfBirth?.toString().trim();

          // Parse SSN early to normalize format (strips non-digits, pads with zeros)
          let ssn: string | undefined;
          let ssnSsaWarning: string | null = null;
          if (rawSSN) {
            try {
              ssn = parseSSN(rawSSN);
            } catch (error) {
              throw new Error(`Invalid SSN format: ${error instanceof Error ? error.message : 'Unknown error'}`);
            }
            // Well-formed but SSA-rule-invalid SSNs (e.g. ITIN-style values
            // whose area starts with 9) are accepted with a warning rather
            // than failing the row; malformed SSNs above still fail.
            const ssaCheck = validateSSN(ssn);
            if (!ssaCheck.valid) {
              ssnSsaWarning = `SSN accepted with warning: ${ssaCheck.error || 'does not follow SSA issuance rules'}`;
            }
          }

          // Parse birth date to YYYY-MM-DD format if provided
          const birthDate = rawBirthDate ? this.parseDate(rawBirthDate) : null;

          // An identity decision taken before processing (BAO Verify
          // Workers), applied in BOTH modes: post the row to a chosen worker
          // without touching that worker's name, date of birth or SSN, leave
          // it out (held or removed), or refuse it while undecided.
          const decided = typeof (this as any).resolveRowWorker === 'function'
            ? await (this as any).resolveRowWorker(rowIndex, row, wizard) as
                { skip: string } | { workerId: string; message?: string } | { block: string } | { warning: string }
                | { create: true; withoutSsn: boolean; message?: string } | undefined
            : undefined;
          if (decided && 'block' in decided) throw new Error(decided.block);
          if (decided && 'skip' in decided) {
            skippedCount++;
            rowResults.push({ rowIndex, status: 'skipped', message: decided.skip });
            onProgress?.({
              processed: rowIndex + 1, total: totalRows, createdCount, updatedCount,
              successCount: createdCount + updatedCount, failureCount,
            });
            processRun?.counts(rowIndex + 1, totalRows);
            continue;
          }
          const chosenWorkerId = decided && 'workerId' in decided ? decided.workerId : null;
          const decisionNote = decided && ('workerId' in decided || 'create' in decided) ? decided.message ?? null
            : decided && 'warning' in decided ? decided.warning : null;
          // A decision's identity side effects, once the row's worker is known
          // (BAO Verify Workers: aliases, alternate IDs, SSN changes, review).
          const afterRowWorker = async (workerId: string, isNew: boolean): Promise<string[]> =>
            typeof (this as any).afterRowWorker === 'function'
              ? await (this as any).afterRowWorker(workerId, rowIndex, row, wizard, isNew) as string[]
              : [];

          // An explicit create decision never resolves to the SSN's holder:
          // it takes the create path in both modes.
          const explicitCreate = !!(decided && 'create' in decided);

          if (mode === 'update' && !explicitCreate) {
            // Update mode: find existing worker by SSN
            if (!ssn) {
              throw new Error('SSN is required for update mode');
            }

            const existingWorker = chosenWorkerId ? { id: chosenWorkerId } : lookupWorker(ssn);
            if (!existingWorker) {
              throw new Error(`No worker found with SSN ${ssn}`);
            }

            // Update worker name components if provided
            if (!chosenWorkerId && (firstName || lastName)) {
              await storage.workers.updateWorkerContactNameComponents(existingWorker.id, {
                given: firstName || undefined,
                family: lastName || undefined
              });
            }

            // Update birth date if provided
            if (!chosenWorkerId && birthDate) {
              await storage.workers.updateWorkerContactBirthDate(existingWorker.id, birthDate);
            }

            const identityIssues = await afterRowWorker(existingWorker.id, false);
            let hoursProcessed = true;
            let hoursError: string | undefined;
            let contactInfoProcessed = true;
            let contactInfoError: string | undefined;
            let benefitsCreated = 0;
            let benefitsSkipped = 0;
            let benefitsErrors: string[] = [];

            // Process worker hours if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerHours === 'function') {
              try {
                await (this as any).processWorkerHours(existingWorker.id, row, wizard);
              } catch (err: any) {
                hoursProcessed = false;
                hoursError = err.message || 'Hours processing failed';
              }
            }

            // Process worker contact info if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerContactInfo === 'function') {
              try {
                await (this as any).processWorkerContactInfo(existingWorker.id, row);
              } catch (err: any) {
                contactInfoProcessed = false;
                contactInfoError = err.message || 'Contact info processing failed';
              }
            }

            // Process worker benefits if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerBenefits === 'function') {
              try {
                const benefitResult = await (this as any).processWorkerBenefits(existingWorker.id, row, wizard);
                benefitsCreated = benefitResult.created || 0;
                benefitsSkipped = benefitResult.skipped || 0;
                benefitsErrors = benefitResult.errors || [];
                // Collect created benefits for summary
                if (benefitResult.createdBenefits) {
                  allCreatedBenefits.push(...benefitResult.createdBenefits);
                }
              } catch (err: any) {
                benefitsErrors.push(err.message || 'Benefits processing failed');
              }
            }

            // Process worker payments if this wizard type supports it (e.g. BAO withholding)
            let paymentsError: string | undefined;
            if (typeof (this as any).processWorkerPayments === 'function') {
              try {
                await (this as any).processWorkerPayments(existingWorker.id, row, wizard);
              } catch (err: any) {
                paymentsError = err.message || 'Payments processing failed';
              }
            }

            updatedCount++;
            const processingIssues: string[] = [];
            if (decisionNote) processingIssues.push(decisionNote);
            for (const issue of identityIssues) processingIssues.push(`identity review: ${issue}`);
            if (ssnSsaWarning) processingIssues.push(ssnSsaWarning);
            if (!hoursProcessed) processingIssues.push(`hours: ${hoursError}`);
            if (!contactInfoProcessed) processingIssues.push(`contact info: ${contactInfoError}`);
            if (benefitsErrors.length > 0) processingIssues.push(`benefits: ${benefitsErrors.join(', ')}`);
            if (paymentsError) processingIssues.push(`payments: ${paymentsError}`);
            
            rowResults.push({
              rowIndex,
              status: 'success',
              ...(processRun ? { hasIssues: processingIssues.length > 0 } : {}),
              message: processingIssues.length === 0 ? 'Worker updated' : `Worker updated (issues: ${processingIssues.join('; ')})`
            });
            
            if (onProgress) {
              onProgress({
                processed: rowIndex + 1,
                total: totalRows,
                createdCount,
                updatedCount,
                successCount: createdCount + updatedCount,
                failureCount,
                currentRow: { index: rowIndex, status: 'success' }
              });
            }

          } else {
            // Create mode: upsert behavior (update if SSN exists, create if not)
            // SSN is REQUIRED for all workers in feed
            if (!ssn) {
              throw new Error('SSN is required for all workers in the feed');
            }

            if (!firstName && !lastName) {
              throw new Error('First name or last name is required');
            }

            let workerId: string;
            let isNewWorker = false;
            let creationWarning: string | null = null;
            let keepIdentity = false;
            if (decided && 'warning' in decided) creationWarning = decided.warning;
            if (decided && 'create' in decided && decided.message) creationWarning = decided.message;
            // A worker created without an actual SSN (invalid tax ID) never
            // takes the SSN, so no other row can resolve to it by SSN either.
            // An explicit create whose SSN already has a holder (e.g. an
            // earlier row of this file) also creates without the SSN rather
            // than posting to that holder.
            const createWithoutSsn = explicitCreate
              && (!!(decided as { withoutSsn?: boolean }).withoutSsn || !!lookupWorker(ssn));

            // Check if worker with this SSN already exists (prefetched map)
            const existingWorker = (decided && 'workerId' in decided) || explicitCreate ? undefined : lookupWorker(ssn);
            if (decided && 'workerId' in decided) {
              workerId = decided.workerId;
              keepIdentity = true;
              if (decided.message) creationWarning = decided.message;
            } else if (existingWorker) {
              // Worker exists, update it
              workerId = existingWorker.id;
            } else {
              // Give the wizard type a chance to veto creation (e.g. BAO's
              // verify-new-workers step). Throwing here fails the row; a
              // returned string is attached to the row as a warning while
              // creation still proceeds.
              if (typeof (this as any).canCreateWorker === 'function') {
                const warning = await (this as any).canCreateWorker(ssn, row, wizard, rowIndex);
                if (typeof warning === 'string' && warning) {
                  creationWarning = warning;
                }
              }
              // Worker doesn't exist, create new one
              const fullName = [firstName, lastName].filter(Boolean).join(' ');
              const newWorker = await storage.workers.createWorker(fullName);
              workerId = newWorker.id;
              // Set SSN for the new worker. SSA-rule-invalid (e.g. ITIN-style)
              // SSNs are accepted here with a per-row warning; parse and
              // duplicate checks remain blocking in storage.
              if (!createWithoutSsn) {
                const created = await storage.workers.updateWorkerSSN(workerId, ssn, { allowSsaRuleInvalid: !!ssnSsaWarning, reason: "upload" });
                // Keep the prefetch map current so a duplicate SSN later in the
                // file resolves to this just-created worker.
                if (created) {
                  workersBySsn.set(ssn.replace(/[^0-9]/g, ''), created);
                }
              }
              isNewWorker = true;
              if (typeof (this as any).afterCreateWorker === 'function') {
                await (this as any).afterCreateWorker(workerId, rowIndex, wizard);
              }
            }

            // Update name components if provided
            if (!keepIdentity && (firstName || lastName)) {
              await storage.workers.updateWorkerContactNameComponents(workerId, {
                given: firstName || undefined,
                family: lastName || undefined
              });
            }

            // Update birth date if provided
            if (!keepIdentity && birthDate) {
              await storage.workers.updateWorkerContactBirthDate(workerId, birthDate);
            }

            const identityIssues = await afterRowWorker(workerId, isNewWorker);
            let hoursProcessed = true;
            let hoursError: string | undefined;
            let contactInfoProcessed = true;
            let contactInfoError: string | undefined;
            let benefitsCreated = 0;
            let benefitsSkipped = 0;
            let benefitsErrors: string[] = [];

            // Process worker hours if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerHours === 'function') {
              try {
                await (this as any).processWorkerHours(workerId, row, wizard);
              } catch (err: any) {
                hoursProcessed = false;
                hoursError = err.message || 'Hours processing failed';
              }
            }

            // Process worker contact info if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerContactInfo === 'function') {
              try {
                await (this as any).processWorkerContactInfo(workerId, row);
              } catch (err: any) {
                contactInfoProcessed = false;
                contactInfoError = err.message || 'Contact info processing failed';
              }
            }

            // Process worker benefits if this wizard type supports it (for gbhet_legal_workers wizards)
            if (typeof (this as any).processWorkerBenefits === 'function') {
              try {
                const benefitResult = await (this as any).processWorkerBenefits(workerId, row, wizard);
                benefitsCreated = benefitResult.created || 0;
                benefitsSkipped = benefitResult.skipped || 0;
                benefitsErrors = benefitResult.errors || [];
                // Collect created benefits for summary
                if (benefitResult.createdBenefits) {
                  allCreatedBenefits.push(...benefitResult.createdBenefits);
                }
              } catch (err: any) {
                benefitsErrors.push(err.message || 'Benefits processing failed');
              }
            }

            // Process worker payments if this wizard type supports it (e.g. BAO withholding)
            let paymentsError: string | undefined;
            if (typeof (this as any).processWorkerPayments === 'function') {
              try {
                await (this as any).processWorkerPayments(workerId, row, wizard);
              } catch (err: any) {
                paymentsError = err.message || 'Payments processing failed';
              }
            }

            // Increment appropriate counter and add row result
            if (isNewWorker) {
              createdCount++;
            } else {
              updatedCount++;
            }

            const workerAction = isNewWorker ? 'created' : 'updated';
            const processingIssues: string[] = [];
            if (creationWarning) processingIssues.push(creationWarning);
            for (const issue of identityIssues) processingIssues.push(`identity review: ${issue}`);
            if (ssnSsaWarning) processingIssues.push(ssnSsaWarning);
            if (!hoursProcessed) processingIssues.push(`hours: ${hoursError}`);
            if (!contactInfoProcessed) processingIssues.push(`contact info: ${contactInfoError}`);
            if (benefitsErrors.length > 0) processingIssues.push(`benefits: ${benefitsErrors.join(', ')}`);
            if (paymentsError) processingIssues.push(`payments: ${paymentsError}`);
            
            rowResults.push({
              rowIndex,
              status: 'success',
              ...(processRun ? { hasIssues: processingIssues.length > 0 } : {}),
              message: processingIssues.length === 0 ? `Worker ${workerAction}` : `Worker ${workerAction} (issues: ${processingIssues.join('; ')})`
            });

            if (onProgress) {
              onProgress({
                processed: rowIndex + 1,
                total: totalRows,
                createdCount,
                updatedCount,
                successCount: createdCount + updatedCount,
                failureCount,
                currentRow: { index: rowIndex, status: 'success' }
              });
            }
          }

        } catch (error: any) {
          failureCount++;
          const errorMessage = error.message || 'Unknown error';
          
          allErrors.push({
            rowIndex,
            message: errorMessage,
            data: row
          });
          
          rowResults.push({
            rowIndex,
            status: 'error',
            message: errorMessage
          });

          if (onProgress) {
            onProgress({
              processed: rowIndex + 1,
              total: totalRows,
              createdCount,
              updatedCount,
              successCount: createdCount + updatedCount,
              failureCount,
              currentRow: { 
                index: rowIndex, 
                status: 'error',
                error: errorMessage
              }
            });
          }
        }
        processRun?.counts(rowIndex + 1, totalRows);
      }
      if (processRun) await new Promise<void>(resolve => setImmediate(resolve));
    }

    feedProfile('processFeedData:rows', tProcess, { rows: totalRows });
    if (processRun) {
      processRun.phase("charges");
      await processRun.finalizeCharges?.();
      processRun.phase("results");
    }

    // Generate results CSV file
    let resultsFileId: string | undefined;
    try {
      resultsFileId = await this.generateResultsCsv(wizardId, file, rawRows, hasHeaders, rowResults);
    } catch (csvError) {
      if (processRun) throw new Error("Process result file generation failed");
      console.error('Failed to generate results CSV:', csvError);
      // Continue without results file - don't fail the whole process
    }

    // Aggregate benefits by type
    const benefitsSummary: BenefitSummary[] = [];
    const benefitCounts = new Map<string, { benefitId: string; benefitName: string; count: number }>();
    for (const benefit of allCreatedBenefits) {
      const existing = benefitCounts.get(benefit.benefitId);
      if (existing) {
        existing.count++;
      } else {
        benefitCounts.set(benefit.benefitId, {
          benefitId: benefit.benefitId,
          benefitName: benefit.benefitName,
          count: 1
        });
      }
    }
    benefitsSummary.push(...Array.from(benefitCounts.values()));

    // Query ledger for charges created from the WMBs
    let chargesSummary: ChargesSummary | undefined;
    if (allCreatedBenefits.length > 0) {
      try {
        const wmbIds = allCreatedBenefits.map(b => b.wmbId);
        // Fetch ledger entries for each WMB
        const allLedgerEntries: Array<{ amount: string | null }> = [];
        for (const wmbId of wmbIds) {
          const entries = await storage.ledger.entries.getByReference('wmb', wmbId);
          allLedgerEntries.push(...entries);
        }
        // Always set chargesSummary when benefits are created, even if no ledger entries
        const totalAmount = allLedgerEntries.reduce((sum: number, entry: { amount: string | null }) => {
          return sum + parseFloat(entry.amount || '0');
        }, 0);
        chargesSummary = {
          count: allLedgerEntries.length,
          totalAmount: totalAmount.toFixed(2)
        };
      } catch (err) {
        if (processRun) throw new Error("Process charge summary failed");
        console.error('Failed to query ledger entries for charges summary:', err);
        // Set zero charges on error so UI doesn't break
        chargesSummary = { count: 0, totalAmount: '0.00' };
      }
    }

    const results: ProcessResults = {
      totalRows,
      createdCount,
      updatedCount,
      successCount: createdCount + updatedCount,
      failureCount,
      ...(skippedCount > 0 ? { skippedCount } : {}),
      errors: allErrors,
      rowResults,
      resultsFileId,
      completedAt: new Date(),
      benefitsSummary: benefitsSummary.length > 0 ? benefitsSummary : undefined,
      chargesSummary
    };

    // Save processing results to wizard data
    if (!processRun) await storage.wizards.update(wizardId, {
      data: {
        ...wizardData,
        processResults: results
      }
    });

    return results;
  }

  /**
   * Generate a results CSV file with Status and Message columns
   * @param wizardId The wizard instance ID
   * @param originalFile The original uploaded file
   * @param rawRows The raw rows from the original file
   * @param hasHeaders Whether the file has headers
   * @param rowResults The processing results for each row
   * @returns The file ID of the generated results CSV
   */
  private async generateResultsCsv(
    wizardId: string,
    originalFile: File,
    rawRows: any[],
    hasHeaders: boolean,
    rowResults: RowResult[]
  ): Promise<string> {
    // Create lookup map for row results (data rows are 0-indexed)
    const resultsMap = new Map<number, RowResult>();
    rowResults.forEach(result => {
      resultsMap.set(result.rowIndex, result);
    });

    // Prepare output rows
    const outputRows: any[][] = [];

    // Add header row with Status and Message columns
    if (hasHeaders && rawRows.length > 0) {
      const headerRow = rawRows[0];
      outputRows.push([...headerRow, 'Status', 'Message']);
    } else {
      // No headers - just add Status and Message column labels
      if (rawRows.length > 0) {
        const firstRow = rawRows[0];
        const headers = firstRow.map((_: any, i: number) => `Column ${i + 1}`);
        outputRows.push([...headers, 'Status', 'Message']);
      }
    }

    // Add data rows with status and message
    const dataStartIndex = hasHeaders ? 1 : 0;
    for (let i = dataStartIndex; i < rawRows.length; i++) {
      const dataRowIndex = i - dataStartIndex; // 0-indexed data row
      const originalRow = rawRows[i];
      const result = resultsMap.get(dataRowIndex);
      
      if (result) {
        outputRows.push([
          ...originalRow,
          result.status === 'success' ? 'success' : result.status === 'skipped' ? 'skipped' : 'error',
          result.message
        ]);
      } else {
        // Row wasn't processed (shouldn't happen, but handle gracefully)
        outputRows.push([
          ...originalRow,
          'unknown',
          'Not processed'
        ]);
      }
    }

    // Convert to CSV
    const csvContent = stringifyCSV(outputRows);
    const csvBuffer = Buffer.from(csvContent, 'utf-8');

    // Generate filename
    const baseName = originalFile.fileName.replace(/\.[^.]+$/, ''); // Remove extension
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const resultsFileName = `${baseName}-results-${timestamp}.csv`;

    const resultsFile = await createWizardAttachment({
      wizardId,
      fileName: resultsFileName,
      mimeType: 'text/csv',
      bytes: csvBuffer,
      uploadedBy: originalFile.uploadedBy,
      metadata: { purpose: "feed-results" },
    });

    return resultsFile.id;
  }

  getSteps(): WizardStep[] {
    return [
      { id: 'upload', name: 'Upload', description: 'Upload data file' },
      { id: 'map', name: 'Map', description: 'Map columns to fields' },
      { id: 'configure', name: 'Configure Feed', description: 'Set feed parameters and filters' },
      { id: 'generate', name: 'Generate Data', description: 'Generate the feed data' },
      { id: 'review', name: 'Review Output', description: 'Review generated feed' },
      { id: 'complete', name: 'Complete', description: 'Feed generation complete' }
    ];
  }

  getStatuses(): WizardStatus[] {
    return [
      ...createStandardStatuses(),
      { id: 'generating', name: 'Generating', description: 'Feed data is being generated' },
      { id: 'ready', name: 'Ready', description: 'Feed is ready for download' }
    ];
  }

  async generateFeed(config: FeedConfig, data: any): Promise<FeedData> {
    throw new Error('generateFeed must be implemented by subclass');
  }

  async validateConfig(config: FeedConfig): Promise<{ valid: boolean; errors?: string[] }> {
    const errors: string[] = [];

    if (config.dateRange) {
      if (config.dateRange.start > config.dateRange.end) {
        errors.push('Start date must be before end date');
      }
    }

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  formatOutputFilename(baseName: string, format: string = 'csv'): string {
    const timestamp = new Date().toISOString().split('T')[0];
    return `${baseName}_${timestamp}.${format}`;
  }

  async getRecordCount(filters?: Record<string, any>): Promise<number> {
    return 0;
  }

  serializeToCSV(records: any[], headers?: string[]): string {
    if (records.length === 0) return '';

    const allHeaders = headers || Object.keys(records[0]);
    const csvHeaders = allHeaders.join(',');
    
    const csvRows = records.map(record => {
      return allHeaders.map(header => {
        const value = record[header];
        if (value === null || value === undefined) return '';
        if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      }).join(',');
    });

    return [csvHeaders, ...csvRows].join('\n');
  }

  serializeToJSON(records: any[]): string {
    return JSON.stringify(records, null, 2);
  }

  /**
   * Associate an uploaded file with this wizard instance
   * @param wizardId The wizard instance ID
   * @param fileData File metadata to create
   * @returns The created file record
   */
  async associateFile(wizardId: string, fileData: InsertFile): Promise<File> {
    // Validate file type for spreadsheets
    const allowedMimeTypes = FEED_UPLOAD_MIME_TYPES;
    
    if (fileData.mimeType && !allowedMimeTypes.includes(fileData.mimeType)) {
      throw new Error('Invalid file type. Only CSV and XLSX files are supported.');
    }

    // New framework uploads have already atomically created the files +
    // entity_files rows. Keep their id stable when writing wizard state;
    // legacy rows remain readable through the scoped fallback.
    const existing = (fileData as any).id
      ? await getWizardAttachment((fileData as any).id, wizardId)
      : undefined;
    if (!existing) {
      throw new Error("Feed uploads must be created through createWizardAttachment");
    }
    const file = existing;

    // Update wizard data to store the file ID
    const wizard = await storage.wizards.getById(wizardId);
    if (wizard) {
      const wizardData = typeof wizard.data === 'object' && wizard.data !== null 
        ? wizard.data as any
        : {};
      
      // Clear all downstream step data when a new file is uploaded
      const updatedData: any = {
        ...wizardData,
        uploadedFileId: file.id
      };
      
      // Clear map step data
      delete updatedData.columnMapping;
      delete updatedData.hasHeaders;
      
      // Clear validate step data
      delete updatedData.validationResults;
      
      // Clear progress for downstream steps
      if (updatedData.progress) {
        delete updatedData.progress.map;
        delete updatedData.progress.validate;
        delete updatedData.progress.process;
        delete updatedData.progress.review;
      }
      
      await storage.wizards.update(wizardId, {
        data: updatedData
      });
    }

    return file;
  }

  /**
   * Get all files associated with a wizard instance
   * @param wizardId The wizard instance ID
   * @returns Array of file records
   */
  async getAssociatedFiles(wizardId: string): Promise<File[]> {
    return listWizardAttachments(wizardId);
  }

  /**
   * Delete a file associated with a wizard instance
   * @param fileId The file ID to delete
   * @param wizardId The wizard instance ID for verification
   */
  async deleteAssociatedFile(fileId: string, wizardId: string): Promise<boolean> {
    const deleted = await removeWizardAttachment(fileId, wizardId);
    
    if (deleted) {
      // Update wizard data to remove the file ID
      const wizard = await storage.wizards.getById(wizardId);
      if (wizard) {
        const wizardData = typeof wizard.data === 'object' && wizard.data !== null 
          ? wizard.data as any
          : {};
        
        if (wizardData.uploadedFileId === fileId) {
          await storage.wizards.update(wizardId, {
            data: {
              ...wizardData,
              uploadedFileId: undefined
            }
          });
        }
      }
    }

    return deleted;
  }
}

export function createMonthlyDateRange(year: number, month: number): { start: Date; end: Date } {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0, 23, 59, 59, 999);
  return { start, end };
}

export function getCurrentMonth(): { year: number; month: number } {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1
  };
}

export function formatMonthYear(year: number, month: number): string {
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${monthNames[month - 1]} ${year}`;
}
