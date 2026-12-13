import { AsyncLocalStorage } from 'async_hooks';
import { FeedWizard, type FeedField as BaseFeedField, ValidationError, type ValidationResults, type ProcessResults, type FeedProcessingExtension } from '../../../../../../../server/plugins/wizards/engine/feed.js';
import { WizardStatus, WizardStep, LaunchArgument } from '../../../../../../../server/plugins/wizards/engine/base.js';
import { getPreviousCalendarMonth } from '../../../../../../../server/plugins/wizards/plugins/monthly-launch-schema';
import { storage } from '../../../../../../../server/storage/index.js';
import { createUnifiedOptionsStorage } from '../../../../../../../server/storage/unified-options.js';
import { assertGbhetBenefitConfiguration } from "../../gbhet-legal-benefits";
import { defaultBlankHours } from "../../../../../../../server/plugins/wizards/engine/blank-hours";
import { legalEligible, legalBenefitMonth, forecastLegalUpload } from "../../gbhet-legal-forecast";
import { resolveLegalActuals } from "../../gbhet-legal-completion";
import { captureChargeFailures } from "../../../../../../../server/plugins/ledger/charge/execution-observer";
import { measureLegalPopulation } from "../../gbhet-legal-population";
import type { LegalPopulation } from "../../../../../shared/legal-payment";
import { mergeEnabledChargeConfigs, toChargeConfig } from "../../../../../../../server/plugins/ledger/charge/charge-config-resolution";
import { legalBenefitPrice } from "../../../ledger/charge/gbhet-legal-pricing";
import { withChargeConfigCache } from '../../../../../../../server/middleware/request-context.js';
import { withChargeBatchCollector } from '../../../../../../../server/plugins/ledger/charge/charge-batch.js';
import type { ManagedProcessRun } from '../../../../../../../server/plugins/wizards/process-run';

const unifiedOptionsStorage = createUnifiedOptionsStorage();
interface FeedField extends BaseFeedField { isBenefitEligibility?: boolean }

/**
 * Normalize a string for comparison (case-insensitive, whitespace removed)
 */
function normalizeForComparison(value: string): string {
  return String(value).toLowerCase().replace(/\s+/g, '');
}

interface RunContext {
  employerId: string;
  mappings: Array<{ sourceStatus: string; targetStatusId: string }> | null;
  unmappedValues: Set<string>;
  unmappedOnlyRows: Set<number>;
  createdWorkerIds?: Set<string>;
  grantedWorkerIds?: Set<string>;
  createdWmbIds?: Set<string>;
  actualWorkers?: Map<number, string>;
  contactFailures?: Set<string>;
  benefitFailures?: Set<string>;
  unpriceableGrants?: number | null;
  // Per-run caches for option lists that were previously fetched per row.
  employmentStatusOptions?: Array<{ id: string; name: string; code: string; employed: boolean }>;
  workStatusOptions?: Array<{ id: string; name: string }>;
}

function freshRunContext(employerId: string): RunContext {
  return { employerId, mappings: null, unmappedValues: new Set(), unmappedOnlyRows: new Set() };
}

const runContextStorage = new AsyncLocalStorage<RunContext>();

export abstract class GbhetLegalWorkersWizard extends FeedWizard {
  protected override createProcessingExtension(processRun?: ManagedProcessRun): FeedProcessingExtension {
    const created: Array<{ benefitId: string; benefitName: string; wmbId: string }> = [];
    return {
      processWorker: async (workerId, row, wizard) => {
        try {
          const result = await this.processWorkerBenefits(workerId, row, wizard);
          created.push(...(result.createdBenefits ?? []));
          return result.errors?.length ? [`benefits: ${result.errors.join(", ")}`] : [];
        } catch (error) {
          return [`benefits: ${error instanceof Error ? error.message : "Benefits processing failed"}`];
        }
      },
      finish: async () => {
        const counts = new Map<string, { benefitId: string; benefitName: string; count: number }>();
        for (const benefit of created) {
          const previous = counts.get(benefit.benefitId);
          if (previous) previous.count++;
          else counts.set(benefit.benefitId, { benefitId: benefit.benefitId, benefitName: benefit.benefitName, count: 1 });
        }
        let chargesSummary: { count: number; totalAmount: string } | undefined;
        if (created.length) {
          try {
            const entries: Array<{ amount: string | null }> = [];
            for (const benefit of created) entries.push(...await storage.ledger.entries.getByReference("wmb", benefit.wmbId));
            chargesSummary = { count: entries.length, totalAmount: entries.reduce((sum, entry) => sum + parseFloat(entry.amount || "0"), 0).toFixed(2) };
          } catch (error) {
            if (processRun) throw new Error("Process charge summary failed");
            console.error("Failed to query ledger entries for charges summary:", error);
            chargesSummary = { count: 0, totalAmount: "0.00" };
          }
        }
        return { benefitsSummary: counts.size ? [...counts.values()] : undefined, chargesSummary };
      },
    };
  }
  entityType = 'employer';
  /**
   * The GBHET Legal workflow around its upload: the benefit-column
   * mapping requirement (validate and process), the approved Legal estimate
   * before processing, and the Legal population/completion totals after it.
   */
  protected async workerCreated(workerId: string) {
    runContextStorage.getStore()?.createdWorkerIds?.add(workerId);
  }
  protected async workerResolved(rowIndex: number, workerId: string) {
    runContextStorage.getStore()?.actualWorkers?.set(rowIndex, workerId);
  }
  protected async validateNewWorkerRow(row: Record<string, any>, rowIndex: number): Promise<ValidationError[]> {
    const fields = { addressLine1: "Address 1", city: "City", state: "State", postalCode: "Postal Code" };
    return Object.entries(fields)
      .filter(([field]) => !String(row[field] ?? "").trim())
      .map(([field, name]) => ({ rowIndex, field, message: `${name} is required when creating a new worker` }));
  }

