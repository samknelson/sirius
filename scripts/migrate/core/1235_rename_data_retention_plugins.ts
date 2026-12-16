import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";
import { logger } from "../../../server/logger";

const SERVICE = "migration-1235";

interface RetentionPluginRename {
  oldId: string;
  newId: string;
  oldName: string;
  newName: string;
}

const RENAMES: readonly RetentionPluginRename[] = [
  {
    oldId: "delete-expired-flood-events",
    newId: "flood-events",
    oldName: "Delete Expired Flood Events",
    newName: "Flood Events",
  },
  {
    oldId: "delete-expired-hfe",
    newId: "dispatch-hfe",
    oldName: "Delete Expired HFE Entries",
    newName: "Dispatch HFE",
  },
  {
    oldId: "delete-old-cron-logs",
    newId: "cron-logs",
    oldName: "Delete Old Cron Logs",
    newName: "Cron Logs",
  },
  {
    oldId: "edls-sheet-snapshots",
    newId: "edls-sheet-snapshots",
    oldName: "Delete Old EDLS Sheet Snapshots",
    newName: "EDLS Sheet Snapshots",
  },
  {
    oldId: "delete-old-processes",
    newId: "process-registry",
    oldName: "Process Registry Retention",
    newName: "Process Registry",
  },
  {
    oldId: "delete-old-session-history",
    newId: "session-history",
    oldName: "Session History Retention",
    newName: "Session History",
  },
  {
    oldId: "delete-expired-reports",
    newId: "reports",
    oldName: "Delete Expired Reports",
    newName: "Reports",
  },
  {
    oldId: "dispatch-eba-cleanup",
    newId: "dispatch-eba",
    oldName: "Dispatch EBA Cleanup",
    newName: "Dispatch EBA",
  },
  {
    oldId: "log-entries",
    newId: "system-logs",
    oldName: "Log entries",
    newName: "System Logs",
  },
];

/**
 * Rename the nine data-retention plugin_configs rows to concise, domain-focused
 * plugin IDs and default display names while preserving each row's enabled
 * flag, settings (`data`), ordering, and any operator-customized display name.
 *
 * Transactional and idempotent:
 * - Guards each plugin_id rename with `NOT EXISTS` against the target
 *   `(plugin_kind, plugin_id)` so it never violates `plugin_configs_singleton_uniq`.
 * - Updates `name` only when it is NULL or still matches the previous default.
 * - Updates the display name for `edls-sheet-snapshots`, whose plugin_id is unchanged.
 */
export async function up(): Promise<void> {
  await db.transaction(async (tx) => {
    let renamedCount = 0;
    let displayNameUpdatedCount = 0;

    for (const { oldId, newId, oldName, newName } of RENAMES) {
      if (oldId === newId) {
        const res = await tx.execute(sql`
          UPDATE plugin_configs
          SET name = ${newName}
          WHERE plugin_kind = 'data-retention'
            AND plugin_id = ${newId}
            AND (name IS NULL OR name = ${oldName})
        `);
        displayNameUpdatedCount += res.rowCount ?? 0;
        continue;
      }

      const res = await tx.execute(sql`
        UPDATE plugin_configs
        SET
          plugin_id = ${newId},
          name = CASE
            WHEN name IS NULL OR name = ${oldName} THEN ${newName}
            ELSE name
          END
        WHERE plugin_kind = 'data-retention'
          AND plugin_id = ${oldId}
          AND NOT EXISTS (
            SELECT 1
            FROM plugin_configs existing
            WHERE existing.plugin_kind = 'data-retention'
              AND existing.plugin_id = ${newId}
          )
      `);
      renamedCount += res.rowCount ?? 0;
    }

    logger.info("Migrated data-retention plugin_configs to domain-focused names", {
      service: SERVICE,
      renamedCount,
      displayNameUpdatedCount,
    });
  });
}

const migration: Migration = {
  version: 1235,
  name: "rename_data_retention_plugins",
  description:
    "Rename data-retention plugin_configs plugin_id values and default display names to concise domain names while preserving operator settings and custom names.",
  up,
};

registerMigration(migration);

export default migration;
