import { alterHooks } from "../../../shared/alter";

export interface WorkerExportColumn {
  header: string;
  format(record: object): string;
}

export interface WorkerExportPlan {
  columns: readonly WorkerExportColumn[];
  workerQuery: Record<string, unknown>;
}

export const workerExportPlanHook = alterHooks.declareSync<WorkerExportPlan, { input: object }>({
  id: "workers.export.plan",
  description: "Contribute owned export columns and their selected-row query inputs",
  semantics: "Preserve existing columns and query fields, append only owned columns, and format only supplied records. Disabled or absent contributors add nothing. Never change authorization, population, order, cursor or pagination.",
});

export function getWorkerExportPlan(input: object): WorkerExportPlan {
  return alterHooks.runSync(workerExportPlanHook, { columns: [], workerQuery: {} }, { input });
}
