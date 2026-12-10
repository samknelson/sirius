import { and, sql, type SQL } from "drizzle-orm";
import { wizards, type Wizard, type InsertWizard } from "@shared/schema";
import type { Request } from "express";

export type WizardMutationContext =
  | { operation: "update"; updates: Partial<Omit<InsertWizard, "id">> }
  | { operation: "merge"; patch: Record<string, unknown>; activeStep?: string; runId?: string }
  | {
      operation: "progress"; step: string; patch: Record<string, unknown>; start: boolean;
      startPolicy: "initial" | "safe-retry" | "validation-lease" | "process-once";
    }
  | { operation: "delete" };

export type WizardMutationAction =
  | "dispatch" | "record-access" | "manifest" | "attachment-write" | "attachment-processing" | "delete" | "report-write";

export interface WizardMutationPolicy {
  /** Policy-owner availability, independently of the wizard's additional feature gates. */
  component?: string;
  /** Extra AND predicate evaluated against the stored row by the mutating statement. */
  predicate?: (context: WizardMutationContext) => SQL | undefined;
  /** A refusal only: it never grants access or overrides a core refusal. */
  refusal?: (context: {
    wizard: Wizard;
    action: WizardMutationAction;
    request?: Pick<Request, "method" | "path">;
  }) => string | null;
  /** Protect plugin-owned input namespaces without teaching storage their names. */
  validateInput?: (data: unknown) => void | Promise<void>;
  /** Top-level data keys preserved across whole-data replacements (e.g. migration provenance). */
  preserveDataKeys?: readonly string[];
  /** Optional attachment-level refusal evaluated on file metadata. */
  fileRefusal?: (file: { metadata?: unknown } | null | undefined) => string | null;
  /** Navigation may move the cursor without replacing runner-owned data. */
  preserveDataOnNavigate?: (wizard: Wizard) => boolean;
  /** Restrict progress reads in SQL, before large/private payloads leave the database. */
  progressData?: (data: SQL<Wizard["data"]>) => SQL<Wizard["data"]>;
  /** Omit owner-managed payloads from the ordinary manifest response. */
  manifestData?: (wizard: Wizard) => Wizard["data"];
}

// Import lazily: storage and wizard implementations depend on each other.
async function enabledPolicies() {
  const { wizardPluginRegistry } = await import("../plugins/wizards/registry");
  const { isComponentEnabledSync } = await import("../services/component/cache");
  return wizardPluginRegistry.list().filter(plugin => {
    const policy = plugin.mutationPolicy;
    return policy && (policy.component
      ? isComponentEnabledSync(policy.component)
      : wizardPluginRegistry.isEnabledSync(plugin.id));
  });
}

export async function wizardMutationAllowed(context: WizardMutationContext): Promise<SQL | undefined> {
  return and(...(await enabledPolicies()).flatMap(plugin => {
    const predicate = plugin.mutationPolicy?.predicate?.(context);
    return predicate ? [sql`(${wizards.type} <> ${plugin.id} OR (${predicate}))`] : [];
  }));
}

export async function validateContributedWizardInput(data: unknown): Promise<void> {
  for (const plugin of await enabledPolicies()) {
    await plugin.mutationPolicy?.validateInput?.(data);
  }
}

export async function wizardProgressData(): Promise<SQL<Wizard["data"]>> {
  let projection = sql<Wizard["data"]>`${wizards.data}`;
  for (const plugin of await enabledPolicies()) {
    const transform = plugin.mutationPolicy?.progressData;
    if (transform) projection = sql<Wizard["data"]>`CASE WHEN ${wizards.type} = ${plugin.id}
      THEN ${transform(sql<Wizard["data"]>`${wizards.data}`)} ELSE ${projection} END`;
  }
  return projection;
}

export async function wizardManifestData(wizard: Wizard): Promise<Wizard["data"]> {
  const plugin = (await enabledPolicies()).find(candidate => candidate.id === wizard.type);
  return plugin?.mutationPolicy?.manifestData?.(wizard) ?? wizard.data;
}

export async function getWizardMutationRefusal(
  wizard: Wizard | undefined,
  action: WizardMutationAction,
  request?: Pick<Request, "method" | "path">,
): Promise<string | null> {
  if (!wizard) return null;
  const plugin = (await enabledPolicies()).find(candidate => candidate.id === wizard.type);
  return plugin?.mutationPolicy?.refusal?.({ wizard, action, request }) ?? null;
}

export async function getWizardPreservedDataKeys(): Promise<string[]> {
  const keys = new Set<string>();
  for (const plugin of await enabledPolicies()) {
    for (const k of plugin.mutationPolicy?.preserveDataKeys ?? []) keys.add(k);
  }
  return [...keys];
}

export async function getWizardAttachmentFileRefusal(
  wizard: Wizard | undefined,
  file: { metadata?: unknown } | null | undefined,
): Promise<string | null> {
  if (!file) return null;
  const policies = await enabledPolicies();
  if (wizard) {
    const plugin = policies.find(candidate => candidate.id === wizard.type);
    return plugin?.mutationPolicy?.fileRefusal?.(file) ?? null;
  }
  for (const plugin of policies) {
    const refusal = plugin.mutationPolicy?.fileRefusal?.(file);
    if (refusal) return refusal;
  }
  return null;
}
