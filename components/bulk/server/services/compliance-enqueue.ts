import { alterHooks } from "@shared/alter";
import { complianceEnqueueHook } from "../../../../server/modules/employer-compliance";
import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { insertBulkMessageSchema } from "../../shared/schema/bulk/schema";
import { createBulkParticipantStorage } from "../storage/bulk/participants";
import { enqueueBulkRecipients } from "../modules/bulk/enqueue-recipients";
import { applyEnqueueTemplates, resolveEnqueueTemplates, BulkEnqueueError } from "./bulk-enqueue-templates";
import { extendComplianceSnapshot } from "./compliance-enqueue-snapshot";

export function registerComplianceEnqueue() {
  alterHooks.register(complianceEnqueueHook, {
    id: "bulk.compliance-enqueue", component: "bulk", priority: 0, metadata: {},
    description: "Lock and extend a compliance message without replacing its saved report",
    alter: async (previous, { input, snapshot, employerIds, contactIds }) => {
      if (previous) throw new Error("Compliance enqueue already handled");
      const { name, medium, bulkMessageId, templateIds } = input;
      try {
        if (bulkMessageId !== undefined && (typeof bulkMessageId !== "string" || !bulkMessageId.trim())) {
          throw new BulkEnqueueError("bulkMessageId must be a non-empty string", 400);
        }
        const parsed = insertBulkMessageSchema.safeParse({ name, medium, status: "draft" });
        if (bulkMessageId === undefined && !parsed.success) throw new BulkEnqueueError("Validation failed", 400);
        const { bulk, participantsCreated, participantsSkipped } = await runInTransaction(async () => {
          const existing = typeof bulkMessageId === "string" ? await storage.bulkMessages.getByIdForUpdate(bulkMessageId) : undefined;
          if (bulkMessageId && !existing) throw new BulkEnqueueError("Bulk message not found", 404);
          if (existing && (existing.status !== "draft" || await storage.bulkParticipants.hasNonPendingForMessage(existing.id))) {
            throw new BulkEnqueueError("Choose a draft whose delivery has not started", 409);
          }
          const data = (existing?.data ?? {}) as Record<string, unknown>;
          const complianceReport = extendComplianceSnapshot(data.complianceReport, snapshot, employerIds);
          if (existing) {
            const recipients = await storage.bulkParticipants.getByMessageId(existing.id);
            if (recipients.some(recipient => !complianceReport.employerByContact[recipient.contactId])) {
              throw new BulkEnqueueError("This message has recipients without employer report context. Choose another draft or create a new one.", 409);
            }
          }
          const templates = await resolveEnqueueTemplates(storage, templateIds, existing?.medium ?? (parsed.success ? parsed.data.medium : []));
          const bulk = existing
            ? await storage.bulkMessages.update(existing.id, { data: { ...data, complianceReport } })
            : await storage.bulkMessages.create({
                ...insertBulkMessageSchema.parse({ name, medium, status: "draft" }), data: { complianceReport },
              });
          if (!bulk) throw new BulkEnqueueError("Bulk message no longer exists", 404);
          await applyEnqueueTemplates(storage, bulk, templates);
          return { bulk, ...await enqueueBulkRecipients(createBulkParticipantStorage(), bulk, contactIds) };
        });
        return {
          bulkMessageId: bulk.id, participantsCreated, participantsSkipped,
          participantsExpected: contactIds.length * bulk.medium.length, participantFailures: 0,
        };
      } catch (error) {
        if (error instanceof BulkEnqueueError) return { error: { message: error.message, status: error.status } };
        throw error;
      }
    },
  });
}
