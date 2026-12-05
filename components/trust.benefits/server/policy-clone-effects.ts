import { alterHooks } from "../../../shared/alter";
import { policyCloneEffectsHook } from "../../../server/storage/policy-clone-effects";
import type { PluginConfigBenefitEligibility } from "../shared/schema/trust/benefit-eligibility-schema";

export function registerPolicyCloneEffects(): void {
  alterHooks.register(policyCloneEffectsHook, {
    id: "trust.benefits.clone-policy-eligibility",
    component: "trust.benefits",
    priority: 0,
    description: "Copy benefit eligibility configurations with their policy",
    metadata: {},
    alter: async (value, { sourceId, targetId, pluginConfigs }) => {
      const sourceConfigs = await pluginConfigs.search("trust-eligibility", {
        policy: sourceId,
      });
      if (sourceConfigs.length > 0) {
        // Recreate base + subsidiary through the same storage boundary.
        // Unique Sirius IDs are intentionally not copied.
        await pluginConfigs.bulkCreateWithSubsidiary(
          "trust-eligibility",
          sourceConfigs.map(({ config, subsidiary }) => {
            const sub = subsidiary as PluginConfigBenefitEligibility | null;
            return {
              base: {
                pluginKind: config.pluginKind,
                pluginId: config.pluginId,
                enabled: config.enabled,
                name: config.name,
                ordering: config.ordering,
                data: config.data,
              },
              subsidiary: {
                policy: targetId,
                benefit: sub?.benefit ?? null,
                appliesTo: sub?.appliesTo ?? null,
              },
            };
          }),
        );
      }
      return value;
    },
  });
}
