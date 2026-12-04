import { storage } from "../../storage";
import { fileSystemService } from "./index";
import { inspectContent, isTrusted } from "./serving-policy";
import { isTemplateAsset, AttachmentError } from "../entity-files/template-assets";

/** Authorization belongs to the protected route; no upload path calls this. */
export async function updateFileInlineApproval(id: string, approved: boolean) {
  const file = await storage.files.getById(id);
  if (!file || file.status !== "live") throw new AttachmentError(404, "File not found");
  if (isTemplateAsset(file)) throw new AttachmentError(409, "Published template images are retained and immutable.");
  if (file.entityType === "entity-files:wizard" || file.entityType === "wizard") {
    const { wizardAttachmentMutationRefusal } = await import("../../plugins/wizards/attachments");
    const refusal = await wizardAttachmentMutationRefusal(file.entityId);
    if (refusal) throw new AttachmentError(409, refusal);
  }
  const bytes = await fileSystemService.download(file.fileSystemId, file.storagePath);
  const content = await inspectContent(bytes);
  // This named storage method is wrapped by the ordinary files audit logger:
  // before/after state, actor from the existing effective request context.
  const saved = await storage.files.updateInlineApproval(id, approved, {
    fileSystemId: file.fileSystemId, storagePath: file.storagePath, hash: content.hash,
  });
  if (!saved) throw new AttachmentError(409, "File changed while its content was inspected. Retry with the current file.");
  return { file: saved, isTrusted: isTrusted(saved, content), effectiveMime: content.mime };
}
