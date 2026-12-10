import type { SQL } from "drizzle-orm";
import { alterHooks } from "@shared/alter";

/** Generic population boundary: a caller supplies a bounded SELECT of relation IDs. */
export const relationshipOwnersQueryHook = alterHooks.declare<SQL | null, { relationIds: SQL }>({
  id: "worker.relationship-owners.query",
  description: "Resolve a selected relationship population to its owning worker IDs in SQL",
  semantics: "Return a SELECT with one id column on the caller's connection. Preserve the selected relation IDs and direction. Null means authority unavailable, never an invented or empty authorized set.",
});
