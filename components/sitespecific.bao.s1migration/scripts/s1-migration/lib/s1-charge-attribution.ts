/**
 * Shared S1 ledger provenance and benefit charge attribution rules.
 *
 * S1-migrated ledger AR rows retain their durable `ar-<ledger_id>` key and
 * `data.source = "s1-migration"` / `data.s1LedgerId` provenance regardless of
 * whether their runtime `charge_plugin` is `s1-import` or an attributed native
 * S2 charge plugin (`sitespecific-bao-echp`, `bao-hourly`, or
 * `sitespecific-bao-ee-contribution`).
 *
 * Every migration consumer (T18 ledger loader, balance parity, T19 payment
 * cascade, financial link inventory, hour-link repair) uses these predicates so
 * attributed S1 bases remain S1-owned while native S2 charges and adjustments
 * are excluded.
 */
import { sql, type SQL } from "drizzle-orm";
import { AMOUNT_RE } from "./parity";
import { readLedgerJsonCategory, readLedgerJsonPlugin } from "./s1-payment-fields";

export const S1_IMPORT_PLUGIN = "s1-import";

// ---- ECHP (verified S1 production 2026-12-10) ----
export const S1_ECHP_PLUGIN_TYPE_ID = "smf-echp";
export const S2_ECHP_CHARGE_PLUGIN_ID = "sitespecific-bao-echp";
export const S1_ECHP_ATTRIBUTION_RULE = "s1-echp-v1";

// ---- Employer Hourly — Employer Contributions & HWP (verified 2026-12-10/11) ----
export const S1_HOURLY_PLUGIN_TYPE_ID = "hourly";
export const S2_HOURLY_CHARGE_PLUGIN_ID = "bao-hourly";
export const S1_HOURLY_ATTRIBUTION_RULE = "s1-hourly-v1";
export const S1_HOURLY_HWP_ATTRIBUTION_RULE = "s1-hourly-hwp-v1";

export const S1_EMPLOYER_CONTRIB_ACCOUNT_NID = 2457512;
export const S1_HWP_ACCOUNT_NID = 17602972;

/**
 * S1 hourly plugin instance UUIDs whose policy setting bills Health Fund -
 * Employer Contributions (S1 account nid 2457512).
 */
export const S1_HOURLY_EMPLOYER_CONTRIB_UUIDS: ReadonlySet<string> = new Set([
  "54a9b912-1658-4d97-934a-d31b277f33b5", // UNITE HERE Plan + appeals
  "e367c62c-0933-4c8f-8b4f-0bb34ef3e1ea", // EVENT CENTER Plan + appeals
  "0f5c5277-1f9c-4d40-8e92-d36c558143a1", // RESTAURANT / THERE THERE + appeals
  "dbf243fa-5e7b-4844-b1c7-7a2de1d16e1a", // Participation Agreement + appeal
]);

/**
 * S1 hourly plugin instance UUIDs whose policy setting bills Hospitality
 * Workforce Partnership (S1 account nid 17602972).
 *
 * Attribution follows the S1 plugin stamp regardless of hour type or S2
 * employment-status allowlist. Cross-plugin units (e.g. `d1a35aeb` corrections
 * posted on account 2457512) are held on `s1-import` by both whole-unit
 * consistency and account matching.
 */
export const S1_HOURLY_HWP_UUIDS: ReadonlySet<string> = new Set([
  "029b60bf-4725-49f5-98f4-8468caab43f3", // UNITE HERE HWP
  "c8451889-f309-47e9-a678-e7767f2bef8d", // EVENT CENTER HWP
  "d1a35aeb-027a-4678-838b-b012538af557", // RESTAURANT + Kaiser Appeal HWP
]);

// ---- Employee Contribution (verified S1 production 2026-12-10) ----
export const S1_EE_CONTRIB_PLUGIN_TYPE_ID = "monthly_benefit";
export const S2_EE_CONTRIB_CHARGE_PLUGIN_ID = "sitespecific-bao-ee-contribution";
export const S1_EE_CONTRIB_ATTRIBUTION_RULE = "s1-ee-contribution-v1";
export const S2_EE_CONTRIB_REFERENCE_TYPE = "bao_ee_contribution";

