import { afterEach, describe, expect, it, vi } from "vitest";
import { storage } from "../../../../server/storage";
import { baoMonthlyHours } from "../../server/plugins/wizards/engine/types/bao_monthly_hours";
import {
  resolveBaoWithholdingAccount,
  WITHHOLDING_ACCOUNT_NONE,
  WITHHOLDING_ACCOUNT_SEVERAL,
} from "../../server/plugins/wizards/engine/types/bao-withholding-account";
import {
  baoMonthlyHoursPlugin,
  migratedProcessBlocker,
  prepareBaoDataUpdate,
} from "../../server/plugins/wizards/plugins/bao-monthly-hours";
import {
  S1_MIGRATED_PROCESS_GATE_REFUSAL,
  WITHHOLDING_NOT_COLLECTED_REFUSAL,
} from "../../shared/s1-imported-upload";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-hourly";
import { registerChargePluginKind } from "../../../../server/plugins/ledger/charge";
import { getChargePlugin } from "../../../../server/plugins/ledger/charge/registry";
import { getPluginConfigAdapter } from "../../../../server/plugins/_core";

/**
 * Migrated monthly uploads (and native ones created before withholding was
 * retired) keep withholding; newly created uploads never offer or store it.
 * Process on a migrated upload waits for the cutover setting.
 */
const s1Import = { kind: "s1-employer-upload", version: 2, feedNid: 3000, parentNid: 2999, employerNid: 10,
  sourceType: "sirius_smf_feed_ehrs", sourceStatus: "draft", createdEpoch: 1, changedEpoch: null,
  postComplete: null, reviewComplete: null };
const SETTING = "S1_MIGRATED_UPLOAD_PROCESSING_ENABLED";
const uploads = {
  migrated: { id: "migrated", type: "bao_monthly_hours", currentStep: "map", data: { s1Import } },
  preexisting: { id: "old", type: "bao_monthly_hours", currentStep: "map", data: { withholdingEnabled: true } },
  created: { id: "new", type: "bao_monthly_hours", currentStep: "map", data: { withholdingEnabled: false } },
  // As the first loader wrote it: marker only, reporting period on the marker.
  legacy: { id: "legacy", type: "bao_monthly_hours", currentStep: "upload", data: { historicalEmployerUpload: {
    kind: "s1-employer-upload", version: 1, feedNid: 3001, parentNid: 2999, employerNid: 10, sourceType: "sirius_smf_feed_ehrs",
    sourceStatus: "complete", createdEpoch: 1, changedEpoch: null, year: 2023, month: 11,
    postComplete: true, reviewComplete: null, fileAvailable: false } } },
};
const step = (id: string) => baoMonthlyHoursPlugin.steps.find(s => s.id === id)!;
const mapCtx = (wizard: any, columnMapping: Record<string, string>) =>
  ({ wizard, wizardId: wizard.id, input: { columnMapping, mode: "create" } } as any);
const withholdingMapping = Object.fromEntries(
  ["ssn", "firstName", "lastName", "dateOfBirth", "employmentStatus", "numberOfHours", "phoneNumber",
    "addressLine1", "city", "state", "postalCode", "withholdingAmount"].map((id, i) => [id, `col_${i}`]));

afterEach(() => { vi.restoreAllMocks(); delete process.env[SETTING]; });

describe("migrated upload Process gate", () => {
  it("refuses Process on a migrated upload until the cutover setting is on", () => {
    expect(migratedProcessBlocker(uploads.migrated)).toBe(S1_MIGRATED_PROCESS_GATE_REFUSAL);
    expect(migratedProcessBlocker(uploads.legacy)).toBe(S1_MIGRATED_PROCESS_GATE_REFUSAL);
    expect(step("process").getRunBlocker?.(uploads.migrated as any)).toBe(S1_MIGRATED_PROCESS_GATE_REFUSAL);
    process.env[SETTING] = "true";
    expect(migratedProcessBlocker(uploads.migrated)).toBeUndefined();
  });
  it("never gates native uploads or the preparation steps", () => {
    expect(migratedProcessBlocker(uploads.created)).toBeUndefined();
    for (const id of ["upload", "map", "validate", "verify", "preview"]) {
      expect(step(id).getRunBlocker?.(uploads.migrated as any)).toBeUndefined();
    }
  });
});

