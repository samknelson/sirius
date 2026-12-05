import { sql } from "drizzle-orm";
import type { DirectoryFixtureContext } from "../../../../tests/workers/worker-directory-db.test";
import { registerWorkerBenefitQueries } from "../../server/storage/worker-query";

export const register = registerWorkerBenefitQueries;

/** Existing benefit cases from the host's rollback-only population-parity test. */
export async function verify({ db, id, labels, flags, parity }: DirectoryFixtureContext) {
  await parity({ benefitIds: ["disabled"] }, labels);
  await db.execute(sql`INSERT INTO trust_benefits(id,name)
    VALUES (${id("benefit")},'Fixture benefit'), (${id("benefit2")},'Fixture second benefit')`);
  const now = new Date();
  await db.execute(sql`INSERT INTO trust_wmb(worker_id,employer_id,benefit_id,month,year)
    VALUES (${id(labels[1])},${id("B")},${id("benefit")},${now.getMonth() + 1},${now.getFullYear()}),
      (${id(labels[2])},${id("B")},${id("benefit2")},${now.getMonth() + 1},${now.getFullYear()})`);
  flags.add("trust.benefits");
  try {
    await parity({ benefitIds: [id("benefit"), id("benefit2")] }, [labels[1], labels[2]]);
    await parity({ benefitIds: [id("benefit")], employerIds: [id("B")], employmentMode: "current" }, [labels[1]]);
  } finally { flags.delete("trust.benefits"); }
}
