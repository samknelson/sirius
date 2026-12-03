/** In-memory BAO hourly billing fixtures, also used by the dependent migration tests. */
import { beforeEach } from "vitest";

// Initialize storage before the plugin to avoid its import cycle.
import { storage } from "../../../../../server/storage/database";
import { getChargePlugin } from "../../../../../server/plugins/ledger/charge/registry";
import "../../../server/plugins/ledger/charge/plugins/sitespecific-bao-hourly";
import { __setDcFundEmployerCache } from "../../../server/services/sitespecific/bao/dc-grant";
import {
  TriggerType,
  type HoursSavedContext,
  type LedgerTransaction,
} from "../../../../../server/plugins/ledger/charge/types";

interface StoredEntry {
  id: string;
  chargePlugin: string;
  chargePluginKey: string;
  chargePluginConfigId: string | null;
  eaId: string;
  amount: string;
  referenceType: string;
  referenceId: string;
  data: Record<string, any> | null;
}

export let entries: StoredEntry[] = [];
let nextEntryId = 1;

export const WORKER = "worker-1";
export const EMPLOYER = "employer-sls";
export const HOURS_ID = "hours-2026-04";
export const ACCOUNT = "acct-hf";
export const CONFIG_ID = "cfg-bao-hourly";
export const eaIdFor = (entityId: string, accountId: string) => `ea-employer-${entityId}-${accountId}`;
export const EA_ID = eaIdFor(EMPLOYER, ACCOUNT);

(storage as any).ledger = {
  ea: {
    async getOrCreate(entityType: string, entityId: string, accountId: string) {
      return { id: `ea-${entityType}-${entityId}-${accountId}` };
    },
  },
  entries: {
    async getByChargePluginKey(chargePlugin: string, key: string) {
      return entries.find((e) => e.chargePlugin === chargePlugin && e.chargePluginKey === key) ?? null;
    },
    async getByReferenceAndConfig(referenceId: string, configId: string) {
      return entries.filter((e) => e.referenceId === referenceId && e.chargePluginConfigId === configId);
    },
    async getByReference(referenceType: string, referenceId: string) {
      return entries.filter((e) => e.referenceType === referenceType && e.referenceId === referenceId);
    },
    async delete(id: string) {
      entries = entries.filter((e) => e.id !== id);
    },
  },
};
(storage as any).baoEmployerRates = {
  async getEffectiveRate(_employerId: string, _accountId: string, _asOfYmd: string) {
    return { id: "rate-1", rate: "4.00", effectiveYmd: "2020-01-01" };
  },
};
(storage as any).workers = {
  async getWorker() {
    return null;
  },
};

export function persist(transactions: LedgerTransaction[]) {
  for (const t of transactions) {
    entries.push({
      id: `e${nextEntryId++}`,
      chargePlugin: t.chargePlugin,
      chargePluginKey: t.chargePluginKey,
      chargePluginConfigId: t.chargePluginConfigId,
      eaId: eaIdFor(t.entityId, t.accountId),
      amount: t.amount,
      referenceType: t.referenceType || "charge_plugin",
      referenceId: t.referenceId!,
      data: t.metadata ?? null,
    });
  }
}

export function addImported(amount: string, opts?: { eaId?: string; referenceType?: string }) {
  const e: StoredEntry = {
    id: `imp${nextEntryId++}`,
    chargePlugin: "s1-import",
    chargePluginKey: `ar-${9000 + nextEntryId}`,
    chargePluginConfigId: null,
    eaId: opts?.eaId ?? EA_ID,
    amount,
    referenceType: opts?.referenceType ?? "hour",
    referenceId: HOURS_ID,
    data: { s1ReferenceNid: 555, source: "s1-import" },
  };
  entries.push(e);
  return e;
}

export const plugin = getChargePlugin("bao-hourly")!;
export const config: any = {
  id: CONFIG_ID,
  pluginId: "bao-hourly",
  enabled: true,
  scope: "global",
  employerId: null,
  account: ACCOUNT,
  settings: {},
};

export function ctx(hours: number): HoursSavedContext {
  return {
    trigger: TriggerType.HOURS_SAVED,
    hoursId: HOURS_ID,
    workerId: WORKER,
    employerId: EMPLOYER,
    year: 2026,
    month: 4,
    day: 1,
    hours,
    employmentStatusId: "status-active",
    home: false,
  };
}

export async function run(hours: number) {
  const result = await plugin.execute(ctx(hours), config);
  if (!result.success) throw new Error(`plugin failed: ${result.error}`);
  persist(result.transactions);
  return result;
}

export function netTotalForEa(): number {
  return Number(
    entries
      .filter((e) => e.eaId === EA_ID && e.referenceId === HOURS_ID)
      .reduce((s, e) => s + parseFloat(e.amount), 0)
      .toFixed(2),
  );
}

beforeEach(() => {
  entries = [];
  nextEntryId = 1;
  __setDcFundEmployerCache(null);
});
