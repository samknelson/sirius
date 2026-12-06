import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ plugins: [] as any[], configs: vi.fn(), error: vi.fn() }));
vi.mock("../../server/plugins/_core", () => ({
  isPluginComponentEnabledSync: (metadata: any) => metadata.componentEnabled !== false,
}));
vi.mock("../../server/plugins/system/data-retention/registry", () => ({
  dataRetentionPluginRegistry: { list: () => f.plugins },
}));
vi.mock("../../server/storage", () => ({ storage: { pluginConfigs: { getByKindAndPlugin: f.configs } } }));
vi.mock("../../server/logger", () => ({ logger: { error: f.error } }));
import { runDataRetention } from "../../server/plugins/system/data-retention/sweep";
beforeEach(() => {
  vi.resetAllMocks();
  f.configs.mockResolvedValue([{ enabled: true, data: {} }]);
  f.plugins = [];
});
it.each(["live", "test"] as const)("preserves actual partial progress and reports failures without aborting siblings in %s mode", async mode => {
  for (const [id, result] of [
    ["partial", { count: 2, message: "Stopped early", error: "Fixture failure" }],
    ["complete", { count: 3, message: "Complete" }],
  ] as const) f.plugins.push({ metadata: { id }, cleanup: vi.fn().mockResolvedValue(result) });
  f.plugins.push({ metadata: { id: "refused" }, cleanup: vi.fn().mockRejectedValue(new Error("Invalid settings")) });
  const summary = await runDataRetention({ mode });
  expect(summary).toMatchObject({ totalDeleted: 5, totalErrored: 2, perPlugin: [
    { pluginId: "partial", count: 2, error: "Fixture failure" },
    { pluginId: "complete", count: 3 },
    { pluginId: "refused", count: 0, skipped: "error" },
  ] });
  for (const plugin of f.plugins) expect(plugin.cleanup).toHaveBeenCalledWith(mode, {});
});
it("does not invoke unavailable or disabled retention plugins", async () => {
  f.plugins = ["component", "disabled", "missing"].map(id => ({
    metadata: { id, componentEnabled: id !== "component" }, cleanup: vi.fn(),
  }));
  f.configs.mockImplementation(async (_kind: string, id: string) => id === "missing" ? [] : [{ enabled: false }]);
  const result = await runDataRetention();
  expect(result.perPlugin.map(row => row.skipped)).toEqual(["component-disabled", "config-disabled", "no-config"]);
  for (const plugin of f.plugins) expect(plugin.cleanup).not.toHaveBeenCalled();
});
