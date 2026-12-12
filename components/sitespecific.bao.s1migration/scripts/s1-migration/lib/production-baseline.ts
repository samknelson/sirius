/**
 * Approved production-owned baseline for the S1 migration target.
 *
 * Keep this file semantic: component ids, account names, policy codes, and
 * employment-status names/codes are resolved on the target. It must never
 * contain source-database row ids, copied JSON blobs, or credentials.
 */
export const PRODUCTION_COMPONENT_IDS = [
  "bulk",
  "cardcheck",
  "employer.company",
  "ledger",
  "ledger.payment.batch",
  "sitespecific.bao",
  "system.sftp.client",
  "trust.benefits",
  "trust.benefits.scan",
  "trust.elections",
  "trust.providers",
  "trust.providers.edi",
  "worker.relations",
] as const;

export const FORBIDDEN_PRODUCTION_COMPONENT_IDS = [
  "debug",
  "facility",
  "ledger.dummy_gateway",
  "sitespecific.bao.s1migration",
] as const;

export const CONTRIBUTION_ACCOUNT_SPECS = [
  {
    name: "Employee Contributions",
    aliases: ["Health Fund - Employee Contributions"],
    description: "Employee contribution ledger account",
  },
  {
    name: "Employer Contributions",
    aliases: ["Health Fund - Employer Contributions"],
    description: "Employer contribution ledger account",
  },
  {
    name: "Hospitality Workforce Partnership",
    aliases: [],
    description: "Hospitality Workforce Partnership ledger account",
  },
] as const;

export interface BaoHourlyBaselineConfigSpec {
  readonly key: "er" | "hwp";
  readonly pluginKind: "charge";
  readonly pluginId: "bao-hourly";
  readonly name: string;
  readonly siriusId: string;
  readonly scope: "global";
  readonly ordering: number;
  readonly accountName: string;
  readonly accountNameAliases: readonly string[];
  readonly billedStatusCodes: readonly string[];
  readonly nonBilledStatusCodes: readonly string[];
  readonly withholdingAccount: boolean;
}

export const BAO_HOURLY_CONFIG: BaoHourlyBaselineConfigSpec = {
  key: "er",
  pluginKind: "charge",
  pluginId: "bao-hourly",
  name: "BAO Hourly",
  siriusId: "s1-migration.bao-hourly",
  scope: "global",
  ordering: 0,
  accountName: "Employer Contributions",
  accountNameAliases: ["Health Fund - Employer Contributions"],
  billedStatusCodes: ["ACTIVE", "FMLA", "LOA", "MILITARY", "TERM", "DECEASED"],
  nonBilledStatusCodes: ["INITELIG", "NOCHARGE", "ECHP", "COBRA"],
  withholdingAccount: true,
} as const;

/**
 * Assumed HWP hourly billing config (Mitchell, 2026-12-11):
 * bills everything Health Fund bills except FMLA. Status lists are kept
 * per config so changing either account later is a one-line data change
 * or UI edit without touching code.
 */
export const BAO_HOURLY_HWP_CONFIG: BaoHourlyBaselineConfigSpec = {
  key: "hwp",
  pluginKind: "charge",
  pluginId: "bao-hourly",
  name: "BAO Hourly - HWP",
  siriusId: "s1-migration.bao-hourly-hwp",
  scope: "global",
  ordering: 1,
  accountName: "Hospitality Workforce Partnership",
  accountNameAliases: [],
  billedStatusCodes: ["ACTIVE", "LOA", "MILITARY", "TERM", "DECEASED"],
  nonBilledStatusCodes: ["FMLA", "COBRA", "DISABILITY", "NOCHARGE", "INITELIG", "ECHP"],
  withholdingAccount: false,
} as const;

export const BAO_HOURLY_BASELINE_CONFIGS: readonly BaoHourlyBaselineConfigSpec[] = [
  BAO_HOURLY_CONFIG,
  BAO_HOURLY_HWP_CONFIG,
];

