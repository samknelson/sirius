import { alterHooks } from "@shared/alter";

/** Optional attribute editors contribute only their own wizard-data patch. */
export const employerOnboardingExtensionsHook = alterHooks.declareSync<
  { data: Record<string, unknown>; valid: boolean },
  { stage: "attributes" | "process"; input: Readonly<Record<string, unknown>> },
  Record<string, never>
>({
  id: "wizard.employer-onboarding.extensions",
  description: "Validate and collect optional employer-onboarding attributes",
  semantics: "Omitted attributes remain untouched. Validate only owned fields; core fields stay authoritative. No writes.",
});
export function employerOnboardingExtensions(stage: "attributes" | "process", input: Readonly<Record<string, unknown>>) {
  return alterHooks.runSync(employerOnboardingExtensionsHook, { data: {}, valid: true }, { stage, input });
}
