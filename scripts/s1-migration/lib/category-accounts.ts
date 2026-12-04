/**
 * S1 category account → per-category S2 accounts (ruling R2).
 *
 * S1 records a category only on payments/charges of ONE account ("Health Fund
 * - Employee Contributions"). At load each category goes to its own S2
 * account; `ee_contribution`, every uncategorized row and every unknown
 * category value stay on Employee Contributions (R4).
 *
 * Setting: migration env var `S1_CATEGORY_ACCOUNTS` (in-app overridable like
 * every registered variable), a JSON object keyed by category machine name,
 * each value an S2 ledger account id OR sirius_id (never a name):
 *
 *   {"cobra":"<id|sirius_id>","domestic_partnership":"…",
 *    "ee_hours_purchase":"…","ee_contribution":"…","s1AccountNid":123}
 *
 * `s1AccountNid` (optional) names the S1 category account; when omitted it is
 * derived as the ONE staged S1 account that maps to the ee_contribution
 * account. Preflight runs before any write on every run, dry runs included.
 */
import { getEnvironmentVariable } from "./script-env";
import { KNOWN_CATEGORIES, isKnownCategory, type KnownCategory } from "./s1-payment-fields";

export const CATEGORY_ACCOUNTS_VAR = "S1_CATEGORY_ACCOUNTS";

export interface CategoryRouting {
  /** S1 sirius_ledger_account nid that carries categories. */
  s1AccountNid: number;
  /** Target S2 account per known category. */
  targets: Record<KnownCategory, string>;
  /** Employee Contributions (ee_contribution, uncategorized, unknown). */
  eeAccountId: string;
}

export interface CategoryAccountRow {
  id: string;
  siriusId: string | null;
  isActive: boolean;
  currencyCode: string;
}

/** What S2's own code bills each category to. `ambiguous` = more than one. */
export interface PluginAccountResolution {
  cobra: { accountId: string | null; ambiguous: boolean };
  domestic_partnership: { accountId: string | null; ambiguous: boolean };
  ee_hours_purchase: { accountId: string | null; ambiguous: boolean };
}

const PLUGIN_LABEL: Record<keyof PluginAccountResolution, string> = {
  cobra: "COBRA charge plugin (resolveCobraAccountId)",
  domestic_partnership: "DP charge plugin (resolveDpAccountId)",
  ee_hours_purchase: "enabled sitespecific-bao-echp config(s)",
};

/** Parse the raw setting; throws with an operator-readable message. */
export function parseCategoryAccountSetting(raw: string | undefined | null): {
  refs: Record<KnownCategory, string>;
  s1AccountNid: number | null;
} {
  if (raw == null || raw.trim() === "") {
    throw new Error(`Category account preflight: ${CATEGORY_ACCOUNTS_VAR} is not set — map every S1 category (${KNOWN_CATEGORIES.join(", ")}) to an S2 account id or sirius_id before running (RUNBOOK §10.1)`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Category account preflight: ${CATEGORY_ACCOUNTS_VAR} is not valid JSON`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Category account preflight: ${CATEGORY_ACCOUNTS_VAR} must be a JSON object`);
  }
  const obj = parsed as Record<string, unknown>;
  const unknownKeys = Object.keys(obj).filter((k) => k !== "s1AccountNid" && !isKnownCategory(k));
  if (unknownKeys.length > 0) {
    throw new Error(`Category account preflight: ${CATEGORY_ACCOUNTS_VAR} has unknown key(s): ${unknownKeys.join(", ")}`);
  }
  const missing = KNOWN_CATEGORIES.filter((c) => typeof obj[c] !== "string" || (obj[c] as string).trim() === "");
  if (missing.length > 0) {
    throw new Error(`Category account preflight: no S2 account mapped for category ${missing.join(", ")}`);
  }
  let s1AccountNid: number | null = null;
  if (obj.s1AccountNid !== undefined) {
    const n = Number(obj.s1AccountNid);
    if (!Number.isInteger(n) || n <= 0) throw new Error("Category account preflight: s1AccountNid must be a positive integer");
    s1AccountNid = n;
  }
  const refs = Object.fromEntries(KNOWN_CATEGORIES.map((c) => [c, (obj[c] as string).trim()])) as Record<KnownCategory, string>;
  return { refs, s1AccountNid };
}

