export type AppealBenefit = "delta" | "healthnet" | "kaiser";
export interface AppealMapping { benefit: AppealBenefit; plugin: string }

export interface AppealOwnedRow {
  sourceKind: string | null;
  electionNid: number | null;
  workerId: string;
  benefitId: string;
  plugins: string[];
  startYmd: string;
  endYmd: string | null;
}

export interface DesiredAppealExemption {
  electionNid: number;
  workerId: string;
  benefitId: string;
  plugin: string;
  startYmd: string;
  endYmd: string | null;
}

export const APPEAL_CATALOG: Record<string, AppealMapping> = {
  eventcenterplandeltaappeal: { benefit: "delta", plugin: "sitespecific-bao-start-delta" },
  participationagreementdeltaappeal: { benefit: "delta", plugin: "sitespecific-bao-start-delta" },
  restaurantplandeltaappeal: { benefit: "delta", plugin: "sitespecific-bao-start-delta" },
  unitehereplandeltaappeal: { benefit: "delta", plugin: "sitespecific-bao-start-delta" },
  eventcenterplanhealthnetappeal: { benefit: "healthnet", plugin: "sitespecific-bao-start-healthnet" },
  unitehereplanhealthnetappeal: { benefit: "healthnet", plugin: "sitespecific-bao-start-healthnet" },
  eventcenterplankaiserappeal: { benefit: "kaiser", plugin: "sitespecific-bao-start-kaiser" },
  restaurantplankaiserappeal: { benefit: "kaiser", plugin: "sitespecific-bao-start-kaiser" },
  unitehereplankaiserappeal: { benefit: "kaiser", plugin: "sitespecific-bao-start-kaiser" },
};

/** Exact normalized source names; Delta is evidenced by staged nid 2457515. */
export const BENEFIT_NAME_CATALOG: Record<string, AppealBenefit> = {
  delta: "delta",
  deltadental: "delta",
  healthnet: "healthnet",
  kaiser: "kaiser",
};
export const normalizeAppealName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
export const appealForPolicyTitle = (title: string | null | undefined) =>
  title == null ? undefined : APPEAL_CATALOG[normalizeAppealName(title)];
export const benefitKindForExactName = (name: string | null | undefined) =>
  name == null ? undefined : BENEFIT_NAME_CATALOG[normalizeAppealName(name)];

export type AppealBenefitResolution = {
  target?: string;
  reason?: "missing" | "ambiguous" | "target_unmapped";
  candidates: number;
};

/** A name alias only selects an S1 node. Its target must still resolve via
 * the ordinary benefit NID map, and exactly one staged node must match. */
export function resolveAppealBenefitKinds(
  staged: readonly { nid: number; title: string | null }[],
  mappedNids: ReadonlyMap<number, string>,
): Map<AppealBenefit, AppealBenefitResolution> {
  const result = new Map<AppealBenefit, AppealBenefitResolution>();
  for (const kind of ["delta", "healthnet", "kaiser"] as const) {
    const candidates = staged.filter((benefit) => benefitKindForExactName(benefit.title) === kind);
    if (candidates.length !== 1) {
      result.set(kind, { reason: candidates.length ? "ambiguous" : "missing", candidates: candidates.length });
      continue;
    }
    const target = mappedNids.get(candidates[0].nid);
    result.set(kind, target ? { target, candidates: 1 } : { reason: "target_unmapped", candidates: 1 });
  }
  return result;
}

export type AppealPolicyRejectReason =
  | "policy_ref_missing"
  | "policy_source_missing"
  | "policy_source_ambiguous"
  | "policy_name_unmapped";

export type AppealPolicyClassification =
  | { kind: "catalog"; catalog: AppealMapping; policyTitle: string }
  | { kind: "lifted"; policyTitle: string }
  | { kind: "reject"; reason: AppealPolicyRejectReason }
  | { kind: "ignore" };

/** Classify a staged election's policy for appeal-exemption reconciliation.
 *  - Single staged catalog appeal policy → `catalog` (upsert exemption).
 *  - Owned election on a single staged non-appeal policy (normalized title does
 *    not contain `"appeal"`) → `lifted` (remove exemption; Mitchell 2026-12-09).
 *  - Unknown `"appeal"` policy title, or owned election with missing, unstaged,
 *    or ambiguous policy evidence → `reject` (`appeal_name_unmapped`).
 *  - Non-owned non-appeal elections → `ignore`. */
export function classifyElectionAppealPolicy(input: {
  policyNid: number | null;
  policyMatches: readonly { title: string | null }[];
  owned: boolean;
}): AppealPolicyClassification {
  const { policyNid, policyMatches, owned } = input;
  if (policyNid == null) {
    return owned ? { kind: "reject", reason: "policy_ref_missing" } : { kind: "ignore" };
  }
  if (policyMatches.length === 0) {
    return owned ? { kind: "reject", reason: "policy_source_missing" } : { kind: "ignore" };
  }
  const normalizedTitles = policyMatches.map((p) => normalizeAppealName(p.title ?? ""));
  const hasAppealTitle = normalizedTitles.some((t) => t.includes("appeal"));
  if (policyMatches.length > 1) {
    return owned || hasAppealTitle
      ? { kind: "reject", reason: "policy_source_ambiguous" }
      : { kind: "ignore" };
  }
  const policyTitle = policyMatches[0].title ?? "";
  const catalog = appealForPolicyTitle(policyMatches[0].title);
  if (catalog) {
    return { kind: "catalog", catalog, policyTitle };
  }
  if (hasAppealTitle) {
    return { kind: "reject", reason: "policy_name_unmapped" };
  }
  if (owned) {
    return { kind: "lifted", policyTitle };
  }
  return { kind: "ignore" };
}

/** Pure lifecycle classifier used by dry-run and unit coverage. */
export function classifyAppealExemption(
  rows: readonly AppealOwnedRow[],
  desired: DesiredAppealExemption,
): "create" | "update" | "unchanged" | "duplicate" {
  const owned = rows.filter(
    (row) => row.sourceKind === "s1_appeal_election" && row.electionNid === desired.electionNid,
  );
  if (owned.length > 1) return "duplicate";
  if (owned.length === 0) return "create";
  const row = owned[0];
  return row.workerId === desired.workerId
    && row.benefitId === desired.benefitId
    && row.plugins.length === 1
    && row.plugins[0] === desired.plugin
    && row.startYmd === desired.startYmd
    && row.endYmd === desired.endYmd
    ? "unchanged"
    : "update";
}

/** Only complete source evidence can authorize removal of vanished owned rows. */
export function deletedAppealElectionNids(
  ownedElectionNids: readonly number[],
  stagedElectionNids: ReadonlySet<number>,
  sourceComplete: boolean,
): number[] {
  if (!sourceComplete) return [];
  return [...new Set(ownedElectionNids)].filter((nid) => !stagedElectionNids.has(nid)).sort((a, b) => a - b);
}