/**
 * Allow-listed S1 `monthly_benefit` plugin instance UUID → S1 benefit nid
 * from the policy's `plugin_settings[uuid].benefit`.
 */
export const S1_EE_CONTRIB_BENEFIT_BY_UUID: Readonly<Record<string, number>> = {
  "13c01f95-6d8c-4262-ab30-a65a2b16bdd9": 2457502, // Employee Kaiser Monthly Contributions
  "059a34c0-0421-4efe-9295-e3c64e08ee2a": 2457510, // Employee Healthnet Monthly Contribution
};

/**
 * SQL predicate matching any S1-owned ledger row — unattributed `s1-import`
 * rows (including foreign or unparsable keys so sweeps and parity gates detect
 * them) PLUS attributed S1 AR rows whose runtime `charge_plugin` is a native S2
 * plugin. Native S2 charges and adjustments never carry `data.source =
 * 's1-migration'` and are always excluded.
 */
export function s1OwnedLedgerRowSql(alias?: string): SQL {
  const p = alias ? sql.raw(`${alias}.`) : sql.raw("");
  return sql`(${p}charge_plugin = ${S1_IMPORT_PLUGIN} OR (${p}data->>'source' = 's1-migration' AND ${p}data->>'s1LedgerId' IS NOT NULL))`;
}

/**
 * SQL predicate matching S1-owned T18 AR ledger rows (`ar-<digits>`)
 * independently of their runtime `charge_plugin`.
 */
export function s1OwnedLedgerArSql(alias?: string): SQL {
  const p = alias ? sql.raw(`${alias}.`) : sql.raw("");
  return sql`((${p}charge_plugin = ${S1_IMPORT_PLUGIN} AND ${p}charge_plugin_key ~ '^ar-[0-9]+$') OR (${p}data->>'source' = 's1-migration' AND ${p}data->>'s1LedgerId' ~ '^[0-9]+$' AND ${p}charge_plugin_key = 'ar-' || (${p}data->>'s1LedgerId')))`;
}

/** Pure in-memory equivalent of `s1OwnedLedgerRowSql`. */
export function isS1OwnedLedgerEntry(entry: {
  chargePlugin?: string | null;
  data?: unknown;
}): boolean {
  if (entry.chargePlugin === S1_IMPORT_PLUGIN) return true;
  const data = entry.data as Record<string, unknown> | null | undefined;
  return data?.source === "s1-migration" && data?.s1LedgerId != null;
}

export interface ChargeAttributionConfig {
  configId: string;
  accountId: string;
}

export type EchpAttributionConfig = ChargeAttributionConfig;

export type EchpAttributionReason =
  | "attributed_echp"
  | "not_smf_echp"
  | "not_worker_entity"
  | "not_hour_reference"
  | "account_mismatch"
  | "no_unique_echp_config";

export interface EchpAttributionDecision {
  chargePlugin: string;
  chargePluginConfigId: string | null;
  attributed: boolean;
  reason: EchpAttributionReason;
}

/**
 * Pure, fail-closed ECHP attribution rule.
 *
 * Qualifies an S1 AR row for native `sitespecific-bao-echp` ownership ONLY when:
 *   1. `ledger_json.plugin.type_id === "smf-echp"`
 *   2. the resolved participant entity is a `"worker"`
 *   3. the resolved reference is `"hour"` with a non-empty S2 hours ID
 *   4. the routed S2 account matches the ECHP account
 *   5. exactly one enabled ECHP configuration exists and targets that account
 *
 * Otherwise the row remains under `s1-import` with `chargePluginConfigId: null`.
 */
