import { sql } from "drizzle-orm";
import { wizards } from "../../../../shared/schema";
import type { WizardMutationPolicy } from "../../../../server/storage/wizard-mutation-policy";

/** Evaluated by each mutating statement, not an unlocked pre-mutation read. */
const idle = () => sql`NOT (
  coalesce(${wizards.data} #>> '{progress,run,status}', '') NOT IN ('', 'completed', 'failed')
  OR coalesce(${wizards.data} #>> '{progress,coverage,status}', '') NOT IN ('', 'completed', 'failed')
  OR (coalesce(${wizards.data} #>> '{progress,run,status}', '') = ''
    AND coalesce(${wizards.data} #>> '{progress,run,runId}', '') <> '')
  OR (coalesce(${wizards.data} #>> '{progress,coverage,status}', '') = ''
    AND coalesce(${wizards.data} #>> '{progress,coverage,runId}', '') <> ''))`;

export const ediWizardMutationPolicy: WizardMutationPolicy = {
  preserveDataOnNavigate: () => true,
  predicate: context => {
    if (context.operation === "delete"
      || (context.operation === "update" && (context.updates.data !== undefined || context.updates.status === "deleting"))
      || (context.operation === "merge" && !(context.activeStep && context.runId))
      || (context.operation === "progress" && context.start)) return idle();
    return undefined;
  },
  progressData: data => sql`(${data} - 'coverageSnapshot' - 'coverageDecisions') #- '{reportMeta,coverageDecisions}'`,
  manifestData: wizard => {
    const { coverageSnapshot: _snapshot, ...data } = (wizard.data as Record<string, unknown>) ?? {};
    return data;
  },
};
