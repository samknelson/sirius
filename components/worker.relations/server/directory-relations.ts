import { alterHooks } from "../../../shared/alter";
import { relationshipOwnersQuery } from "./storage/relationship-evidence";
import { relationshipOwnersQueryHook } from "../../../server/storage/workers/relationship-owners";
export function registerWorkerDirectoryRelations() {
  alterHooks.register(relationshipOwnersQueryHook, {
    id: "worker.relations.owner-population", component: "worker.relations", priority: 10,
    description: "Resolve a bounded relation-ID subquery without loading all relationships", metadata: {},
    alter: (_previous, { relationIds }) => relationshipOwnersQuery(relationIds),
  });
}
