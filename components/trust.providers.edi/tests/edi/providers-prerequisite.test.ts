import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentDefinition } from "../../../../shared/components";

const mocks = vi.hoisted(() => ({
  enabled: {} as Record<string, boolean>,
  push: vi.fn(), update: vi.fn(), tableExists: vi.fn(), initializeEdi: vi.fn(),
}));
// Use the real registry, declaration, lifecycle checker and formatter. Only
// external state/schema writes and unrelated EDI initialization are replaced.
vi.mock("../../../../server/storage", () => ({ storage: { variables: {
  getByName: vi.fn(), create: vi.fn(), update: vi.fn(),
} } }));
vi.mock("../../../../server/storage/utils", () => ({ tableExists: mocks.tableExists, tableHasRows: vi.fn() }));
vi.mock("../../../../server/logger", () => ({ storageLogger: { error: vi.fn() } }));
vi.mock("../../../../server/services/boot/migration-runner", () => ({
  runComponentMigrations: vi.fn(), getComponentMigrations: () => [],
}));
vi.mock("../../../../server/services/component/state", () => ({
  readComponentStateFromStorage: async () => ({ state: mocks.enabled }),
  resolveComponentEnabled: (component: ComponentDefinition, state: Record<string, boolean>) =>
    Object.hasOwn(state, component.id) ? state[component.id] : component.enabledByDefault,
}));
vi.mock("../../../../server/services/component/cache", () => ({
  updateComponentCache: mocks.update, loadComponentCache: vi.fn(),
  isComponentEnabledSync: (id: string) => mocks.enabled[id] ?? false,
}));
vi.mock("../../../../server/services/component/schema-push", () => ({ pushComponentSchema: mocks.push }));
vi.mock("../../server/plugins/trust/provider-edi", () => ({
  initializeTrustProviderEdiSystem: mocks.initializeEdi,
}));
vi.mock("../../server/modules/trust/provider-edi-dashboard", () => ({
  registerTrustProviderEdiDashboardRoutes: vi.fn(),
}));

import { getAllComponents, getComponentById } from "../../../../shared/components";
import { disableComponentSchema, enableComponentSchema } from "../../../../server/services/component/lifecycle";
import { component as edi } from "../../shared/component";
import { start, register } from "../../server/startup";
import { alterHooks } from "@shared/alter";
import { findSystemHelpsForPath, getSystemHelp } from "../../../../server/help/system";
import { sanitizeHtml } from "../../../../shared/utils/html";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enabled = Object.fromEntries(getAllComponents().map(component => [component.id, false]));
  for (const id of [edi.id, ...edi.dependsOnComponents!]) mocks.enabled[id] = true;
  mocks.tableExists.mockResolvedValue(true);
});

describe("EDI's declared Providers prerequisite", () => {
  it("preserves EDI prerequisites alongside BAO's direct provider uses", () => {
    expect(edi.dependsOnComponents).toEqual([
      "system.sftp.client", "worker.relations", "trust.benefits", "trust.providers",
    ]);
    const bao = getComponentById("sitespecific.bao")!;
    expect(bao.dependsOnComponents).toContain(edi.id);
    expect(bao.dependsOnComponents).toContain("trust.providers");
  });

  it("refuses enable with Providers off before schema work, then succeeds when ready", async () => {
    mocks.enabled["trust.providers"] = false;
    const refused = await enableComponentSchema(edi.id);
    expect(refused.success).toBe(false);
    expect(refused.error).toContain('"Trust Providers" (trust.providers) is not enabled');
    expect(mocks.push).not.toHaveBeenCalled();
    mocks.enabled["trust.providers"] = true;
    expect(await enableComponentSchema(edi.id)).toMatchObject({ success: true });
    expect(mocks.push).toHaveBeenCalledWith(edi.id);
  });

  it.each([true, false])("refuses Providers disable even with retainData=%s", async retainData => {
    const benefits = getComponentById("trust.benefits")!;
    const refused = await disableComponentSchema("trust.providers", { retainData });
    expect(refused).toMatchObject({
      success: false, schemaOperations: [],
      enabledDependents: [
        { componentId: benefits.id, componentName: benefits.name },
        { componentId: edi.id, componentName: edi.name },
      ],
    });
    expect(refused.error).toContain("Disable those components first");
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.tableExists).not.toHaveBeenCalled();
    mocks.enabled[edi.id] = false;
    expect((await disableComponentSchema("trust.providers", { retainData })).enabledDependents)
      .toEqual([{ componentId: benefits.id, componentName: benefits.name }]);
    expect(mocks.update).not.toHaveBeenCalled();
    mocks.enabled[benefits.id] = false;
    // Providers now owns real tables. Successful removal here retains them;
    // both destructive/non-destructive refusal paths above remain write-free.
    expect(await disableComponentSchema("trust.providers", { retainData: true })).toMatchObject({ success: true });
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("trust.providers", false);
  });

  it.each([
    [true, true, false],
    [true, false, true],
    [false, false, false],
  ])("checks saved startup flags EDI=%s Providers=%s", async (enabled, providers, refuses) => {
    mocks.enabled[edi.id] = enabled;
    mocks.enabled["trust.providers"] = providers;
    if (refuses) {
      await expect(start()).rejects.toThrow('"Trust Providers" (trust.providers) is not enabled');
    } else {
      await expect(start()).resolves.toBeUndefined();
    }
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not add startup checks for older dependencies", async () => {
    for (const id of ["system.sftp.client", "worker.relations", "trust.benefits"]) mocks.enabled[id] = false;
    await expect(start()).resolves.toBeUndefined();
    expect(mocks.tableExists.mock.calls.map(([table]) => table))
      .toEqual(getComponentById("trust.providers")!.schemaManifest!.tables);
  });

  it("registers owner-local, sanitized prerequisite help only on intended pages", () => {
    register();
    expect(mocks.initializeEdi).toHaveBeenCalledOnce();
    alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
    const id = "system:provider-edi-prerequisites";
    const help = getSystemHelp(id)!;
    expect(help.source).toBe("system");
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    expect(help.details).toContain("<h3>Before you start</h3>");
    expect(help.details).toContain("refuse application startup");
    expect(help.details).toContain("first disable Provider Data Interchange");
    for (const path of ["/config/components", "/trust/provider-edi"]) {
      expect(findSystemHelpsForPath(path).map(entry => entry.id)).toContain(id);
    }
    for (const path of ["/config/components/", "/config/components/extra", "/trust/provider-edi/extra",
      "/trust/providers", "/config/helps", "/workers/example"]) {
      expect(findSystemHelpsForPath(path).map(entry => entry.id)).not.toContain(id);
    }
  });
});
