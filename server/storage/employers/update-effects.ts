import { alterHooks } from "@shared/alter";
import type { InsertEmployer } from "@shared/schema";
import type { getClient } from "../transaction-context";

export const employerUpdatedHook = alterHooks.declare<
  number,
  { employerId: string; patch: Partial<InsertEmployer>; client: ReturnType<typeof getClient> }
>({
  id: "employer.updated",
  description: "Invalidate optional projections affected by a saved employer patch",
  semantics: "Runs after a successful update on the saving connection, before commit. Inspect only the supplied patch and preserve the host transaction.",
});
