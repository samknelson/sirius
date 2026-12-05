import { alterHooks } from "@shared/alter";
import { getClient } from "../../../../server/storage/transaction-context";

export interface ElectionBenefitFact {
  id: string;
  name: string | null;
  benefitType: string | null;
  benefitTypeName: string | null;
  benefitTypeOnlyOne: boolean;
}

/** The election host consumes facts, but never owns benefit tables or rules. */
export const electionBenefitFactsHook = alterHooks.declare<
  readonly ElectionBenefitFact[] | null,
  { ids: readonly string[]; client: ReturnType<typeof getClient> }
>({
  id: "trust-elections.benefit-facts",
  description: "Resolve selected benefit labels and current type-selection rules",
  semantics: "Read only the requested IDs on the supplied connection. Null means the optional benefit authority is unavailable; preserve saved IDs.",
});

export async function readElectionBenefitFacts(ids: readonly string[]) {
  if (ids.length === 0) return [];
  return alterHooks.run(electionBenefitFactsHook, null, { ids, client: getClient() });
}
