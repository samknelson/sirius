import type { SQL } from "drizzle-orm";
import { alterHooks } from "../../../shared/alter";
import type { InternalSearchParams } from "../workers";
import { WorkerDirectoryFilterError } from "../../../shared/worker-directory-filters";

export const workerFilterNormalizationHook = alterHooks.declareSync<
  { filters: Record<string, unknown>; error?: string }, { input: object }
>({
  id: "workers.query.normalize",
  description: "Normalize component-owned worker query inputs before reads and exports",
  semantics: "Preserve existing normalized fields; read only owned inputs and return only owned filter fields. Return a user-correctable error rather than throwing it. Disabled or absent contributors inspect nothing.",
});

export function normalizeWorkerFilterExtensions(input: object): Record<string, unknown> {
  const result = alterHooks.runSync(workerFilterNormalizationHook, { filters: {} }, { input });
  if (result.error) throw new WorkerDirectoryFilterError(result.error);
  return result.filters;
}

export interface WorkerQueryContext {
  params: Readonly<InternalSearchParams>;
  window?: { fromMonth: string | null; throughMonth: string | null };
}

export const workerPopulationHook = alterHooks.declareSync<SQL, WorkerQueryContext>({
  id: "workers.query.predicates",
  description: "Append component-owned predicates to the shared worker population",
  semantics: "SQL is correlated to workers w and contacts c. Preserve host predicates, permissions and row grain; append parameterized AND predicates, never joins that multiply workers. List, count, IDs and export share this result.",
});

export const workerQueryColumnsHook = alterHooks.declareSync<readonly SQL[], WorkerQueryContext>({
  id: "workers.query.columns",
  description: "Add component-owned projections on the selected worker rows",
  semantics: "Starts empty. Append aliased SELECT expressions correlated to workers w; do not change selection, sorting, pagination or access. Return expressions without a leading/trailing comma.",
});
