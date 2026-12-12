import { optionalComponentStorage } from "../../../server/services/component/optional-storage";
export interface TrustRelationship {
  id: string;
  worker1: string;
  worker2: string;
  relationType: string;
  relationTypeName: string | null;
  relationSiriusId: string | null;
  startYmd: string | null;
  endYmd: string | null;
}
export type TrustRelationshipQuery =
  | { kind: "pair"; subscriberWorkerId: string; dependentWorkerId: string; asOfDate: Date }
  | { kind: "ids"; ids: readonly string[] }
  | { kind: "subscriber"; subscriberWorkerId: string }
  /** Every relationship with either side among the given workers, any dates. */
  | { kind: "touching"; workerIds: readonly string[]; lock?: boolean };
export class TrustRelationshipsUnavailableError extends Error {
  constructor() { super("Worker relationship authority is unavailable"); }
}
/** Null means the optional authority is absent or disabled; errors still refuse. */
export async function readAvailableTrustRelationships(query: TrustRelationshipQuery): Promise<readonly TrustRelationship[] | null> {
  const accepts = (value: unknown): value is {
    readEvidence(query: TrustRelationshipQuery): Promise<readonly TrustRelationship[] | null>;
  } => value !== null && typeof value === "object" && typeof Reflect.get(value, "readEvidence") === "function";
  const { storage } = await import("../../../server/storage/database");
  const relations = optionalComponentStorage(storage, "worker.relations", "workerRelations", accepts);
  return relations ? relations.readEvidence(query) : null;
}
export async function readTrustRelationships(query: TrustRelationshipQuery): Promise<readonly TrustRelationship[]> {
  if (query.kind === "ids" && query.ids.length === 0) return [];
  if (query.kind === "touching" && query.workerIds.length === 0) return [];
  const rows = await readAvailableTrustRelationships(query);
  if (rows === null) throw new TrustRelationshipsUnavailableError();
  return rows;
}
