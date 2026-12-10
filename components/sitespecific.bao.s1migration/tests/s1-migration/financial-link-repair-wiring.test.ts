import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("repairs financial links without rewriting permanent entity-account ownership", () => {
  const repair = readFileSync(new URL("../../scripts/s1-migration/lib/financial-link-repair.ts", import.meta.url), "utf8");
  expect(repair).toContain("storage.ledger.entries.update");
  expect(repair).toContain("s1Payments.updateForMigration");
  expect(repair).not.toContain("storage.ledger.ea.update");
});
