import { alterHooks } from "@shared/alter";
import { getClient } from "../../../../server/storage/transaction-context";

/** Other installed owners may have receiver rows sourced by this relationship. */
export const relationAffectedWorkersHook = alterHooks.declare<
  readonly string[], { relationId: string; client: ReturnType<typeof getClient> }
>({
  id: "worker-relations.affected-workers",
  description: "Resolve additional workers whose evidence uses a relationship",
  semantics: "Read only this relationship's source rows on the supplied connection before mutation. Preserve existing contributors; absent consumers contribute no workers.",
});

export async function contributedRelationWorkerIds(relationId: string): Promise<string[]> {
  return [...await alterHooks.run(relationAffectedWorkersHook, [], { relationId, client: getClient() })];
}
