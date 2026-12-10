import { FeedWizard, FeedField, FeedConfig, FeedData, ValidationError, ProcessResults, ProcessError, RowResult } from '../feed.js';
import { WizardStatus, WizardStep, createStandardStatuses, LaunchArgument } from '../base.js';
import { storage } from '../../../../storage/index.js';
import { createBtuWorkerImportStorage } from '../../../../storage/sitespecific/btu/worker-import.js';
interface SignedCardcheckWithDetails {
  cardcheckId: string;
  workerId: string;
  workerSiriusId: string | null;
  workerName: string;
  bargainingUnitId: string | null;
  bargainingUnitName: string | null;
  employerNames: string[];
  rate: number | null;
  signedDate: Date | null;
}
import { createBargainingUnitStorage, type BargainingUnitData } from '../../../../storage/bargaining-units.js';
import { toChargeConfig } from '../../../../plugins/ledger/charge/charge-config-resolution.js';
import { executeChargePlugins, TriggerType, DuesImportSavedContext } from '../../../../plugins/ledger/charge/index.js';
import { scanWorkerMemberStatus } from '../../../../services/btu-member-status-scan.js';
import { readSpreadsheetRows } from "../../../../services/files/spreadsheet-reader";
import { downloadWizardAttachment } from '../../attachments.js';
import { logger } from '../../../../logger.js';
import { workerIds, workers, contacts, bargainingUnits, employers } from '@shared/schema';
import { optionalComponentStorage } from "../../../../services/component/optional-storage";

interface CardEvidence {
  getSignedCardchecks(): Promise<Array<{
    id: string; workerId: string; rate: number | null; signedDate: Date | null;
  }>>;
}
function cardEvidence() {
  return optionalComponentStorage<CardEvidence>(storage, "cardcheck", "cardchecks",
    (value): value is CardEvidence => value !== null && typeof value === "object"
      && typeof Reflect.get(value, "getSignedCardchecks") === "function");
}
import { eq, sql } from 'drizzle-orm';

export interface CardCheckComparisonEntry {
  workerId: string;
  workerSiriusId: string | null;
  workerName: string;
  bpsEmployeeId?: string | null;
  bargainingUnitName: string | null;
  employerNames: string[];
  allocatedAmount?: number;
  cardCheckRate?: number | null;
}

export interface AllocatedWorkerEntry {
  workerId: string;
  workerSiriusId: string | null;
  workerName: string;
  bpsEmployeeId: string;
  bargainingUnitId: string | null;
  bargainingUnitName: string | null;
  employerNames: string[];
  amount: number;
}

export interface WorkerNotFoundEntry {
  rowIndex: number;
  bpsEmployeeId: string;
  workerNameFromFile: string | null;
  amount: number;
  date: string;
  deductionCode: string | null;
}

export interface CardCheckComparisonReport {
  matchingRate: CardCheckComparisonEntry[];
  mismatchingRate: CardCheckComparisonEntry[];
  noCardCheck: CardCheckComparisonEntry[];
  cardCheckMissingRate: CardCheckComparisonEntry[];
  cardCheckNoAllocation: CardCheckComparisonEntry[];
  workerNotFound: WorkerNotFoundEntry[];
}

function filterEmptyColumns(rows: any[][]): any[][] {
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
  
  return rows.map(row => nonEmptyColIndices.map(colIdx => row[colIdx] ?? ''));
}

