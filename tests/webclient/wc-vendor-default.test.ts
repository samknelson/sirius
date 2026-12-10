import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Choosing a connection for a caller that never chose one.
 *
 * Callers such as scheduled syncs name a vendor and an action and nothing
 * else, so something has to decide which of that vendor's connections they
 * meant. Picking the first of several by some ordering is the dangerous answer:
 * a worker sync may deactivate every worker absent from the response it was
 * handed, so two connections each answering for the other's members would take
 * turns deactivating them, and nothing would look broken. Refusing an ambiguous
 * default is therefore load-bearing, not tidiness, which is why it is pinned.
 */

const getByKindAndPlugin = vi.fn();
const getByKind = vi.fn();
const getConfig = vi.fn();
const getPlugin = vi.fn();
const getEnvironmentVariable = vi.fn();
const registerEnvironmentVariable = vi.fn();
const componentEnabled = vi.fn();

vi.mock("../../server/storage", () => ({
  storage: {
    pluginConfigs: {
      getByKind: (kind: string) => getByKind(kind),
      get: (id: string) => getConfig(id),
      getByKindAndPlugin: (kind: string, pluginId: string) =>
        getByKindAndPlugin(kind, pluginId),
    },
  },
}));

vi.mock("../../server/plugins/wc-vendors/registry", () => ({
  getWcVendorPlugin: (id: string) => getPlugin(id),
  getWcVendorHandler: () => undefined,
}));

vi.mock("../../server/plugins/_core/gating", () => ({
  isPluginComponentEnabledAsync: (plugin: unknown) => componentEnabled(plugin),
}));

// Resolving a connection reads no table and makes no request, but the module
// it lives in sits next to the ones that do. These stand in for the storage
// the framework core imports, so this suite needs no database.
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({
  runOutsideTransaction: (fn: () => unknown) => fn(),
  runInTransaction: vi.fn(),
}));
vi.mock("../../server/storage/wc-cache", () => ({
  wcCacheStorage: {},
  wcRequestKeyHash: () => "unused",
}));
vi.mock("../../server/storage/wc-stats", () => ({ wcStatsStorage: {} }));

vi.mock("../../server/config/env-registry", () => ({
  registerEnvironmentVariable: (definition: unknown) =>
    registerEnvironmentVariable(definition),
  registerEnvironmentVariables: vi.fn(),
  getEnvironmentVariable: (name: string) => getEnvironmentVariable(name),
}));

const {
  describeWcVendor,
  WcVendorNoDefaultError,
  WcVendorAmbiguousDefaultError,
  getWcVendorOperationAvailability,
  hasWcVendorOperation,
} = await import("../../server/services/webclient/wc-vendor-context");

/** Ask for the vendor's default connection the way a caller that never chose one does. */
const describeDefault = (pluginId: string) => describeWcVendor({ pluginId });

function config(id: string, enabled: boolean) {
  return {
    id,
    pluginKind: "wc-vendors",
    pluginId: "example-worker-service",
    enabled,
    data: { secretName: "EXAMPLE_CREDENTIAL" },
  };
}

/** Whatever the plugin listing returned is what a by-id read then finds. */
function listing(configs: ReturnType<typeof config>[]) {
  getByKindAndPlugin.mockResolvedValue(configs);
  getConfig.mockImplementation(async (id: string) =>
    configs.find((c) => c.id === id),
  );
}

beforeEach(() => {
  getByKindAndPlugin.mockReset();
  getByKind.mockReset();
  getConfig.mockReset();
  getPlugin.mockReset();
  getEnvironmentVariable.mockReset();
  registerEnvironmentVariable.mockReset();
  componentEnabled.mockReset();
  componentEnabled.mockResolvedValue(true);
  getPlugin.mockReturnValue({
    id: "example-worker-service",
    name: "Example worker service",
    credential: { secretName: "required" },
    operations: {},
  });
});

describe("read-only delivery operation availability", () => {
  it("requires one enabled, declared, assigned, component-available provider without reading credentials", async () => {
    getPlugin.mockReturnValue({ operations: { "communications.sms.send": {} } });
    const assigned = (id: string, enabled = true) => ({
      ...config(id, enabled),
      data: { operations: ["communications.sms.send"] },
    });
    getByKind.mockResolvedValue([config("unassigned", true), assigned("disabled", false)]);
    await expect(getWcVendorOperationAvailability("communications.sms.send")).resolves.toBe("unassigned");
    getByKind.mockResolvedValue([assigned("a")]);
    await expect(hasWcVendorOperation("communications.sms.send")).resolves.toBe(true);
    componentEnabled.mockResolvedValue(false);
    await expect(getWcVendorOperationAvailability("communications.sms.send")).resolves.toBe("component-disabled");
    componentEnabled.mockResolvedValue(true);
    getByKind.mockResolvedValue([assigned("a"), assigned("b")]);
    await expect(getWcVendorOperationAvailability("communications.sms.send")).resolves.toBe("ambiguous");
    await expect(hasWcVendorOperation("communications.sms.send")).resolves.toBe(false);
    getPlugin.mockReturnValue({ operations: {} });
    await expect(getWcVendorOperationAvailability("communications.sms.send")).resolves.toBe("unassigned");
    expect(getEnvironmentVariable).not.toHaveBeenCalled();
    expect(getConfig).not.toHaveBeenCalled();
  });
});