describe("withholding by record", () => {
  it("offers the withholding field only on migrated and pre-existing uploads", async () => {
    for (const [wizard, offered] of [[uploads.migrated, true], [uploads.legacy, true], [uploads.preexisting, true], [uploads.created, false]] as const) {
      const data: any = await step("map").getData!({ wizard, wizardId: wizard.id } as any);
      expect(data.fields.some((f: any) => f.id === "withholdingAmount")).toBe(offered);
      expect(data.withholdingRetired).toBe(!offered);
    }
  });
  it("refuses a withholding mapping on a newly created upload, through the step and PATCH", async () => {
    expect(() => step("map").submit!(mapCtx(uploads.created, withholdingMapping)))
      .toThrow(WITHHOLDING_NOT_COLLECTED_REFUSAL);
    expect(await step("map").submit!(mapCtx(uploads.migrated, withholdingMapping)))
      .toMatchObject({ data: { columnMapping: withholdingMapping } });
    expect(prepareBaoDataUpdate({ existing: uploads.created, incoming: { columnMapping: withholdingMapping },
      merged: { ...uploads.created.data, columnMapping: withholdingMapping } } as any))
      .toEqual({ error: WITHHOLDING_NOT_COLLECTED_REFUSAL, status: 400 });
  });
  it("keeps the creation-time decision through PATCH", () => {
    const result: any = prepareBaoDataUpdate({ existing: uploads.created, incoming: { withholdingEnabled: true },
      merged: { withholdingEnabled: true } } as any);
    expect(result.data.withholdingEnabled).toBe(false);
  });
  it("creates new monthly uploads without withholding", async () => {
    const createMonthlyWizard = vi.fn(async (params: any) => ({ id: "created", ...params.wizard }));
    const result: any = await baoMonthlyHoursPlugin.create!({
      input: { type: "bao_monthly_hours", entityId: "employer-a",
        data: { launchArguments: { year: 2026, month: 12 }, withholdingEnabled: true } },
      storage: { wizards: { findMonthlyWizardsForPeriod: async () => [], createMonthlyWizard } },
    } as any);
    expect(result.wizard.data).toEqual({ launchArguments: { year: 2026, month: 12 }, withholdingEnabled: false });
  });
  it("stores no allocation for a newly created upload", async () => {
    const upsert = vi.spyOn(storage.baoWithholdingAllocations, "upsert" as any);
    await (baoMonthlyHours as any).processWorkerPayments("worker", { withholdingAmount: "12.50" }, uploads.created);
    expect(upsert).not.toHaveBeenCalled();
  });
  it("still stores allocations for migrated and pre-existing uploads", async () => {
    const upsert = vi.spyOn(storage.baoWithholdingAllocations, "upsert").mockResolvedValue({} as any);
    vi.spyOn(storage.ledger.ea, "getOrCreate").mockResolvedValue({ id: "ea" } as any);
    for (const upload of [uploads.migrated, uploads.preexisting]) {
      const wizard = { ...upload, entityId: "employer-a",
        data: { ...upload.data, launchArguments: { year: 2024, month: 3 } } };
      vi.spyOn(baoMonthlyHours as any, "resolveWithholdingAccountId").mockResolvedValue("account");
      await (baoMonthlyHours as any).processWorkerPayments("worker", { withholdingAmount: "$12.50" }, wizard);
    }
    // A first-loader record has no launchArguments; its period comes from the marker.
    await (baoMonthlyHours as any).processWorkerPayments("worker", { withholdingAmount: "3" },
      { ...uploads.legacy, entityId: "employer-a" });
    expect(upsert.mock.calls.map(([row]) => [row.wizardId, row.year, row.month, row.amount]))
      .toEqual([["migrated", 2024, 3, "12.50"], ["old", 2024, 3, "12.50"], ["legacy", 2023, 11, "3.00"]]);
  });
});

