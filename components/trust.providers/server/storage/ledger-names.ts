import { sql } from "drizzle-orm";
import type { LedgerNamePurpose, LedgerEntityNameSource } from "../../../../server/storage/ledger-entity-names";
import { trustProviders } from "../../shared/schema/trust/providers-schema";

export function providerLedgerNames(purpose: LedgerNamePurpose): LedgerEntityNameSource {
  // Preserve the exact historical spellings accepted by each host operation.
  const entityTypes = purpose === "accounts" ? ["trustProvider", "trust_provider"]
    : purpose === "transactions" ? ["trustProvider"] : ["trust_provider"];
  const kinds = sql.join(entityTypes.map(type => sql`(${type}::text)`), sql`, `);
  return {
    entityTypes,
    ...(purpose === "invoices" ? { missingName: "Unknown Trust Provider" } : {}),
    query: sql`SELECT kinds.entity_type, ${trustProviders.id} AS entity_id,
      ${trustProviders.name} AS name,
      'Trust Provider: ' || ${trustProviders.name} AS reference_name
      FROM ${trustProviders}
      CROSS JOIN (VALUES ${kinds}) AS kinds(entity_type)`,
  };
}
