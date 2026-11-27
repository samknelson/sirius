import { sql } from "drizzle-orm";
import { db } from "../../../../server/db";
import { registerMigrationExtension } from "../../../../server/services/boot/migration-runner";

// Preserve the component-owned part of historical core migration 1013.
// All source in this family must be present for pre-1013 upgrades. Complete
// that upgrade before removing the family; removing source never deletes data.
registerMigrationExtension(1013, "sitespecific.gbhet.legacy-charge-accounts", async () => {
  await db.execute(sql`
    UPDATE charge_plugin_configs c
    SET account = c.settings->>'accountId'
    WHERE c.account IS NULL
      AND c.settings->>'accountId' IS NOT NULL
      AND c.plugin_id IN ('gbhe-hourly-charge', 'gbhet-legal-hourly', 'gbhet-legal-benefit')
      AND EXISTS (SELECT 1 FROM ledger_accounts la WHERE la.id = c.settings->>'accountId')
  `);
  await db.execute(sql`
    UPDATE charge_plugin_configs c
    SET account = (
      SELECT v.value #>> '{}' FROM variables v WHERE v.name = 'gbhet_pension_sla_account_id' LIMIT 1
    )
    WHERE c.plugin_id = 'gbhet-pension-sla-hourly'
      AND c.account IS NULL
      AND EXISTS (
        SELECT 1 FROM ledger_accounts la
        WHERE la.id = (SELECT v.value #>> '{}' FROM variables v WHERE v.name = 'gbhet_pension_sla_account_id' LIMIT 1)
      )
  `);
});
