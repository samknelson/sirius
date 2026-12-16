import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { storage } from "../../../../server/storage/database";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-premium";
import {
  BaoPremiumBackfillError,
  backfillProviderPremiumCharges,
} from "../../server/services/sitespecific/bao/premium-backfill";
import { registerBaoPremiumFilesRoutes } from "../../server/modules/sitespecific/bao/premium-files";
import type { BaoPremiumFilesStorage } from "../../server/storage/sitespecific/bao/premium-files";
import type { LedgerTransaction } from "../../../../server/plugins/ledger/charge/types";

const PROVIDER_A = "provider-kaiser";
const PROVIDER_B = "provider-other";
const BENEFIT_1 = "benefit-kaiser-med";
const BENEFIT_2 = "benefit-kaiser-dental";
const BENEFIT_OTHER = "benefit-other-provider";
const ACCOUNT_ID = "account-provider-premium";
const CONFIG_ID = "cfg-bao-premium-1";
const SUB_1 = "worker-sub-1";
const SUB_2 = "worker-sub-2";
const SUB_ORPHAN = "worker-sub-orphan";
const EMPLOYER_1 = "employer-1";

interface FakeLedgerEntry {
  id: string;
  chargePlugin: string;
  chargePluginKey: string;
  chargePluginConfigId: string;
  eaId: string;
  amount: string;
  referenceType: string;
  referenceId: string;
  statementYmd: string;
  memo: string;
  date: Date;
  data: Record<string, any>;
}

interface FakeCoverageGroup {
  subscriberWorkerId: string;
  benefitId: string;
  year: number;
  month: number;
  ownWmbId: string | null;
  dependentWmbIds: string[];
  employerId: string | null;
}

