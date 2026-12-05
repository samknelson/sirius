import { sql } from "drizzle-orm";
import { alterHooks } from "../../../../../shared/alter";
import { workerCommsOptionsHook, workerCommsPopulationHook } from "../../../../services/worker-comms-extensions";
import { getClient } from "../../../transaction-context";

/** Registration is unconditional; the hook framework gates each invocation. */
export function registerBtuPoliticalCommsCompliance() {
  alterHooks.registerSync(workerCommsPopulationHook, {
    id: "sitespecific.btu.political.comms.population",
    component: "sitespecific.btu.political",
    priority: 0, metadata: {},
    description: "Apply the saved representative restriction to communication-report populations",
    alter: value => ({
      ...value,
      filterExtensions: { ...value.filterExtensions, representativeId: value.population.representativeId },
    }),
  });
  alterHooks.register(workerCommsOptionsHook, {
    id: "sitespecific.btu.political.comms.options",
    component: "sitespecific.btu.political",
    priority: 0, metadata: {},
    description: "Offer political representatives to communication-report editors",
    alter: async value => ({
      ...value,
      politicalEnabled: true,
      representatives: (await getClient().execute(
        sql`SELECT id,name FROM sitespecific_btu_political_officials ORDER BY name,id`,
      )).rows as { id: string; name: string }[],
    }),
  });
}
