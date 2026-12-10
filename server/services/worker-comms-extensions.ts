import { alterHooks } from "../../shared/alter";
import type {
  WorkerCommsDefinition, WorkerCommsOptions, WorkerCommsOptionsExtensions, WorkerCommsReportExtensions,
} from "@shared/worker-comms-compliance";
import type { WorkerQueryContext } from "../storage/workers/query-extensions";

export class WorkerCommsError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export interface WorkerCommsReference {
  label: string;
  selected: readonly string[];
  available: readonly { id: string; name: string }[];
}
export interface WorkerCommsPopulationPlan {
  population: WorkerCommsDefinition["population"];
  filterExtensions: Record<string, unknown>;
  window?: WorkerQueryContext["window"];
  reportExtensions: WorkerCommsReportExtensions;
  references: WorkerCommsReference[];
  error?: string;
}
export const workerCommsPopulationHook = alterHooks.declareSync<WorkerCommsPopulationPlan, {
  referenceMonth: string;
  options?: Omit<WorkerCommsOptions, "canManage" | "canBulk">;
}>({
  id: "workers.comms.population",
  description: "Normalize owned communication-report population inputs and reference checks",
  semantics: "Preserve opaque saved fields. Add only owned filter inputs, window, report metadata and reference checks; never change host criteria. Return user-correctable errors. Unavailable contributors inspect nothing.",
});
export const workerCommsOptionsHook = alterHooks.declare<
  WorkerCommsOptionsExtensions & Pick<WorkerCommsOptions, "representatives" | "politicalEnabled">,
  Record<string, never>
>({
  id: "workers.comms.options",
  description: "Contribute owned communication-report filter choices",
  semantics: "Query only owned options through storage and the caller's transaction. Disabled or absent owners contribute nothing.",
});
export function currentReferenceMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
export function prepareWorkerCommsPopulation(
  population: WorkerCommsDefinition["population"],
  referenceMonth = currentReferenceMonth(),
  options?: Omit<WorkerCommsOptions, "canManage" | "canBulk">,
): WorkerCommsPopulationPlan {
  const plan = alterHooks.runSync(workerCommsPopulationHook, {
    population, filterExtensions: {}, reportExtensions: {}, references: [],
  }, { referenceMonth, options });
  if (plan.error) throw new WorkerCommsError(plan.error);
  return plan;
}