describe("BAO provider premium backfill service", () => {
  let entries: FakeLedgerEntry[];
  let coverageGroups: FakeCoverageGroup[];
  let rates: Array<{
    benefitId: string;
    coverageTier: "1" | "2" | "3+";
    rate: string;
    effectiveYmd: string;
  }>;
  let sweptMonths: Array<{
    eaId: string;
    workerId: string;
    benefitId: string;
    ym: string;
  }>;
  let existingEas: Map<string, { id: string }>;
  let eaGetOrCreateCalls: number;
  let nextEntryId: number;

  function eaMapKey(entityType: string, entityId: string, accountId: string) {
    return `${entityType}:${entityId}:${accountId}`;
  }

  function inBounds(
    year: number,
    month: number,
    bounds?: { startYm?: string; endYm?: string },
  ) {
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    if (bounds?.startYm && ym < bounds.startYm) return false;
    if (bounds?.endYm && ym > bounds.endYm) return false;
    return true;
  }

  async function persistTransactions(transactions: LedgerTransaction[]) {
    for (const tx of transactions) {
      const key = eaMapKey(tx.entityType, tx.entityId, tx.accountId);
      let ea = existingEas.get(key);
      if (!ea) {
        ea = { id: `ea:${tx.entityId}:${tx.accountId}` };
        existingEas.set(key, ea);
      }
      const existingIdx = entries.findIndex(
        (e) =>
          e.chargePlugin === tx.chargePlugin &&
          e.chargePluginKey === tx.chargePluginKey,
      );
      const record: FakeLedgerEntry = {
        id: `entry-${nextEntryId++}`,
        chargePlugin: tx.chargePlugin,
        chargePluginKey: tx.chargePluginKey,
        chargePluginConfigId: tx.chargePluginConfigId ?? CONFIG_ID,
        eaId: ea.id,
        amount: tx.amount,
        referenceType: tx.referenceType || "wmb",
        referenceId: tx.referenceId || "",
        statementYmd: tx.statementYmd || "2026-01-01",
        memo: tx.memo ?? tx.description,
        date: tx.transactionDate,
        data: tx.metadata ?? {},
      };
      if (existingIdx >= 0) {
        entries[existingIdx] = record;
      } else {
        entries.push(record);
      }
    }
    return 0;
  }

  beforeEach(() => {
    entries = [];
    sweptMonths = [];
    existingEas = new Map();
    eaGetOrCreateCalls = 0;
    nextEntryId = 1;

    rates = [
      { benefitId: BENEFIT_1, coverageTier: "1", rate: "500.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_1, coverageTier: "2", rate: "950.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_1, coverageTier: "3+", rate: "1300.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_2, coverageTier: "1", rate: "60.00", effectiveYmd: "2026-01-01" },
    ];

    coverageGroups = [
      // Tier 2 (subscriber + 1 dependent) in 2026-01
      {
        subscriberWorkerId: SUB_1,
        benefitId: BENEFIT_1,
        year: 2026,
        month: 1,
        ownWmbId: "wmb-sub1-2026-01",
        dependentWmbIds: ["wmb-dep1-2026-01"],
        employerId: EMPLOYER_1,
      },
      // Tier 1 in 2026-02
      {
        subscriberWorkerId: SUB_2,
        benefitId: BENEFIT_2,
        year: 2026,
        month: 2,
        ownWmbId: "wmb-sub2-2026-02",
        dependentWmbIds: [],
        employerId: EMPLOYER_1,
      },
      // Orphan dependent (no own subscriber WMB, 2 dependents -> Tier 3+) in 2026-01
      {
        subscriberWorkerId: SUB_ORPHAN,
        benefitId: BENEFIT_1,
        year: 2026,
        month: 1,
        ownWmbId: null,
        dependentWmbIds: ["wmb-orph-dep1", "wmb-orph-dep2"],
        employerId: EMPLOYER_1,
      },
    ];

    (storage as any).trustProviders = {
      async getTrustProvider(id: string) {
        if (id === PROVIDER_A) return { id: PROVIDER_A, name: "Kaiser" };
        if (id === PROVIDER_B) return { id: PROVIDER_B, name: "Other" };
        return undefined;
      },
    };
    (storage as any).trustBenefits = {
      async getAllTrustBenefits() {
        return [
          { id: BENEFIT_1, name: "Kaiser Medical", providerId: PROVIDER_A },
          { id: BENEFIT_2, name: "Kaiser Dental", providerId: PROVIDER_A },
          { id: BENEFIT_OTHER, name: "Other Plan", providerId: PROVIDER_B },
        ];
      },
      async getTrustBenefit(id: string) {
        const list = await (storage as any).trustBenefits.getAllTrustBenefits();
        return list.find((b: any) => b.id === id);
      },
    };
    (storage as any).pluginConfigs = {
      async search(_kind: string, filter: any) {
        if (filter.pluginId !== "sitespecific-bao-premium") return [];
        return [
          {
            config: {
              id: CONFIG_ID,
              pluginId: "sitespecific-bao-premium",
              name: "BAO Provider Premium",
              enabled: true,
              data: {},
            },
            subsidiary: {
              scope: "global",
              employerId: null,
              account: ACCOUNT_ID,
            },
          },
        ];
      },
    };
    (storage as any).workers = {
      async getWorker(id: string) {
        return { id, contactId: `contact-${id}` };
      },
    };
    (storage as any).contacts = {
      async getContact(id: string) {
        return { id, displayName: `Name ${id}` };
      },
    };
    (storage as any).baoPremiumRates = {
      async tableExists() {
        return true;
      },
      async getEffectiveRate(
        benefitId: string,
        tier: "1" | "2" | "3+",
        asOfYmd: string,
      ) {
        return rates
          .filter(
            (r) =>
              r.benefitId === benefitId &&
              r.coverageTier === tier &&
              r.effectiveYmd <= asOfYmd,
          )
          .sort((a, b) => b.effectiveYmd.localeCompare(a.effectiveYmd))[0];
      },
    };
    (storage as any).baoLedger = {
      async listPremiumCoverageByBenefits(
        benefitIds: string[],
        bounds?: { startYm?: string; endYm?: string },
      ) {
        return coverageGroups.filter(
          (g) =>
            benefitIds.includes(g.benefitId) &&
            inBounds(g.year, g.month, bounds),
        );
      },
      async getPremiumCoverage(
        subscriberWorkerId: string,
        benefitId: string,
        month: number,
        year: number,
      ) {
        const match = coverageGroups.find(
          (g) =>
            g.subscriberWorkerId === subscriberWorkerId &&
            g.benefitId === benefitId &&
            g.month === month &&
            g.year === year,
        );
        return match
          ? {
              ownWmbId: match.ownWmbId,
              dependentWmbIds: [...match.dependentWmbIds],
              employerId: match.employerId,
            }
          : { ownWmbId: null, dependentWmbIds: [], employerId: null };
      },
    };
    (storage as any).baoPremiumFiles = {
      async listExistingPremiumEntrySubjects(
        benefitIds: string[],
        bounds?: { startYm?: string; endYm?: string },
      ) {
        return entries
          .filter(
            (e) =>
              e.chargePlugin === "sitespecific-bao-premium" &&
              benefitIds.includes(e.data.benefitId) &&
              inBounds(e.data.benefitYear, e.data.benefitMonth, bounds),
          )
          .map((e) => ({
            subscriberWorkerId: e.data.workerId,
            benefitId: e.data.benefitId,
            year: e.data.benefitYear,
            month: e.data.benefitMonth,
            employerId: e.data.employerId ?? null,
            eaId: e.eaId,
          }));
      },
      async listSweptMonths(
        benefitIds: string[],
        bounds?: { startYm?: string; endYm?: string },
      ) {
        return sweptMonths.filter((s) => {
          if (!benefitIds.includes(s.benefitId)) return false;
          if (bounds?.startYm && s.ym < bounds.startYm) return false;
          if (bounds?.endYm && s.ym > bounds.endYm) return false;
          return true;
        });
      },
      async isMonthSwept(
        eaId: string,
        workerId: string,
        benefitId: string,
        statementYmd: string,
      ) {
        const ym = statementYmd.slice(0, 7);
        return sweptMonths.some(
          (s) =>
            s.eaId === eaId &&
            s.workerId === workerId &&
            s.benefitId === benefitId &&
            s.ym === ym,
        );
      },
    };
    (storage as any).ledger = {
      ea: {
        async getByEntityAndAccount(
          entityType: string,
          entityId: string,
          accountId: string,
        ) {
          return existingEas.get(eaMapKey(entityType, entityId, accountId));
        },
        async getOrCreate(
          entityType: string,
          entityId: string,
          accountId: string,
        ) {
          eaGetOrCreateCalls++;
          const key = eaMapKey(entityType, entityId, accountId);
          let ea = existingEas.get(key);
          if (!ea) {
            ea = { id: `ea:${entityId}:${accountId}` };
            existingEas.set(key, ea);
          }
          return ea;
        },
      },
      entries: {
        async getByChargePluginKey(pluginId: string, key: string) {
          return entries.find(
            (e) => e.chargePlugin === pluginId && e.chargePluginKey === key,
          );
        },
        async update(id: string, patch: any) {
          const entry = entries.find((e) => e.id === id);
          if (!entry) return undefined;
          Object.assign(entry, patch);
          return entry;
        },
        async deleteByChargePluginKey(pluginId: string, key: string) {
          const before = entries.length;
          entries = entries.filter(
            (e) => !(e.chargePlugin === pluginId && e.chargePluginKey === key),
          );
          return entries.length < before;
        },
      },
    };
  });

  const deps = {
    isPluginEnabled: async () => true,
    persistTransactions,
  };

  it("previews missing charges without writing ledger entries or creating entity accounts", async () => {
    const preview = await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: true },
      deps,
    );

    expect(preview).toMatchObject({
      providerId: PROVIDER_A,
      dryRun: true,
      benefitCount: 2,
      evaluated: 3,
      created: 3,
      updated: 0,
      deleted: 0,
      unchanged: 0,
      skippedSwept: 0,
      errors: 0,
    });
    expect(entries).toHaveLength(0);
    expect(eaGetOrCreateCalls).toBe(0);
  });

  it("creates subscriber, dependent-tier, and orphan-dependent charges and is idempotent on rerun", async () => {
    const first = await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: false },
      deps,
    );
    expect(first).toMatchObject({
      dryRun: false,
      evaluated: 3,
      created: 3,
      updated: 0,
      deleted: 0,
      unchanged: 0,
      skippedSwept: 0,
      errors: 0,
    });

    expect(entries).toHaveLength(3);
    const sub1Entry = entries.find((e) => e.data.workerId === SUB_1)!;
    expect(sub1Entry.amount).toBe("950.00");
    expect(sub1Entry.data.coverageTier).toBe("2");

    const sub2Entry = entries.find((e) => e.data.workerId === SUB_2)!;
    expect(sub2Entry.amount).toBe("60.00");
    expect(sub2Entry.data.coverageTier).toBe("1");

    const orphanEntry = entries.find((e) => e.data.workerId === SUB_ORPHAN)!;
    expect(orphanEntry.amount).toBe("1300.00");
    expect(orphanEntry.data.coverageTier).toBe("3+");
    expect(orphanEntry.data.orphanSubscriberWmb).toBe(true);
    expect(orphanEntry.memo).toContain("NO SUBSCRIBER WMB");

    // Re-running is idempotent: no duplicates, all unchanged
    const second = await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: false },
      deps,
    );
    expect(second).toMatchObject({
      evaluated: 3,
      created: 0,
      updated: 0,
      deleted: 0,
      unchanged: 3,
      skippedSwept: 0,
      errors: 0,
    });
    expect(entries).toHaveLength(3);
  });

  it("updates changed unpaid charges, deletes removed unpaid coverage, and preserves swept months", async () => {
    // Initial live backfill creates all 3 entries
    await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: false },
      deps,
    );
    const eaId = `ea:${PROVIDER_A}:${ACCOUNT_ID}`;

    // Sweep SUB_1 (2026-01) into a premium file
    sweptMonths.push({
      eaId,
      workerId: SUB_1,
      benefitId: BENEFIT_1,
      ym: "2026-01",
    });

    // Change tier-2 rate (affects swept SUB_1 — MUST NOT be touched)
    // and tier-3+ rate (affects unpaid SUB_ORPHAN — MUST be updated)
    rates = [
      { benefitId: BENEFIT_1, coverageTier: "1", rate: "500.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_1, coverageTier: "2", rate: "999.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_1, coverageTier: "3+", rate: "1450.00", effectiveYmd: "2026-01-01" },
      { benefitId: BENEFIT_2, coverageTier: "1", rate: "60.00", effectiveYmd: "2026-01-01" },
    ];
    // Remove coverage for unpaid SUB_2 (2026-02) — MUST be deleted
    coverageGroups = coverageGroups.filter((g) => g.subscriberWorkerId !== SUB_2);

    // Preview first — zero mutations
    const preview = await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: true },
      deps,
    );
    expect(preview).toMatchObject({
      dryRun: true,
      evaluated: 3,
      created: 0,
      updated: 1,
      deleted: 1,
      unchanged: 0,
      skippedSwept: 1,
      errors: 0,
    });
    expect(entries.find((e) => e.data.workerId === SUB_ORPHAN)?.amount).toBe("1300.00");
    expect(entries.find((e) => e.data.workerId === SUB_2)).toBeDefined();

    // Live run applies unpaid update + delete and leaves swept SUB_1 untouched
    const live = await backfillProviderPremiumCharges(
      { providerId: PROVIDER_A, dryRun: false },
      deps,
    );
    expect(live).toMatchObject({
      dryRun: false,
      evaluated: 3,
      created: 0,
      updated: 1,
      deleted: 1,
      unchanged: 0,
      skippedSwept: 1,
      errors: 0,
    });

    // Swept SUB_1 still has its original settled $950.00 amount
    expect(entries.find((e) => e.data.workerId === SUB_1)?.amount).toBe("950.00");
    // Unpaid SUB_ORPHAN updated to $1450.00
    expect(entries.find((e) => e.data.workerId === SUB_ORPHAN)?.amount).toBe("1450.00");
    // Unpaid SUB_2 deleted
    expect(entries.find((e) => e.data.workerId === SUB_2)).toBeUndefined();
  });

  it("respects optional startYm and endYm month bounds", async () => {
    const result = await backfillProviderPremiumCharges(
      {
        providerId: PROVIDER_A,
        dryRun: false,
        startYm: "2026-02",
        endYm: "2026-02",
      },
      deps,
    );

    expect(result).toMatchObject({
      evaluated: 1,
      created: 1,
      startYm: "2026-02",
      endYm: "2026-02",
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].data.workerId).toBe(SUB_2);
  });

  it("rejects unknown providers with 404", async () => {
    await expect(
      backfillProviderPremiumCharges(
        { providerId: "missing-provider", dryRun: true },
        deps,
      ),
    ).rejects.toThrow(BaoPremiumBackfillError);
  });
});