describe("resolveBaoWithholdingAccount", () => {
  const mkConfig = (opts: {
    id: string;
    account: string | null;
    employerId?: string | null;
    withholdingAccount?: unknown;
  }) => ({
    config: {
      id: opts.id,
      pluginKind: "charge",
      pluginId: "bao-hourly",
      enabled: true,
      data: opts.withholdingAccount === undefined ? {} : { withholdingAccount: opts.withholdingAccount },
    },
    subsidiary: {
      id: opts.id,
      scope: opts.employerId ? "employer" : "global",
      employerId: opts.employerId ?? null,
      account: opts.account,
    },
  });

  it("resolves to the flagged config when two enabled global configs exist and only one is flagged", async () => {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce([
      mkConfig({ id: "cfg-er", account: "acct-er", withholdingAccount: true }),
      mkConfig({ id: "cfg-hwp", account: "acct-hwp", withholdingAccount: false }),
    ] as any);
    await expect(resolveBaoWithholdingAccount("emp-1")).resolves.toEqual({
      ok: true,
      accountId: "acct-er",
    });
  });

  it("returns none when zero configs are flagged", async () => {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce([
      mkConfig({ id: "cfg-er", account: "acct-er", withholdingAccount: false }),
      mkConfig({ id: "cfg-hwp", account: "acct-hwp" }),
    ] as any);
    await expect(resolveBaoWithholdingAccount("emp-1")).resolves.toEqual({
      ok: false,
      reason: "none",
    });
  });

  it("returns several when two global configs are flagged", async () => {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce([
      mkConfig({ id: "cfg-er", account: "acct-er", withholdingAccount: true }),
      mkConfig({ id: "cfg-hwp", account: "acct-hwp", withholdingAccount: true }),
    ] as any);
    await expect(resolveBaoWithholdingAccount("emp-1")).resolves.toEqual({
      ok: false,
      reason: "several",
    });
  });

  it("prefers an employer-scoped flagged config over a global flagged config", async () => {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce([
      mkConfig({ id: "cfg-global", account: "acct-global", withholdingAccount: true }),
      mkConfig({ id: "cfg-emp", account: "acct-emp", employerId: "emp-1", withholdingAccount: true }),
    ] as any);
    await expect(resolveBaoWithholdingAccount("emp-1")).resolves.toEqual({
      ok: true,
      accountId: "acct-emp",
    });
  });

  it("does not let an unflagged employer-scoped config shadow a flagged global config", async () => {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce([
      mkConfig({ id: "cfg-global", account: "acct-global", withholdingAccount: true }),
      mkConfig({ id: "cfg-emp", account: "acct-emp", employerId: "emp-1", withholdingAccount: false }),
    ] as any);
    await expect(resolveBaoWithholdingAccount("emp-1")).resolves.toEqual({
      ok: true,
      accountId: "acct-global",
    });
  });

  it("names the Holds contribution withholding setting in both error messages", () => {
    expect(WITHHOLDING_ACCOUNT_NONE).toContain("Holds contribution withholding");
    expect(WITHHOLDING_ACCOUNT_SEVERAL).toContain("Holds contribution withholding");
  });
});

describe("BAO Hourly withholdingAccount config setting", () => {
  it("declares withholdingAccount in configSchema with default false and preserves it through toRows and validateConfig", async () => {
    registerChargePluginKind();
    const plugin = getChargePlugin("bao-hourly");
    expect(plugin).toBeDefined();
    const prop = (plugin!.metadata.configSchema as any)?.properties?.withholdingAccount;
    expect(prop).toMatchObject({
      type: "boolean",
      title: "Holds contribution withholding",
      default: false,
    });

    const adapter = getPluginConfigAdapter("charge");
    expect(adapter).toBeDefined();
    const parsed = adapter!.configSchema.parse({
      pluginId: "bao-hourly",
      enabled: true,
      name: "BAO Hourly",
      ordering: 0,
      scope: "global",
      employerId: null,
      account: "acct-er",
      data: {
        billedEmploymentStatusIds: ["status-1"],
        nonBilledEmploymentStatusIds: ["status-2"],
        withholdingAccount: true,
      },
    });
    const { base } = adapter!.toRows(parsed);
    expect((base.data as Record<string, unknown>).withholdingAccount).toBe(true);
    await expect(plugin!.validateConfig(base.data)).resolves.toEqual({ valid: true });
    await expect(plugin!.validateConfig({ withholdingAccount: false })).resolves.toEqual({ valid: true });
    await expect(plugin!.validateConfig({})).resolves.toEqual({ valid: true });
    const invalid = await plugin!.validateConfig({ withholdingAccount: "yes" });
    expect(invalid.valid).toBe(false);
  });
});