  async assertForecastRows(wizard: { entityId: string | null; data: unknown }, rows: Record<string, any>[]) {
    const ctx: RunContext = { employerId: wizard.entityId || "", mappings: null, unmappedValues: new Set(), unmappedOnlyRows: new Set() };
    await runContextStorage.run(ctx, async () => {
      for (let index = 0; index < rows.length; index++) {
        const errors = await this.validateRow({ ...rows[index] }, index, (wizard.data as any)?.mode || "create");
        if (errors.length) throw new Error("Upload data or employment status mappings changed. Run validation again.");
      }
    });
  }
  

  /**
   * Get the field definitions for the GBHET Legal Workers feed
   */
  getFields(): FeedField[] {
    return [
      { 
        id: 'ssn', 
        name: 'SSN', 
        type: 'string', 
        required: true, // Always required
        description: 'Social Security Number',
        format: 'ssn',
        pattern: '^\\d{3}-\\d{2}-\\d{4}$',
        displayOrder: 1
      },
      { 
        id: 'firstName', 
        name: 'First Name', 
        type: 'string', 
        required: false, // Not always required
        requiredForCreate: true, // Required only when creating new records
        description: 'Worker first name',
        maxLength: 100,
        displayOrder: 2
      },
      { 
        id: 'middleName', 
        name: 'Middle Name', 
        type: 'string', 
        required: false,
        description: 'Worker middle name (optional)',
        maxLength: 100,
        displayOrder: 3
      },
      { 
        id: 'lastName', 
        name: 'Last Name', 
        type: 'string', 
        required: false, // Not always required
        requiredForCreate: true, // Required only when creating new records
        description: 'Worker last name',
        maxLength: 100,
        displayOrder: 4
      },
      { 
        id: 'dateOfBirth', 
        name: 'Date of Birth', 
        type: 'date', 
        required: false,
        requiredForCreate: false,
        description: 'Worker date of birth (optional)',
        format: 'date',
        displayOrder: 5
      },
      { 
        id: 'employmentStatus', 
        name: 'Employment Status', 
        type: 'string', 
        required: true, // Always required
        description: 'Current employment status',
        displayOrder: 6
      },
      { 
        id: 'numberOfHours', 
        name: 'Number of Hours', 
        type: 'number', 
        required: true, // Always required
        description: 'Number of hours worked',
        displayOrder: 7
      },
      { 
        id: 'jobTitle', 
        name: 'Job Title', 
        type: 'string', 
        required: false,
        description: 'Worker job title at this employer (optional)',
        maxLength: 255,
        displayOrder: 7.5
      },
      // Optional contact information fields
      { 
        id: 'email', 
        name: 'Email', 
        type: 'string', 
        required: false,
        description: 'Worker email address (optional)',
        format: 'email',
        displayOrder: 8
      },
      { 
        id: 'phoneNumber', 
        name: 'Phone Number', 
        type: 'string', 
        required: false,
        description: 'Worker phone number (optional)',
        displayOrder: 9
      },
      { 
        id: 'gender', 
        name: 'Gender', 
        type: 'string', 
        required: false,
        description: 'Worker gender (optional)',
        displayOrder: 10
      },
      // Conditionally required for genuinely new workers, not existing-worker upserts.
      { 
        id: 'addressLine1', 
        name: 'Address 1', 
        type: 'string', 
        required: false,
        description: 'Street address line 1 (required for new workers)',
        displayOrder: 11
      },
      { 
        id: 'addressLine2', 
        name: 'Address 2', 
        type: 'string', 
        required: false,
        description: 'Street address line 2 (optional)',
        displayOrder: 12
      },
      { 
        id: 'city', 
        name: 'City', 
        type: 'string', 
        required: false,
        description: 'City (required for new workers)',
        displayOrder: 13
      },
      { 
        id: 'state', 
        name: 'State', 
        type: 'string', 
        required: false,
        description: 'State (required for new workers)',
        displayOrder: 14
      },
      { 
        id: 'postalCode', 
        name: 'Postal Code', 
        type: 'string', 
        required: false,
        description: 'Postal/ZIP code (required for new workers)',
        displayOrder: 15
      },
      // Benefit eligibility fields - can be mapped to file columns to create WMB records
      { 
        id: 'benefit_1', 
        name: 'Benefit Eligibility 1', 
        type: 'benefit',
        required: false,
        description: 'Benefit eligibility indicator (Yes/Y/1/X = eligible)',
        displayOrder: 100,
        isBenefitEligibility: true
      },
      { 
        id: 'benefit_2', 
        name: 'Benefit Eligibility 2', 
        type: 'benefit',
        required: false,
        description: 'Benefit eligibility indicator (Yes/Y/1/X = eligible)',
        displayOrder: 101,
        isBenefitEligibility: true
      },
      { 
        id: 'benefit_3', 
        name: 'Benefit Eligibility 3', 
        type: 'benefit',
        required: false,
        description: 'Benefit eligibility indicator (Yes/Y/1/X = eligible)',
        displayOrder: 102,
        isBenefitEligibility: true
      },
      { 
        id: 'benefit_4', 
        name: 'Benefit Eligibility 4', 
        type: 'benefit',
        required: false,
        description: 'Benefit eligibility indicator (Yes/Y/1/X = eligible)',
        displayOrder: 103,
        isBenefitEligibility: true
      },
      { 
        id: 'benefit_5', 
        name: 'Benefit Eligibility 5', 
        type: 'benefit',
        required: false,
        description: 'Benefit eligibility indicator (Yes/Y/1/X = eligible)',
        displayOrder: 104,
        isBenefitEligibility: true
      }
    ];
  }

