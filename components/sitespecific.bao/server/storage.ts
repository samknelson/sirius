import { storage } from "../../../server/storage";
import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { createBaoImmediateEligibilityStorage, baoImmediateEligibilityLoggingConfig } from "./storage/sitespecific/bao/immediate-eligibility";
import { createBaoEmployerRatesStorage, baoEmployerRatesLoggingConfig } from "./storage/sitespecific/bao/employer-rates";
import { createBaoRateSourcesStorage, baoRateSourcesLoggingConfig } from "./storage/sitespecific/bao/rate-sources";
import { createBaoDistanceCacheStorage, baoDistanceCacheLoggingConfig } from "./storage/sitespecific/bao/distance-cache";
import { createBaoBeneficiariesStorage, baoBeneficiariesLoggingConfig } from "./storage/sitespecific/bao/beneficiaries";
import { createBaoCobraRatesStorage, baoCobraRatesLoggingConfig } from "./storage/sitespecific/bao/cobra-rates";
import { createBaoCobraCasesStorage, baoCobraCasesLoggingConfig } from "./storage/sitespecific/bao/cobra-cases";
import {
  createBaoDisabilityCreditStorage,
  baoDisabilityCreditReadCacheConfig,
} from "./storage/sitespecific/bao/disability-credit";
import { createBaoNoteTagsStorageImpl, baoNoteTagsLoggingConfig } from "./storage/sitespecific/bao/note-tags";
import { createBaoCasesStorage } from "./storage/sitespecific/bao/cases";
import { createBaoDpRatesStorage, baoDpRatesLoggingConfig } from "./storage/sitespecific/bao/dp-rates";
import { createBaoEeContributionRatesStorage, baoEeContributionRatesLoggingConfig } from "./storage/sitespecific/bao/ee-contribution-rates";
import { createBaoPremiumRatesStorage, baoPremiumRatesLoggingConfig } from "./storage/sitespecific/bao/premium-rates";
import { createBaoPremiumFilesStorage, baoPremiumFilesLoggingConfig } from "./storage/sitespecific/bao/premium-files";
import { createBaoWithholdingAllocationsStorage, baoWithholdingAllocationsLoggingConfig } from "./storage/sitespecific/bao/withholding-allocations";
import { createOpenEnrollmentWindowsStorage } from "./storage/trust/open-enrollment-windows";
import { createBaoLedgerStorage } from "./storage/ledger-evidence";

export interface BaoStorage {
  baoLedger: ReturnType<typeof createBaoLedgerStorage>;
  baoImmediateEligibility: ReturnType<typeof createBaoImmediateEligibilityStorage>;
  baoEmployerRates: ReturnType<typeof createBaoEmployerRatesStorage>;
  baoRateSources: ReturnType<typeof createBaoRateSourcesStorage>;
  baoDistanceCache: ReturnType<typeof createBaoDistanceCacheStorage>;
  baoBeneficiaries: ReturnType<typeof createBaoBeneficiariesStorage>;
  baoCobraRates: ReturnType<typeof createBaoCobraRatesStorage>;
  baoCobraCases: ReturnType<typeof createBaoCobraCasesStorage>;
  baoNoteTags: ReturnType<typeof createBaoNoteTagsStorageImpl>;
  baoCases: ReturnType<typeof createBaoCasesStorage>;
  baoDisabilityCredit: ReturnType<typeof createBaoDisabilityCreditStorage>;
  baoDpRates: ReturnType<typeof createBaoDpRatesStorage>;
  baoEeContributionRates: ReturnType<typeof createBaoEeContributionRatesStorage>;
  baoPremiumRates: ReturnType<typeof createBaoPremiumRatesStorage>;
  baoPremiumFiles: ReturnType<typeof createBaoPremiumFilesStorage>;
  baoWithholdingAllocations: ReturnType<typeof createBaoWithholdingAllocationsStorage>;
  openEnrollmentWindows: ReturnType<typeof createOpenEnrollmentWindowsStorage>;
}

export function createStorage(): BaoStorage {
  return {
    baoLedger: createBaoLedgerStorage((entityType, entityId, accountIds) =>
      storage.ledger.entries.hasNonzeroBalanceHistory(entityType, entityId, accountIds)),
    baoImmediateEligibility: withStorageLogging(createBaoImmediateEligibilityStorage(), baoImmediateEligibilityLoggingConfig),
    baoEmployerRates: withStorageLogging(createBaoEmployerRatesStorage(), baoEmployerRatesLoggingConfig),
    baoRateSources: withStorageLogging(createBaoRateSourcesStorage(), baoRateSourcesLoggingConfig),
    baoDistanceCache: withStorageLogging(createBaoDistanceCacheStorage(), baoDistanceCacheLoggingConfig),
    // Component factories run before host storage construction finishes.
    // Resolve host workers only when an operation is actually invoked.
    baoBeneficiaries: withStorageLogging(createBaoBeneficiariesStorage({
      getData: workerId => storage.workers.getData(workerId),
      setData: (workerId, data) => storage.workers.setData(workerId, data),
    }), baoBeneficiariesLoggingConfig),
    baoCobraRates: withStorageLogging(createBaoCobraRatesStorage(), baoCobraRatesLoggingConfig),
    baoCobraCases: withStorageLogging(createBaoCobraCasesStorage(), baoCobraCasesLoggingConfig),
    baoNoteTags: withStorageLogging(createBaoNoteTagsStorageImpl(), baoNoteTagsLoggingConfig),
    baoCases: createBaoCasesStorage(),
    baoDisabilityCredit: withStorageReadCache(
      createBaoDisabilityCreditStorage(),
      baoDisabilityCreditReadCacheConfig,
    ),
    baoDpRates: withStorageLogging(createBaoDpRatesStorage(), baoDpRatesLoggingConfig),
    baoEeContributionRates: withStorageLogging(createBaoEeContributionRatesStorage(), baoEeContributionRatesLoggingConfig),
    baoPremiumRates: withStorageLogging(createBaoPremiumRatesStorage(), baoPremiumRatesLoggingConfig),
    baoPremiumFiles: withStorageLogging(createBaoPremiumFilesStorage(), baoPremiumFilesLoggingConfig),
    baoWithholdingAllocations: withStorageLogging(createBaoWithholdingAllocationsStorage(), baoWithholdingAllocationsLoggingConfig),
    openEnrollmentWindows: createOpenEnrollmentWindowsStorage(),
  };
}
