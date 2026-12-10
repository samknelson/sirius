import { describe, expect, it } from "vitest";
import { storage } from "../../../../server/storage/database";
import {
  entries, WORKER, EMPLOYER, HOURS_ID, ACCOUNT, CONFIG_ID, eaIdFor, EA_ID,
  persist, addImported, plugin, config, ctx, run, netTotalForEa,
} from "./fixtures/hourly-reconciliation";

describe("imported S1 history as billing base", () => {
  it("creates a full base when neither native nor imported base exists", async () => {
    const r = await run(100);
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].referenceType).toBe("hour");
    expect(r.transactions[0].amount).toBe("400.00");
  });

  it("unchanged historical save: linked imported base, no new charge", async () => {
    addImported("400.00"); // 100 hrs @ $4 imported from S1
    const r = await run(100);
    expect(r.transactions).toHaveLength(0);
    expect(netTotalForEa()).toBe(400.0);
  });

  it("changed historical save: only the net delta adjustment vs the imported base", async () => {
    const imported = addImported("400.00");
    const r = await run(120); // expected 480 → +80 delta
    expect(r.transactions).toHaveLength(1);
    const t = r.transactions[0];
    expect(t.referenceType).toBe("hour_adjustment");
    expect(t.amount).toBe("80.00");
    expect(t.metadata?.baseSource).toBe("s1-import");
    expect(t.metadata?.originalEntryId).toBe(imported.id);
    expect(t.metadata?.importedBaseIds).toEqual([imported.id]);
    expect(netTotalForEa()).toBe(480.0);
    // rerun: idempotent
    const r2 = await run(120);
    expect(r2.transactions).toHaveLength(0);
  });

  it("multi-entry imported history sums into the base (multi-pay-period month)", async () => {
    addImported("250.00");
    addImported("150.00");
    const r = await run(100); // expected 400 == 250 + 150
    expect(r.transactions).toHaveLength(0);
  });

  it("already-duplicated month: one correcting adjustment, reruns move no money", async () => {
    addImported("400.00");
    // simulate the pre-fix duplicate: a native full base was created on save
    persist([
      {
        chargePlugin: "bao-hourly",
        chargePluginKey: `${CONFIG_ID}:${EA_ID}:${HOURS_ID}`,
        chargePluginConfigId: CONFIG_ID,
        accountId: ACCOUNT,
        entityType: "employer",
        entityId: EMPLOYER,
        amount: "400.00",
        description: "dup base",
        transactionDate: new Date(2026, 3, 1),
        statementYmd: "2026-04-01",
        referenceType: "hour",
        referenceId: HOURS_ID,
        metadata: {},
      } as any,
    ]);
    expect(netTotalForEa()).toBe(800.0);

    const r = await run(100); // expected 400 → single -400 correction
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].amount).toBe("-400.00");
    expect(r.transactions[0].referenceType).toBe("hour_adjustment");
    expect(netTotalForEa()).toBe(400.0);
    // imported base preserved — history is corrected, never deleted
    expect(entries.some((e) => e.chargePlugin === "s1-import")).toBe(true);
    expect(
      entries.filter((e) => e.chargePlugin === "bao-hourly" && e.referenceType === "hour"),
    ).toHaveLength(1); // still exactly one native full charge

    const r2 = await run(100);
    expect(r2.transactions).toHaveLength(0); // rerun: no further money movement
  });

  it("imported history on a different billed account never suppresses the base", async () => {
    addImported("400.00", { eaId: eaIdFor(EMPLOYER, "acct-other") });
    const r = await run(100);
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].referenceType).toBe("hour");
    expect(r.transactions[0].amount).toBe("400.00");
  });

  it("unlinked (s1-unknown) imported rows do not count as a base", async () => {
    addImported("400.00", { referenceType: "s1-unknown" });
    const r = await run(100);
    expect(r.transactions).toHaveLength(1); // full base — nothing linked yet
    expect(r.transactions[0].referenceType).toBe("hour");
  });

  it("zeroed hours: imported base preserved, one offset adjustment to net $0, rerun no-op", async () => {
    const imported = addImported("400.00");
    const r = await run(0); // no charge applies
    expect(r.transactions).toHaveLength(1);
    const t = r.transactions[0];
    expect(t.referenceType).toBe("hour_adjustment");
    expect(t.amount).toBe("-400.00");
    expect(t.metadata?.adjustmentType).toBe("no_longer_qualifying");
    expect(t.metadata?.baseSource).toBe("s1-import");
    expect(netTotalForEa()).toBe(0.0);
    expect(entries.some((e) => e.id === imported.id)).toBe(true); // never deleted
    const r2 = await run(0);
    expect(r2.transactions).toHaveLength(0); // idempotent
  });

  it("newly non-billed status: imported base offset to $0, not deleted", async () => {
    addImported("400.00");
    const nonBilledConfig = {
      ...config,
      settings: { nonBilledEmploymentStatusIds: ["status-active"] },
    };
    const result = await plugin.execute(ctx(100), nonBilledConfig);
    expect(result.success).toBe(true);
    persist(result.transactions);
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0].amount).toBe("-400.00");
    expect(netTotalForEa()).toBe(0.0);
    expect(entries.some((e) => e.chargePlugin === "s1-import")).toBe(true);
  });

  it("no effective rate: imported base offset to $0", async () => {
    addImported("400.00");
    (storage as any).baoEmployerRates.getEffectiveRate = async () => null;
    try {
      const r = await run(100);
      expect(r.transactions).toHaveLength(1);
      expect(r.transactions[0].amount).toBe("-400.00");
      expect(netTotalForEa()).toBe(0.0);
    } finally {
      (storage as any).baoEmployerRates.getEffectiveRate = async () => ({
        id: "rate-1",
        rate: "4.00",
        effectiveYmd: "2020-01-01",
      });
    }
  });

  it("no imported history + no charge: still a plain no-op (no phantom offset)", async () => {
    const r = await run(0);
    expect(r.transactions).toHaveLength(0);
    expect(entries).toHaveLength(0);
  });

  it("imported+native duplicate that becomes non-billable: native rows deleted, imported offset, rerun no-op", async () => {
    addImported("400.00");
    persist([
      {
        chargePlugin: "bao-hourly",
        chargePluginKey: `${CONFIG_ID}:${EA_ID}:${HOURS_ID}`,
        chargePluginConfigId: CONFIG_ID,
        accountId: ACCOUNT,
        entityType: "employer",
        entityId: EMPLOYER,
        amount: "400.00",
        description: "dup base",
        transactionDate: new Date(2026, 3, 1),
        statementYmd: "2026-04-01",
        referenceType: "hour",
        referenceId: HOURS_ID,
        metadata: {},
      } as any,
    ]);
    const r = await run(0);
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].amount).toBe("-400.00"); // offsets the imported fact only
    // native base gone, imported preserved, net $0
    expect(entries.filter((e) => e.chargePlugin === "bao-hourly" && e.referenceType === "hour")).toHaveLength(0);
    expect(entries.some((e) => e.chargePlugin === "s1-import")).toBe(true);
    expect(netTotalForEa()).toBe(0.0);
    const r2 = await run(0);
    expect(r2.transactions).toHaveLength(0);
  });

  it("hours restored after an offset: delta adjustment rebuilds the charge from the offset net", async () => {
    addImported("400.00");
    await run(0); // posts -400 offset
    const r = await run(100); // expected 400, net currently 0 → +400 delta
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].referenceType).toBe("hour_adjustment");
    expect(r.transactions[0].amount).toBe("400.00");
    expect(netTotalForEa()).toBe(400.0);
  });


  it("verifyEntry counts linked imported history in the posted total", async () => {
    addImported("400.00");
    await run(120); // posts the +80 adjustment
    const adj = entries.find((e) => e.referenceType === "hour_adjustment")!;
    // verify against the ADJUSTMENT's data (has worker/employer/hours meta);
    // build a native-base-shaped entry for the verify call
    const verification = await (plugin as any).verifyEntry(
      {
        id: adj.id,
        chargePlugin: "bao-hourly",
        chargePluginKey: `${CONFIG_ID}:${EA_ID}:${HOURS_ID}`,
        eaId: EA_ID,
        amount: adj.amount,
        memo: "",
        referenceType: "hour",
        referenceId: HOURS_ID,
        date: new Date(2026, 3, 1),
        data: { workerId: WORKER, employerId: EMPLOYER, year: 2026, month: 4, day: 1, hours: 120 },
      },
      config,
    );
    expect(verification.isValid).toBe(true); // 400 imported + 80 adj == 480 expected
  });
});