export function resolveEchpChargeAttribution(params: {
  s1PluginTypeId: string | null;
  entityType: string;
  referenceType: string | null;
  referenceId: string | null;
  accountId: string;
  echpAccountId: string;
  echpConfig: EchpAttributionConfig | null;
}): EchpAttributionDecision {
  if (params.s1PluginTypeId !== S1_ECHP_PLUGIN_TYPE_ID) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_smf_echp",
    };
  }
  if (params.entityType !== "worker") {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_worker_entity",
    };
  }
  if (params.referenceType !== "hour" || !params.referenceId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_hour_reference",
    };
  }
  if (params.accountId !== params.echpAccountId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "account_mismatch",
    };
  }
  if (!params.echpConfig || params.echpConfig.accountId !== params.echpAccountId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "no_unique_echp_config",
    };
  }
  return {
    chargePlugin: S2_ECHP_CHARGE_PLUGIN_ID,
    chargePluginConfigId: params.echpConfig.configId,
    attributed: true,
    reason: "attributed_echp",
  };
}

// ---------------------------------------------------------------------------
// S1 Billing Unit Key & Whole-Unit Consistency Tracker
// ---------------------------------------------------------------------------

/**
 * S1's billing unit identity is `(participant, account, key)` — independent of
 * plugin. Returns `null` when any component is absent or blank.
 */
export function s1BillingUnitKey(
  participant: number | null | undefined,
  account: number | null | undefined,
  key: string | null | undefined,
): string | null {
  if (participant == null || account == null || key == null) return null;
  const trimmed = key.trim();
  if (trimmed.length === 0) return null;
  return `${participant}|${account}|${trimmed}`;
}

export interface ParsedS1EeContributionKey {
  workerNid: number;
  billingMonth: string; // YYYY-MM
  year: number;
  month: number;
}

/**
 * Pure parser for S1 `monthly_benefit` ledger keys: `<S1 worker nid>|YYYY-MM`.
 * Fails closed (`null`) on malformed keys, non-positive worker nids, or
 * out-of-range year/month.
 */
export function parseS1EeContributionKey(
  key: string | null | undefined,
): ParsedS1EeContributionKey | null {
  if (key == null) return null;
  const m = /^(\d+)\|(\d{4})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const workerNid = Number(m[1]);
  const year = Number(m[2]);
  const month = Number(m[3]);
  if (!Number.isSafeInteger(workerNid) || workerNid <= 0) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12) return null;
  return {
    workerNid,
    billingMonth: `${m[2]}-${m[3]}`,
    year,
    month,
  };
}

/**
 * Pure whole-unit consistency tracker over Cleared staged AR rows.
 *
 * S1 finds previous entries by `(participant, account, key)` regardless of
 * plugin, so a different plugin can post a correction into another plugin's
 * unit (e.g. HWP `d1a35aeb` correcting Employer Contributions `0f5c5277` on
 * account 2457512, or Kaiser `13c01f95` ↔ HealthNet `059a34c0` on 2457513).
 *
 * Any unit whose Cleared rows do NOT all share a single uniform eligible
 * signature is recorded in `mixedUnits` so every row in that unit stays on
 * `s1-import`.
 */
export class S1UnitConsistencyTracker {
  private readonly states = new Map<string, string>();

  observe(row: {
    status: string | null | undefined;
    participant: number | null | undefined;
    account: number | null | undefined;
    key: string | null | undefined;
    reference: number | null | undefined;
    amount: string | null | undefined;
    ts: number | null | undefined;
    json: string | null | undefined;
  }): void {
    if ((row.status ?? "").trim().toLowerCase() !== "cleared") return;
    const unitKey = s1BillingUnitKey(row.participant, row.account, row.key);
    if (!unitKey) return;

    const sig = this.rowSignature(row);
    const prev = this.states.get(unitKey);
    if (prev === undefined) {
      this.states.set(unitKey, sig);
    } else if (prev !== sig) {
      this.states.set(unitKey, "MIXED");
    }
  }

