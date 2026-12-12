import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { RelationshipEvidence, RelationshipEvidenceQuery } from "../../shared/relationship-evidence";
import { getClient } from "../../../../server/storage/transaction-context";
import { workerRelations, optionsWorkerRelationType } from "../../shared/schema/worker/relations/schema";
import { tableExists } from "../../../../server/storage/utils";
export async function relationshipOwnersQuery(relationIds: SQL): Promise<SQL | null> {
  if (!(await tableExists("worker_relations"))) return null;
  return sql`SELECT ${workerRelations.worker1} AS id FROM ${workerRelations}
    WHERE ${workerRelations.id} IN (${relationIds})`;
}
export async function readRelationships(query: RelationshipEvidenceQuery): Promise<readonly RelationshipEvidence[] | null> {
  if (!(await tableExists("worker_relations"))) return null;
  if (query.kind === "ids" && !query.ids.length) return [];
  if (query.kind === "touching" && !query.workerIds.length) return [];
  if (query.kind === "touching" && query.lock) {
    // Preserve the contact-delete lock before optional consumers inspect sources.
    await getClient().select({ id: workerRelations.id }).from(workerRelations)
      .where(or(inArray(workerRelations.worker1, [...query.workerIds]), inArray(workerRelations.worker2, [...query.workerIds])))
      .for("update");
  }
  let pairId: string | undefined;
  if (query.kind === "pair") {
    const { storage } = await import("../../../../server/storage/database");
    const row = await storage.workerRelations.findActiveBetween(query.subscriberWorkerId, query.dependentWorkerId, query.asOfDate);
    if (!row) return [];
    pairId = row.id;
  }
  const hasRelationTypes = await tableExists("options_worker_relation_type");
  let rows = getClient().select({
    id: workerRelations.id, worker1: workerRelations.worker1, worker2: workerRelations.worker2,
    relationType: workerRelations.relationType,
    relationTypeName: hasRelationTypes ? optionsWorkerRelationType.name : sql<string | null>`null`,
    relationSiriusId: hasRelationTypes ? optionsWorkerRelationType.siriusId : sql<string | null>`null`,
    startYmd: workerRelations.startYmd, endYmd: workerRelations.endYmd,
  }).from(workerRelations).$dynamic();
  if (hasRelationTypes) rows = rows.leftJoin(optionsWorkerRelationType, eq(workerRelations.relationType, optionsWorkerRelationType.id));
  return rows.where(and(query.kind === "pair" ? eq(workerRelations.id, pairId!) :
      query.kind === "ids" ? inArray(workerRelations.id, [...query.ids]) :
      query.kind === "touching" ? or(inArray(workerRelations.worker1, [...query.workerIds]), inArray(workerRelations.worker2, [...query.workerIds])) :
      eq(workerRelations.worker1, query.subscriberWorkerId)));
}
