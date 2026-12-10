import { alterHooks } from "@shared/alter";

/** The eligibility host asks for waivers without knowing their optional owner. */
export const exemptedPluginsHook = alterHooks.declare<
  Map<string, string | null>,
  { workerId: string; benefitId: string; asOfYmd: string; enabledComponents: readonly string[] }
>({
  id: "trust-eligibility.exempted-plugins",
  description: "Resolve dated, benefit-scoped eligibility waivers",
  semantics: "Preserve existing reasons and add only checks waived for this subscriber, benefit, and date. No configured benefit means no waivers.",
});
