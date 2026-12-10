import type { ComponentDefinition } from "../../../shared/components";
export const component: ComponentDefinition = {
    id: "sitespecific.gbhet.pension",
    name: "GBHET VDB Pension",
    description: "Variable Defined Benefit pension module for GBHET (plan years, accrual tiers, AI/payout/early retirement factors, share values, employer plans, interest rates)",
    enabledByDefault: false,
    dependsOnComponents: ["sitespecific.gbhet","ledger"],
    category: "sitespecific.gbhet",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./components/sitespecific.gbhet.pension/shared/schema/sitespecific/gbhet-pension/schema.ts",
      tables: [
        "gbhet_pension_benefit_schedules",
        "gbhet_pension_accrual_tiers",
        "gbhet_pension_annual_summary",
        "gbhet_pension_share_values",
        "gbhet_pension_plan_years",
        "gbhet_pension_employer_plans",
        "gbhet_pension_ai_factors",
        "gbhet_pension_payout_factors",
        "gbhet_pension_early_retirement_factors",
        "gbhet_pension_interest_rates"
      ]
    }
  };
