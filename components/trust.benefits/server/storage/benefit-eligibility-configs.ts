import { eq, isNull, sql, type SQL } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import type { SubsidiaryStorage } from "../../../../server/storage/system/plugin-configs-subsidiary";
import {
  pluginConfigsBenefitEligibility,
  type PluginConfigBenefitEligibility,
  type InsertPluginConfigBenefitEligibility,
} from "../../shared/schema/trust/benefit-eligibility-schema";

declare module "../../../../server/storage/system/plugin-configs-subsidiary" {
  interface ComponentPluginConfigSubsidiaryRows {
    benefitEligibility: PluginConfigBenefitEligibility;
  }
  interface ComponentSubsidiarySearchParams {
    policy?: string | null;
    benefit?: string | null;
    appliesTo?: string | null;
  }
}

export function createBenefitEligibilitySubsidiaryStorage(): SubsidiaryStorage<
  PluginConfigBenefitEligibility, InsertPluginConfigBenefitEligibility
> {
  return {
    table: pluginConfigsBenefitEligibility,
    async get(id) {
      const [row] = await getClient().select().from(pluginConfigsBenefitEligibility)
        .where(eq(pluginConfigsBenefitEligibility.id, id));
      return row || undefined;
    },
    async upsert(row) {
      const [result] = await getClient().insert(pluginConfigsBenefitEligibility).values(row)
        .onConflictDoUpdate({
          target: pluginConfigsBenefitEligibility.id,
          set: {
            policy: row.policy ?? null,
            benefit: row.benefit ?? null,
            appliesTo: row.appliesTo ?? null,
          },
        }).returning();
      return result;
    },
    buildConditions(params) {
      const out: SQL[] = [];
      if (params.policy !== undefined) out.push(params.policy === null
        ? isNull(pluginConfigsBenefitEligibility.policy)
        : eq(pluginConfigsBenefitEligibility.policy, params.policy));
      if (params.benefit !== undefined) out.push(params.benefit === null
        ? isNull(pluginConfigsBenefitEligibility.benefit)
        : eq(pluginConfigsBenefitEligibility.benefit, params.benefit));
      if (params.appliesTo !== undefined) out.push(params.appliesTo === null
        ? isNull(pluginConfigsBenefitEligibility.appliesTo)
        : sql`',' || ${pluginConfigsBenefitEligibility.appliesTo} || ',' LIKE ${`%,${params.appliesTo},%`}`);
      return out;
    },
  };
}
