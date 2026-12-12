import { describe, expect, it } from "vitest";
import {
  BAO_HOURLY_CONFIG,
  BAO_HOURLY_HWP_CONFIG,
  CONTRIBUTION_ACCOUNT_SPECS,
  detectBaoHourlyBaselineDrift,
  shouldBackfillWithholdingAccount,
} from "../../scripts/s1-migration/lib/production-baseline";
import {
  S1_HOURLY_EMPLOYER_CONTRIB_UUIDS,
  S1_HOURLY_HWP_UUIDS,
  S1_IMPORT_PLUGIN,
  S2_HOURLY_CHARGE_PLUGIN_ID,
  S1UnitConsistencyTracker,
  resolveHourlyChargeAttribution,
} from "../../scripts/s1-migration/lib/s1-charge-attribution";
import { classifyEnabledHourlyConfigs } from "../../scripts/s1-migration/lib/category-accounts";
import {
  ER_HOURLY_RATE_UUIDS,
  HWP_HOURLY_RATE_UUIDS,
  extractShopHourlyRatesForFamily,
} from "../../scripts/s1-migration/lib/employer-rate-sync";
import {
  HourlyImpactAggregator,
  buildHwpPresetPolicy,
  classifyHourlyImpactMonth,
  formatImpactBucketsCsv,
  isStatusBilledByCandidate,
  lookupEffectiveRate,
} from "../../scripts/s1-migration/lib/hourly-status-impact";
import { mergeEnabledChargeConfigs } from "../../../../server/plugins/ledger/charge/charge-config-resolution";

const HWP_UH_UUID = "029b60bf-4725-49f5-98f4-8468caab43f3";
const HWP_EC_UUID = "c8451889-f309-47e9-a678-e7767f2bef8d";
const HWP_RES_UUID = "d1a35aeb-027a-4678-838b-b012538af557";
const ER_RES_UUID = "0f5c5277-1f9c-4d40-8e92-d36c558143a1";
const ER_UH_UUID = "54a9b912-1658-4d97-934a-d31b277f33b5";