function parseDate(value: any): Date | null {
  if (!value) return null;
  
  // Handle Excel serial dates (number of days since 1900-01-01)
  // Excel serial dates are typically between 1 (1900-01-01) and ~60000 (2064)
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) {
    const serialNumber = typeof value === 'number' ? value : parseInt(value.trim(), 10);
    // Excel serial dates are reasonable between 1 and 100000 (covers 1900-2173)
    if (serialNumber > 0 && serialNumber < 100000) {
      // Excel epoch is January 1, 1900, but Excel has a bug treating 1900 as leap year
      // Days 1-59 are 1900-01-01 to 1900-02-28, day 60 is the fake Feb 29
      // Days 61+ need to subtract 1 to account for the fake leap day
      const excelEpoch = new Date(1899, 11, 30); // Dec 30, 1899 (accounts for Excel's 1-based and leap year bug)
      const date = new Date(excelEpoch.getTime() + serialNumber * 24 * 60 * 60 * 1000);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }
  
  let str = String(value).trim();

  const isoTimestamp = str.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/,
  );
  if (isoTimestamp) {
    const year = parseInt(isoTimestamp[1], 10);
    const month = parseInt(isoTimestamp[2], 10);
    const day = parseInt(isoTimestamp[3], 10);
    const hour = parseInt(isoTimestamp[4], 10);
    const minute = parseInt(isoTimestamp[5], 10);
    const second = isoTimestamp[6] ? parseInt(isoTimestamp[6], 10) : 0;
    const parsed = new Date(year, month - 1, day);
    return (
      parsed.getFullYear() === year &&
      parsed.getMonth() + 1 === month &&
      parsed.getDate() === day &&
      hour <= 23 &&
      minute <= 59 &&
      second <= 59 &&
      !isNaN(Date.parse(str))
    ) ? parsed : null;
  }

  // Preserve payroll exports that append a time while validating the
  // calendar portion independently instead of letting Date roll it over.
  const timeSuffix = str.match(
    /(?:\s*[-–]\s*|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i,
  );
  if (timeSuffix) {
    const hour = parseInt(timeSuffix[1], 10);
    const minute = parseInt(timeSuffix[2], 10);
    const second = timeSuffix[3] ? parseInt(timeSuffix[3], 10) : 0;
    const hasMeridiem = Boolean(timeSuffix[4]);
    if (
      minute > 59 ||
      second > 59 ||
      (hasMeridiem ? hour < 1 || hour > 12 : hour > 23)
    ) return null;
    str = str.slice(0, timeSuffix.index).trim();
  }
  
  const mdy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mdy) {
    const month = parseInt(mdy[1], 10);
    const day = parseInt(mdy[2], 10);
    let year = parseInt(mdy[3], 10);
    if (year < 100) {
      year += year < 50 ? 2000 : 1900;
    }
    const parsed = new Date(year, month - 1, day);
    return (
      parsed.getFullYear() === year &&
      parsed.getMonth() + 1 === month &&
      parsed.getDate() === day
    ) ? parsed : null;
  }

  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    const day = parseInt(ymd[3], 10);
    const parsed = new Date(year, month - 1, day);
    return (
      parsed.getFullYear() === year &&
      parsed.getMonth() + 1 === month &&
      parsed.getDate() === day
    ) ? parsed : null;
  }
  
  return null;
}

export class BtuDuesAllocationWizard extends FeedWizard {
  name = 'btu_dues_allocation';
  displayName = 'BTU Dues Allocation Import';
  description = 'Import dues allocations from payroll deduction files, creating payment records for workers';
  isFeed = true;
  entityType = undefined;
  requiredComponent = 'sitespecific.btu';

  protected parseDate(dateValue: unknown): string | null {
    if (dateValue === null || dateValue === undefined || String(dateValue).trim() === '') {
      return null;
    }
    const parsed = parseDate(dateValue);
    if (!parsed) {
      throw new Error(`Invalid calendar date or date format: ${dateValue}`);
    }
    return [
      parsed.getFullYear(),
      String(parsed.getMonth() + 1).padStart(2, '0'),
      String(parsed.getDate()).padStart(2, '0'),
    ].join('-');
  }

  getSteps(): WizardStep[] {
    return [
      { id: 'upload', name: 'Upload', description: 'Upload the dues allocation file' },
      { id: 'map', name: 'Map Columns', description: 'Map file columns to dues fields' },
      { id: 'validate', name: 'Validate', description: 'Validate data before processing' },
      { id: 'process', name: 'Process', description: 'Create payment and ledger records' },
      { id: 'results', name: 'Results', description: 'Review import results' },
    ];
  }

  getStatuses(): WizardStatus[] {
    return createStandardStatuses();
  }

  getLaunchArguments(): LaunchArgument[] {
    return [];
  }

