import { sql } from "drizzle-orm";
import { alterHooks } from "../../../../shared/alter";
import { getClient } from "../../../../server/storage/transaction-context";
import { workerCommsOptionsHook, workerCommsPopulationHook } from "../../../../server/services/worker-comms-extensions";
import { benefitCompliancePopulationSchema, resolveBenefitPeriod } from "../../shared/comms-compliance";

export function registerBenefitCommsCompliance() {
  alterHooks.registerSync(workerCommsPopulationHook, {
    id: "trust.benefits.comms.population",
    component: "trust.benefits",
    priority: 0, metadata: {},
    description: "Maintain benefit restrictions and period evidence in communication reports",
    alter: (value, context) => {
      const result = benefitCompliancePopulationSchema.safeParse(value.population);
      if (!result.success) {
        return { ...value, error: result.error.issues.map(issue => `population.${issue.path.join(".")}: ${issue.message}`).join("; ") };
      }
      const population = result.data;
      const period = resolveBenefitPeriod(population, context.referenceMonth);
      return {
        ...value, population,
        filterExtensions: { ...value.filterExtensions, benefitIds: population.benefitIds },
        window: period,
        reportExtensions: { ...value.reportExtensions, benefitPeriod: period },
        references: context.options ? [...value.references, {
          label: "benefit", selected: population.benefitIds, available: context.options.benefits ?? [],
        }] : value.references,
      };
    },
  });
  alterHooks.register(workerCommsOptionsHook, {
    id: "trust.benefits.comms.options",
    component: "trust.benefits",
    priority: 0, metadata: {},
    description: "Offer the existing benefit choices to communication-report editors",
    alter: async value => ({
      ...value,
      benefitsEnabled: true,
      benefits: (await getClient().execute(sql`SELECT id,name FROM trust_benefits ORDER BY name,id`)).rows as { id: string; name: string }[],
    }),
  });
}
