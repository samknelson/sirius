import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
// Import storage first to avoid the wizard registry initialization cycle.
import { storage } from "../../../../server/storage";
import "../../server/plugins/wizards/plugins/bao-monthly-hours";
import { loadComponentCache } from "../../../../server/services/component/cache";
import { db } from "../../../../server/db";
import { deleteWizardWithAttachments } from "../../../../server/plugins/wizards/attachments";
import { S1_MIGRATED_DELETE_REFUSAL, s1ImportedUpload, uploadLaunchArguments } from "../../shared/s1-imported-upload";

/**
 * A record exactly as the first S1 loader wrote it (provenance marker only,
 * period on the marker, no launchArguments) against the real wizards table:
 * no accepted replacement value can strip its provenance, so deletion stays
 * refused and the Process gate keeps applying.
 */
const marker = { kind: "s1-employer-upload", version: 1, feedNid: 991001, parentNid: 991000, employerNid: 1,
  sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
  year: 2024, month: 3, postComplete: true, reviewComplete: null, fileAvailable: false };
const id = "s1-employer-upload-test-991001";

describe("migrated S1 upload provenance (database)", () => {
  beforeAll(async () => { await loadComponentCache(); });
  beforeEach(async () => {
    // The loader writes provenance with its own SQL; storage refuses it.
    await db.execute(sql`INSERT INTO wizards (id, type, status, data)
      VALUES (${id}, 'bao_monthly_hours', 'completed', ${JSON.stringify({ historicalEmployerUpload: marker })}::jsonb)`);
  });
  afterEach(async () => { await db.execute(sql`DELETE FROM wizards WHERE id = ${id}`); });

  it("keeps provenance through every kind of whole-data replacement", async () => {
    for (const data of [false, 0, "", [], null, { columnMapping: { ssn: "col_0" } }]) {
      const updated = await storage.wizards.update(id, { data } as any);
      expect(updated).toBeTruthy();
      const stored = (await storage.wizards.getById(id))!.data as Record<string, unknown>;
      expect(s1ImportedUpload(stored)).toEqual(marker);
      expect(uploadLaunchArguments(stored)).toMatchObject({ year: 2024, month: 3 });
      if (data && typeof data === "object" && !Array.isArray(data)) {
        expect(stored.columnMapping).toEqual({ ssn: "col_0" });
      }
    }
  });

  it("refuses deleting the record after a replacement attempt", async () => {
    await storage.wizards.update(id, { data: false } as any);
    expect(await deleteWizardWithAttachments(id)).toMatchObject({ deleted: false, blockedReason: S1_MIGRATED_DELETE_REFUSAL });
    expect(await storage.wizards.getById(id)).toBeTruthy();
  });
});