  getFields(): FeedField[] {
    return [
      {
        id: 'bpsEmployeeId',
        name: 'Employee ID',
        type: 'string',
        required: true,
        description: 'BPS Employee ID to match with workers',
        displayOrder: 1
      },
      {
        id: 'amount',
        name: 'Amount Deducted',
        type: 'number',
        required: true,
        description: 'Dues amount deducted',
        displayOrder: 2
      },
      {
        id: 'date',
        name: 'Date',
        type: 'date',
        required: true,
        description: 'Date of the deduction',
        displayOrder: 3
      },
      {
        id: 'deductionCode',
        name: 'Deduction Code',
        type: 'string',
        required: false,
        description: 'Payroll deduction code (optional)',
        displayOrder: 4
      },
      {
        id: 'workerName',
        name: 'Worker Name',
        type: 'string',
        required: false,
        description: 'Worker name for reference (optional)',
        displayOrder: 5
      },
    ];
  }

  async validateRow(row: Record<string, any>, rowIndex: number, mode: 'create' | 'update'): Promise<ValidationError[]> {
    const errors = await super.validateRow(row, rowIndex, mode);
    const btuStorage = createBtuWorkerImportStorage();

    const bpsEmployeeId = row.bpsEmployeeId;
    if (!bpsEmployeeId || String(bpsEmployeeId).trim() === '') {
      errors.push({
        rowIndex,
        field: 'bpsEmployeeId',
        message: 'Employee ID is required',
        value: bpsEmployeeId
      });
    }
    // Note: Worker not found is no longer a validation error - these rows are tracked separately in results

    const amount = row.amount;
    if (amount === undefined || amount === null || amount === '') {
      errors.push({
        rowIndex,
        field: 'amount',
        message: 'Amount is required',
        value: amount
      });
    } else {
      const numAmount = parseFloat(String(amount).replace(/[,$]/g, ''));
      if (isNaN(numAmount) || numAmount <= 0) {
        errors.push({
          rowIndex,
          field: 'amount',
          message: 'Amount must be a positive number',
          value: amount
        });
      }
    }

    const date = row.date;
    if (!date) {
      errors.push({
        rowIndex,
        field: 'date',
        message: 'Date is required',
        value: date
      });
    } else {
      const parsedDate = parseDate(date);
      if (!parsedDate) {
        errors.push({
          rowIndex,
          field: 'date',
          message: 'Invalid date format',
          value: date
        });
      }
    }

    return errors;
  }

