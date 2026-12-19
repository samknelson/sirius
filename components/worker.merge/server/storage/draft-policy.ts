import { sql } from "drizzle-orm";
import type { WizardMutationContext } from "../../../../server/storage/wizard-mutation-policy";

/** The shared deletion flow claims a draft before deleting it. Never mutate a receipt. */
export function mergeDraftMutation({ operation }: WizardMutationContext) {
  return operation === "delete" ? sql`status='deleting'` : sql`status='draft'`;
}
