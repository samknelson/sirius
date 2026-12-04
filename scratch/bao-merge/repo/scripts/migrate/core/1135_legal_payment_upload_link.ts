import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";
import { storage } from "../../../server/storage";
import { logger } from "../../../server/logger";

/**
 * Link Legal upload payments to the wizard that created them.
 *
 * Deployments published through Replit receive this DDL from the Publish
 * schema diff, so the column and constraint usually already exist and this is
 * a no-op there. Deployments that rely on boot-time migrations (no Publish
 * diff) have neither, so create them here. A new nullable column cannot
 * collide with existing rows, and the constraint is added only when absent.
 * The final verification is the same check the payment storage applies.
 */
registerMigration({
  version: 1135,
  name: "legal_payment_upload_link",
  description: "Add and verify the unique Legal upload payment linkage (upload_wizard_id, ledger_ea_id)",
  up: async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        ALTER TABLE ledger_payments ADD COLUMN IF NOT EXISTS upload_wizard_id varchar
      `);
      const existing = await tx.execute(sql`
        SELECT 1 FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND t.relname = 'ledger_payments'
          AND c.conname = 'ledger_payment_upload_ea_unique'
      `);
      if (existing.rows.length === 0) {
        await tx.execute(sql`
          ALTER TABLE ledger_payments
          ADD CONSTRAINT ledger_payment_upload_ea_unique UNIQUE (upload_wizard_id, ledger_ea_id)
        `);
        logger.info("Added ledger_payment_upload_ea_unique", { service: "migration-1135" });
      }
    });
    await storage.ledger.payments.verifyUploadLinkSchema();
  },
});
