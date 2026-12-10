import type { PgTable, TableConfig } from "drizzle-orm/pg-core";
import * as schema from "../shared/schema/sitespecific/bao/schema";

const context = (table: PgTable<TableConfig>, label: string) => ({
  table, label, hrefTemplate: null, component: "sitespecific.bao",
});
export const metadataContexts = {
  sitespecific_bao_employer_immediate_eligibility: context(schema.sitespecificBaoEmployerImmediateEligibility, "BAO Immediate Eligibility"),
  sitespecific_bao_cobra_cases: context(schema.sitespecificBaoCobraCases, "BAO COBRA Cases"),
  sitespecific_bao_cobra_rates: context(schema.sitespecificBaoCobraRates, "BAO COBRA Rates"),
  sitespecific_bao_distance_cache: context(schema.sitespecificBaoDistanceCache, "BAO Distance Cache"),
  sitespecific_bao_dp_rates: context(schema.sitespecificBaoDpRates, "BAO Domestic Partner Rates"),
  sitespecific_bao_ee_contribution_rates: context(schema.sitespecificBaoEeContributionRates, "BAO EE Contribution Rates"),
  sitespecific_bao_employer_rates: context(schema.sitespecificBaoEmployerRates, "BAO Employer Rates"),
  sitespecific_bao_notes_tags: context(schema.sitespecificBaoNotesTags, "BAO Note Tags"),
  sitespecific_bao_premium_files: context(schema.sitespecificBaoPremiumFiles, "BAO Premium Files"),
  sitespecific_bao_premium_rates: context(schema.sitespecificBaoPremiumRates, "BAO Premium Rates"),
  sitespecific_bao_rate_sources: context(schema.sitespecificBaoRateSources, "BAO Rate Sources"),
  sitespecific_bao_withholding_allocations: context(schema.sitespecificBaoWithholdingAllocations, "BAO Withholding Allocations"),
};
