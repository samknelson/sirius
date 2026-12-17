import express from "express";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Server } from "node:http";

const mocks = vi.hoisted(() => ({
  entries: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  executeChargePlugins: vi.fn(),
}));
vi.mock("../../server/storage", () => ({
  storage: { ledger: {
    ea: { get: async () => ({ id: "ea-1", accountId: "account", entityType: "worker", entityId: "worker" }) },
    accounts: { get: async () => ({ currencyCode: "USD" }) },
    entries: { getByReference: mocks.entries },
    paymentBatchAssignments: { getBatchIdsByPaymentId: async () => [] },
    payments: {
    get: mocks.get, update: mocks.update, delete: mocks.delete,
    withLocked: (_id: string, fn: () => Promise<unknown>) => fn(),
  } } },
}));
vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAccess: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  checkAccessInline: vi.fn(async () => ({ granted: true })),
}));
vi.mock("../../server/modules/components", () => ({
  requireComponent: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  isComponentEnabled: vi.fn(async () => true),
}));
vi.mock("../../server/storage/transaction-context", () => ({
  getClient: () => ({}),
  runInTransaction: (fn: () => Promise<unknown>) => fn(),
  onAfterCommit: vi.fn(),
  runOutsideTransaction: (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("../../server/plugins/ledger/charge", () => ({
  executeChargePlugins: mocks.executeChargePlugins,
  TriggerType: { PAYMENT_SAVED: "payment_saved" },
}));
vi.mock("../../server/storage/unified-options", () => ({
  createUnifiedOptionsStorage: () => ({ get: async () => ({ currencyCode: "USD" }) }),
}));

import { alterHooks } from "@shared/alter";
const { registerLedgerPaymentRoutes } = await import("../../server/modules/ledger/payments");
let server: Server;
let base: string;
beforeAll(async () => {
  if (!alterHooks.isClosed()) alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
  const app = express();
  app.use(express.json());
  registerLedgerPaymentRoutes(app);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

it("refuses staff clearing a provider-linked pending payment without creating ledger credit", async () => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({
    id: "payment-1", status: "pending",
    details: { paymentAttemptId: "attempt-1", proposedAllocation: [
      { eaId: "ea-1", amount: "100.00", statementYmd: "2026-01-01" },
    ] },
  });
  const response = await fetch(`${base}/api/ledger/payments/payment-1`, {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "cleared", dateCleared: new Date().toISOString() }),
  });
  expect(response.status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.executeChargePlugins).not.toHaveBeenCalled();
});

it("keeps posted S1 history on unchanged PUT, but runs the allocator for native payments", async () => {
  vi.clearAllMocks();
  const proposedAllocation = [{ eaId: "ea-1", amount: "10.00", statementYmd: "2025-07-01" }];
  const payment = { id: "payment-1", ledgerEaId: "ea-1", paymentType: "check", status: "cleared",
    allocated: true, amount: "10.00", dateReceived: null, dateCleared: new Date("2025-08-04T12:00:00Z"),
    details: { source: "s1-migration", s1Nid: 1001, s1StatementMonth: "2025-07", proposedAllocation,
      s1AllocationSnapshot: proposedAllocation } };
  const history = [{ chargePlugin: "s1-import", chargePluginKey: "ar-1", amount: "-10.00",
    date: new Date("2025-08-04T14:00:00Z"), statementYmd: "2025-07-01" }];
  const before = structuredClone(history);
  mocks.entries.mockResolvedValue(history);
  mocks.get.mockResolvedValue(payment);
  mocks.update.mockImplementation(async (id, patch) => ({ ...payment, id, ...patch }));
  mocks.executeChargePlugins.mockImplementation(async () => {
    history.push({ ...history[0], chargePlugin: "payment-simple-allocation" });
    return { notifications: [], totalTransactions: [] };
  });
  const save = (body: unknown) => fetch(`${base}/api/ledger/payments/payment-1`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const response = await save(payment);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ details: payment.details, ledgerNotifications: [] });
  expect(mocks.entries).toHaveBeenCalledWith("payment", payment.id);
  expect(mocks.executeChargePlugins).not.toHaveBeenCalled();
  expect(history).toEqual(before);
  expect(history.reduce((total, entry) => total + Number(entry.amount), 0)).toBe(-10);
  const native = { ...payment, details: { proposedAllocation } };
  mocks.get.mockResolvedValue(native);
  mocks.entries.mockResolvedValue([]);
  expect((await save(native)).status).toBe(200);
  expect(mocks.executeChargePlugins).toHaveBeenCalledOnce();
});