  private rowSignature(row: {
    key: string | null | undefined;
    reference: number | null | undefined;
    amount: string | null | undefined;
    ts: number | null | undefined;
    json: string | null | undefined;
  }): string {
    const amount = row.amount?.trim() ?? "";
    if (!amount || !AMOUNT_RE.test(amount) || row.ts == null) {
      return "INVALID";
    }
    const pluginMeta = readLedgerJsonPlugin(row.json);
    if (pluginMeta.unparsed) return "INVALID";
    const typeId = pluginMeta.plugin?.typeId ?? null;
    const uuid = pluginMeta.plugin?.uuid ?? null;

    if (
      typeId === S1_HOURLY_PLUGIN_TYPE_ID &&
      uuid != null &&
      S1_HOURLY_EMPLOYER_CONTRIB_UUIDS.has(uuid)
    ) {
      // Every hourly row in the unit must reference the same payperiod nid.
      if (row.reference == null || String(row.reference) !== row.key?.trim()) {
        return "HOURLY_REF_MISMATCH";
      }
      return `hourly:er:${row.reference}`;
    }

    if (
      typeId === S1_HOURLY_PLUGIN_TYPE_ID &&
      uuid != null &&
      S1_HOURLY_HWP_UUIDS.has(uuid)
    ) {
      // Every HWP hourly row in the unit must reference the same payperiod nid.
      // Distinct prefix (`hourly:hwp:`) ensures cross-plugin units (e.g. ER
      // `0f5c5277` + HWP `d1a35aeb` on 2457512) are marked MIXED.
      if (row.reference == null || String(row.reference) !== row.key?.trim()) {
        return "HOURLY_REF_MISMATCH";
      }
      return `hourly:hwp:${row.reference}`;
    }

    if (
      typeId === S1_EE_CONTRIB_PLUGIN_TYPE_ID &&
      uuid != null &&
      uuid in S1_EE_CONTRIB_BENEFIT_BY_UUID
    ) {
      const cat = readLedgerJsonCategory(row.json);
      if (cat.unparsed) return "INVALID";
      // Category must not route a sibling away from ee_contribution.
      if (cat.category != null && cat.category !== "ee_contribution") {
        return `ee:other_category:${cat.category}`;
      }
      // Every row in an EE contribution unit must share the same plugin uuid
      // (same benefit — Kaiser vs HealthNet in one unit is mixed).
      return `ee:${uuid}`;
    }

    return "OTHER";
  }

  /** Extract only mixed unit keys and clear the full per-unit map to free memory. */
  finalizeMixedUnits(): Set<string> {
    const mixed = new Set<string>();
    for (const [unitKey, state] of this.states) {
      if (state === "MIXED") mixed.add(unitKey);
    }
    this.states.clear();
    return mixed;
  }
}

// ---------------------------------------------------------------------------
// Employer Hourly Attribution (`bao-hourly`, Employer Contributions only)
// ---------------------------------------------------------------------------

export type HourlyAttributionReason =
  | "attributed_hourly"
  | "not_hourly"
  | "uuid_not_allowlisted"
  | "missing_unit_key"
  | "mixed_s1_unit"
  | "not_employer_entity"
  | "not_hour_reference"
  | "no_unique_hourly_config"
  | "account_mismatch";

export interface HourlyAttributionDecision {
  chargePlugin: string;
  chargePluginConfigId: string | null;
  attributed: boolean;
  reason: HourlyAttributionReason;
  hourlyFamily?: "er" | "hwp";
}

/**
 * Pure, fail-closed Employer Hourly attribution rule (Employer Contributions
 * and Hospitality Workforce Partnership).
 *
 * Qualifies an S1 AR row for native `bao-hourly` ownership ONLY when:
 *   1. `ledger_json.plugin.type_id === "hourly"`
 *   2. `ledger_json.plugin.uuid` is in `S1_HOURLY_EMPLOYER_CONTRIB_UUIDS` (ER)
 *      or `S1_HOURLY_HWP_UUIDS` (HWP)
 *   3. the row has a non-empty S1 billing unit key and the whole S1 unit
 *      `(participant, account, key)` is uniform (`!isMixedUnit`)
 *   4. the resolved participant entity is an `"employer"`
 *   5. the resolved reference is `"hour"` with a non-empty S2 hours ID
 *   6. an unambiguous enabled `bao-hourly` configuration exists for that
 *      family (`hourlyConfig` for ER, `hwpHourlyConfig` for HWP) and its
 *      account matches the row's routed S2 `accountId`
 *
 * Attribution does NOT filter by hour type or S2 employment status allowlist.
 * Otherwise the row remains under `s1-import` with `chargePluginConfigId: null`.
 */
