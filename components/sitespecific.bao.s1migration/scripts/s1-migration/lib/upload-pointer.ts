/**
 * The upload pointer of a migrated S1 employer upload: `data.uploadedFileId`,
 * `data.fileName` and the Upload → Map step move. Owned by the S1 file
 * loader, and only until S2 work starts on the record (the handoff rule
 * shared with the employer-wizard loader). Counts, extensions and outcomes
 * only — never names.
 */
import { sql } from "drizzle-orm";
import { getClient } from "../../../../../server/storage/transaction-context";
import { migratedUploadHandedOff } from "../../../server/plugins/system/oneoff/plugins/s1-migration/employer-wizards";
import { s1ImportedUpload } from "../../../../sitespecific.bao/shared/s1-imported-upload";
import { FEED_UPLOAD_MIME_TYPES } from "../../../../../shared/feed-upload-mime";
import { feedUploadMapMetadata } from "../../../../../server/plugins/wizards/feed-upload-rows";

export interface UploadPointerCounts {
  set: number;
  moved: number;
  already: number;
  cleared: number;
  /** Current files of records S2 already owns (pointer left alone). */
  s2_owned: number;
  /** S1 changed the current file of a record S2 already owns. */
  s2_owned_file_changed: number;
  /** Current files the Upload step would refuse, by extension. */
  file_not_runnable: Record<string, number>;
}
export function emptyUploadPointerCounts(): UploadPointerCounts {
  return { set: 0, moved: 0, already: 0, cleared: 0, s2_owned: 0, s2_owned_file_changed: 0, file_not_runnable: {} };
}
export const fileExtension = (name: string) => /\.([a-z0-9]{1,10})$/i.exec(name)?.[1].toLowerCase() ?? "(none)";
export const isRunnableUploadMime = (mime: string) => FEED_UPLOAD_MIME_TYPES.includes(mime.toLowerCase());

/** Step data prepared against a previous file; stale once the file moves. */
const FILE_DERIVED_KEYS = ["columnCount", "previewRows", "totalRows", "columnMapping", "hasHeaders",
  "validationResults", "verifyNewWorkers", "newWorkerDecisions", "previewResults"];

export type UploadPointerOutcome = "set" | "moved" | "already" | "cleared" | "not_runnable" | "s2_owned";

/**
 * Point the wizard at the feed's S1 current file. MUST run inside the same
 * transaction, and under the same `wizard-attachments:<id>` lock, as the
 * attachment it names. `created` = the attachment was created in this
 * transaction (S1's current file changed). `readBytes` is called only when
 * the Map metadata (column count, preview rows, row total — what the Upload
 * step stores) must be prepared; a file that cannot be parsed fails the write.
 */
export async function setMigratedUploadPointer(input: {
  wizardId: string; feedNid: number; fileId: string; fileName: string; mimeType: string; created: boolean;
  readBytes: () => Promise<Buffer>;
}, counts: UploadPointerCounts): Promise<UploadPointerOutcome> {
  const client = getClient();
  const [wizard] = (await client.execute(sql`SELECT id, status, current_step, data FROM wizards
    WHERE id = ${input.wizardId} FOR UPDATE`) as unknown as {
      rows: { id: string; status: string; current_step: string | null; data: Record<string, any> | null }[] }).rows;
  if (!wizard || wizard.status === "deleting" || s1ImportedUpload(wizard.data)?.feedNid !== input.feedNid) {
    throw new Error("wizard_owner_changed");
  }
  if (await migratedUploadHandedOff(wizard, input.feedNid)) {
    counts.s2_owned++;
    if (input.created) counts.s2_owned_file_changed++;
    return "s2_owned";
  }
  const data: Record<string, any> = { ...(wizard.data ?? {}) };
  const write = (step: string) => client.execute(sql`UPDATE wizards SET data = ${JSON.stringify(data)}::jsonb,
    current_step = ${step} WHERE id = ${wizard.id}`);
  const step = wizard.current_step == null || wizard.current_step === "upload" ? "map" : wizard.current_step;
  const prepared = typeof data.columnCount === "number" && Array.isArray(data.previewRows);
  const moved = data.uploadedFileId != null && data.uploadedFileId !== input.fileId;
  let metadata: ReturnType<typeof feedUploadMapMetadata> | null = null;
  let runnable = isRunnableUploadMime(input.mimeType);
  if (runnable && (moved || !prepared || data.uploadedFileId !== input.fileId)) {
    // A file the Upload step's parser refuses is treated like any other
    // non-runnable file: attached, never set.
    try { metadata = feedUploadMapMetadata(await input.readBytes(), input.mimeType.toLowerCase()); }
    catch { runnable = false; }
  }
  if (!runnable) {
    const ext = fileExtension(input.fileName);
    counts.file_not_runnable[ext] = (counts.file_not_runnable[ext] ?? 0) + 1;
    // Attached, but not set: the wizard opens at Upload with no file.
    if (data.uploadedFileId == null && wizard.current_step === "upload") return "not_runnable";
    if (data.uploadedFileId != null) for (const key of FILE_DERIVED_KEYS) delete data[key];
    delete data.uploadedFileId; delete data.fileName;
    await write("upload");
    counts.cleared++;
    return "cleared";
  }
  if (data.uploadedFileId === input.fileId && data.fileName === input.fileName && step === wizard.current_step && prepared) {
    counts.already++;
    return "already";
  }
  if (moved) for (const key of FILE_DERIVED_KEYS) delete data[key];
  if (metadata) Object.assign(data, metadata);
  data.uploadedFileId = input.fileId;
  data.fileName = input.fileName;
  await write(step);
  if (moved) counts.moved++; else counts.set++;
  return moved ? "moved" : "set";
}
