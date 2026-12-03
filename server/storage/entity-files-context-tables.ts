import { getEntityFileContext } from "../services/entity-files/registry";
import { isComponentEnabledSync } from "../services/component/cache";
import type { PgTable, TableConfig } from "drizzle-orm/pg-core";

/**
 * The table holding a registered file context's records, as declared on the
 * context registration. Used by the orphan sweep alone: per-record existence
 * is answered by the context's own `entityExists`, but a sweep needs an
 * anti-join, which no per-record callback can express.
 */
export function getFileContextTable(contextId: string): PgTable<TableConfig> | undefined {
  // Adapter-backed contexts (fork extension) keep their rows in their own
  // tables with real FKs; they have no entity_files rows to sweep.
  const context = getEntityFileContext(contextId);
  return context && !context.adapter ? context.table : undefined;
}

/**
 * Is this context's table queryable right now?
 *
 * A record type owned by a component that manages its own schema has NO TABLE AT ALL while that component is disabled — the tables
 * are created when it is switched on. Querying such a table throws
 * "relation does not exist", so the orphan sweep must ask this first and skip
 * the context when it answers false. The rule is registry-driven: any future
 * component-owned context inherits it by declaring `component`.
 *
 * Note this asks only about the TABLE, not about whether an operator has
 * configured file attachments for the area (see
 * server/services/entity-files/config.ts). Attachments already stored in an
 * unconfigured area are still swept when their record is deleted.
 */
export function isFileContextAvailable(contextId: string): boolean {
  const context = getEntityFileContext(contextId);
  if (!context || context.adapter) return false;
  if (!context.component) return true;
  return isComponentEnabledSync(context.component);
}
