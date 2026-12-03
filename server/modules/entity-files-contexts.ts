import type { Request } from "express";
import { storage } from "../storage";
import { workers, employers, trustProviders, letterTemplates, wizards, ledgerPayments } from "@shared/schema";
import { bulkMessages } from "@shared/schema/bulk/schema";
import { ledgerPaymentBatches } from "@shared/schema/ledger/payment-batch/schema";
import { buildContext, checkAccess } from "../services/access-policy-evaluator";
import { checkWizardRecordAccess } from "../plugins/wizards/entity-access";
import { isComponentEnabled } from "./components";
import {
  registerEntityFileContext,
  type EntityFileContext,
} from "../services/entity-files/registry";

/**
 * Registrations for the generic entity-files framework.
 *
 * Every registration here is a code registration only: attachment rows live
 * in the shared `entity_files` table keyed by the context id, and the
 * directory token `:entity-id` is framework-supplied. Adding another area is
 * another entry in this file plus operator configuration under
 * Config → Entity Files — no table, no migration, no storage namespace.
 */

/**
 * Both access callbacks for a staff-only area. `checkAccess` gates the
 * /api/entity-files routes; `checkPolicyAccess` gates file downloads through
 * the `file.read` policy. They MUST stay exactly as strict as each other,
 * which is why they are built here as a pair rather than declared twice.
 */
export function staffOnly(): Pick<EntityFileContext, "checkAccess" | "checkPolicyAccess"> {
  return {
    async checkAccess(_verb, _entityId, req: Request): Promise<boolean> {
      const context = await buildContext(req);
      const result = await checkAccess("staff", context.user);
      return result.granted;
    },
    async checkPolicyAccess(_verb, _entityId, ctx): Promise<boolean> {
      return ctx.checkPolicy("staff");
    },
  };
}

export function registerEntityFileContexts(): void {
  registerEntityFileContext({
    id: "letter_template",
    table: letterTemplates,
    label: "Letter Templates",
    recordLabel: "Letter Template",
    publishedAsset: true,
    async entityExists(id) { return Boolean(await storage.letterTemplates.get(id)); },
    ...staffOnly(),
  });
  registerEntityFileContext({
    id: "worker_public",
    table: workers,
    label: "Workers Public Files",
    recordLabel: "Worker",
    publishedAsset: true,
    async entityExists(id) { return Boolean(await storage.workers.getWorker(id)); },
    ...staffOnly(),
  });
  registerEntityFileContext({
    id: "bulk_message",
    table: bulkMessages,
    label: "Bulk Messages",
    recordLabel: "Bulk Message",
    component: "bulk",
    publishedAsset: true,
    async entityExists(id) { return Boolean(await storage.bulkMessages.getById(id)); },
    async checkAccess(_verb, id, req) {
      const ctx = await buildContext(req);
      return (await checkAccess("bulk.edit", ctx.user, id)).granted;
    },
    async checkPolicyAccess(_verb, id, ctx) {
      return ctx.checkPolicy("bulk.edit", id);
    },
  });
  registerEntityFileContext({
    id: "wizard",
    table: wizards,
    label: "Wizards",
    recordLabel: "Wizard",
    async entityExists(id) { return Boolean(await storage.wizards.getById(id)); },
    async checkAccess(_verb, id, req) {
      const context = await buildContext(req);
      return (await checkWizardRecordAccess(id, async (policy, entityId) =>
        (await checkAccess(policy, context.user, entityId)).granted,
        (componentId) => isComponentEnabled(componentId))).ok;
    },
    async checkPolicyAccess(_verb, id, ctx) {
      return (await checkWizardRecordAccess(id, (policy, entityId) =>
        ctx.checkPolicy(policy, entityId),
        (componentId) => ctx.isComponentEnabled(componentId))).ok;
    },
  });
  // Workers — staff-only, matching the worker Notes/Logs tabs.
  registerEntityFileContext({
    id: "worker",
    table: workers,
    label: "Workers",
    recordLabel: "Worker",
    async entityExists(entityId: string): Promise<boolean> {
      return Boolean(await storage.workers.getWorker(entityId));
    },
    ...staffOnly(),
  });

  // Employers — staff-only, matching the employer Notes/Logs tabs.
  registerEntityFileContext({
    id: "employer",
    table: employers,
    label: "Employers",
    recordLabel: "Employer",
    async entityExists(entityId: string): Promise<boolean> {
      return Boolean(await storage.employers.getEmployer(entityId));
    },
    ...staffOnly(),
  });

  // Trust providers — staff-only, and hidden while `trust.providers` is off.
  registerEntityFileContext({
    id: "trust_provider",
    table: trustProviders,
    label: "Trust Providers",
    recordLabel: "Trust Provider",
    component: "trust.providers",
    async entityExists(entityId: string): Promise<boolean> {
      return Boolean(await storage.trustProviders.getTrustProvider(entityId));
    },
    ...staffOnly(),
  });

  // Ledger payments — staff-only and hidden with the ledger component.
  registerEntityFileContext({
    id: "ledger_payment",
    table: ledgerPayments,
    label: "Payments",
    recordLabel: "Payment",
    component: "ledger",
    async entityExists(entityId: string): Promise<boolean> {
      return Boolean(await storage.ledger.payments.get(entityId));
    },
    ...staffOnly(),
  });

  // Payment batches — staff-only and hidden with the payment-batch component.
  registerEntityFileContext({
    id: "ledger_payment_batch",
    table: ledgerPaymentBatches,
    label: "Payment Batches",
    recordLabel: "Payment Batch",
    component: "ledger.payment.batch",
    async entityExists(entityId: string): Promise<boolean> {
      return Boolean(await storage.ledger.paymentBatches.get(entityId));
    },
    ...staffOnly(),
  });
}