export const EMPLOYMENT_STATUS_SPECS = [
  { name: "Active", code: "ACTIVE", billed: true, explicitlyNonBilled: false },
  { name: "Initial Eligibility", code: "INITELIG", billed: false, explicitlyNonBilled: true },
  { name: "No Charge", code: "NOCHARGE", billed: false, explicitlyNonBilled: true },
  { name: "Event Center Hours Purchasing", code: "ECHP", billed: false, explicitlyNonBilled: true },
  { name: "Disability", code: "DISABILITY", billed: false, explicitlyNonBilled: false },
  { name: "FMLA", code: "FMLA", billed: true, explicitlyNonBilled: false },
  { name: "LOA", code: "LOA", billed: true, explicitlyNonBilled: false },
  { name: "Military Leave", code: "MILITARY", billed: true, explicitlyNonBilled: false },
  { name: "COBRA", code: "COBRA", billed: false, explicitlyNonBilled: true },
  { name: "Terminated", code: "TERM", billed: true, explicitlyNonBilled: false },
  { name: "Deceased", code: "DECEASED", billed: true, explicitlyNonBilled: false },
] as const;

export const POLICY_SIRIUS_IDS = ["EC", "UH"] as const;

function sameStringSet(actual: unknown, expected: readonly string[]): boolean {
  if (!Array.isArray(actual) || actual.some((value) => typeof value !== "string")) return false;
  const actualValues = actual as string[];
  if (new Set(actualValues).size !== actualValues.length) return false;
  if (new Set(expected).size !== expected.length) return false;
  const a = [...actualValues].sort();
  const e = [...expected].sort();
  return a.length === e.length && a.every((value, index) => value === e[index]);
}

/**
 * True when an existing baseline config row expects `withholdingAccount: true`
 * and the flag is currently unset (`undefined` or `null`), so the seed should
 * backfill it without overwriting any explicit staff setting.
 */
export function shouldBackfillWithholdingAccount(
  spec: Pick<BaoHourlyBaselineConfigSpec, "withholdingAccount">,
  data: unknown,
): boolean {
  if (!spec.withholdingAccount) return false;
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const settings = data as Record<string, unknown>;
  return settings.withholdingAccount == null;
}

/**
 * Pure drift check for an existing `bao-hourly` baseline config.
 *
 * Returns an array of human-readable drift descriptions (empty when the config
 * matches the baseline). Never mutates or throws on staff edits — only throws
 * on structurally invalid (non-object) settings.
 */
export function detectBaoHourlyBaselineDrift(params: {
  enabled: boolean;
  data: unknown;
  expectedBilledIds: readonly string[];
  expectedNonBilledIds: readonly string[];
  expectedWithholdingAccount: boolean;
}): string[] {
  if (!params.data || typeof params.data !== "object" || Array.isArray(params.data)) {
    throw new Error("existing BAO Hourly config has non-object settings");
  }
  const settings = params.data as Record<string, unknown>;
  const drift: string[] = [];

  if (!params.enabled) {
    drift.push("enabled=false (baseline expects enabled=true)");
  }
  if (!sameStringSet(settings.billedEmploymentStatusIds, params.expectedBilledIds)) {
    drift.push("billedEmploymentStatusIds differs from baseline");
  }
  if (!sameStringSet(settings.nonBilledEmploymentStatusIds, params.expectedNonBilledIds)) {
    drift.push("nonBilledEmploymentStatusIds differs from baseline");
  }
  const actualWithholding = settings.withholdingAccount;
  const withholdingMatches = params.expectedWithholdingAccount
    ? actualWithholding === true
    : actualWithholding === false || actualWithholding === undefined || actualWithholding === null;
  if (!withholdingMatches) {
    drift.push(
      `withholdingAccount=${JSON.stringify(actualWithholding ?? null)} (baseline expects ${params.expectedWithholdingAccount})`,
    );
  }
  const allowedKeys = new Set([
    "billedEmploymentStatusIds",
    "nonBilledEmploymentStatusIds",
    "withholdingAccount",
  ]);
  for (const key of Object.keys(settings).sort()) {
    if (!allowedKeys.has(key)) {
      const val = settings[key];
      if (val !== undefined && val !== null && val !== "") {
        drift.push(`extra setting "${key}" is set`);
      }
    }
  }
  return drift;
}
