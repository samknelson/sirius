import { alterHooks } from "@shared/alter";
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
  | { kind: "touching"; workerIds: readonly string[] };
export const trustRelationshipsHook = alterHooks.declare<
  readonly TrustRelationship[] | null, { readonly query: TrustRelationshipQuery }, Record<string, never>
>({
  id: "trust.relationships.resolve",
  description: "Resolve relationship authority and display facts for trust consumers",
  semantics: "Read-only, use the caller's transaction. Null means authority unavailable, never an empty authorized set. Preserve direction, dates and requested IDs. Errors refuse.",
});
export class TrustRelationshipsUnavailableError extends Error {
  constructor() { super("Worker relationship authority is unavailable"); }
}
/** Null means the optional authority is absent or disabled; errors still refuse. */
export async function readAvailableTrustRelationships(query: TrustRelationshipQuery): Promise<readonly TrustRelationship[] | null> {
  return alterHooks.run(trustRelationshipsHook, null, { query });
}
export async function readTrustRelationships(query: TrustRelationshipQuery): Promise<readonly TrustRelationship[]> {
  if (query.kind === "ids" && query.ids.length === 0) return [];
  if (query.kind === "touching" && query.workerIds.length === 0) return [];
  const rows = await readAvailableTrustRelationships(query);
  if (rows === null) throw new TrustRelationshipsUnavailableError();
  return rows;
}