export function resolveHourlyChargeAttribution(params: {
  s1PluginTypeId: string | null;
  s1PluginUuid: string | null;
  unitKey: string | null;
  isMixedUnit: boolean;
  entityType: string;
  referenceType: string | null;
  referenceId: string | null;
  accountId: string;
  hourlyConfig: ChargeAttributionConfig | null;
  hwpHourlyConfig?: ChargeAttributionConfig | null;
}): HourlyAttributionDecision {
  if (params.s1PluginTypeId !== S1_HOURLY_PLUGIN_TYPE_ID) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_hourly",
    };
  }
  const isEr =
    params.s1PluginUuid != null &&
    S1_HOURLY_EMPLOYER_CONTRIB_UUIDS.has(params.s1PluginUuid);
  const isHwp =
    !isEr &&
    params.s1PluginUuid != null &&
    S1_HOURLY_HWP_UUIDS.has(params.s1PluginUuid);
  if (!isEr && !isHwp) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "uuid_not_allowlisted",
    };
  }
  const hourlyFamily: "er" | "hwp" = isEr ? "er" : "hwp";
  const targetConfig = isEr ? params.hourlyConfig : (params.hwpHourlyConfig ?? null);
  if (!params.unitKey) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "missing_unit_key",
      hourlyFamily,
    };
  }
  if (params.isMixedUnit) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "mixed_s1_unit",
      hourlyFamily,
    };
  }
  if (params.entityType !== "employer") {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_employer_entity",
      hourlyFamily,
    };
  }
  if (params.referenceType !== "hour" || !params.referenceId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_hour_reference",
      hourlyFamily,
    };
  }
  if (!targetConfig) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "no_unique_hourly_config",
      hourlyFamily,
    };
  }
  if (params.accountId !== targetConfig.accountId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "account_mismatch",
      hourlyFamily,
    };
  }
  return {
    chargePlugin: S2_HOURLY_CHARGE_PLUGIN_ID,
    chargePluginConfigId: targetConfig.configId,
    attributed: true,
    reason: "attributed_hourly",
    hourlyFamily,
  };
}

// ---------------------------------------------------------------------------
// Employee Contribution Attribution (`sitespecific-bao-ee-contribution`)
// ---------------------------------------------------------------------------

export type EeContributionAttributionReason =
  | "attributed_ee_contribution"
  | "not_monthly_benefit"
  | "uuid_not_allowlisted"
  | "missing_unit_key"
  | "mixed_s1_unit"
  | "invalid_key"
  | "not_worker_entity"
  | "account_mismatch"
  | "no_unique_ee_config"
  | "subscriber_unmapped"
  | "subscriber_contact_mismatch"
  | "benefit_unmapped"
  | "policy_ambiguous"
  | "policy_unresolved";

export interface EeContributionAttributionMetadata {
  subscriberWorkerId: string;
  policyId: string;
  benefitId: string;
  billingMonth: string;
  rate: string;
  policySource: "s1-migration";
}

export interface EeContributionAttributionDecision {
  chargePlugin: string;
  chargePluginConfigId: string | null;
  attributed: boolean;
  reason: EeContributionAttributionReason;
  referenceType?: string;
  referenceId?: string;
  metadata?: EeContributionAttributionMetadata;
}

