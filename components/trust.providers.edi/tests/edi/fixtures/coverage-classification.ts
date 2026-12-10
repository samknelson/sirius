import { beforeAll } from "vitest";
import { alterHooks } from "@shared/alter";
import { coverageSourceClassificationHook } from "../../../../trust.benefits/shared/coverage-source-classification";

/** Independent criteria: no consumer component or production site IDs required. */
beforeAll(() => {
  alterHooks.registerSync(coverageSourceClassificationHook, {
    id: "test.edi.coverage-classification", component: "test.edi",
    priority: 0, metadata: {}, description: "Classify synthetic EDI coverage sources",
    alter: () => ({
      cobraEmployerSiriusIds: ["fixture-continuation", "fixture-secondary-continuation"],
    }),
  });
  alterHooks.close({
    isKnown: () => true,
    isEnabled: component => component === "test.edi",
    isEnabledSync: component => component === "test.edi",
  });
});
