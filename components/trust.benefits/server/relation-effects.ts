import { alterHooks, type AlterHook } from "@shared/alter";
import { storage } from "../../../server/storage";
import type { getClient } from "../../../server/storage/transaction-context";
import { optionalComponentStorage } from "../../../server/services/component/optional-storage";
import { readRelationBenefitWorkers } from "./storage/relation-effects";

interface RelationIntegration {
  readonly affectedWorkersHook: AlterHook<
    readonly string[], { relationId: string; client: ReturnType<typeof getClient> }
  >;
}
function acceptsRelationIntegration(value: unknown): value is RelationIntegration {
  if (value === null || typeof value !== "object") return false;
  const hook: unknown = Reflect.get(value, "affectedWorkersHook");
  return hook !== null && typeof hook === "object"
    && Reflect.get(hook, "id") === "worker-relations.affected-workers"
    && typeof Reflect.get(hook, "description") === "string"
    && typeof Reflect.get(hook, "semantics") === "string";
}
export function registerRelationBenefitEffects(): void {
  const relations = optionalComponentStorage(
    storage, "worker.relations", "workerRelations", acceptsRelationIntegration,
    { includeDisabled: true },
  );
  if (!relations) return;
  alterHooks.register(relations.affectedWorkersHook, {
    id: "trust-benefits.relation-workers", component: "trust.benefits", priority: 0,
    description: "Include monthly benefit receivers before a relationship changes", metadata: {},
    alter: async (ids, { relationId, client }) => [...ids, ...await readRelationBenefitWorkers(relationId, client)],
  });
}