describe("BAO provider premium backfill route gating", () => {
  let componentEnabled = true;
  let base = "";
  let closeServer: (() => Promise<void>) | undefined;
  const runBackfill = vi.fn(async (input: any) => ({
    providerId: input.providerId,
    dryRun: input.dryRun,
    startYm: input.startYm ?? null,
    endYm: input.endYm ?? null,
    benefitCount: 1,
    evaluated: 2,
    created: 2,
    updated: 0,
    deleted: 0,
    unchanged: 0,
    skippedSwept: 0,
    errors: 0,
  }));

  const fakeFilesStorage: BaoPremiumFilesStorage = {
    tableExists: async () => true,
    list: async () => [],
    get: async () => undefined,
    getRows: async () => [],
    generate: async () => undefined,
    isMonthSwept: async () => false,
    listExistingPremiumEntrySubjects: async () => [],
    listSweptMonths: async () => [],
  };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const requireAuth: any = (req: any, res: any, next: any) => {
      if (req.header("x-auth") !== "yes") {
        return res.status(401).json({ message: "auth required" });
      }
      next();
    };
    const requireAccess: any =
      (policy: string) => (req: any, res: any, next: any) => {
        if (policy === "admin" && req.header("x-admin") !== "yes") {
          return res.status(403).json({ message: "admin required" });
        }
        if (policy === "staff" && req.header("x-staff") !== "yes") {
          return res.status(403).json({ message: "staff required" });
        }
        next();
      };
    const componentMiddleware: any = (_req: any, res: any, next: any) => {
      if (!componentEnabled) {
        return res.status(403).json({ error: "component_disabled" });
      }
      next();
    };

    registerBaoPremiumFilesRoutes(
      app,
      requireAuth,
      () => () => undefined,
      requireAccess,
      {
        filesStorage: fakeFilesStorage,
        ratesTableExists: async () => true,
        componentMiddleware,
        runBackfill,
      },
    );

    const server = await new Promise<any>((resolve) => {
      const value = app.listen(0, "127.0.0.1", () => resolve(value));
    });
    base = `http://127.0.0.1:${server.address().port}`;
    closeServer = () =>
      new Promise((resolve, reject) =>
        server.close((error: Error) => (error ? reject(error) : resolve())),
      );
  });

  afterAll(async () => {
    await closeServer?.();
  });

  beforeEach(() => {
    componentEnabled = true;
    runBackfill.mockClear();
  });

  it("enforces authentication, component gate, and admin-only access", async () => {
    const url = `${base}/api/sitespecific/bao/premium/charges/backfill`;
    const body = JSON.stringify({ providerId: PROVIDER_A, dryRun: true });
    const jsonHeaders = { "content-type": "application/json" };

    // Unauthenticated -> 401
    expect(
      (await fetch(url, { method: "POST", headers: jsonHeaders, body })).status,
    ).toBe(401);

    // Non-admin staff -> 403
    expect(
      (
        await fetch(url, {
          method: "POST",
          headers: { ...jsonHeaders, "x-auth": "yes", "x-staff": "yes" },
          body,
        })
      ).status,
    ).toBe(403);

    // Component disabled -> 403 even for admin
    componentEnabled = false;
    expect(
      (
        await fetch(url, {
          method: "POST",
          headers: { ...jsonHeaders, "x-auth": "yes", "x-admin": "yes" },
          body,
        })
      ).status,
    ).toBe(403);
    componentEnabled = true;

    // Admin -> 200
    const okRes = await fetch(url, {
      method: "POST",
      headers: { ...jsonHeaders, "x-auth": "yes", "x-admin": "yes" },
      body,
    });
    expect(okRes.status).toBe(200);
    expect(runBackfill).toHaveBeenCalledWith({
      providerId: PROVIDER_A,
      dryRun: true,
    });
  });

  it("rejects invalid month bounds with 400", async () => {
    const url = `${base}/api/sitespecific/bao/premium/charges/backfill`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-auth": "yes",
        "x-admin": "yes",
      },
      body: JSON.stringify({
        providerId: PROVIDER_A,
        startYm: "2026-05",
        endYm: "2026-02",
      }),
    });
    expect(res.status).toBe(400);
    expect(runBackfill).not.toHaveBeenCalled();
  });
});
