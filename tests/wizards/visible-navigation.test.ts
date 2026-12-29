import { expect, it, vi } from "vitest";
import { wizardPluginRegistry as registry } from "../../server/plugins/wizards/registry";
import { registerWizardDispatcherRoutes } from "../../server/plugins/wizards/dispatcher";
import type { WizardPlugin } from "../../server/plugins/wizards/types";
const fixture = vi.hoisted(() => ({ row: null as any }));
vi.mock("../../server/storage", () => ({
  storage: {
    wizards: {
      getById: async () => structuredClone(fixture.row),
      update: async (_: string, changes: any) => Object.assign(fixture.row, changes),
    },
  },
}));
vi.mock("../../server/plugins/_core", () => ({ enforcePluginGating: () => ({ ok: true }) }));
vi.mock("../../server/plugins/_core/gating", () => ({}));
vi.mock("../../server/storage/wizard-mutation-policy", () => ({ getWizardMutationRefusal: () => null }));
vi.mock("../../server/plugins/wizards/entity-access", () => ({}));
vi.mock("../../server/services/access-policy-evaluator", () => ({}));
vi.mock("../../server/storage/transaction-context", () => ({}));
vi.mock("../../server/storage/wizard-validation-lock", () => ({}));
vi.mock("../../server/plugins/wizards/validation-run", () => ({}));
vi.mock("../../server/plugins/wizards/process-run", () => ({}));
vi.mock("../../server/logger", () => ({ logger: { info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
let navigate: any;
registerWizardDispatcherRoutes(
  {
    get: vi.fn(),
    post: (url: string, ...handlers: any[]) => {
      if (url.endsWith("/navigate")) navigate = handlers.at(-1);
    },
  } as any,
  vi.fn(),
);
async function move(direction: string, expectedStep: string, targetStep?: string) {
  const res = {
    code: 200,
    status(n: number) {
      this.code = n;
      return this;
    },
    json: vi.fn(),
  };
  await navigate(
    { method: "POST", path: "/navigate", params: { id: "1" }, body: { direction, expectedStep, targetStep } },
    res,
  );
  return res.code;
}
it("retains default manifests and progress, skips hidden neighbors in either direction and enforces boundaries", async () => {
  const plugin: WizardPlugin = {
    id: "fixture",
    name: "Fixture",
    description: "Fixture",
    steps: ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id, kind: "custom" })),
  };
  registry.register(plugin);
  const row = (fixture.row = {
    id: "1",
    type: "fixture",
    currentStep: "b",
    data: { progress: { b: { status: "completed" } } },
  } as any);
  const manifest = await registry.computeManifest(plugin, row);
  expect(manifest).not.toHaveProperty("readOnly");
  expect(manifest.steps[0]).not.toHaveProperty("suppressIncompleteAlert");
  expect(manifest.steps.map((s) => s.id)).toEqual(["a", "b", "c", "d", "e"]);
  expect(await move("next", "b")).toBe(200);
  expect(row.currentStep).toBe("c");
  expect(row.data.progress.c.status).toBe("in_progress");
  for (const step of plugin.steps) step.isVisible = () => ["b", "d"].includes(step.id);
  expect((await registry.computeManifest(plugin, row)).steps.map((s) => s.id)).toEqual(["b", "c", "d"]);
  expect(await move("next", "c")).toBe(400);
  expect(await move("previous", "c")).toBe(200);
  expect(await move("previous", "b")).toBe(400);
  expect(await move("next", "a")).toBe(409);
  expect(await move("next", "b")).toBe(200);
  expect(row.currentStep).toBe("d");
  expect(await move("next", "d")).toBe(400);
  expect(await move("previous", "d")).toBe(200);
  expect(row.currentStep).toBe("b");
  expect(row.data.progress.b.status).toBe("completed");
});
