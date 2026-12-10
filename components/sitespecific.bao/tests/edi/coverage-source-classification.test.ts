import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { getCoverageSourceClassification } from "../../../trust.benefits/shared/coverage-source-classification";
import { deriveCoverageSpans } from "../../../trust.benefits/server/services/coverage-spans/derive";
import { registerCoverageSourceClassification } from "../../server/coverage-source-classification";
import { isEdiCobra } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/coverage-segments";
import {
  readSourceSegmentStarts, readSourceSegmentConflicts,
} from "../../../trust.providers.edi/server/plugins/trust/provider-edi/coverage-starts";

let enabled = true;
beforeAll(() => {
  registerCoverageSourceClassification();
  alterHooks.close({
    isKnown: () => true,
    isEnabled: () => enabled,
    isEnabledSync: () => enabled,
  });
});
beforeEach(() => { enabled = true; });

describe("BAO coverage source contribution", () => {
  it("shares exact classifications with EDI and derivation, without retaining disabled rules", () => {
    const coverage = ["ordinary", "COBRA", "13226164"].map((employerSiriusId, index) => ({
      id: `source-${index}`, workerId: "worker", benefitId: "benefit",
      employerId: `employer-${index}`, employerSiriusId, sourceRelationId: null,
      year: 2026, month: index + 1,
    }));
    for (const available of [true, false, true]) {
      enabled = available;
      const criteria = getCoverageSourceClassification();
      expect(criteria.cobraEmployerSiriusIds).toEqual(available ? ["COBRA", "13226164"] : []);
      expect(["COBRA", "13226164"].map(isEdiCobra)).toEqual([available, available]);
      expect([null, undefined, "cobra", "employer-1", "ordinary"].map(isEdiCobra))
        .toEqual([false, false, false, false, false]);
      const result = deriveCoverageSpans("worker", coverage, [], [], criteria);
      expect(result.spans).toHaveLength(available ? 2 : 1);
      expect(result.spans.map(span => span.isCobra)).toEqual(available ? [false, true] : [false]);
      expect(result.issues).toEqual([]);
    }
  });

  it("applies the same criteria in both bounded SQL source comparisons, including an empty offer", async () => {
    const dialect = new PgDialect();
    for (const available of [true, false]) {
      enabled = available;
      const statements: SQL[] = [];
      const db = {
        execute: async (statement: SQL) => { statements.push(statement); return { rows: [] }; },
      } as unknown as Parameters<typeof readSourceSegmentStarts>[0];
      await readSourceSegmentStarts(db, ["anchor"]);
      await readSourceSegmentConflicts(db, [{ id: "anchor", coverageStartYmd: "2026-01-01" }]);
      expect(statements).toHaveLength(2);
      for (const statement of statements) {
        const query = dialect.sqlToQuery(statement);
        expect(query.params.includes("COBRA")).toBe(available);
        expect(query.params.includes("13226164")).toBe(available);
        expect(query.sql).not.toMatch(/\bIN\s*\(\s*\)/i);
        if (!available) expect(query.sql).toContain("false");
      }
    }
  });
});