/**
 * Pure validation. Throws on: an unresolvable/ambiguous reference, an
 * inactive or non-USD account, a mapping that disagrees with (or has no)
 * plugin account, an ambiguous plugin resolution, or an S1 category account
 * that cannot be identified / does not map to Employee Contributions today.
 */
export function validateCategoryRouting(params: {
  setting: ReturnType<typeof parseCategoryAccountSetting>;
  accounts: CategoryAccountRow[];
  plugins: PluginAccountResolution;
  /** ensureLedgerAccounts map: S1 account nid → S2 account id. */
  s1AccountMap: Map<number, string>;
}): CategoryRouting {
  const errors: string[] = [];
  const targets = {} as Record<KnownCategory, string>;
  for (const category of KNOWN_CATEGORIES) {
    const ref = params.setting.refs[category];
    const hits = params.accounts.filter((a) => a.id === ref || (a.siriusId != null && a.siriusId === ref));
    if (hits.length === 0) { errors.push(`${category}: account "${ref}" does not exist`); continue; }
    if (hits.length > 1) { errors.push(`${category}: reference "${ref}" matches more than one account`); continue; }
    const account = hits[0];
    if (!account.isActive) errors.push(`${category}: account ${account.id} is inactive`);
    if (account.currencyCode !== "USD") errors.push(`${category}: account ${account.id} is ${account.currencyCode}, not USD`);
    targets[category] = account.id;
  }
  for (const category of Object.keys(PLUGIN_LABEL) as Array<keyof PluginAccountResolution>) {
    const plugin = params.plugins[category];
    const mapped = targets[category];
    if (plugin.ambiguous) {
      errors.push(`${category}: ${PLUGIN_LABEL[category]} resolves to more than one account (ambiguous)`);
    } else if (!plugin.accountId) {
      errors.push(`${category}: ${PLUGIN_LABEL[category]} has no account — cannot confirm the mapping`);
    } else if (mapped && plugin.accountId !== mapped) {
      errors.push(`${category}: mapped account ${mapped} disagrees with ${PLUGIN_LABEL[category]} account ${plugin.accountId}`);
    }
  }
  const eeAccountId = targets.ee_contribution;
  let s1AccountNid = params.setting.s1AccountNid;
  if (eeAccountId) {
    if (s1AccountNid == null) {
      const candidates = [...params.s1AccountMap].filter(([, id]) => id === eeAccountId).map(([nid]) => nid);
      if (candidates.length !== 1) {
        errors.push(`S1 category account: ${candidates.length} staged S1 accounts map to the ee_contribution account; set s1AccountNid explicitly`);
      } else {
        s1AccountNid = candidates[0];
      }
    } else if (params.s1AccountMap.get(s1AccountNid) !== eeAccountId) {
      errors.push(`S1 category account ${s1AccountNid} does not map to the ee_contribution account today`);
    }
  }
  if (errors.length > 0 || s1AccountNid == null) {
    throw new Error(`Category account preflight failed (no writes made):\n  - ${errors.join("\n  - ")}`);
  }
  return { s1AccountNid, targets, eeAccountId };
}

/**
 * Account for a row/payment on the S1 category account. Known categories go
 * to their target; uncategorized and unknown values stay on Employee
 * Contributions (`unknown` flags finding `category_unknown`).
 */