  getSteps(): WizardStep[] {
    return [
      { id: 'upload', name: 'Upload', description: 'Upload data file' },
      { id: 'map', name: 'Map', description: 'Map fields to schema' },
      { id: 'benefits', name: 'Benefits', description: 'Configure benefit eligibility fields' },
      { id: 'validate', name: 'Validate', description: 'Validate data integrity' },
      { id: 'preview', name: 'Preview', description: 'Estimate new workers, grants and charges' },
      { id: 'process', name: 'Process', description: 'Process and transform data' },
      { id: 'confirmation', name: 'Confirmation and Payment', description: 'Review actual results and tell us how you will pay' },
      { id: 'review', name: 'Review', description: 'Review results' }
    ];
  }

  getStatuses(): WizardStatus[] {
    return [
      { id: 'draft', name: 'Draft', description: 'Initial draft state' },
      { id: 'complete', name: 'Complete', description: 'Feed generation complete' }
    ];
  }

  getLaunchArguments(): LaunchArgument[] {
    const { year, month } = getPreviousCalendarMonth();

    return [
      {
        id: 'year',
        name: 'Work Year',
        type: 'year',
        required: true,
        description: 'Calendar year in which the hours were worked',
        defaultValue: year
      },
      {
        id: 'month',
        name: 'Work Month',
        type: 'month',
        required: true,
        description: 'Calendar month in which the hours were worked',
        defaultValue: month
      }
    ];
  }

  async getRecordCount(filters?: Record<string, any>): Promise<number> {
    return 0;
  }

  protected async fetchWorkerData(filters: Record<string, any>): Promise<any[]> {
    return [];
  }

