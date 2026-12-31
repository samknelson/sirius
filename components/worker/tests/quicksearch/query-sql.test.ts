/**
 * Correlated subqueries must name a table-qualified column, including in the
 * select list, where Drizzle renders an interpolated column bare. Asserted on
 * the generated SQL, which needs no database.
 */
import { describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";

import { buildWorkerSearchQuery, planWorkerSearch } from "../../server/plugins/quicksearch/plugins/worker";
import type { QuicksearchDb } from "../../../../server/plugins/quicksearch/sql";

/** A client that can render SQL but has nothing to execute against. */
const client = drizzle.mock() as unknown as QuicksearchDb;

/**
 * The select list is everything up to the statement's own FROM. Subqueries
 * carry their own FROM, so split on the last one.
 */
function selectList(statement: string): string {
  const from = statement.lastIndexOf(" from ");
  expect(from).toBeGreaterThan(-1);
  return statement.slice(0, from);
}

function whereClause(statement: string): string {
  const from = statement.lastIndexOf(" from ");
  return statement.slice(from);
}

describe("worker search SQL", () => {
  const plan = planWorkerSearch("5551234", {
    idTypeIds: ["type-a"],
    searchPhone: true,
    searchSsn: true,
  });
  const statement = buildWorkerSearchQuery(client, plan, 8).toSQL().sql;

  it("correlates the worker-id subquery on a qualified column", () => {
    expect(plan.workerIdValue).not.toBeNull();
    expect(selectList(statement)).toContain(`wi.worker_id = "workers"."id"`);
    expect(whereClause(statement)).toContain(`wi.worker_id = "workers"."id"`);
  });

  it("correlates the phone subquery on a qualified column", () => {
    expect(plan.phoneDigits).not.toBeNull();
    expect(selectList(statement)).toContain(`pn.contact_id = "workers"."contact_id"`);
    expect(whereClause(statement)).toContain(`pn.contact_id = "workers"."contact_id"`);
  });

  it("never emits a bare correlated column anywhere", () => {
    expect(statement).not.toMatch(/= "id"/);
    expect(statement).not.toMatch(/= "contact_id"/);
  });
});
