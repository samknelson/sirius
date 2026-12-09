// Financial regression: a single participation save must have one billing owner.
// All writes below are in-memory; no database or component settings are changed.
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Express } from "express";

const f = vi.hoisted(() => ({
  enabled: new Set<string>(),
  search: vi.fn(), execute: vi.fn(), entries: vi.fn(), register: vi.fn(),
  create: vi.fn(), update: vi.fn(), remove: vi.fn(), observed: vi.fn(),
  participant: {
    id: "00000000-0000-4000-8000-000000000001",
    eventId: "00000000-0000-4000-8000-000000000002",
    contactId: "00000000-0000-4000-8000-000000000003",
    role: "participant", status: "registered",
  },
}));
vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../server/modules/components", () => ({
  isComponentEnabled: async (id: string) => f.enabled.has(id),
  requireComponent: (id: string) => (_req: any, res: any, next: any) =>
    f.enabled.has(id) ? next() : res.sendStatus(403),
}));
vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAccess: () => (req: any, res: any, next: any) =>
    req.headers["x-test-admin"] ? next() : res.sendStatus(403),
}));
vi.mock("../../server/services/participant-worker-facts", () => ({
  participantWorkerFacts: async () => ({ isSteward: true }),
}));
vi.mock("../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({ get: async () => ({ category: "public" }) }),
  createUnifiedOptionsStorageImpl: () => ({ get: async () => ({ category: "public" }) }),
}));
vi.mock("../../server/modules/event-categories", () => ({
  validateParticipantRole: () => true, validateParticipantStatus: () => true,
}));
vi.mock("../../server/storage", () => ({
  storage: {
    events: { get: async () => ({ id: f.participant.eventId, eventTypeId: "type" }) },
    workers: { getWorkerByContactId: async () => ({ id: "worker" }) },
    eventParticipants: {
      getByEventAndContact: async () => undefined,
      get: async () => f.participant,
      create: f.create, update: f.update, delete: f.remove,
    },
    pluginConfigs: { search: f.search },
    ledger: {
      ea: { getOrCreate: async () => ({ id: "ea" }) },
      entries: { bulkCreate: f.entries },
    },
  },
}));
vi.mock("../../server/storage/database", () => ({ storage: {} }));
vi.mock("../../server/plugins/ledger/charge/registry", () => {
  const plugin = {
    metadata: { id: "attendance" }, canHandle: () => true, execute: f.execute,
  };
  return {
    getEnabledChargePluginsByTrigger: async () => [plugin],
    getChargePlugin: () => plugin,
    isChargePluginEnabled: async () => true,
    getAllEnabledChargePlugins: async () => [{ metadata: plugin.metadata }],
    registerChargePlugin: f.register,
  };
});

import { registerEventsRoutes } from "../../server/modules/events";
import { eventBus, EventType } from "../../server/services/event-bus";
import { registerParticipantChargeListener } from "../../server/plugins/ledger/charge/listener";
import { executeChargePlugins } from "../../server/plugins/ledger/charge/executor";
import { TriggerType } from "../../server/plugins/ledger/charge/types";

const routes = new Map<string, Function[]>();
beforeAll(() => {
  registerParticipantChargeListener();
  registerParticipantChargeListener(); // Startup reentry must not duplicate the consumer.
  eventBus.on({
    name: "test:participation-observer", description: "Represents a non-billing consumer",
    event: EventType.PARTICIPANT_SAVED, handler: async payload => { f.observed(payload); },
  });
  const app = Object.fromEntries(["get", "post", "patch", "delete", "put"].map(method => [
    method, (path: string, ...handlers: Function[]) => { routes.set(`${method.toUpperCase()} ${path}`, handlers); },
  ])) as unknown as Express;
  registerEventsRoutes(app, (_req: any, _res: any, next: any) => next(), () => {});
});
beforeEach(() => {
  vi.clearAllMocks();
  f.enabled = new Set(["event", "ledger"]);
  f.create.mockResolvedValue(f.participant);
  f.update.mockImplementation(async (_id, changes) => ({ ...f.participant, ...changes }));
  f.search.mockResolvedValue([{
    config: { id: "config", pluginId: "attendance", enabled: true, data: {} },
    subsidiary: { scope: "global", account: "account" },
  }]);
  f.execute.mockImplementation(async () => ({
    success: true, transactions: [{
      entityType: "worker", entityId: "worker", accountId: "account",
      amount: "-1.00", description: "Attendance", chargePlugin: "attendance",
      chargePluginKey: "config:participant", chargePluginConfigId: "config",
      transactionDate: new Date("2026-12-05T12:00:00Z"),
    }],
  }));
  f.entries.mockResolvedValue({ id: "entry" });
});

