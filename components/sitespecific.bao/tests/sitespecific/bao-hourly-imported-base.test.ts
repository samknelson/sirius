import { describe, expect, it } from "vitest";
import { storage } from "../../../../server/storage/database";
import {
  entries, WORKER, EMPLOYER, HOURS_ID, ACCOUNT, CONFIG_ID, eaIdFor, EA_ID,
  persist, addImported, plugin, config, ctx, run, netTotalForEa,
} from "./fixtures/hourly-reconciliation";

describe("imported S1 history as billing base", () => {
  it("creates a full base when neither native nor imported base exists", async () => {
    const before = Date.now();
    const r = await run(100);
    const after = Date.now();
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0].referenceType).toBe("hour");
    expect(r.transactions[0].amount).toBe("400.00");
    expect(r.transactions[0].transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(r.transactions[0].transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(r.transactions[0].statementYmd).toBe("2026-04-01");
  });

  it("unchanged historical save: linked imported base, no new charge", async () => {
    addImported("400.00"); // 100 hrs @ $4 imported from S1
    const r = await run(100);
    expect(r.transactions).toHaveLength(0);
    expect(netTotalForEa()).toBe(400.0);
  });

  it("changed historical save: only the net delta adjustment vs the imported base", async () => {
    const imported = addImported("400.00");
    const before = Date.now();
    const r = await run(120); // expected 480 → +80 delta
    const after = Date.now();
    expect(r.transactions).toHaveLength(1);
    const t = r.transactions[0];
    expect(t.referenceType).toBe("hour_adjustment");
    expect(t.amount).toBe("80.00");
    expect(t.transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(t.transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(t.statementYmd).toBe("2026-04-01");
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
    const before = Date.now();
    const r = await run(0); // no charge applies
    const after = Date.now();
    expect(r.transactions).toHaveLength(1);
    const t = r.transactions[0];
    expect(t.referenceType).toBe("hour_adjustment");
    expect(t.amount).toBe("-400.00");
    expect(t.transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(t.transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(t.statementYmd).toBe("2026-04-01");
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

  describe("attributed S1 hourly bases (chargePlugin = bao-hourly)", () => {
    function addAttributedImported(amount: string, s1LedgerId = 9501) {
      const e = {
        id: `attr-${s1LedgerId}`,
        chargePlugin: "bao-hourly",
        chargePluginKey: `ar-${s1LedgerId}`,
        chargePluginConfigId: CONFIG_ID,
        eaId: EA_ID,
        amount,
        referenceType: "hour",
        referenceId: HOURS_ID,
        data: {
          source: "s1-migration",
          s1LedgerId,
          s1PluginTypeId: "hourly",
          s1PluginUuid: "54a9b912-1658-4d97-934a-d31b277f33b5",
          s1AttributionRule: "s1-hourly-v1",
        },
      };
      entries.push(e);
      return e;
    }

    it("unchanged save posts zero new bases and counts attributed rows once", async () => {
      addAttributedImported("250.00", 9501);
      addAttributedImported("150.00", 9502);
      const r = await run(100); // 100 * $4 = $400 == 250 + 150
      expect(r.transactions).toHaveLength(0);
      expect(netTotalForEa()).toBe(400.0);
    });

    it("combines attributed bao-hourly bases and unattributed s1-import addend without double counting", async () => {
      addAttributedImported("250.00", 9503);
      addImported("150.00");
      const r1 = await run(100);
      expect(r1.transactions).toHaveLength(0);

      const r2 = await run(110); // expected $440 → +$40 delta
      expect(r2.transactions).toHaveLength(1);
      expect(r2.transactions[0].referenceType).toBe("hour_adjustment");
      expect(r2.transactions[0].amount).toBe("40.00");
      expect(netTotalForEa()).toBe(440.0);
    });

    it("zeroed hours never hard-deletes attributed imported bases; appends reversing adjustment", async () => {
      const imp = addAttributedImported("400.00", 9504);
      const before = Date.now();
      const r = await run(0);
      const after = Date.now();
      expect(r.transactions).toHaveLength(1);
      expect(r.transactions[0].referenceType).toBe("hour_adjustment");
      expect(r.transactions[0].amount).toBe("-400.00");
      expect(r.transactions[0].transactionDate.getTime()).toBeGreaterThanOrEqual(before);
      expect(r.transactions[0].transactionDate.getTime()).toBeLessThanOrEqual(after);
      expect(r.transactions[0].statementYmd).toBe("2026-04-01");
      expect(r.transactions[0].metadata?.baseSource).toBe("s1-import");
      expect(entries.some((e) => e.id === imp.id)).toBe(true);
      expect(netTotalForEa()).toBe(0.0);

      const r2 = await run(0);
      expect(r2.transactions).toHaveLength(0);
    });

    it("verifyEntry resolves attributed imported base via worker_hours without native metadata", async () => {
      const imp = addAttributedImported("400.00", 9505);
      (storage as any).workerHours = {
        async getWorkerHoursById(id: string) {
          if (id !== HOURS_ID) return null;
          return {
            id: HOURS_ID,
            workerId: WORKER,
            employerId: EMPLOYER,
            year: 2026,
            month: 4,
            day: 1,
            hours: 100,
            employmentStatusId: "status-active",
            home: false,
          };
        },
      };
      const ok = await (plugin as any).verifyEntry(
        { ...imp, memo: "S1 hourly", date: new Date(2026, 3, 1) },
        config,
      );
      expect(ok.isValid).toBe(true);
      expect(ok.expectedAmount).toBe("400.00");

      // Zeroed hours + reversing adjustment verifies at $0.00
      await run(0);
      (storage as any).workerHours = {
        async getWorkerHoursById() {
          return {
            id: HOURS_ID,
            workerId: WORKER,
            employerId: EMPLOYER,
            year: 2026,
            month: 4,
            day: 1,
            hours: 0,
            employmentStatusId: "status-active",
            home: false,
          };
        },
      };
      const zeroOk = await (plugin as any).verifyEntry(
        { ...imp, memo: "S1 hourly", date: new Date(2026, 3, 1) },
        config,
      );
      expect(zeroOk.isValid).toBe(true);
      expect(zeroOk.expectedAmount).toBe("0.00");
    });
  });

  describe("reconcileFromYmd frozen-month switch", () => {
    it("frozen month (work month before reconcileFromYmd): makes no ledger change and returns skipped_frozen_month", async () => {
      // ctx() is work month 2026-04; cutoff 2026-05-01 freezes 2026-04.
      const frozenConfig = {
        ...config,
        settings: {
          reconcileFromYmd: "2026-05-01",
          nonBilledEmploymentStatusIds: ["status-active"],
        },
      };
      // Even with an imported base and a non-billed status that would otherwise
      // post a reversing offset, a frozen month makes zero ledger changes.
      addImported("400.00");
      const r = await plugin.execute(ctx(100), frozenConfig);
      expect(r.success).toBe(true);
      expect(r.transactions).toHaveLength(0);
      expect(r.message).toContain("skipped_frozen_month");
      expect(netTotalForEa()).toBe(400.0);
    });

    it("unfrozen month (work month on or after reconcileFromYmd): unchanged billing behavior", async () => {
      // ctx() is work month 2026-04; cutoff 2026-04-01 does NOT freeze 2026-04.
      const unfrozenConfig = {
        ...config,
        settings: { reconcileFromYmd: "2026-04-01" },
      };
      const r = await plugin.execute(ctx(100), unfrozenConfig);
      expect(r.success).toBe(true);
      expect(r.transactions).toHaveLength(1);
      expect(r.transactions[0].amount).toBe("400.00");
    });

    it("empty or unset reconcileFromYmd: unchanged billing behavior", async () => {
      const emptyConfig = {
        ...config,
        settings: { reconcileFromYmd: "" },
      };
      const r = await plugin.execute(ctx(100), emptyConfig);
      expect(r.success).toBe(true);
      expect(r.transactions).toHaveLength(1);
      expect(r.transactions[0].amount).toBe("400.00");
    });
  });
});
