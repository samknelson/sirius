import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../../../server/storage/db";
import { cleanupBaoRouteOpenStatuses } from "../../scripts/s1-migration/cleanup-bao-route-open-statuses";

// Explicit integration run: S1_CLEANUP_PG=1 npx vitest run <this file>.
// Only a private schema is written; no application rows or component settings.
describe.skipIf(process.env.S1_CLEANUP_PG !== "1")("obsolete route-open cleanup", () => {
  const schema = sql.identifier(`s1_cleanup_${randomUUID().replaceAll("-", "")}`);
  let created = false;
  type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
  const isolated = <T>(run: (tx: Transaction) => Promise<T>) => db.transaction(async tx => {
    await tx.execute(sql`SET LOCAL search_path TO ${schema}, pg_catalog`);
    return run(tx);
  });

  beforeAll(async () => {
    await db.execute(sql`CREATE SCHEMA ${schema}`);
    created = true;
    await isolated(async tx => {
      await tx.execute(sql`
        CREATE TABLE options_bao_case_type (id text PRIMARY KEY, workflow_code text);
        CREATE TABLE options_bao_case_status (
          id text PRIMARY KEY, name text NOT NULL,
          case_type_id text REFERENCES options_bao_case_type(id),
          workflow_step text,
          lapse_status_id text REFERENCES options_bao_case_status(id)
        );
        CREATE TABLE sitespecific_bao_cases (
          id text PRIMARY KEY,
          case_type_id text REFERENCES options_bao_case_type(id),
          status_id text REFERENCES options_bao_case_status(id)
        );
      `);
    });
  });
  afterAll(async () => {
    if (created) await db.execute(sql`DROP SCHEMA ${schema} CASCADE`);
  });
  beforeEach(async () => isolated(async tx => {
    await tx.execute(sql`
      TRUNCATE sitespecific_bao_cases, options_bao_case_status, options_bao_case_type;
      INSERT INTO options_bao_case_type VALUES ('appeal', 'benefit_appeal'), ('general', NULL);
      INSERT INTO options_bao_case_status VALUES ('submitted', 'Submitted', 'appeal', 'submitted', NULL);
    `);
  }));

  it("transactionally replaces obsolete statuses and is idempotent", async () => isolated(async tx => {
    await tx.execute(sql`
      INSERT INTO options_bao_case_status VALUES
        ('obsolete', 'bao-route-open-legacy', 'appeal', NULL, NULL),
        ('inbound', 'Pending', 'appeal', NULL, 'obsolete');
      INSERT INTO sitespecific_bao_cases VALUES ('case', 'appeal', 'obsolete');
    `);
    expect(await cleanupBaoRouteOpenStatuses(tx)).toEqual({
      obsoleteStatuses: 1, movedCases: 1, clearedLapseReferences: 1, deletedStatuses: 1,
    });
    expect((await tx.execute(sql`SELECT status_id FROM sitespecific_bao_cases`)).rows)
      .toEqual([{ status_id: "submitted" }]);
    expect((await tx.execute(sql`SELECT lapse_status_id FROM options_bao_case_status WHERE id = 'inbound'`)).rows)
      .toEqual([{ lapse_status_id: null }]);
    expect(await cleanupBaoRouteOpenStatuses(tx)).toEqual({
      obsoleteStatuses: 0, movedCases: 0, clearedLapseReferences: 0, deletedStatuses: 0,
    });
  }));

  it("refuses cleanup when an obsolete status has the wrong case type", async () => isolated(async tx => {
    await tx.execute(sql`
      INSERT INTO options_bao_case_status VALUES ('wrong', 'bao-route-open-wrong', 'general', NULL, NULL)
    `);
    await expect(cleanupBaoRouteOpenStatuses(tx)).rejects.toThrow("unexpected case types");
    expect((await tx.execute(sql`SELECT id FROM options_bao_case_status WHERE id = 'wrong'`)).rows)
      .toEqual([{ id: "wrong" }]);
  }));
});