describe("HWP production baseline & drift reporting", () => {
  it("declares S1 Health Fund account aliases on contribution account specs so existing accounts are adopted", () => {
    const ee = CONTRIBUTION_ACCOUNT_SPECS.find((s) => s.name === "Employee Contributions");
    const er = CONTRIBUTION_ACCOUNT_SPECS.find((s) => s.name === "Employer Contributions");
    const hwp = CONTRIBUTION_ACCOUNT_SPECS.find((s) => s.name === "Hospitality Workforce Partnership");
    expect(ee?.aliases).toContain("Health Fund - Employee Contributions");
    expect(er?.aliases).toContain("Health Fund - Employer Contributions");
    expect(hwp).toBeDefined();
  });

  it("defines independent status lists per config with HWP excluding FMLA and reconcileFromYmd off", () => {
    expect(BAO_HOURLY_CONFIG.billedStatusCodes).toContain("FMLA");
    expect(BAO_HOURLY_HWP_CONFIG.billedStatusCodes).toEqual([
      "ACTIVE",
      "LOA",
      "MILITARY",
      "TERM",
      "DECEASED",
    ]);
    expect(BAO_HOURLY_HWP_CONFIG.nonBilledStatusCodes).toEqual([
      "FMLA",
      "COBRA",
      "DISABILITY",
      "NOCHARGE",
      "INITELIG",
      "ECHP",
    ]);
    expect(BAO_HOURLY_HWP_CONFIG.siriusId).toBe("s1-migration.bao-hourly-hwp");
    expect(BAO_HOURLY_CONFIG.withholdingAccount).toBe(true);
    expect(BAO_HOURLY_HWP_CONFIG.withholdingAccount).toBe(false);
  });

  it("reports zero drift on exact match and reports drift without throwing when staff edited settings", () => {
    const exactEr = detectBaoHourlyBaselineDrift({
      enabled: true,
      data: {
        billedEmploymentStatusIds: ["a", "b"],
        nonBilledEmploymentStatusIds: ["c"],
        withholdingAccount: true,
      },
      expectedBilledIds: ["b", "a"],
      expectedNonBilledIds: ["c"],
      expectedWithholdingAccount: true,
    });
    expect(exactEr).toEqual([]);

    const exactHwpExplicitFalse = detectBaoHourlyBaselineDrift({
      enabled: true,
      data: {
        billedEmploymentStatusIds: ["a"],
        nonBilledEmploymentStatusIds: ["c"],
        withholdingAccount: false,
      },
      expectedBilledIds: ["a"],
      expectedNonBilledIds: ["c"],
      expectedWithholdingAccount: false,
    });
    expect(exactHwpExplicitFalse).toEqual([]);

    const exactHwpUnset = detectBaoHourlyBaselineDrift({
      enabled: true,
      data: {
        billedEmploymentStatusIds: ["a"],
        nonBilledEmploymentStatusIds: ["c"],
      },
      expectedBilledIds: ["a"],
      expectedNonBilledIds: ["c"],
      expectedWithholdingAccount: false,
    });
    expect(exactHwpUnset).toEqual([]);

    const staffEdited = detectBaoHourlyBaselineDrift({
      enabled: false,
      data: {
        billedEmploymentStatusIds: ["a", "b", "c"],
        nonBilledEmploymentStatusIds: [],
        reconcileFromYmd: "2026-07-01",
        withholdingAccount: false,
      },
      expectedBilledIds: ["a", "b"],
      expectedNonBilledIds: ["c"],
      expectedWithholdingAccount: true,
    });
    expect(staffEdited).toEqual([
      "enabled=false (baseline expects enabled=true)",
      "billedEmploymentStatusIds differs from baseline",
      "nonBilledEmploymentStatusIds differs from baseline",
      "withholdingAccount=false (baseline expects true)",
      'extra setting "reconcileFromYmd" is set',
    ]);

    const hwpFlagged = detectBaoHourlyBaselineDrift({
      enabled: true,
      data: {
        billedEmploymentStatusIds: ["a"],
        nonBilledEmploymentStatusIds: ["c"],
        withholdingAccount: true,
      },
      expectedBilledIds: ["a"],
      expectedNonBilledIds: ["c"],
      expectedWithholdingAccount: false,
    });
    expect(hwpFlagged).toEqual([
      "withholdingAccount=true (baseline expects false)",
    ]);
  });

  it("backfills withholdingAccount only when unset on a config whose baseline expects true", () => {
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_CONFIG, {})).toBe(true);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_CONFIG, { withholdingAccount: null })).toBe(true);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_CONFIG, { withholdingAccount: false })).toBe(false);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_CONFIG, { withholdingAccount: true })).toBe(false);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_HWP_CONFIG, {})).toBe(false);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_HWP_CONFIG, { withholdingAccount: null })).toBe(false);
    expect(shouldBackfillWithholdingAccount(BAO_HOURLY_HWP_CONFIG, { withholdingAccount: true })).toBe(false);
  });
});

describe("HWP hourly attribution and whole-unit consistency", () => {
  it("attributes all three HWP instances to the HWP config while holding cross-plugin 2457512 units on s1-import", () => {
    expect([...S1_HOURLY_HWP_UUIDS].sort()).toEqual([HWP_UH_UUID, HWP_EC_UUID, HWP_RES_UUID].sort());
    expect(S1_HOURLY_EMPLOYER_CONTRIB_UUIDS.has(HWP_EC_UUID)).toBe(false);

    const tracker = new S1UnitConsistencyTracker();
    // Pure HWP unit on 17602972
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 17602972,
      key: "6001",
      reference: 6001,
      amount: "45.00",
      ts: 1756684800,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HWP_EC_UUID } }),
    });
    // Cross-plugin unit on 2457512: ER 0f5c5277 + HWP d1a35aeb
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "6002",
      reference: 6002,
      amount: "200.00",
      ts: 1756684800,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: ER_RES_UUID } }),
    });
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "6002",
      reference: 6002,
      amount: "-200.00",
      ts: 1756684801,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HWP_RES_UUID } }),
    });
    const mixed = tracker.finalizeMixedUnits();
    expect(mixed.has("200|17602972|6001")).toBe(false);
    expect(mixed.has("200|2457512|6002")).toBe(true);

    const erCfg = { configId: "cfg-er", accountId: "acct-er" };
    const hwpCfg = { configId: "cfg-hwp", accountId: "acct-hwp" };

    for (const uuid of [HWP_UH_UUID, HWP_EC_UUID, HWP_RES_UUID]) {
      expect(
        resolveHourlyChargeAttribution({
          s1PluginTypeId: "hourly",
          s1PluginUuid: uuid,
          unitKey: "200|17602972|6001",
          isMixedUnit: false,
          entityType: "employer",
          referenceType: "hour",
          referenceId: "hrs-hwp-1",
          accountId: "acct-hwp",
          hourlyConfig: erCfg,
          hwpHourlyConfig: hwpCfg,
        }),
      ).toEqual({
        chargePlugin: S2_HOURLY_CHARGE_PLUGIN_ID,
        chargePluginConfigId: "cfg-hwp",
        attributed: true,
        reason: "attributed_hourly",
        hourlyFamily: "hwp",
      });
    }

    // Solo HWP d1a35aeb row posted on ER account 2457512 fails account_mismatch.
    expect(
      resolveHourlyChargeAttribution({
        s1PluginTypeId: "hourly",
        s1PluginUuid: HWP_RES_UUID,
        unitKey: "200|2457512|6003",
        isMixedUnit: false,
        entityType: "employer",
        referenceType: "hour",
        referenceId: "hrs-er-1",
        accountId: "acct-er",
        hourlyConfig: erCfg,
        hwpHourlyConfig: hwpCfg,
      }),
    ).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      attributed: false,
      reason: "account_mismatch",
    });
  });
});

