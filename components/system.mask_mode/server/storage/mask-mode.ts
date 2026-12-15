import { eq, sql } from "drizzle-orm";
import { sessions } from "../../../../shared/schema";
import { defineStorage, getStorage } from "../../../../server/storage/registry";
import { allowInMaintenanceMode } from "../../../../server/storage/maintenance";
import { getClient, onAfterCommit, runInTransaction } from "../../../../server/storage/transaction-context";
import { storageLogger } from "../../../../server/logger";
import { isCacheInitialized, isComponentEnabledSync } from "../../../../server/services/component/cache";
import { MASK_MODE_COMPONENT_ID } from "../../shared/component";
import { readMaskState, type MaskPolicy } from "../../shared/mask-mode";

export interface MaskModeStorage {
  /** Row-locked CAS on the session's maskMode preference; never accepts arbitrary fields. */
  transitionMaskMode(sid: string, expectedRevision: number, mode: "on" | "off"): Promise<MaskPolicy | null>;
  /** Ends screen masking for all active sessions when the component is disabled. */
  clearActiveMaskSessions(): Promise<number>;
}

function sessionUserId(sess: any): string | undefined {
  return sess?.passport?.user?.dbUser?.id ?? undefined;
}

export function createMaskModeStorageImpl(): MaskModeStorage {
  return {
    async transitionMaskMode(sid, expectedRevision, mode) {
      if (isCacheInitialized() && !isComponentEnabledSync(MASK_MODE_COMPONENT_ID)) {
        return null;
      }
      return allowInMaintenanceMode(() => runInTransaction(async () => {
        const client = getClient();
        const rows = await client.execute(sql`
          SELECT sess FROM sessions
          WHERE sid = ${sid} AND expire > now() FOR UPDATE
        `);
        const row = rows.rows[0] as { sess: { maskMode?: unknown; maskModeEpoch?: string; maskModeRevoked?: boolean } } | undefined;
        if (!row) return null;
        const before = readMaskState(row.sess.maskMode);
        if (before.revision !== expectedRevision || before.revision >= Number.MAX_SAFE_INTEGER) return null;
        const after: MaskPolicy = { version: 1, revision: before.revision + 1, mode };
        await client.update(sessions).set({
          sess: sql`jsonb_set(${sessions.sess}::jsonb - 'maskModeRevoked' - 'maskModeEpoch', '{maskMode}', ${JSON.stringify(after)}::jsonb)`,
        }).where(eq(sessions.sid, sid));
        const ownerId = sessionUserId(row.sess);
        const effectiveId = (row.sess as any)?.masqueradeUserId ?? ownerId;
        onAfterCommit(() => storageLogger.info("Screen masking preference changed", {
          module: "privacy",
          operation: "mask_mode_transition",
          user_id: effectiveId,
          host_entity_id: ownerId,
          meta: {
            mode,
            revision: after.revision,
            ...(effectiveId !== ownerId ? { masqueradedBy: ownerId } : {}),
          },
        }));
        return after;
      }));
    },

    async clearActiveMaskSessions(): Promise<number> {
      return allowInMaintenanceMode(async () => {
        const result = await getClient().execute(sql`
          UPDATE sessions SET sess = jsonb_set(
            sess::jsonb - 'maskModeRevoked' - 'maskModeEpoch', '{maskMode}',
            jsonb_build_object('version', 1, 'mode', 'off', 'revision',
              CASE WHEN (sess::jsonb -> 'maskMode' ->> 'revision') ~ '^[0-9]{1,15}$'
              THEN (sess::jsonb -> 'maskMode' ->> 'revision')::bigint + 1 ELSE 1 END))
          WHERE sess::jsonb -> 'maskMode' ->> 'mode' = 'on'
        `);
        return Number(result.rowCount ?? 0);
      });
    },
  };
}

export const maskModeStorage = defineStorage({
  name: "maskMode",
  build: () => createMaskModeStorageImpl(),
});

export function createMaskModeStorage(): MaskModeStorage {
  return getStorage(maskModeStorage);
}
