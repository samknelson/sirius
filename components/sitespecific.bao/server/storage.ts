import { getStorage } from "../../../server/storage/registry";
import { baoImmediateEligibilityStorage, type createBaoImmediateEligibilityStorage } from "./storage/sitespecific/bao/immediate-eligibility";
import { baoEmployerRatesStorage, type createBaoEmployerRatesStorage } from "./storage/sitespecific/bao/employer-rates";
import { baoRateSourcesStorage, type createBaoRateSourcesStorage } from "./storage/sitespecific/bao/rate-sources";
import { baoDistanceCacheStorage, type createBaoDistanceCacheStorage } from "./storage/sitespecific/bao/distance-cache";
import { baoBeneficiariesStorage, type createBaoBeneficiariesStorage } from "./storage/sitespecific/bao/beneficiaries";
import { baoCobraRatesStorage, type createBaoCobraRatesStorage } from "./storage/sitespecific/bao/cobra-rates";
import { baoCobraCasesStorage, type createBaoCobraCasesStorage } from "./storage/sitespecific/bao/cobra-cases";
import { baoDisabilityCreditStorage, type createBaoDisabilityCreditStorage } from "./storage/sitespecific/bao/disability-credit";
import { baoNoteTagsStorage, type createBaoNoteTagsStorageImpl } from "./storage/sitespecific/bao/note-tags";
import { baoCasesStorage, type createBaoCasesStorage } from "./storage/sitespecific/bao/cases";
import { baoDpRatesStorage, type createBaoDpRatesStorage } from "./storage/sitespecific/bao/dp-rates";
import { baoEeContributionRatesStorage, type createBaoEeContributionRatesStorage } from "./storage/sitespecific/bao/ee-contribution-rates";
import { baoPremiumRatesStorage, type createBaoPremiumRatesStorage } from "./storage/sitespecific/bao/premium-rates";
import { baoPremiumFilesStorage, type createBaoPremiumFilesStorage } from "./storage/sitespecific/bao/premium-files";
import { baoWithholdingAllocationsStorage, type createBaoWithholdingAllocationsStorage } from "./storage/sitespecific/bao/withholding-allocations";
import { openEnrollmentWindowsStorage, type createOpenEnrollmentWindowsStorage } from "./storage/trust/open-enrollment-windows";
import { baoLedgerStorage, type createBaoLedgerStorage } from "./storage/ledger-evidence";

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
    get baoLedger() { return getStorage(baoLedgerStorage); },
    get baoImmediateEligibility() { return getStorage(baoImmediateEligibilityStorage); },
    get baoEmployerRates() { return getStorage(baoEmployerRatesStorage); },
    get baoRateSources() { return getStorage(baoRateSourcesStorage); },
    get baoDistanceCache() { return getStorage(baoDistanceCacheStorage); },
    get baoBeneficiaries() { return getStorage(baoBeneficiariesStorage); },
    get baoCobraRates() { return getStorage(baoCobraRatesStorage); },
    get baoCobraCases() { return getStorage(baoCobraCasesStorage); },
    get baoNoteTags() { return getStorage(baoNoteTagsStorage); },
    get baoCases() { return getStorage(baoCasesStorage); },
    get baoDisabilityCredit() { return getStorage(baoDisabilityCreditStorage); },
    get baoDpRates() { return getStorage(baoDpRatesStorage); },
    get baoEeContributionRates() { return getStorage(baoEeContributionRatesStorage); },
    get baoPremiumRates() { return getStorage(baoPremiumRatesStorage); },
    get baoPremiumFiles() { return getStorage(baoPremiumFilesStorage); },
    get baoWithholdingAllocations() { return getStorage(baoWithholdingAllocationsStorage); },
    get openEnrollmentWindows() { return getStorage(openEnrollmentWindowsStorage); },
  };
}