async function request(method: string, suffix: string, body?: object, admin = true) {
  const path = suffix === "register" ? "/api/events/:id/register" : "/api/events/:eventId/participants/:participantId";
  const handlers = routes.get(`${method} ${path}`);
  if (!handlers) throw new Error(`Route not registered: ${method} ${path}`);
  const req = {
    params: { id: f.participant.eventId, eventId: f.participant.eventId, participantId: f.participant.id },
    headers: admin ? { "x-test-admin": "yes" } : {}, body: body ?? {},
  };
  const response = {
    statusCode: 200,
    get ok() { return this.statusCode < 400; },
    status(code: number) { this.statusCode = code; return this; },
    sendStatus(code: number) { this.statusCode = code; return this; },
    json: vi.fn(), send: vi.fn(),
  };
  for (const handler of handlers) {
    let next = false;
    await handler(req, response, () => { next = true; });
    if (!next) break;
  }
  // Route publication is fire-and-forget; bound the wait and observe its consumer.
  if (response.ok) await vi.waitFor(() => expect(f.observed).toHaveBeenCalledOnce(), { timeout: 1000 });
  return response;
}

it.each([
  ["POST", "register", { contactId: f.participant.contactId, role: "participant", status: "registered" }, 201],
  ["PATCH", `participants/${f.participant.id}`, { status: "attended" }, 200],
  ["DELETE", `participants/${f.participant.id}`, undefined, 204],
] as const)("publishes %s once and bills only through the Ledger listener", async (method, suffix, body, status) => {
  const response = await request(method, suffix, body);
  expect(response.statusCode).toBe(status);
  await vi.waitFor(() => expect(f.entries).toHaveBeenCalledOnce());
  expect(f.execute).toHaveBeenCalledOnce();
  expect(f.observed.mock.calls[0][0].status).toBe(method === "DELETE" ? null : body?.status);
});

it.each(["POST", "PATCH", "DELETE"])("keeps Events-only %s and other consumers working with retained charge configs", async method => {
  f.enabled.delete("ledger");
  const suffix = method === "POST" ? "register" : `participants/${f.participant.id}`;
  const response = await request(method, suffix, method === "DELETE" ? undefined : {
    contactId: f.participant.contactId, role: "participant", status: "attended",
  });
  expect(response.ok).toBe(true);
  expect(f.search).not.toHaveBeenCalled();
  expect(f.execute).not.toHaveBeenCalled();
  expect(f.entries).not.toHaveBeenCalled();
});

it("keeps Ledger-only participant triggers inert before looking up retained configs", async () => {
  f.enabled.delete("event");
  const result = await executeChargePlugins({
    trigger: TriggerType.PARTICIPANT_SAVED, ...f.participant, participantId: f.participant.id,
    eventTypeId: "type", workerId: "worker", isSteward: true,
  });
  expect(result.totalTransactions).toEqual([]);
  expect(f.search).not.toHaveBeenCalled();
  expect((await request("POST", "register", {}, true)).statusCode).toBe(403);
});

it("does not turn off ordinary Ledger execution when Events is disabled", async () => {
  f.enabled.delete("event");
  await executeChargePlugins({ trigger: TriggerType.CRON, timestamp: new Date(), jobName: "test", schedule: "*" } as any);
  expect(f.execute).toHaveBeenCalledOnce();
  expect(f.entries).toHaveBeenCalledOnce();
});

it("preserves authorization before writes or notifications", async () => {
  expect((await request("POST", "register", {}, false)).statusCode).toBe(403);
  expect(f.create).not.toHaveBeenCalled();
  expect(f.observed).not.toHaveBeenCalled();
  expect(f.entries).not.toHaveBeenCalled();
});

it("gates the actual attendance plugin's offer and configuration through all its requirements", async () => {
  await import("../../server/plugins/sitespecific/btu/charge/btuStewardAttendance");
  const plugin = f.register.mock.calls[0][0];
  const { enforcePluginGating } = await import("../../server/plugins/_core/gating");
  f.enabled = new Set(["event", "ledger", "sitespecific.btu", "worker.steward"]);
  expect((await enforcePluginGating(plugin.metadata, {} as any)).ok).toBe(true);
  for (const component of ["event", "ledger", "sitespecific.btu", "worker.steward"]) {
    f.enabled.delete(component);
    expect(await enforcePluginGating(plugin.metadata, {} as any)).toMatchObject({ ok: false, status: 403 });
    f.enabled.add(component);
  }
});