export function targetAccountForCategory(routing: CategoryRouting, category: string | null): { accountId: string; bucket: KnownCategory; unknown: boolean } {
  if (category == null) return { accountId: routing.eeAccountId, bucket: "ee_contribution", unknown: false };
  if (isKnownCategory(category)) return { accountId: routing.targets[category], bucket: category, unknown: false };
  return { accountId: routing.eeAccountId, bucket: "ee_contribution", unknown: true };
}

/**
 * Auto-approval for the existing financial identity drift guard: same payer
 * entity, S1 account is the category account, and the new S2 account is
 * EXACTLY the mapped target for the row's current category.
 */
export function isQualifyingCategoryMove(params: {
  routing: CategoryRouting;
  s1AccountNid: number;
  category: string | null;
  sameEntity: boolean;
  newAccountId: string;
  oldAccountId: string;
}): boolean {
  if (!params.sameEntity) return false;
  if (params.s1AccountNid !== params.routing.s1AccountNid) return false;
  if (params.oldAccountId === params.newAccountId) return false;
  return targetAccountForCategory(params.routing, params.category).accountId === params.newAccountId;
}

/** Gather S2's own resolution and the account rows, then validate. */
export async function preflightCategoryAccounts(s1AccountMap: Map<number, string>): Promise<CategoryRouting> {
  const setting = parseCategoryAccountSetting(getEnvironmentVariable(CATEGORY_ACCOUNTS_VAR));
  const [{ db }, { sql }] = await Promise.all([
    import("../../../server/storage/db"),
    import("drizzle-orm"),
  ]);
  const res = await db.execute(sql`SELECT id, sirius_id, is_active, currency_code FROM ledger_accounts`);
  const accounts = (res as unknown as { rows: Array<{ id: string; sirius_id: string | null; is_active: boolean; currency_code: string }> }).rows
    .map((r) => ({ id: r.id, siriusId: r.sirius_id, isActive: !!r.is_active, currencyCode: r.currency_code }));
  const plugins = await resolvePluginAccounts();
  return validateCategoryRouting({ setting, accounts, plugins, s1AccountMap });
}

async function resolvePluginAccounts(): Promise<PluginAccountResolution> {
  const [{ resolveCobraAccountId }, { resolveDpAccountId, DP_CHARGE_PLUGIN_ID }, { storage }, { toChargeConfig }] = await Promise.all([
    import("../../../server/modules/sitespecific/bao/cobra-payment-state"),
    import("../../../server/modules/sitespecific/bao/dp-payment-state"),
    import("../../../server/storage/database"),
    import("../../../server/plugins/ledger/charge/charge-config-resolution"),
  ]);
  const distinctAccounts = async (pluginId: string, globalOnly: boolean) => {
    const configs = (await storage.pluginConfigs.search("charge", {
      pluginId,
      enabled: true,
      ...(globalOnly ? { scope: "global" } : {}),
    })).map(toChargeConfig);
    return [...new Set(configs.map((c) => c.account).filter((a): a is string => !!a))];
  };

  let cobra: PluginAccountResolution["cobra"];
  try {
    cobra = { accountId: await resolveCobraAccountId(), ambiguous: false };
  } catch (e) {
    if (/ambiguous/i.test(String((e as Error)?.message))) cobra = { accountId: null, ambiguous: true };
    else throw e;
  }
  // resolveDpAccountId picks the first config by legacy ordering; the
  // migration must not inherit that tie-break, so distinct accounts across
  // enabled global DP configs count as ambiguous.
  const dpAccounts = await distinctAccounts(DP_CHARGE_PLUGIN_ID, true);
  const dp = { accountId: await resolveDpAccountId(), ambiguous: dpAccounts.length > 1 };
  const echpAccounts = await distinctAccounts("sitespecific-bao-echp", false);
  const echp = { accountId: echpAccounts.length === 1 ? echpAccounts[0] : null, ambiguous: echpAccounts.length > 1 };
  return { cobra, domestic_partnership: dp, ee_hours_purchase: echp };
}
