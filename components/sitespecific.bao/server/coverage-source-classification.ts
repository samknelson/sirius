import { alterHooks } from "@shared/alter";
import { coverageSourceClassificationHook } from "../../trust.benefits/shared/coverage-source-classification";

export function registerCoverageSourceClassification(): void {
  alterHooks.registerSync(coverageSourceClassificationHook, {
    id: "sitespecific.bao.coverage-source-classification",
    component: "sitespecific.bao",
    priority: 10,
    metadata: {},
    description: "Identify BAO COBRA coverage by its two authoritative employer Sirius IDs",
    alter: criteria => ({
      ...criteria,
      cobraEmployerSiriusIds: [...criteria.cobraEmployerSiriusIds, "COBRA", "13226164"],
    }),
  });
}