  protected validatePeriod(year: number, month: number): { valid: boolean; errors?: string[] } {
    const errors: string[] = [];
    
    if (year < 2000 || year > 2100) {
      errors.push('Year must be between 2000 and 2100');
    }
    
    if (month < 1 || month > 12) {
      errors.push('Month must be between 1 and 12');
    }
    
    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Get employment status options from the database
   */
  protected async getEmploymentStatusOptions(): Promise<Array<{ id: string; name: string; code: string; employed: boolean }>> {
    const ctx = runContextStorage.getStore();
    if (ctx?.employmentStatusOptions) return ctx.employmentStatusOptions;
    const statuses = await unifiedOptionsStorage.list("employment-status");
    const options = statuses.map(s => ({ id: s.id, name: s.name, code: s.code, employed: s.employed }));
    if (ctx) ctx.employmentStatusOptions = options;
    return options;
  }

  protected async getEmployerStatusMappings(): Promise<Array<{ sourceStatus: string; targetStatusId: string }>> {
    const ctx = runContextStorage.getStore();
    if (!ctx) return [];
    if (ctx.mappings) return ctx.mappings;
    const mappings = await storage.wizardEmploymentStatusMappings.getByEmployer(ctx.employerId);
    ctx.mappings = mappings.map(m => ({ sourceStatus: m.sourceStatus, targetStatusId: m.targetStatusId }));
    return ctx.mappings;
  }

  /**
   * Get work status options from the database
   */
  private async getWorkStatusOptions(): Promise<Array<{ id: string; name: string }>> {
    const ctx = runContextStorage.getStore();
    if (ctx?.workStatusOptions) return ctx.workStatusOptions;
    const statuses = await unifiedOptionsStorage.list("worker-ws");
    const options = statuses.map(s => ({ id: s.id, name: s.name }));
    if (ctx) ctx.workStatusOptions = options;
    return options;
  }

  /**
   * Check if a status name indicates "Deceased" (handles variations like "Deceased - Worker")
   */
  private isDeceasedStatus(name: string): boolean {
    const normalized = normalizeForComparison(name);
    return normalized.includes('deceased');
  }

  /**
   * Sync work status from employment status
   * Rules:
   * - If current work status is "Deceased", never change it
   * - If employment status is "Deceased", set work status to "Deceased"
   * - If employment status is active (employed=true), set work status to match
   * - If employment status is not active (e.g., Terminated), only set if worker has no other active employment records
   */
  protected async syncWorkStatusFromEmployment(
    workerId: string,
    employmentStatusOption: { id: string; name: string; code: string; employed: boolean },
    year: number,
    month: number
  ): Promise<void> {
    // Get worker's current work status
    const worker = await storage.workers.getWorker(workerId);
    if (!worker) {
      return;
    }

    // Get current work status name if it exists
    let currentWorkStatusName: string | null = null;
    if (worker.denormWsId) {
      // Resolve from the (run-cached) options list; fall back to a direct
      // get only if the id is somehow absent from the list.
      const cached = (await this.getWorkStatusOptions()).find(ws => ws.id === worker.denormWsId);
      if (cached) {
        currentWorkStatusName = cached.name;
      } else {
        const currentWs = await unifiedOptionsStorage.get("worker-ws", worker.denormWsId);
        currentWorkStatusName = currentWs?.name || null;
      }
    }

    // Rule: Never change if current status is "Deceased" (using robust pattern matching)
    if (currentWorkStatusName && this.isDeceasedStatus(currentWorkStatusName)) {
      return;
    }

    // Find matching work status option by name
    const workStatusOptions = await this.getWorkStatusOptions();
    const normalizedEsName = normalizeForComparison(employmentStatusOption.name);
    
    const matchingWsOption = workStatusOptions.find(ws => 
      normalizeForComparison(ws.name) === normalizedEsName
    );

    if (!matchingWsOption) {
      // No matching work status option found - skip silently
      return;
    }

    const isDeceased = this.isDeceasedStatus(employmentStatusOption.name);
    const isEmployed = employmentStatusOption.employed;

    // Rule: If employment status is "Deceased", set it
    if (isDeceased) {
      await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
      return;
    }

    // Rule: If employment status is active (employed=true), set it
    if (isEmployed) {
      await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
      return;
    }

    // Rule: For non-active statuses (e.g., Terminated), only set if no other active employment records
    const currentEmploymentRecords = await storage.workerHours.getWorkerHoursCurrent(workerId);
    
    // Check if any of the current employment records show an active (employed=true) status
    const hasActiveEmployment = currentEmploymentRecords.some(record => 
      record.employmentStatus?.employed === true
    );

    if (!hasActiveEmployment) {
      // No active employment anywhere - safe to set the non-active status
      await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
    }
    // If there are active records elsewhere, don't change the work status
  }

  /**
   * Create a work status history entry for a worker
   */
  private async createWorkStatusHistoryEntry(
    workerId: string,
    wsId: string,
    year: number,
    month: number
  ): Promise<void> {
    // Use the last day of the month as the date
    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}`;

    await storage.workerWsh.createWorkerWsh({
      workerId,
      date: dateStr,
      wsId,
      data: { source: 'hours_upload' }
    });
  }

  async validateFeedData(
    wizardId: string,
    batchSize: number = 100,
    onProgress?: (progress: { processed: number; total: number; validRows: number; invalidRows: number }) => void,
    runId?: string,
  ): Promise<ValidationResults> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) throw new Error('Wizard not found');
    await assertGbhetBenefitConfiguration(storage, this.getFields(), (wizard.data ?? {}) as Record<string, any>);
    const ctx: RunContext = freshRunContext(wizard.entityId || '');

    return runContextStorage.run(ctx, () => super.validateFeedData(wizardId, batchSize, onProgress, runId));
  }

  protected finalizeValidationResults(results: ValidationResults): void {
    const ctx = runContextStorage.getStore();
    if (!ctx) return;
    if (ctx.unmappedValues.size > 0) {
      results.unmappedStatuses = Array.from(ctx.unmappedValues);

      results.errors = results.errors.filter(
        e => !(e.field === 'employmentStatus' && e.message === 'unmapped_employment_status')
      );

      const reclassifiedCount = ctx.unmappedOnlyRows.size;
      results.invalidRows -= reclassifiedCount;
      results.validRows += reclassifiedCount;

      for (const key of Object.keys(results.errorSummary)) {
        if (key.includes('unmapped_employment_status')) {
          delete results.errorSummary[key];
        }
      }
    }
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
  ): Promise<ProcessResults> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) throw new Error('Wizard not found');
    await assertGbhetBenefitConfiguration(storage, this.getFields(), (wizard.data ?? {}) as Record<string, any>);
    const forecast = await forecastLegalUpload(this, wizard);
    if ((wizard.data as any)?.legalPreviewApproval !== forecast.fingerprint) {
      throw new Error("Review and approve the current Legal estimate before processing.");
    }
    const ctx: RunContext = freshRunContext(wizard.entityId || '');
    ctx.createdWorkerIds = new Set();
    ctx.grantedWorkerIds = new Set();
    ctx.createdWmbIds = new Set();
    ctx.actualWorkers = new Map();
    ctx.contactFailures = new Set();
    ctx.benefitFailures = new Set();
    ctx.unpriceableGrants = 0;
    const successfulRows = new Set<number>();
    let measurement: Awaited<ReturnType<typeof measureLegalPopulation>> | null = null;
    let populationError: string | null = null;
    try { measurement = await measureLegalPopulation(wizard, await this.readMappedRows(wizard)); }
    catch { populationError = "Pre-import population/contact measurements are unavailable."; }
    // Reconciled surviving keyed charges report their delta, not their full
    // amount a second time. This snapshot is private to this execution.
    const priorCharges = new Map<string, string>();
    let priorChargesUnavailable = false;
    try {
      for (const ea of await storage.ledger.ea.getByEntity("employer", wizard.entityId!)) {
        for (const entry of await storage.ledger.entries.getByEaId(ea.id)) priorCharges.set(entry.id, entry.amount);
      }
    } catch { priorChargesUnavailable = true; }
    const billing = { failures: 0 };
    let processedRows = 0, failedRows = 0;
    return runContextStorage.run(ctx, () => captureChargeFailures(billing, async () => {
      try {
        return await withChargeConfigCache(() => super.processFeedData(wizardId, batchSize, progress => {
          processedRows = progress.processed;
          failedRows = progress.failureCount;
          if (progress.currentRow?.status === "success") successfulRows.add(progress.currentRow.index);
          return onProgress?.(progress);
        }, processRun));
      } finally {
        // Even an aborted run can have committed workers/grants. Publish its
        // actual partial work, never the pre-run estimate as an actual total.
        let population: LegalPopulation | null = null;
        try {
          population = await measurement?.finish(successfulRows, ctx.actualWorkers!, ctx.contactFailures!,
            ctx.benefitFailures!, ctx.createdWorkerIds!) ?? null;
        } catch { populationError = "Final worker benefit populations are unavailable."; }
        const completion = await resolveLegalActuals(wizard.entityId!, [...ctx.createdWmbIds!], {
          newWorkers: ctx.createdWorkerIds!.size,
          workersWithNewGrants: ctx.grantedWorkerIds!.size,
          newGrants: ctx.createdWmbIds!.size,
          processedRows, failedRows,
          chargeFailures: billing.failures,
          unpriceableGrants: ctx.unpriceableGrants!,
        }, priorChargesUnavailable ? null : priorCharges);
        const fresh = await storage.wizards.getById(wizardId);
        await storage.wizards.update(wizardId, { data: { ...(fresh?.data as any),
          legalCompletion: { ...completion, version: 2, population, populationError } } });
      }
    }));
  }

  async validateRow(row: Record<string, any>, rowIndex: number, mode: 'create' | 'update'): Promise<ValidationError[]> {
    // Treat a blank "Number of Hours" as 0 so it passes the required-field
    // check; it is recorded as zero hours during processing.
    row.numberOfHours = defaultBlankHours(row.numberOfHours);
    
    // Call parent validation to get standard field validation errors
    const errors = await super.validateRow(row, rowIndex, mode);

    if (row.employmentStatus !== undefined && row.employmentStatus !== null && row.employmentStatus !== '') {
      const employmentStatusOptions = await this.getEmploymentStatusOptions();
      const normalizedInput = normalizeForComparison(String(row.employmentStatus));
      
      const matchingOption = employmentStatusOptions.find(option => {
        if (normalizeForComparison(option.name) === normalizedInput) return true;
        if (option.code && normalizeForComparison(option.code) === normalizedInput) return true;
        return false;
      });
      
      if (matchingOption) {
        row.employmentStatus = matchingOption.name;
      } else {
        const mappings = await this.getEmployerStatusMappings();
        const mappedEntry = mappings.find(m => normalizeForComparison(m.sourceStatus) === normalizedInput);
        
        if (mappedEntry) {
          const targetOption = employmentStatusOptions.find(o => o.id === mappedEntry.targetStatusId);
          if (targetOption) {
            row.employmentStatus = targetOption.name;
          } else {
            errors.push({
              rowIndex,
              field: 'employmentStatus',
              message: 'Mapped employment status target no longer exists',
              value: row.employmentStatus
            });
          }
        } else {
          const ctx = runContextStorage.getStore();
          if (ctx) {
            ctx.unmappedValues.add(String(row.employmentStatus));
          }
          errors.push({
            rowIndex,
            field: 'employmentStatus',
            message: 'unmapped_employment_status',
            value: row.employmentStatus
          });
        }
      }
    }
    
    this.classifyUnmappedRow(rowIndex, errors);
    return errors;
  }

  /** Subclasses may adjust errors after parent validation; classify the final row again. */
  protected classifyUnmappedRow(rowIndex: number, errors: ValidationError[]): void {
    const ctx = runContextStorage.getStore();
    if (ctx) {
      const hasUnmapped = errors.some(e => e.message === 'unmapped_employment_status');
      const hasOtherErrors = errors.some(e => e.message !== 'unmapped_employment_status');
      if (hasUnmapped && !hasOtherErrors) {
        ctx.unmappedOnlyRows.add(rowIndex);
      } else {
        ctx.unmappedOnlyRows.delete(rowIndex);
      }
    }
  }

  /**
   * Run `fn` inside a fresh employment-status RunContext for `employerId` so
   * employer-scoped status mappings resolve outside the validate/process
   * wrappers (e.g. during a read-only preview computation).
   */
  protected async runWithEmployerStatusContext<T>(employerId: string, fn: () => Promise<T>): Promise<T> {
    const ctx: RunContext = freshRunContext(employerId);
    return runContextStorage.run(ctx, fn);
  }

  /**
   * Resolve an employment-status value (direct option ID, normalized name or
   * code, or an employer-scoped source-status mapping) to its option row.
   * Returns undefined when nothing matches. Shared by processing and any
   * subclass that needs the resolved option during a preview.
   */
  protected async resolveEmploymentStatusOption(
    employmentStatusValue: unknown,
  ): Promise<{ id: string; name: string; code: string; employed: boolean } | undefined> {
    const employmentStatusOptions = await this.getEmploymentStatusOptions();

    // First, check if the value is a direct ID match
    let matchingOption = employmentStatusOptions.find(option => option.id === employmentStatusValue);

    // If not a direct ID, try normalized name/code matching
    if (!matchingOption) {
      const normalizedInput = normalizeForComparison(String(employmentStatusValue));
      matchingOption = employmentStatusOptions.find(option => {
        if (normalizeForComparison(option.name) === normalizedInput) {
          return true;
        }
        if (option.code && normalizeForComparison(option.code) === normalizedInput) {
          return true;
        }
        return false;
      });
    }

    if (!matchingOption) {
      const mappings = await this.getEmployerStatusMappings();
      const normalizedInput2 = normalizeForComparison(String(employmentStatusValue));
      const mappedEntry = mappings.find(m => normalizeForComparison(m.sourceStatus) === normalizedInput2);
      if (mappedEntry) {
        matchingOption = employmentStatusOptions.find(o => o.id === mappedEntry.targetStatusId);
      }
    }

    return matchingOption;
  }

  /**
   * Process worker hours for a row during feed processing
   * This method is called by the processFeedData method when processing each worker
   */
  protected async processWorkerHours(workerId: string, row: Record<string, any>, wizard: any): Promise<void> {

    const rawHours = defaultBlankHours(row.numberOfHours);
    const employmentStatusValue = row.employmentStatus;

    // Apply the same blank-cell default even when processing re-reads the file
    // or this hook is invoked without the validation step's mutated row.
    const hours = typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours));
    if (!isFinite(hours)) {
      throw new Error(`Invalid hours value: ${rawHours}`);
    }

    // Validate employment status - it should already be normalized from validation step
    if (!employmentStatusValue || employmentStatusValue === '') {
      throw new Error('Employment status is required when hours are provided');
    }

    // Get employer ID from wizard entity
    const employerId = wizard.entityId;
    if (!employerId) {
      throw new Error('Wizard is not linked to an employer');
    }

    // Get year and month from wizard data (launch arguments are stored in the data JSONB field)
    const wizardData = wizard.data as any || {};
    const launchArguments = wizardData.launchArguments || {};
    const yearValue = launchArguments.year;
    const monthValue = launchArguments.month;

    if (yearValue === undefined || yearValue === null || monthValue === undefined || monthValue === null) {
      throw new Error('Year and month are required in wizard launch arguments');
    }

    const year = typeof yearValue === 'number' ? yearValue : parseInt(String(yearValue), 10);
    const month = typeof monthValue === 'number' ? monthValue : parseInt(String(monthValue), 10);

    if (!isFinite(year) || !isFinite(month) || year < 2000 || year > 2100 || month < 1 || month > 12) {
      throw new Error(`Invalid year/month in wizard launch arguments: ${yearValue}/${monthValue}`);
    }

    // Look up employment status ID by direct ID, name, or code
    const matchingOption = await this.resolveEmploymentStatusOption(employmentStatusValue);
    if (!matchingOption) {
      throw new Error(`Employment status "${employmentStatusValue}" not found; verify name, code, or ID`);
    }

    const jobTitle = row.jobTitle?.toString().trim() || null;

    // skipHomeEmployerEvent: bulk uploads never set the `home` flag, so the
    // pre/post deriveHomeEmployerId derivation is always a no-op — skip the
    // 2 extra DISTINCT ON queries per row for identical output.
    await storage.workerHours.upsertWorkerHours({
      workerId,
      employerId,
      employmentStatusId: matchingOption.id,
      year,
      month,
      hours,
      jobTitle
    }, { skipHomeEmployerEvent: true });

    // Sync work status from employment status
    await this.syncWorkStatusFromEmployment(workerId, matchingOption, year, month);
  }

  /**
   * Process optional contact information fields for a worker
   * Handles email, phone number, gender, and address fields
   */
  protected async processWorkerContactInfo(workerId: string, row: Record<string, any>): Promise<void> {
    try {
      await this.applyWorkerContactInfo(workerId, row);
    } catch (error) {
      runContextStorage.getStore()?.contactFailures?.add(workerId);
      throw error;
    }
  }

  private async applyWorkerContactInfo(workerId: string, row: Record<string, any>): Promise<void> {
    // Get the worker to find its contact ID
    const worker = await storage.workers.getWorker(workerId);
    if (!worker) {
      throw new Error(`Worker not found: ${workerId}`);
    }

    const contactId = worker.contactId;

    // Process email if provided
    const email = row.email?.toString().trim();
    if (email) {
      await storage.workers.updateWorkerContactEmail(workerId, email);
    }

    // Process gender if provided
    const genderValue = row.gender?.toString().trim();
    if (genderValue) {
      // Look up gender option by name or code
      const genderOptions = await unifiedOptionsStorage.list("gender");
      const normalizedInput = normalizeForComparison(genderValue);
      
      const matchingGender = genderOptions.find((option: { id: string; name: string; code: string }) => {
        if (normalizeForComparison(option.name) === normalizedInput) {
          return true;
        }
        if (option.code && normalizeForComparison(option.code) === normalizedInput) {
          return true;
        }
        return false;
      });

      if (matchingGender) {
        await storage.workers.updateWorkerContactGender(workerId, matchingGender.id, null);
      }
      // If no match found, skip silently (optional field)
    }

    // Process phone number if provided
    const phoneNumber = row.phoneNumber?.toString().trim();
    if (phoneNumber) {
      // Check if contact already has phone numbers
      const existingPhones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
      
      if (existingPhones.length > 0) {
        // Update the primary phone number
        const primaryPhone = existingPhones.find(p => p.isPrimary) || existingPhones[0];
        await storage.contacts.phoneNumbers.updatePhoneNumber(primaryPhone.id, {
          phoneNumber: phoneNumber
        });
      } else {
        // Create a new primary phone number
        await storage.contacts.phoneNumbers.createPhoneNumber({
          contactId,
          phoneNumber: phoneNumber,
          isPrimary: true
        });
      }
    }

    // Process address if any address fields are provided
    const addressLine1 = row.addressLine1?.toString().trim();
    const addressLine2 = row.addressLine2?.toString().trim() || null;
    const city = row.city?.toString().trim();
    const state = row.state?.toString().trim();
    const postalCode = row.postalCode?.toString().trim();

    // Only process address if at least street (addressLine1) and city are provided
    // These are minimum required fields for a valid address
    if (addressLine1 && city && state && postalCode) {
      const incoming = {
        street: addressLine1,
        city,
        state,
        postalCode,
        country: 'US', // Default to US
      };
      // Address records are immutable (street/city/state/postalCode/country
      // can never be edited in place — see storage.contacts.addresses
      // .updateContactPostal). So: if the contact already has this exact
      // address, do nothing; otherwise create a NEW address record.
      const existingAddresses = await storage.contacts.addresses.getContactPostalByContact(contactId);
      const norm = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();
      const alreadyPresent = existingAddresses.some(
        (a: { street: string; city: string; state: string; postalCode: string; country: string; isActive: boolean }) =>
          a.isActive &&
          norm(a.street) === norm(incoming.street) &&
          norm(a.city) === norm(incoming.city) &&
          norm(a.state) === norm(incoming.state) &&
          norm(a.postalCode) === norm(incoming.postalCode) &&
          norm(a.country) === norm(incoming.country),
      );

      if (!alreadyPresent) {
        // Never steal primary from a worker-reported address (mirrors the
        // guard enforced by updateContactPostal for primary changes).
        const currentPrimary = existingAddresses.find(
          (a: { isPrimary: boolean; isActive: boolean }) => a.isPrimary && a.isActive,
        );
        const makePrimary = !currentPrimary || currentPrimary.source !== 'worker_self';
        await storage.contacts.addresses.createContactPostal({
          contactId,
          ...incoming,
          source: 'employer_feed',
          isPrimary: makePrimary,
        });
      }
    }
  }

  /**
   * Check if a value indicates benefit eligibility (truthy values)
   * Truthy: Yes, Y, 1, X, True, or any non-empty non-zero value
   * Falsy: No, N, 0, False, empty, null, undefined
   */
  protected isBenefitEligible(value: any): boolean {
    return legalEligible(value);
  }

  /**
   * Calculate the target month for WMB records (3 months after upload month)
   * e.g., January 2025 upload -> April 2025 WMB
   */
  protected calculateBenefitMonth(uploadYear: number, uploadMonth: number): { year: number; month: number } {
    return legalBenefitMonth(uploadYear, uploadMonth);
  }

  /**
   * Process benefit eligibility fields for a worker
   * Creates WMB records for the target month (3 months after upload) if eligibility is truthy
   */
  protected async processWorkerBenefits(
    workerId: string, 
    row: Record<string, any>, 
    wizard: any
  ): Promise<{ created: number; skipped: number; errors: string[]; createdBenefits: Array<{ benefitId: string; benefitName: string; wmbId: string }> }> {
    const result = { 
      created: 0, 
      skipped: 0, 
      errors: [] as string[],
      createdBenefits: [] as Array<{ benefitId: string; benefitName: string; wmbId: string }>
    };
    
    const wizardData = wizard.data as any || {};
    const benefitConfig = wizardData.benefitConfig as Array<{ fieldId: string; benefitId: string; benefitName?: string }> || [];
    
    // If no benefit configuration, skip
    if (benefitConfig.length === 0) {
      return result;
    }
    
    // Get upload year/month from wizard launch arguments
    const launchArguments = wizardData.launchArguments || {};
    const uploadYear = typeof launchArguments.year === 'number' ? launchArguments.year : parseInt(String(launchArguments.year), 10);
    const uploadMonth = typeof launchArguments.month === 'number' ? launchArguments.month : parseInt(String(launchArguments.month), 10);
    
    if (!isFinite(uploadYear) || !isFinite(uploadMonth)) {
      result.errors.push('Year and month are required in wizard launch arguments for benefit processing');
      return result;
    }
    
    // Calculate target month (3 months after upload)
    const { year: targetYear, month: targetMonth } = this.calculateBenefitMonth(uploadYear, uploadMonth);
    
    // Get employer ID from wizard entity
    const employerId = wizard.entityId;
    if (!employerId) {
      result.errors.push('Wizard is not linked to an employer');
      return result;
    }
    
    // Process each configured benefit field
    for (const config of benefitConfig) {
      const { fieldId, benefitId, benefitName } = config;
      const eligibilityValue = row[fieldId];
      
      // Check if this worker is eligible for the benefit
      if (this.isBenefitEligible(eligibilityValue)) {
        try {
          // Check if WMB already exists
          const exists = await storage.trust.wmb.workerBenefitExists(workerId, benefitId, targetMonth, targetYear);
          
          if (exists) {
            result.skipped++;
          } else {
            // Create WMB record via storage layer (includes logging and charge plugin execution)
            const wmb = await storage.trust.wmb.createWorkerBenefit({
              workerId,
              month: targetMonth,
              year: targetYear,
              employerId,
              benefitId
            });
            const run = runContextStorage.getStore();
            run?.createdWmbIds?.add(wmb.id);
            run?.grantedWorkerIds?.add(workerId);
            // Observe pricing of actual grants without changing grant behavior.
            if (run && run.unpriceableGrants !== null) {
              try {
                const [globals, overrides] = await Promise.all([
                  storage.pluginConfigs.search("charge", { pluginId: "gbhet-legal-benefit", enabled: true, scope: "global", employerId: null }),
                  storage.pluginConfigs.search("charge", { pluginId: "gbhet-legal-benefit", enabled: true, scope: "employer", employerId }),
                ]);
                const configs = mergeEnabledChargeConfigs(globals.map(toChargeConfig), overrides.map(toChargeConfig))
                  .filter(config => (config.settings as any)?.benefitId === benefitId);
                if (!configs.length || configs.some(config => !config.account || !legalBenefitPrice(config.settings, targetYear, targetMonth))) {
                  run.unpriceableGrants = (run.unpriceableGrants ?? 0) + 1;
                }
              } catch { run.unpriceableGrants = null; }
            }
            result.created++;
            result.createdBenefits.push({
              benefitId,
              benefitName: benefitName || benefitId,
              wmbId: wmb.id
            });
          }
        } catch (error) {
          runContextStorage.getStore()?.benefitFailures?.add(workerId);
          result.errors.push(`Failed to create WMB for benefit ${benefitId}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    
    return result;
  }

}
