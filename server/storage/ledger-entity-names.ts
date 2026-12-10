import { and, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { getClient } from "./transaction-context";

export type LedgerNamePurpose = "participants" | "transactions" | "accounts" | "invoices";
export interface LedgerEntityNameSource {
  readonly entityTypes: readonly string[];
  /** Unique (entity_type, entity_id), with name and reference_name text columns. */
  readonly query: SQL;
  /** An operation's existing label when this known type has no surviving row. */
  readonly missingName?: string;
}
export const ledgerEntityNamesHook = alterHooks.declareSync<
  readonly LedgerEntityNameSource[],
  { readonly purpose: LedgerNamePurpose },
  Record<string, never>
>({
  id: "ledger.entity-names",
  description: "Supply names for component-owned Ledger parties",
  semantics: "Pure SQL projection with one row per declared type and ID. Keep filtering, counts, ordering and pagination in the host query. Never change identities, authorization or amounts.",
});

export function ledgerEntityNameKey(entity: { entityType: string; entityId: string }): string {
  return JSON.stringify([entity.entityType, entity.entityId]);
}

export function getLedgerEntityNamesJoin(purpose: LedgerNamePurpose, alias: string) {
  const sources = alterHooks.runSync(ledgerEntityNamesHook, [], { purpose });
  const types = new Set<string>();
  const missingNames = new Map<string, string>();
  for (const source of sources) {
    if (!source.entityTypes.length) throw new Error("Ledger name source declares no entity types");
    for (const type of source.entityTypes) {
      if (!type || types.has(type)) throw new Error(`Duplicate or invalid Ledger name type: ${type}`);
      types.add(type);
      if (source.missingName !== undefined) missingNames.set(type, source.missingName);
    }
  }
  const query = sources.length
    ? sql.join(sources.map(source => source.query), sql` UNION ALL `)
    : sql`SELECT NULL::text AS entity_type, NULL::text AS entity_id,
        NULL::text AS name, NULL::text AS reference_name WHERE false`;
  const identifier = sql.identifier(alias);
  const entityType = sql<string>`${identifier}.${sql.identifier("entity_type")}`;
  const entityId = sql<string>`${identifier}.${sql.identifier("entity_id")}`;
  return {
    available: sources.length > 0,
    types, missingNames,
    table: sql`(${query}) AS ${identifier}`,
    entityType, entityId,
    name: sql<string | null>`${identifier}.${sql.identifier("name")}`,
    referenceName: sql<string | null>`${identifier}.${sql.identifier("reference_name")}`,
    on(type: SQLWrapper, id: SQLWrapper) {
      return sql`${entityType} = ${type} AND ${entityId} = ${id}`;
    },
  };
}

/** Batch only non-host parties named by this result, on the caller's connection. */
export async function getAdditionalLedgerEntityNames(
  entities: readonly { entityType: string; entityId: string }[],
  purpose: LedgerNamePurpose,
): Promise<Map<string, string>> {
  const external = entities.filter(entity => entity.entityType !== "worker" && entity.entityType !== "employer");
  if (!external.length) return new Map();
  const names = getLedgerEntityNamesJoin(purpose, "ledger_extra_names");
  if (!names.available) return new Map();
  const requested = external.filter(entity => names.types.has(entity.entityType));
  if (!requested.length) return new Map();
  const result = new Map<string, string>();
  for (const entity of requested) {
    const missing = names.missingNames.get(entity.entityType);
    if (missing !== undefined) result.set(ledgerEntityNameKey(entity), missing);
  }
  const rows = await getClient().select({
    entityType: names.entityType, entityId: names.entityId, name: names.name,
  }).from(names.table).where(and(
    inArray(names.entityType, [...new Set(requested.map(entity => entity.entityType))]),
    inArray(names.entityId, [...new Set(requested.map(entity => entity.entityId))]),
  ));
  for (const row of rows) {
    if (row.name !== null) result.set(ledgerEntityNameKey(row), row.name);
  }
  return result;
}