describe("the default connection for a vendor", () => {
  it("is the one enabled connection", async () => {
    getEnvironmentVariable.mockReturnValue("configured-credential");
    listing([config("a", true), config("b", false)]);
    const resolved = await describeDefault("example-worker-service");
    expect(resolved.configId).toBe("a");
  });

  it("does not exist when none is enabled, and says so", async () => {
    listing([config("a", false)]);
    await expect(describeDefault("example-worker-service")).rejects.toBeInstanceOf(
      WcVendorNoDefaultError,
    );
  });

  it("does not exist when there are no connections at all", async () => {
    listing([]);
    await expect(describeDefault("example-worker-service")).rejects.toBeInstanceOf(
      WcVendorNoDefaultError,
    );
  });

  it("is refused rather than guessed when several are enabled", async () => {
    listing([config("a", true), config("b", true)]);
    const error = await describeDefault("example-worker-service").catch((e: any) => e);
    expect(error).toBeInstanceOf(WcVendorAmbiguousDefaultError);
    expect(error.configIds).toEqual(["a", "b"]);
    expect(error.status).toBe(409);
  });

  it("distinguishes the two refusals, because they need different fixes", async () => {
    listing([]);
    const none = await describeDefault("example-worker-service").catch((e: any) => e);
    listing([config("a", true), config("b", true)]);
    const many = await describeDefault("example-worker-service").catch((e: any) => e);

    expect(none).not.toBeInstanceOf(WcVendorAmbiguousDefaultError);
    expect(none.status).toBe(503);
    expect(none.message).not.toEqual(many.message);
  });
});

/**
 * Credential resolution has no visible result any more: what a caller gets
 * back is a description of the connection, deliberately without the
 * credential on it. What IS visible is whether the connection resolved at all
 * and what the env registry was asked for, which is the whole of the
 * declaration's effect.
 */
describe("vendor credential declarations", () => {
  it("refuses a required secret that is not set", async () => {
    const cfg = config("required", true);
    getConfig.mockResolvedValue(cfg);
    getEnvironmentVariable.mockReturnValue(undefined);

    const error = await describeWcVendor({ configId: cfg.id }).catch(
      (e: any) => e,
    );

    expect(error.status).toBe(503);
    expect(error.message).toContain("EXAMPLE_CREDENTIAL");
  });

  it("resolves an optional credential as empty when it is not set", async () => {
    const cfg = config("optional", true);
    getConfig.mockResolvedValue(cfg);
    getPlugin.mockReturnValue({
      id: "example-worker-service",
      name: "Optional vendor",
      credential: { secretName: "optional" },
      operations: {},
    });
    getEnvironmentVariable.mockReturnValue(undefined);

    const described = await describeWcVendor({ configId: cfg.id });

    // The connection is usable, and the secret it names was still registered
    // and read — an unset optional credential is an empty one, not a refusal.
    expect(described.configId).toBe(cfg.id);
    expect(registerEnvironmentVariable).toHaveBeenCalledWith(
      expect.objectContaining({ name: "EXAMPLE_CREDENTIAL", secret: true }),
    );
    expect(getEnvironmentVariable).toHaveBeenCalledWith("EXAMPLE_CREDENTIAL");
  });

  it("does not resolve or register a secret for a credential-free vendor", async () => {
    const cfg = { ...config("none", true), data: {} };
    getConfig.mockResolvedValue(cfg);
    getPlugin.mockReturnValue({
      id: "dummy",
      name: "Dummy",
      credential: { secretName: "none" },
      operations: {},
    });

    const described = await describeWcVendor({ configId: cfg.id });

    expect(described.pluginId).toBe("dummy");
    expect(registerEnvironmentVariable).not.toHaveBeenCalled();
    expect(getEnvironmentVariable).not.toHaveBeenCalled();
  });

  it("describes a connection without handing over its credential", async () => {
    const cfg = config("described", true);
    getConfig.mockResolvedValue(cfg);
    getEnvironmentVariable.mockReturnValue("configured-credential");

    const described = await describeWcVendor({ configId: cfg.id });

    expect(JSON.stringify(described)).not.toContain("configured-credential");
    expect(described).not.toHaveProperty("context");
    expect(described).not.toHaveProperty("credential");
  });
});
