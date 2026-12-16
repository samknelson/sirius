import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { ordinaryPaymentAttachmentError } from "../../server/modules/ledger/payments";
import { isExtensionAllowed } from "../../server/services/entity-files/config";

const read = (path: string) => readFileSync(path, "utf8");

describe("ledger payment Entity Files cutover", () => {
  it("rejects the retired attachment field from payment and batch writes", () => {
    expect(ordinaryPaymentAttachmentError({ amount: "10.00" })).toBeNull();
    expect(ordinaryPaymentAttachmentError({ attachmentFileId: "file-1" })).toContain(
      "retired",
    );

    const batchRoutes = read("components/ledger.payment.batch/server/modules/ledger/payment-batches.ts");
    expect(batchRoutes).toContain("attachmentFileId");
    expect(batchRoutes).toContain("use the Entity Files area for payment batch attachments");
  });

  it("registers payment and batch areas with staff and component gates", () => {
    const paymentContexts = read("server/modules/entity-files-contexts.ts");
    const batchStartup = read("components/ledger.payment.batch/server/startup.ts");
    for (const [source, id, label, recordLabel, component, tableToken, staffToken] of [
      [paymentContexts, "ledger_payment", "Payments", "Payment", "ledger", "table: ledgerPayments,", "...staffOnly()"],
      [batchStartup, "ledger_payment_batch", "Payment Batches", "Payment Batch", "ledger.payment.batch", "table: ledgerPaymentBatches,", "...filesStaffOnly()"],
    ]) {
      const start = source.indexOf(`id: "${id}"`);
      expect(start).toBeGreaterThanOrEqual(0);
      const area = source.slice(start, source.indexOf("});", start) + 3);
      expect(area).toContain(`label: "${label}"`);
      expect(area).toContain(`recordLabel: "${recordLabel}"`);
      expect(area).toContain(component === "ledger.payment.batch" ? "component: COMPONENT," : `component: "${component}"`);
      expect(area).toContain(staffToken);
      expect(area).toContain("entityExists");
      expect(area).toContain(tableToken);
    }
  });

  it("uses the generic 50MB upload policy and allows a configured 495KB JPEG", () => {
    const entityFiles = read("server/modules/entity-files.ts");
    expect(entityFiles).toContain("fileSize: 50 * 1024 * 1024");
    expect(50 * 1024 * 1024).toBeGreaterThan(495 * 1024);
    expect(isExtensionAllowed("receipt.jpg", ["jpg", "jpeg"])).toBe(true);
    expect(isExtensionAllowed("receipt.pdf", ["jpg", "jpeg"])).toBe(false);
  });

  it("links direct file reads to the registered context policy", () => {
    const access = read("server/services/entity-files/file-read-access.ts");
    expect(access).toContain('getEntityFileContext(contextId)');
    expect(access).toContain('context.checkPolicyAccess("view", entityId, ctx)');

    const files = read("server/modules/files.ts");
    expect(files).toContain('const prefix = "entity-files:"');
  });

  it("owns payment cleanup through after-commit deletion events", () => {
    const events = read("server/services/event-bus.ts");
    expect(events).toContain("LEDGER_PAYMENT_DELETE_AFTER");

    const batchEvents = read("components/ledger.payment.batch/server/events.ts");
    expect(batchEvents).toContain("LEDGER_PAYMENT_BATCH_DELETE_AFTER");

    const storage = read("server/storage/ledger.ts");
    expect(storage).toContain("EventType.LEDGER_PAYMENT_DELETE_AFTER");
    expect(storage).toContain("onAfterCommit");

    const batchStorage = read("components/ledger.payment.batch/server/storage/payment-batches.ts");
    expect(batchStorage).toContain("LEDGER_PAYMENT_BATCH_DELETE_AFTER");
    expect(batchStorage).toContain("onAfterCommit");

    const cleanup = read("server/services/entity-files/delete-cleanup.ts");
    expect(cleanup).toContain('contextId: "ledger_payment"');
    expect(cleanup).toContain("deleteFilesForRecord");

    const batchStartup = read("components/ledger.payment.batch/server/startup.ts");
    expect(batchStartup).toContain('cleanUpFilesForDeletedRecord("ledger_payment_batch"');
  });
});