/**
 * Pure, fail-closed Employee Contribution attribution rule.
 *
 * Qualifies an S1 AR row for native `sitespecific-bao-ee-contribution`
 * ownership ONLY when:
 *   1. `ledger_json.plugin.type_id === "monthly_benefit"`
 *   2. `ledger_json.plugin.uuid` is in `S1_EE_CONTRIB_BENEFIT_BY_UUID`
 *   3. the row has a non-empty S1 billing unit key and the whole S1 unit
 *      `(participant, account, key)` shares the same benefit (`!isMixedUnit`)
 *   4. `ledger_key` parses as `<S1 worker nid>|YYYY-MM`
 *   5. the resolved participant entity is `"worker"`
 *   6. the routed S2 account matches `eeContributionAccountId` and the unique
 *      enabled global `sitespecific-bao-ee-contribution` config
 *   7. key token 1 maps via `id_map("worker")` to `subscriberWorkerId`, whose
 *      S2 `contactId` matches `participantContactId` AND equals `entityId`
 *   8. the instance's S1 benefit nid maps to an S2 `benefitId`
 *   9. `resolveGrantingWorkerPolicyAsOf` resolves a single unambiguous S2 `policyId`
 *
 * Otherwise the row remains under `s1-import` with `chargePluginConfigId: null`.
 */
export function resolveEeContributionChargeAttribution(params: {
  s1PluginTypeId: string | null;
  s1PluginUuid: string | null;
  unitKey: string | null;
  isMixedUnit: boolean;
  parsedKey: ParsedS1EeContributionKey | null;
  entityType: string;
  entityId: string;
  accountId: string;
  eeContributionAccountId: string;
  eeContributionConfig: ChargeAttributionConfig | null;
  subscriberWorkerId: string | null;
  subscriberContactId: string | null;
  participantContactId: string | null;
  benefitId: string | null;
  policyId: string | null;
  policyStatus: "resolved" | "ambiguous" | "none";
  amount: string;
}): EeContributionAttributionDecision {
  if (params.s1PluginTypeId !== S1_EE_CONTRIB_PLUGIN_TYPE_ID) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_monthly_benefit",
    };
  }
  if (
    !params.s1PluginUuid ||
    !(params.s1PluginUuid in S1_EE_CONTRIB_BENEFIT_BY_UUID)
  ) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "uuid_not_allowlisted",
    };
  }
  if (!params.unitKey) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "missing_unit_key",
    };
  }
  if (params.isMixedUnit) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "mixed_s1_unit",
    };
  }
  if (!params.parsedKey) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "invalid_key",
    };
  }
  if (params.entityType !== "worker") {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_worker_entity",
    };
  }
  if (params.accountId !== params.eeContributionAccountId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "account_mismatch",
    };
  }
  if (
    !params.eeContributionConfig ||
    params.eeContributionConfig.accountId !== params.eeContributionAccountId
  ) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "no_unique_ee_config",
    };
  }
  if (!params.subscriberWorkerId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "subscriber_unmapped",
    };
  }
  if (
    params.subscriberWorkerId !== params.entityId ||
    !params.subscriberContactId ||
    !params.participantContactId ||
    params.subscriberContactId !== params.participantContactId
  ) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "subscriber_contact_mismatch",
    };
  }
  if (!params.benefitId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "benefit_unmapped",
    };
  }
  if (params.policyStatus === "ambiguous") {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "policy_ambiguous",
    };
  }
  if (params.policyStatus !== "resolved" || !params.policyId) {
    return {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "policy_unresolved",
    };
  }

  const referenceId = `${params.subscriberWorkerId}:${params.benefitId}:${params.parsedKey.year}:${params.parsedKey.month}:${params.policyId}`;
  return {
    chargePlugin: S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
    chargePluginConfigId: params.eeContributionConfig.configId,
    attributed: true,
    reason: "attributed_ee_contribution",
    referenceType: S2_EE_CONTRIB_REFERENCE_TYPE,
    referenceId,
    metadata: {
      subscriberWorkerId: params.subscriberWorkerId,
      policyId: params.policyId,
      benefitId: params.benefitId,
      billingMonth: params.parsedKey.billingMonth,
      rate: params.amount,
      policySource: "s1-migration",
    },
  };
}
