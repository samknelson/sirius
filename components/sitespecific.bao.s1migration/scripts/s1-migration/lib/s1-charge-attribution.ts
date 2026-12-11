/**
 * Shared S1 ledger provenance and ECHP charge attribution rules.
 *
 * S1-migrated ledger AR rows retain their durable `ar-<ledger_id>` key and
 * `data.source = "s1-migration"` / `data.s1LedgerId` provenance regardless of
 * whether their runtime `charge_plugin` is `s1-import` or an attributed native
 * S2 charge plugin (starting with `sitespecific-bao-echp`).
 *
 * Every migration consumer (T18 ledger loader, balance parity, T19 payment
 * cascade, financial link inventory, hour-link repair) uses these predicates so
 * attributed S1 bases remain S1-owned while native S2 charges and adjustments
 * are excluded.
 */
import { sql, type SQL } from "drizzle-orm";

export const S1_IMPORT_PLUGIN = "s1-import";
export const S1_ECHP_PLUGIN_TYPE_ID = "smf-echp";
export const S2_ECHP_CHARGE_PLUGIN_ID = "sitespecific-bao-echp";
export const S1_ECHP_ATTRIBUTION_RULE = "s1-echp-v1";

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

export interface EchpAttributionConfig {
  configId: string;
  accountId: string;
}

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