describe("per-account hourly config classification & rate isolation", () => {
  it("resolves ER and HWP global bao-hourly configs independently and fails closed on duplicates", () => {
    const res = classifyEnabledHourlyConfigs({
      configs: [
        {
          configId: "cfg-er",
          accountId: "acct-er",
          name: "BAO Hourly",
          siriusId: "s1-migration.bao-hourly",
          accountName: "Health Fund - Employer Contributions",
          settings: {},
        },
        {
          configId: "cfg-hwp",
          accountId: "acct-hwp",
          name: "BAO Hourly - HWP",
          siriusId: "s1-migration.bao-hourly-hwp",
          accountName: "Hospitality Workforce Partnership",
          settings: {},
        },
      ],
      s1AccountMap: new Map([
        [2457512, "acct-er"],
        [17602972, "acct-hwp"],
      ]),
    });
    expect(res.er?.configId).toBe("cfg-er");
    expect(res.hwp?.configId).toBe("cfg-hwp");
    expect(res.ambiguousAccounts).toEqual([]);

    const dup = classifyEnabledHourlyConfigs({
      configs: [
        { configId: "c1", accountId: "acct-hwp", name: "HWP 1", siriusId: null, accountName: "Hospitality Workforce Partnership", settings: {} },
        { configId: "c2", accountId: "acct-hwp", name: "HWP 2", siriusId: null, accountName: "Hospitality Workforce Partnership", settings: {} },
      ],
    });
    expect(dup.hwp).toBeNull();
    expect(dup.ambiguousAccounts).toEqual(["acct-hwp"]);
  });

  it("extracts ER and HWP employer rates strictly from their own UUID allow-lists without cross-account reuse", () => {
    const shopSettings = {
      [ER_UH_UUID]: { rates: { history: [{ date: "2025-01-01", rate: "6.50" }] } },
      [HWP_EC_UUID]: { rates: { history: [{ date: "2025-01-01", rate: "0.75" }] } },
    };
    const toYmd = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
    const parseRate = (v: unknown) => (/^\d+(\.\d+)?$/.test(String(v)) ? Number(v).toFixed(4) : null);

    const er = extractShopHourlyRatesForFamily({
      shopNid: 1001,
      settings: shopSettings,
      allowedUuids: ER_HOURLY_RATE_UUIDS,
      toYmd,
      parseRate,
    });
    const hwp = extractShopHourlyRatesForFamily({
      shopNid: 1001,
      settings: shopSettings,
      allowedUuids: HWP_HOURLY_RATE_UUIDS,
      toYmd,
      parseRate,
    });

    expect(er.entries).toEqual([{ date: "2025-01-01", rate: "6.5000", uuid: ER_UH_UUID, ts: null }]);
    expect(hwp.entries).toEqual([{ date: "2025-01-01", rate: "0.7500", uuid: HWP_EC_UUID, ts: null }]);
  });
});