  async generateFeed(config: FeedConfig, data: any): Promise<FeedData> {
    return {
      recordCount: 0,
      generatedAt: new Date(),
    };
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
    }) => void
  ): Promise<ProcessResults> {
    const btuStorage = createBtuWorkerImportStorage();
    
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) {
      throw new Error('Wizard not found');
    }

    const wizardData = wizard.data as any;
    const fileId = wizardData?.uploadedFileId;
    const columnMapping: Record<string, string> = wizardData?.columnMapping || {};
    const hasHeaders = wizardData?.hasHeaders ?? true;

    if (!fileId) {
      throw new Error('No uploaded file found');
    }

    const pluginConfigs = (await storage.pluginConfigs.search("charge", {
      pluginId: 'btu-dues-allocation',
      enabled: true,
      scope: "global",
    })).map(toChargeConfig);
    if (pluginConfigs.length === 0) {
      throw new Error('BTU Dues Allocation plugin is not configured. Please configure it in Ledger > Charge Plugins.');
    }

    const settings = pluginConfigs[0].settings as { accountIds?: string[] } | null;
    const configuredAccountIds = settings?.accountIds || [];
    if (configuredAccountIds.length === 0) {
      throw new Error('No ledger accounts configured for BTU Dues Allocation plugin.');
    }

    const accountId = configuredAccountIds[0];

    const file = await storage.files.getById(fileId);
    if (!file) {
      throw new Error('File not found');
    }

    const buffer = await downloadWizardAttachment(file.id, wizardId);

    let rawRows = await readSpreadsheetRows(buffer, file.mimeType, { mapping: columnMapping });

    rawRows = filterEmptyColumns(rawRows);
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

    const totalRows = mappedRows.length;
    let createdCount = 0;
    let updatedCount = 0;
    let failureCount = 0;
    let skippedDuplicateCount = 0;
    let workerNotFoundCount = 0;
    const allErrors: ProcessError[] = [];
    const rowResults: RowResult[] = [];
    
    const allocatedWorkers: Map<string, AllocatedWorkerEntry> = new Map();
    
    const workersNotFound: WorkerNotFoundEntry[] = [];
    const transactionDateSet = new Set<string>();

    for (let i = 0; i < totalRows; i += batchSize) {
      const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
      
      for (let j = 0; j < batch.length; j++) {
        const rowIndex = i + j;
        const row = batch[j];
        
        try {
          const bpsEmployeeId = row.bpsEmployeeId?.toString().trim();
          if (!bpsEmployeeId) {
            throw new Error('Employee ID is missing');
          }

          const worker = await btuStorage.findWorkerByBpsEmployeeId(bpsEmployeeId);
          if (!worker) {
            // Track worker not found - don't treat as error, just track separately
            const amountStr = String(row.amount || '0').replace(/[,$]/g, '');
            const amount = parseFloat(amountStr);
            const transactionDate = parseDate(row.date);
            
            workersNotFound.push({
              rowIndex,
              bpsEmployeeId,
              workerNameFromFile: row.workerName?.toString().trim() || null,
              amount: isNaN(amount) ? 0 : amount,
              date: transactionDate ? transactionDate.toISOString().split('T')[0] : row.date?.toString() || '',
              deductionCode: row.deductionCode?.toString().trim() || null,
            });
            
            workerNotFoundCount++;
            // Use 'skipped' status to distinguish from actual errors
            rowResults.push({
              rowIndex,
              status: 'success',
              message: `Worker not found with Employee ID: ${bpsEmployeeId} - tracked for review`
            });
            
            logger.warn("Worker not found during dues allocation", {
              service: "btu-dues-allocation-wizard",
              wizardId,
              rowIndex,
              bpsEmployeeId,
            });
            
            continue; // Skip to next row
          }

          const contact = await storage.contacts.getContact(worker.contactId);
          let workerName = `Worker ${bpsEmployeeId}`;
          if (contact) {
            const nameParts = [contact.family, contact.given].filter(Boolean);
            workerName = nameParts.length > 0 ? nameParts.join(', ') : workerName;
          }

          const amountStr = String(row.amount).replace(/[,$]/g, '');
          const amount = parseFloat(amountStr);
          if (isNaN(amount) || amount <= 0) {
            throw new Error('Invalid amount');
          }

          const transactionDate = parseDate(row.date);
          if (!transactionDate) {
            throw new Error('Invalid date');
          }

          const deductionCode = row.deductionCode?.toString().trim() || null;

          const duesContext: DuesImportSavedContext = {
            trigger: TriggerType.DUES_IMPORT_SAVED,
            wizardId,
            rowIndex,
            workerId: worker.id,
            workerName,
            bpsEmployeeId,
            amount: amount.toFixed(2),
            transactionDate,
            accountId,
            deductionCode,
            memo: `Dues deduction ${deductionCode ? `(${deductionCode})` : ''} - ${bpsEmployeeId}`,
          };

          const result = await executeChargePlugins(duesContext);

          const skippedDuplicate = result.executed.find(e => e.success && e.skippedDuplicate);

          if (result.totalTransactions.length > 0) {
            createdCount++;
            transactionDateSet.add(transactionDate.toISOString().split('T')[0]);
            rowResults.push({
              rowIndex,
              status: 'success',
              message: `Created dues entry for ${workerName}: $${amount.toFixed(2)}`
            });
            
            if (!allocatedWorkers.has(worker.id)) {
              let bargainingUnitName: string | null = null;
              if (worker.bargainingUnitId) {
                const bu = await storage.bargainingUnits.getBargainingUnitById(worker.bargainingUnitId);
                bargainingUnitName = bu?.name || null;
              }
              
              const employerNames: string[] = [];
              if (worker.denormEmployerIds && worker.denormEmployerIds.length > 0) {
                for (const empId of worker.denormEmployerIds) {
                  const emp = await storage.employers.getEmployer(empId);
                  if (emp) employerNames.push(emp.name);
                }
              }
              
              allocatedWorkers.set(worker.id, {
                workerId: worker.id,
                workerSiriusId: worker.siriusId,
                workerName,
                bpsEmployeeId,
                bargainingUnitId: worker.bargainingUnitId,
                bargainingUnitName,
                employerNames,
                amount,
              });
            } else {
              const existing = allocatedWorkers.get(worker.id)!;
              existing.amount += amount;
            }
          } else if (skippedDuplicate) {
            skippedDuplicateCount++;
            rowResults.push({
              rowIndex,
              status: 'success',
              message: skippedDuplicate.message || `Skipped: duplicate entry for ${workerName} on this date`
            });
          } else {
            const pluginError = result.executed.find(e => !e.success)?.error;
            if (pluginError) {
              throw new Error(pluginError);
            }
            failureCount++;
            rowResults.push({
              rowIndex,
              status: 'error',
              message: 'No ledger entries created - check plugin configuration'
            });
            allErrors.push({
              rowIndex,
              message: 'No ledger entries created',
              data: row
            });
          }
        } catch (err) {
          failureCount++;
          const errorMessage = err instanceof Error ? err.message : 'Unknown error';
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
          
          logger.error("Dues allocation processing error", {
            service: "btu-dues-allocation-wizard",
            wizardId,
            rowIndex,
            error: errorMessage,
          });
        }
      }

      if (onProgress) {
        onProgress({
          processed: Math.min(i + batchSize, totalRows),
          total: totalRows,
          createdCount,
          updatedCount,
          successCount: createdCount + updatedCount,
          failureCount,
        });
      }
    }

    const allocatedWorkersList = Array.from(allocatedWorkers.values());
    const comparisonReport = cardEvidence() ? await BtuDuesAllocationWizard.generateComparisonReport(
      allocatedWorkersList,
      workersNotFound,
      accountId,
      wizardId,
    ) : null;

    const results: ProcessResults = {
      totalRows,
      createdCount,
      updatedCount,
      successCount: createdCount,
      failureCount,
      errors: allErrors,
      rowResults,
      completedAt: new Date(),
    };

    await storage.wizards.update(wizardId, {
      data: {
        ...wizardData,
        processResults: results,
        skippedDuplicateCount,
        cardCheckComparisonReport: comparisonReport,
        cardCheckComparisonUnavailable: comparisonReport === null,
        allocatedWorkers: allocatedWorkersList,
        transactionDates: Array.from(transactionDateSet).sort(),
        accountId,
      },
      status: failureCount === 0 ? 'completed' : 'completed_with_errors'
    });

    const uniqueWorkerIds = new Set(allocatedWorkersList.map(w => w.workerId));
    let msUpdated = 0;
    for (const wId of cardEvidence() ? uniqueWorkerIds : []) {
      try {
        const scanResult = await scanWorkerMemberStatus(wId);
        if (scanResult.changed) msUpdated++;
      } catch (err) {
        logger.error("Failed to rescan member status after dues import", {
          service: "btu-dues-allocation",
          workerId: wId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (msUpdated > 0) {
      logger.info(`Updated member status for ${msUpdated} workers after dues import`, {
        service: "btu-dues-allocation",
        wizardId,
        totalWorkers: uniqueWorkerIds.size,
        statusUpdated: msUpdated,
      });
    }

    return results;
  }

  static async generateComparisonReport(
    allocatedWorkersList: AllocatedWorkerEntry[],
    workersNotFound: WorkerNotFoundEntry[],
    accountId: string,
    wizardId: string,
  ): Promise<CardCheckComparisonReport> {
    const evidence = cardEvidence();
    if (!evidence) throw new Error("Card Check is unavailable for this comparison");
    const signedCardchecks = await storage.readOnly.query(async (db) => {
      const signedCards = await evidence.getSignedCardchecks();

      if (signedCards.length === 0) return [] as SignedCardcheckWithDetails[];

      const workersData = await db
        .select({
          id: workers.id,
          siriusId: workers.siriusId,
          contactId: workers.contactId,
          bargainingUnitId: workers.bargainingUnitId,
          denormEmployerIds: sql<string[] | null>`(SELECT array_agg(wed.employer_id) FROM worker_employment_denorm wed WHERE wed.worker_id = ${workers.id})`,
        })
        .from(workers);
      const workerMap = new Map(workersData.map((w) => [w.id, w]));

      const contactsData = await db
        .select({
          id: contacts.id,
          given: contacts.given,
          family: contacts.family,
          displayName: contacts.displayName,
        })
        .from(contacts);
      const contactMap = new Map(contactsData.map((c) => [c.id, c]));

      const buData = await db
        .select({ id: bargainingUnits.id, name: bargainingUnits.name })
        .from(bargainingUnits);
      const buMap = new Map(buData.map((b) => [b.id, b.name]));

      const employerData = await db
        .select({ id: employers.id, name: employers.name })
        .from(employers);
      const employerMap = new Map(employerData.map((e) => [e.id, e.name]));

      const rows: SignedCardcheckWithDetails[] = [];
      for (const card of signedCards) {
        const worker = workerMap.get(card.workerId);
        if (!worker) continue;

        const contact = contactMap.get(worker.contactId);
        const workerName = contact
          ? `${contact.family || ''}, ${contact.given || ''}`.trim().replace(/^,\s*|,\s*$/g, '') || contact.displayName || "Unnamed worker"
          : "Unnamed worker";

        const employerNames: string[] = [];
        if (worker.denormEmployerIds) {
          for (const empId of worker.denormEmployerIds) {
            const name = employerMap.get(empId);
            if (name) employerNames.push(name);
          }
        }

        rows.push({
          cardcheckId: card.id,
          workerId: card.workerId,
          workerSiriusId: worker.siriusId,
          workerName,
          bargainingUnitId: worker.bargainingUnitId,
          bargainingUnitName: worker.bargainingUnitId ? buMap.get(worker.bargainingUnitId) || null : null,
          employerNames,
          rate: card.rate,
          signedDate: card.signedDate,
        });
      }
      return rows;
    });

    const cardCheckByWorkerId = new Map<string, SignedCardcheckWithDetails>();
    for (const cc of signedCardchecks) {
      cardCheckByWorkerId.set(cc.workerId, cc);
    }

    const bargainingUnitStorage = createBargainingUnitStorage();
    const allBargainingUnits = await bargainingUnitStorage.getAllBargainingUnits();
    const buRateMap = new Map<string, number[]>();
    for (const bu of allBargainingUnits) {
      const data = bu.data as BargainingUnitData | null;
      const rawRates = data?.accountRates?.[accountId];
      if (rawRates !== undefined) {
        if (typeof rawRates === 'number') {
          buRateMap.set(bu.id, [rawRates]);
        } else if (Array.isArray(rawRates)) {
          const rates = (rawRates as Array<{ name: string; rate: number }>).map(r => r.rate);
          if (rates.length > 0) {
            buRateMap.set(bu.id, rates);
          }
        }
      }
    }

    const btuStorage = createBtuWorkerImportStorage();
    const bpsIdType = await btuStorage.ensureBpsEmployeeIdType();

    const workerIdRows = await storage.readOnly.query(async (db) =>
      db
        .select({ workerId: workerIds.workerId, value: workerIds.value })
        .from(workerIds)
        .where(eq(workerIds.typeId, bpsIdType.id)),
    );
    const bpsIdByWorkerId = new Map<string, string>();
    for (const row of workerIdRows) {
      bpsIdByWorkerId.set(row.workerId, row.value);
    }

    const allocatedWorkerIds = new Set<string>();
    const comparisonReport: CardCheckComparisonReport = {
      matchingRate: [],
      mismatchingRate: [],
      noCardCheck: [],
      cardCheckMissingRate: [],
      cardCheckNoAllocation: [],
      workerNotFound: workersNotFound,
    };

    for (const allocated of allocatedWorkersList) {
      allocatedWorkerIds.add(allocated.workerId);
      const cardCheck = cardCheckByWorkerId.get(allocated.workerId);

      let effectiveRates: number[] | null = null;
      if (cardCheck) {
        if (cardCheck.rate !== null) {
          effectiveRates = [cardCheck.rate];
        } else if (cardCheck.bargainingUnitId) {
          effectiveRates = buRateMap.get(cardCheck.bargainingUnitId) ?? null;
        }
      }

      const displayRate = effectiveRates && effectiveRates.length > 0 ? effectiveRates[0] : null;
      const entry: CardCheckComparisonEntry = {
        workerId: allocated.workerId,
        workerSiriusId: allocated.workerSiriusId,
        workerName: allocated.workerName,
        bpsEmployeeId: allocated.bpsEmployeeId || bpsIdByWorkerId.get(allocated.workerId) || null,
        bargainingUnitName: allocated.bargainingUnitName,
        employerNames: allocated.employerNames,
        allocatedAmount: allocated.amount,
        cardCheckRate: displayRate,
      };

      if (!cardCheck) {
        comparisonReport.noCardCheck.push(entry);
      } else if (!effectiveRates || effectiveRates.length === 0) {
        comparisonReport.cardCheckMissingRate.push(entry);
      } else if (effectiveRates.some(r => Math.abs(r - allocated.amount) < 0.01)) {
        comparisonReport.matchingRate.push(entry);
      } else {
        comparisonReport.mismatchingRate.push(entry);
      }
    }

    const employedWorkerIds = await storage.readOnly.query(async (db) => {
      const result = await db.execute(sql`
        SELECT latest.worker_id
        FROM (
          SELECT DISTINCT ON (wh.worker_id) wh.worker_id, wh.employment_status_id
          FROM worker_hours wh
          ORDER BY wh.worker_id, wh.year DESC, wh.month DESC, wh.day DESC
        ) latest
        JOIN options_employment_status es ON es.id = latest.employment_status_id
        WHERE es.employed = true
      `);
      return new Set(
        (result.rows as Array<{ worker_id: string }>).map((r) => r.worker_id),
      );
    });

    for (const cardCheck of signedCardchecks) {
      if (!allocatedWorkerIds.has(cardCheck.workerId) && employedWorkerIds.has(cardCheck.workerId)) {
        let effectiveCardRate: number | null = cardCheck.rate;
        if (effectiveCardRate === null && cardCheck.bargainingUnitId) {
          const buRates = buRateMap.get(cardCheck.bargainingUnitId);
          effectiveCardRate = buRates && buRates.length > 0 ? buRates[0] : null;
        }
        comparisonReport.cardCheckNoAllocation.push({
          workerId: cardCheck.workerId,
          workerSiriusId: cardCheck.workerSiriusId,
          workerName: cardCheck.workerName,
          bpsEmployeeId: bpsIdByWorkerId.get(cardCheck.workerId) || null,
          bargainingUnitName: cardCheck.bargainingUnitName,
          employerNames: cardCheck.employerNames,
          cardCheckRate: effectiveCardRate,
        });
      }
    }

    logger.info("Card check comparison report generated", {
      service: "btu-dues-allocation-wizard",
      wizardId,
      matchingRate: comparisonReport.matchingRate.length,
      mismatchingRate: comparisonReport.mismatchingRate.length,
      noCardCheck: comparisonReport.noCardCheck.length,
      cardCheckMissingRate: comparisonReport.cardCheckMissingRate.length,
      cardCheckNoAllocation: comparisonReport.cardCheckNoAllocation.length,
      workerNotFound: comparisonReport.workerNotFound.length,
    });

    return comparisonReport;
  }

  async rescanComparison(wizardId: string): Promise<CardCheckComparisonReport> {
    const wizard = await storage.wizards.getById(wizardId);
    if (!wizard) throw new Error('Wizard not found');

    const wizardData = wizard.data as any;
    const allocatedWorkersList: AllocatedWorkerEntry[] = wizardData?.allocatedWorkers;
    if (!allocatedWorkersList || allocatedWorkersList.length === 0) {
      throw new Error('No allocated worker data available for rescan. This wizard may have been processed before this feature was available.');
    }

    let accountId = wizardData?.accountId;
    if (!accountId) {
      const pluginConfigs = (await storage.pluginConfigs.search("charge", {
        pluginId: 'btu-dues-allocation',
        enabled: true,
        scope: "global",
      })).map(toChargeConfig);
      const settings = pluginConfigs[0]?.settings as { accountIds?: string[] } | null;
      accountId = settings?.accountIds?.[0];
      if (!accountId) throw new Error('No account ID found in wizard data or plugin configuration');
    }

    const workersNotFound: WorkerNotFoundEntry[] = wizardData?.cardCheckComparisonReport?.workerNotFound || [];

    const comparisonReport = await BtuDuesAllocationWizard.generateComparisonReport(
      allocatedWorkersList,
      workersNotFound,
      accountId,
      wizardId,
    );

    await storage.wizards.update(wizardId, {
      data: {
        ...wizardData,
        cardCheckComparisonReport: comparisonReport,
        lastRescanAt: new Date().toISOString(),
      },
    });

    return comparisonReport;
  }
}

export const btuDuesAllocation = new BtuDuesAllocationWizard();
