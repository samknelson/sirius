import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardPlugin } from "../../server/plugins/dashboard/types";

const fixture = vi.hoisted(() => ({
  enabled: vi.fn(), effective: vi.fn(), initialRoles: vi.fn(), subject: vi.fn(),
  content: vi.fn(), getRoles: vi.fn(), getConfigs: vi.fn(), envelope: vi.fn(),
  saveRoles: vi.fn(), updateConfig: vi.fn(),
}));
vi.mock("../../server/storage", () => ({ storage: {
  users: { getAllRoles: fixture.getRoles },
  pluginConfigs: {
    getByKind: fixture.getConfigs, getWithSubsidiary: fixture.envelope,
    upsertSubsidiary: fixture.saveRoles, update: fixture.updateConfig,
  },
} }));
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({
  runInTransaction: async (run: () => unknown) => run(),
}));
vi.mock("../../server/middleware/request-context", () => ({
  withFrameworkWrite: async (run: () => unknown) => run(),
}));
vi.mock("../../server/modules/masquerade", () => ({ getEffectiveUser: fixture.effective }));
vi.mock("../../server/modules/components", () => ({ isComponentEnabled: fixture.enabled }));
vi.mock("../../server/services/access-policy-evaluator", () => ({
  checkAccess: vi.fn().mockResolvedValue({ granted: true }),
}));
vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { dashboardPluginRegistry, registerDashboardPlugin } from "../../server/plugins/dashboard/registry";

const plugin: DashboardPlugin = {
  id: "example-dashboard-callbacks", name: "Example", description: "Callback boundary fixture",
  requiredComponent: "example.owner",
  initialRoleIds: fixture.initialRoles,
  actionContexts: { selected: fixture.subject },
  content: { selected: fixture.content },
};
registerDashboardPlugin(plugin);

beforeEach(() => {
  vi.clearAllMocks();
  fixture.enabled.mockReset().mockResolvedValue(true);
  fixture.effective.mockResolvedValue({ dbUser: { id: "effective-actor" } });
  fixture.initialRoles.mockReset().mockResolvedValue(["worker-role", "worker-role", "missing-role"]);
  fixture.getRoles.mockResolvedValue([{ id: "admin-role" }, { id: "worker-role" }]);
  fixture.getConfigs.mockReset().mockResolvedValue([{ id: "config", pluginId: plugin.id, data: {} }]);
  fixture.envelope.mockReset().mockResolvedValue({ subsidiary: null });
  fixture.subject.mockReset().mockResolvedValue({
    ok: true, query: { recordId: "authorized-record" }, settings: { trusted: true },
    // Even an accidental extra return property cannot replace the actor.
    userId: "other-actor", dbUser: { id: "other-actor" },
  });
  fixture.content.mockResolvedValue({ state: "available" });
});

describe("dashboard first-time audience", () => {
  it("uses the plugin's valid unique roles rather than the first global role", async () => {
    await dashboardPluginRegistry.backfillRoleSubsidiaries();
    expect(fixture.saveRoles).toHaveBeenCalledWith("dashboard", { id: "config", roles: ["worker-role"] });
  });
  it.each(["disabled", "missing-plugin", "already-configured"])("leaves %s configurations untouched", async condition => {
    if (condition === "disabled") fixture.enabled.mockResolvedValue(false);
    if (condition === "missing-plugin") fixture.getConfigs.mockResolvedValue([{ id: "config", pluginId: "absent-plugin" }]);
    if (condition === "already-configured") fixture.envelope.mockResolvedValue({ subsidiary: { roles: ["admin-role"] } });
    await dashboardPluginRegistry.backfillRoleSubsidiaries();
    expect(fixture.initialRoles).not.toHaveBeenCalled();
    expect(fixture.saveRoles).not.toHaveBeenCalled();
  });
  it("defers an empty or invalid audience instead of granting another role", async () => {
    fixture.initialRoles.mockResolvedValue(["missing-role"]);
    await dashboardPluginRegistry.backfillRoleSubsidiaries();
    expect(fixture.saveRoles).not.toHaveBeenCalled();
  });
});

describe("dashboard named-action context", () => {
  const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() });
  const request = () => ({ query: { targetUserId: "untrusted-target", recordId: "untrusted-record" } });
  it("uses authorized selectors while retaining the effective actor", async () => {
    const res = response();
    await dashboardPluginRegistry.runContent(plugin, "selected", request() as any, res as any);
    expect(fixture.content).toHaveBeenCalledWith(expect.objectContaining({
      userId: "effective-actor", dbUser: { id: "effective-actor" }, userRoles: [],
      query: { recordId: "authorized-record" }, settings: { trusted: true },
    }));
    expect(res.json).toHaveBeenCalledWith({ state: "available" });
  });
  it("enforces component gating before asking for action access", async () => {
    fixture.enabled.mockResolvedValue(false);
    const res = response();
    await dashboardPluginRegistry.runContent(plugin, "selected", request() as any, res as any);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(fixture.subject).not.toHaveBeenCalled();
    expect(fixture.content).not.toHaveBeenCalled();
  });
  it("honors the action's refusal without invoking its content", async () => {
    fixture.subject.mockResolvedValue({ ok: false, status: 403, message: "Subject denied" });
    const res = response();
    await dashboardPluginRegistry.runContent(plugin, "selected", request() as any, res as any);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ message: "Subject denied" });
    expect(fixture.content).not.toHaveBeenCalled();
  });
  it("refuses undeclared prototype actions", async () => {
    const res = response();
    await dashboardPluginRegistry.runContent(plugin, "constructor", request() as any, res as any);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(fixture.subject).not.toHaveBeenCalled();
    expect(fixture.content).not.toHaveBeenCalled();
  });
});
