/** Read-only directed evidence, resolved on the caller's transaction. */
export interface RelationshipEvidence {
  id: string;
  worker1: string;
  worker2: string;
  relationType: string;
  relationTypeName: string | null;
  relationSiriusId: string | null;
  startYmd: string | null;
  endYmd: string | null;
}
export type RelationshipEvidenceQuery =
  | { kind: "pair"; subscriberWorkerId: string; dependentWorkerId: string; asOfDate: Date }
  | { kind: "ids"; ids: readonly string[] }
  | { kind: "subscriber"; subscriberWorkerId: string }
  | { kind: "touching"; workerIds: readonly string[]; lock?: boolean };
