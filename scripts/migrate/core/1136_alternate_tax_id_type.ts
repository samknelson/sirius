import { eq, or, sql } from "drizzle-orm";
import { optionsWorkerIdType } from "../../../shared/schema";
import { ALTERNATE_TAX_ID, ALTERNATE_TAX_NAME } from "../../../shared/utils/worker-tax-identity";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

// System reference data belongs to the normal upgrade lifecycle, not every
// startup. Never adopt an unrelated same-name type or rewrite existing IDs.
const migration: Migration = {
  version: 1136,
  name: "alternate_tax_id_type",
  description: "Provision the system Alternate Tax ID worker identifier type",
  async up() {
    await db.transaction(async (tx) => {
      const candidates = await tx.select().from(optionsWorkerIdType).where(or(
        eq(optionsWorkerIdType.id, ALTERNATE_TAX_ID),
        eq(optionsWorkerIdType.siriusId, ALTERNATE_TAX_ID),
        sql`lower(trim(${optionsWorkerIdType.name})) = lower(${ALTERNATE_TAX_NAME})`,
      ));
      if (candidates.some(row => row.id !== ALTERNATE_TAX_ID || row.siriusId !== ALTERNATE_TAX_ID
        || row.name !== ALTERNATE_TAX_NAME || row.validator != null)) {
        throw new Error("Alternate Tax ID type conflicts with an existing definition. Resolve worker ID type configuration and rerun migrations.");
      }
      if (candidates.length === 0) {
        await tx.insert(optionsWorkerIdType).values({
          id: ALTERNATE_TAX_ID, siriusId: ALTERNATE_TAX_ID, name: ALTERNATE_TAX_NAME,
          data: { showOnLists: false },
        });
      }
    });
  },
};

registerMigration(migration);
export default migration;
