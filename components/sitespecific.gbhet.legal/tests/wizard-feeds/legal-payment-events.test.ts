import { beforeAll, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  handlers: new Map<string, (payload: any) => Promise<void>>(),
  afterCommit: [] as Array<() => void>,
  execute: vi.fn(), emit: vi.fn(),
}));
vi.mock("../../../../server/storage/index", () => ({ storage: { ledger: {
  ea: { get: async () => ({ id: "ea", accountId: "account", entityType: "employer", entityId: "employer" }) },
  entries: { getByReference: async () => [] },
} } }));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} }, createUnifiedOptionsStorage: () => ({}) , createUnifiedOptionsStorageImpl: () => ({}) }));
vi.mock("../../../../server/services/access-policy-evaluator", () => ({ checkAccessInline: vi.fn(), requireAccess: vi.fn() }));
vi.mock("../../../../server/modules/components", () => ({ requireComponent: vi.fn() }));
vi.mock("../../../../server/plugins/ledger/charge/index", () => ({
  executeChargePlugins: state.execute, TriggerType: { PAYMENT_SAVED: "payment_saved" },
}));
vi.mock("../../../../server/plugins/ledger/charge/executor", () => ({ executeChargePlugins: state.execute }));
vi.mock("../../../../server/plugins/ledger/charge/execution-observer", () => ({ reportChargeResult: vi.fn() }));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({
  onAfterCommit: (callback: () => void) => state.afterCommit.push(callback),
  runOutsideTransaction: (callback: () => void) => callback(),
}));
vi.mock("../../../../server/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../../server/services/event-bus", () => ({
  EventType: {
    PAYMENT_SAVED: "payment.saved", PARTICIPANT_SAVED: "participant.saved",
    HOURS_SAVED: "hours.saved", CRON: "cron",
  },
  eventBus: {
    getHandlerCount: () => state.handlers.size,
    on: ({ event, handler }: any) => state.handlers.set(event, handler),
    emit: async (event: string, payload: any) => {
      state.emit(event, payload);
      await state.handlers.get(event)?.(payload);
    },
  },
}));
import { triggerPaymentChargePlugins } from "../../../../server/modules/ledger/payments";
import * as chargeListeners from "../../../../server/plugins/ledger/charge/listener";
import { eventBus, EventType } from "../../../../server/services/event-bus";
beforeAll(() => {
  chargeListeners.registerParticipantChargeListener();
});
beforeEach(() => {
  state.handlers.delete("payment.saved");
  state.afterCommit = []; state.emit.mockClear();
  state.execute.mockReset().mockResolvedValue({ executed: [], notifications: [], totalTransactions: [] });
});
it("exposes only the participation listener, never a broad billing registration", () => {
  expect(Object.keys(chargeListeners)).toEqual(["registerParticipantChargeListener"]);
  expect([...state.handlers.keys()]).toEqual(["participant.saved"]);
});
it.each([false, true])("reconciles inline and publishes an observational saved event (allocation: %s)", async allocation => {
  const observed = vi.fn();
  state.handlers.set("payment.saved", observed);
  const receipt = {
    id: "original-receipt", amount: "100.00", status: "cleared", ledgerEaId: "ea",
    paymentType: "check", dateReceived: null, dateCleared: null, memo: null,
    details: allocation ? { proposedAllocation: [{ eaId: "ea", amount: "100.00", statementYmd: "" }] } : {},
  } as any;
  await triggerPaymentChargePlugins(receipt);
  expect(state.execute).toHaveBeenCalledTimes(1);
  expect(state.emit).not.toHaveBeenCalled(); // Still inside the receipt transaction.
  state.afterCommit.forEach(callback => callback());
  await Promise.resolve();
  expect(state.emit).toHaveBeenCalledWith("payment.saved", expect.objectContaining({ paymentId: receipt.id, chargesHandled: true }));
  expect(observed).toHaveBeenCalledTimes(1);
  expect(state.execute).toHaveBeenCalledTimes(1);
});
it("does not turn unowned hours, payment or cron events into billing instructions", async () => {
  await eventBus.emit(EventType.HOURS_SAVED, { hoursId: "hours" } as any);
  await eventBus.emit(EventType.PAYMENT_SAVED, { paymentId: "legacy", status: "cleared" } as any);
  await eventBus.emit(EventType.CRON, { jobId: "job" } as any);
  expect(state.execute).not.toHaveBeenCalled();
});
it("does not start another billing run while inline reconciliation is still pending", async () => {
  let release!: () => void;
  let started!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const executing = new Promise<void>(resolve => { started = resolve; });
  state.execute.mockImplementationOnce(async () => {
    started();
    await pending;
    return { executed: [], notifications: [], totalTransactions: [] };
  });
  const saving = triggerPaymentChargePlugins({
    id: "receipt", amount: "100.00", status: "cleared", ledgerEaId: "ea",
    paymentType: "check", details: {},
  } as any);
  await executing;
  try {
    // Deliberately unmarked: absence of chargesHandled is not authority to bill.
    await eventBus.emit(EventType.PAYMENT_SAVED, { paymentId: "receipt" } as any);
    expect(state.execute).toHaveBeenCalledTimes(1);
  } finally {
    release();
    await saving;
  }
  state.afterCommit.forEach(callback => callback());
  expect(state.execute).toHaveBeenCalledTimes(1);
});
