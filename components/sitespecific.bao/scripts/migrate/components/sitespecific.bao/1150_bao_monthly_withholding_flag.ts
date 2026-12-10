import { sql } from "drizzle-orm";
import { db } from "../../../../../../server/db";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/**
 * Employee withholding is no longer collected on monthly-hours uploads created
 * from now on; it stays on every upload that existed before. New uploads are
 * created with `withholdingEnabled: false`, so this one-time backfill marks the
 * existing native uploads `true`. Migrated S1 uploads (loader-owned provenance)
 * keep withholding by rule and are not touched. Re-running changes nothing:
 * only rows without the key are written.
 */
const migration: Migration = {
  version: 1150,
  name: "bao_monthly_withholding_flag",
  description: "Mark existing native BAO monthly-hours uploads as collecting employee withholding.",
  async up() {
    await db.execute(sql`
      UPDATE wizards
      SET data = CASE WHEN jsonb_typeof(data) = 'object' THEN data ELSE '{}'::jsonb END
        || '{"withholdingEnabled": true}'::jsonb
      WHERE type = 'bao_monthly_hours'
        AND NOT (jsonb_typeof(data) = 'object' AND (
          data ? 'withholdingEnabled' OR data ? 's1Import' OR data ? 'historicalEmployerUpload'))
    `);
  },
};

registerComponentMigration("sitespecific.bao", migration);
export default migration;
