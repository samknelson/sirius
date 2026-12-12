import { optionalComponentStorage } from "../../../server/services/component/optional-storage";

/** Only the optional relationship evidence consumed by Elections. */
interface ElectionRelationship {
  id: string;
  worker1: string;
  worker2: string;
  relationType: string;
  relationTypeName: string | null;
  relationSiriusId: string | null;
  startYmd: string | null;
  endYmd: string | null;
}
type ElectionRelationshipQuery =
  | { kind: "pair"; subscriberWorkerId: string; dependentWorkerId: string; asOfDate: Date }
  | { kind: "ids"; ids: readonly string[] }
  | { kind: "touching"; workerIds: readonly string[] };
export class TrustRelationshipsUnavailableError extends Error {
  constructor() { super("Worker relationship authority is unavailable"); }
}
export async function readTrustRelationships(query: ElectionRelationshipQuery): Promise<readonly ElectionRelationship[]> {
  if (query.kind === "ids" && query.ids.length === 0) return [];
  if (query.kind === "touching" && query.workerIds.length === 0) return [];
  const accepts = (value: unknown): value is {
    readEvidence(query: ElectionRelationshipQuery): Promise<readonly ElectionRelationship[] | null>;
  } => value !== null && typeof value === "object" && typeof Reflect.get(value, "readEvidence") === "function";
  const { storage } = await import("../../../server/storage/database");
  const relations = optionalComponentStorage(storage, "worker.relations", "workerRelations", accepts);
  const rows = relations ? await relations.readEvidence(query) : null;
  if (rows === null) throw new TrustRelationshipsUnavailableError();
  return rows;
}