describe("decision-impact classification, aggregation, and CSV formatting", () => {
  it("classifies reversal_risk, new_charge_risk, agree, and both_zero accurately", () => {
    expect(
      classifyHourlyImpactMonth({
        s1NetCents: 7500,
        candidateBills: false,
        hours: 100,
        effectiveRate: 0.75,
      }),
    ).toMatchObject({ classification: "reversal_risk", reversalRiskCents: 7500, newChargeRiskCents: 0 });

    expect(
      classifyHourlyImpactMonth({
        s1NetCents: 0,
        candidateBills: true,
        hours: 100,
        effectiveRate: 0.75,
      }),
    ).toMatchObject({ classification: "new_charge_risk", newChargeRiskCents: 7500, reversalRiskCents: 0 });

    expect(
      classifyHourlyImpactMonth({
        s1NetCents: 7500,
        candidateBills: true,
        hours: 100,
        effectiveRate: 0.75,
      }),
    ).toMatchObject({ classification: "agree", reversalRiskCents: 0, newChargeRiskCents: 0 });

    expect(
      classifyHourlyImpactMonth({
        s1NetCents: 0,
        candidateBills: false,
        hours: 100,
        effectiveRate: 0.75,
      }),
    ).toMatchObject({ classification: "both_zero", reversalRiskCents: 0, newChargeRiskCents: 0 });
  });

  it("enforces ER S1 per-policy status rules and HWP presets", () => {
    const erS1 = { kind: "er_s1_policy" as const };
    expect(isStatusBilledByCandidate(erS1, "DECEASED", "EC")).toBe(true);
    expect(isStatusBilledByCandidate(erS1, "DECEASED", "RES")).toBe(true);
    expect(isStatusBilledByCandidate(erS1, "DECEASED", "UH")).toBe(false);
    expect(isStatusBilledByCandidate(erS1, "LOA", "PA")).toBe(false);
    expect(isStatusBilledByCandidate(erS1, "FMLA", "PA")).toBe(true);

    const hwpAssumed = buildHwpPresetPolicy();
    expect(isStatusBilledByCandidate(hwpAssumed, "FMLA")).toBe(false);
    expect(isStatusBilledByCandidate(hwpAssumed, "COBRA")).toBe(false);
    expect(isStatusBilledByCandidate(buildHwpPresetPolicy("COBRA"), "COBRA")).toBe(true);
    expect(isStatusBilledByCandidate(buildHwpPresetPolicy("DISABILITY"), "DISABILITY")).toBe(true);
    expect(isStatusBilledByCandidate(buildHwpPresetPolicy("FMLA"), "FMLA")).toBe(true);
  });

  it("caps sample hours IDs at 10 per bucket, formats CSV without worker names, and looks up effective rates", () => {
    const rates = [
      { effectiveYmd: "2026-01-01", rate: 1.0 },
      { effectiveYmd: "2025-01-01", rate: 0.75 },
    ];
    expect(lookupEffectiveRate(rates, "2025-06-01")).toBe(0.75);
    expect(lookupEffectiveRate(rates, "2026-01-01")).toBe(1.0);
    expect(lookupEffectiveRate(rates, "2024-12-31")).toBeNull();

    const agg = new HourlyImpactAggregator();
    for (let i = 1; i <= 15; i++) {
      agg.add({
        account: "hwp",
        statusCode: "COBRA",
        statusName: "COBRA",
        s1PolicyFamily: HWP_UH_UUID,
        yearMonth: "2025-09",
        hoursId: `hrs-${i}`,
        hours: 10,
        s1NetCents: 750,
        result: {
          classification: "reversal_risk",
          candidateBills: false,
          expectedCents: 0,
          reversalRiskCents: 750,
          newChargeRiskCents: 0,
        },
      });
    }
    const buckets = agg.getBuckets();
    expect(buckets).toHaveLength(1);
    expect(buckets[0].sampleHoursIds).toHaveLength(10);
    expect(agg.getTotals().reversalRiskDollars).toBe("112.50");

    const csv = formatImpactBucketsCsv(buckets);
    expect(csv).toContain("account,status_code,status_name,s1_policy_family,year_month");
    expect(csv).toContain(`hwp,COBRA,COBRA,${HWP_UH_UUID},2025-09,15,15,0,0,0,150.00,112.50,112.50,0.00`);
  });

  it("Section 5(a): confirms employer-scoped charge configs override global configs for the same account", () => {
    const merged = mergeEnabledChargeConfigs(
      [{ id: "global-er", pluginId: "bao-hourly", name: "Global ER", enabled: true, scope: "global", employerId: null, account: "acct-er", settings: {} }],
      [{ id: "emp-er", pluginId: "bao-hourly", name: "Emp ER", enabled: true, scope: "employer", employerId: "emp-1", account: "acct-er", settings: {} }],
    );
    expect(merged.map((c) => c.id)).toEqual(["emp-er"]);
  });
});
