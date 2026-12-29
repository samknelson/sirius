import { expect, it, vi } from "vitest";
import { wizardPluginRegistry as registry } from "../../../../server/plugins/wizards/registry";
import { register } from "../../server/startup";
import { alterHooks } from "@shared/alter";
import { getAllSystemHelps } from "../../../../server/help/system";
import { workerMergeHelp, workerMergeWizardHelp } from "../../server/help/system/worker-merge";
import { sanitizeHtml } from "@shared/utils/html";
import { resolvePageHelp } from "../../../../server/help/resolver";
import type { Wizard } from "@shared/schema";
vi.mock("../../../../server/plugins/_core/gating", () => ({}));
vi.mock("../../../../server/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn() } }));
vi.mock("../../server/storage/merge", () => ({}));
vi.mock("../../server/storage/pair", () => ({}));
vi.mock("../../../../server/modules/masquerade", () => ({
  getEffectiveUser: (session: any) => ({ dbUser: session }),
}));
vi.mock("../../../../server/storage", () => ({
  storage: {
    users: { userHasPermission: (id: string, key: string) => id !== "admin-only" || key === "admin" },
  },
}));
register();
alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
const plugin = registry.get("worker_merge")!;
const row = (data: object = {}, currentStep = "pick", status = "draft") =>
  ({ type: plugin.id, status, currentStep, data: { owner: "staff", ...data } }) as Wizard;
it("preserves legacy visibility, current position and read-only receipts without projecting", async () => {
  const steps = async (wizard: Wizard) =>
    (await registry.computeManifest(plugin, wizard)).steps.map((s) => s.id);
  expect(await steps(row())).toEqual([
    "pick",
    "identity",
    "contacts",
    "employment",
    "finance",
    "review",
    "confirm",
  ]);
  expect(await steps(row({ sections: [] }))).toEqual(["pick", "review", "confirm"]);
  expect(await steps(row({ sections: ["contacts"] }, "finance"))).toEqual([
    "pick",
    "contacts",
    "finance",
    "review",
    "confirm",
  ]);
  const proposed = await registry.computeManifest(plugin, row({ proposed: { keepId: "a", removeId: "b" } }));
  expect(proposed.steps[0]).toMatchObject({ state: "pending", submitOnNext: true });
  expect(proposed.steps.at(-1)).toMatchObject({
    id: "confirm",
    suppressIncompleteAlert: true,
    submitOnNext: false,
  });
  const receipt = row({ receipt: {} }, "confirm", "completed");
  const manifest = await registry.computeManifest(plugin, receipt);
  expect(manifest).toMatchObject({ currentStep: "results", readOnly: true });
  expect(manifest.steps.at(-1)?.id).toBe("results");
  expect(receipt.currentStep).toBe("confirm");
});
it("requires effective ownership as well as both permissions", async () => {
  const req = (id: string) => ({ session: { id } }) as any;
  expect(await plugin.allowsRecord!(row(), req("staff"))).toBe(true);
  expect(await plugin.allowsRecord!(row(), req("admin"))).toBe(false);
  expect(await plugin.allowsRecord!(row({ owner: "admin-only" }), req("admin-only"))).toBe(false);
});
it("resolves one sanitized guide only for the appropriate route, audience and authorized type", () => {
  const systemEntries = getAllSystemHelps().map(entry => ({ ...entry, source: "system" as const }));
  for (const entry of [workerMergeHelp, workerMergeWizardHelp]) {
    expect(sanitizeHtml(entry.details!, "rich-document")).toBe(entry.details);
  }
  const resolve = (
    path: string,
    wizardType: string | null = null,
    audience: "staff" | "admin" | "worker" = "staff",
  ) => resolvePageHelp({ path, context: { wizardType }, audience, systemEntries }).resolved;
  expect(resolve("/workers/merge").guide?.id).toBe(workerMergeHelp.id);
  expect(resolve("/wizards/id", "worker_merge", "admin").guide?.id).toBe(workerMergeWizardHelp.id);
  expect(resolve("/wizards/id", "worker_merge").ambiguous).toBe(false);
  expect(resolve("/wizards/id", "worker_merge", "worker").guide?.id).toBe("system:shared-wizard-runner");
  expect(resolve("/wizards/id").guide).toBeFalsy();
  expect(resolve("/wizards/id", "bao_monthly_hours").guide?.id).not.toBe(workerMergeWizardHelp.id);
  const local = {
    id: "local",
    paths: ["/wizards/%"],
    summary: "Procedure",
    details: null,
    source: "config" as const,
  };
  const preview = resolvePageHelp({
    path: "/wizards/id",
    audience: "staff",
    context: { wizardType: "worker_merge" },
    previewMode: true,
    systemEntries,
    localEntries: [local],
  }).resolved;
  expect(preview.guide?.id).toBe(workerMergeWizardHelp.id);
  expect(preview.localSupplements).toEqual([local]);
  expect(resolve("/wizards/id/extra", "worker_merge").guide).toBeFalsy();
});
