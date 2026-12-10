import { alterHooks } from "../../../shared/alter";
import type { EmployerCountsResponse } from "../../../shared/employer-counts";

export const employerCountsHook = alterHooks.declare<EmployerCountsResponse, Record<string, never>>({
  id: "employers.counts",
  description: "Add component-owned counts to the employer directory",
  semantics: "Starts with workerCounts. Preserve those host counts and add only owned computed fields; do not change access, write records or replace another owner's fields.",
});
