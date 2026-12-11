/**
 * Pure classification, aggregation, preset, and CSV helpers for
 * `report-hourly-status-impact.ts`.
 *
 * Strictly aggregate + sample-hours-id output (max 10 hours IDs per bucket,
 * never any worker names or personal identifiers).
 */
import { BAO_HOURLY_HWP_CONFIG } from "./production-baseline";

export type HourlyAccountKey = "er" | "hwp";

export type ImpactClassification =
  | "reversal_risk"
  | "new_charge_risk"
  | "agree"
  | "both_zero";

export type CandidateStatusPolicy =
  | {
      kind: "flat";
      billedCodes: ReadonlySet<string>;
      nonBilledCodes: ReadonlySet<string>;
    }
  | {
      kind: "er_s1_policy";
    };

export const MAX_SAMPLE_HOURS_IDS = 10;

/**
 * S2 policy `sirius_id` codes whose S1 Health Fund Employer Contributions
 * policy billed Deceased (`EC` = Event Center Plan, `RES` = Restaurant Plan /
 * Kaiser Appeal).
 */
export const ER_S1_DECEASED_BILLED_POLICIES: ReadonlySet<string> = new Set([
  "EC",
  "RES",
]);

/**
 * S2 policy `sirius_id` codes whose S1 policy has an HWP hourly instance
 * (`UH` = UNITE HERE, `EC` = Event Center, `RES` = Restaurant + Kaiser Appeal,
 * `TT` = There There). Policies outside this set (e.g. `PA` Participation
 * Agreement, `COBRA`, `U` Inactive) have no HWP instance.
 */
export const HWP_INSTANCE_POLICY_CODES: ReadonlySet<string> = new Set([
  "UH",
  "EC",
  "RES",
  "TT",
]);

const PA_BILLED_CODES: ReadonlySet<string> = new Set(["ACTIVE", "FMLA", "TERM"]);
const ER_DEFAULT_WITH_DECEASED: ReadonlySet<string> = new Set([
  "ACTIVE",
  "FMLA",
  "LOA",
  "MILITARY",
  "TERM",
  "DECEASED",
]);
const ER_DEFAULT_NO_DECEASED: ReadonlySet<string> = new Set([
  "ACTIVE",
  "FMLA",
  "LOA",
  "MILITARY",
  "TERM",
]);

export function normalizeStatusCode(code: string | null | undefined): string {
  return (code ?? "").trim().toUpperCase();
}

export function parseStatusCodeList(raw: string | undefined | null): Set<string> {
  const out = new Set<string>();
  if (!raw) return out;
  for (const part of raw.split(",")) {
    const code = normalizeStatusCode(part);
    if (code) out.add(code);
  }
  return out;
}

/**
 * Determine whether a candidate policy bills a given employment status code.
 *
 * Flat policies mirror `isStatusBilled` in `sitespecific-bao-hourly.ts`:
 * `nonBilledCodes` always wins; when `billedCodes` is non-empty, only codes in
 * `billedCodes` are billed; when `billedCodes` is empty, all non-excluded codes
 * are billed.
 *
 * `er_s1_policy` mirrors S1 Employer Contributions per-policy rules:
 * - Participation Agreement (`PA`): Active, FMLA, Terminated only
 * - Event Center (`EC`) & Restaurant (`RES`): Active, FMLA, LOA, Military, Terminated, Deceased
 * - All other policies: Active, FMLA, LOA, Military, Terminated (no Deceased)
 */
export function isStatusBilledByCandidate(
  policy: CandidateStatusPolicy,
  statusCode: string | null | undefined,
  employerPolicySiriusId?: string | null,
): boolean {
  const code = normalizeStatusCode(statusCode);
  if (!code) return false;

  if (policy.kind === "er_s1_policy") {
    const pol = (employerPolicySiriusId ?? "").trim().toUpperCase();
    if (pol === "PA") return PA_BILLED_CODES.has(code);
    if (ER_S1_DECEASED_BILLED_POLICIES.has(pol)) return ER_DEFAULT_WITH_DECEASED.has(code);
    return ER_DEFAULT_NO_DECEASED.has(code);
  }

  if (policy.nonBilledCodes.has(code)) return false;
  if (policy.billedCodes.size > 0) return policy.billedCodes.has(code);
  return true;
}

export interface EffectiveRateRecord {
  effectiveYmd: string;
  rate: number;
}

/**
 * Lookup effective rate as of `asOfYmd` (YYYY-MM-DD), matching
 * `storage.baoEmployerRates.getEffectiveRate`: highest `effectiveYmd <= asOfYmd`.
 * Expects `sortedDescRates` sorted descending by `effectiveYmd`.
 */
export function lookupEffectiveRate(
  sortedDescRates: readonly EffectiveRateRecord[] | undefined,
  asOfYmd: string,
): number | null {
  if (!sortedDescRates || sortedDescRates.length === 0) return null;
  for (const r of sortedDescRates) {
    if (r.effectiveYmd <= asOfYmd) return r.rate;
  }
  return null;
}

export interface MonthImpactResult {
  classification: ImpactClassification;
  candidateBills: boolean;
  expectedCents: number;
  reversalRiskCents: number;
  newChargeRiskCents: number;
}

/**
 * Classify one migrated `worker_hours` month against S1 net billing and a
 * candidate status policy.
 */
export function classifyHourlyImpactMonth(params: {
  s1NetCents: number;
  candidateBills: boolean;
  hours: number;
  effectiveRate: number | null;
  isDcFundEmployer?: boolean;
}): MonthImpactResult {
  const billable = params.candidateBills && !params.isDcFundEmployer;
  const rateValid =
    params.effectiveRate != null &&
    Number.isFinite(params.effectiveRate) &&
    params.effectiveRate !== 0;
  const expectedCents =
    billable && rateValid && params.hours !== 0
      ? Math.round(params.hours * params.effectiveRate! * 100)
      : 0;

  if (params.s1NetCents > 0 && !billable) {
    return {
      classification: "reversal_risk",
      candidateBills: billable,
      expectedCents: 0,
      reversalRiskCents: params.s1NetCents,
      newChargeRiskCents: 0,
    };
  }
  if (params.s1NetCents === 0 && billable && expectedCents !== 0) {
    return {
      classification: "new_charge_risk",
      candidateBills: billable,
      expectedCents,
      reversalRiskCents: 0,
      newChargeRiskCents: expectedCents,
    };
  }
  if (params.s1NetCents === 0 && expectedCents === 0) {
    return {
      classification: "both_zero",
      candidateBills: billable,
      expectedCents: 0,
      reversalRiskCents: 0,
      newChargeRiskCents: 0,
    };
  }
  return {
    classification: "agree",
    candidateBills: billable,
    expectedCents,
    reversalRiskCents: 0,
    newChargeRiskCents: 0,
  };
}

export interface ImpactBucket {
  account: HourlyAccountKey;
  statusCode: string;
  statusName: string;
  s1PolicyFamily: string;
  yearMonth: string;
  months: number;
  reversalRiskCount: number;
  newChargeRiskCount: number;
  agreeCount: number;
  bothZeroCount: number;
  totalHours: number;
  s1NetCents: number;
  reversalRiskCents: number;
  newChargeRiskCents: number;
  sampleHoursIds: string[];
}

export interface ImpactTotals {
  months: number;
  reversalRiskCount: number;
  newChargeRiskCount: number;
  agreeCount: number;
  bothZeroCount: number;
  totalHours: number;
  s1NetDollars: string;
  reversalRiskDollars: string;
  newChargeRiskDollars: string;
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

export class HourlyImpactAggregator {
  private readonly buckets = new Map<string, ImpactBucket>();

  add(params: {
    account: HourlyAccountKey;
    statusCode: string;
    statusName: string;
    s1PolicyFamily: string;
    yearMonth: string;
    hoursId: string;
    hours: number;
    s1NetCents: number;
    result: MonthImpactResult;
  }): void {
    const statusCode = normalizeStatusCode(params.statusCode) || "UNKNOWN";
    const s1PolicyFamily = params.s1PolicyFamily || "unattributed";
    const key = `${params.account}|${statusCode}|${s1PolicyFamily}|${params.yearMonth}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        account: params.account,
        statusCode,
        statusName: params.statusName || statusCode,
        s1PolicyFamily,
        yearMonth: params.yearMonth,
        months: 0,
        reversalRiskCount: 0,
        newChargeRiskCount: 0,
        agreeCount: 0,
        bothZeroCount: 0,
        totalHours: 0,
        s1NetCents: 0,
        reversalRiskCents: 0,
        newChargeRiskCents: 0,
        sampleHoursIds: [],
      };
      this.buckets.set(key, bucket);
    }

    bucket.months++;
    bucket.totalHours = Number((bucket.totalHours + params.hours).toFixed(4));
    bucket.s1NetCents += params.s1NetCents;
    bucket.reversalRiskCents += params.result.reversalRiskCents;
    bucket.newChargeRiskCents += params.result.newChargeRiskCents;

    if (params.result.classification === "reversal_risk") bucket.reversalRiskCount++;
    else if (params.result.classification === "new_charge_risk") bucket.newChargeRiskCount++;
    else if (params.result.classification === "agree") bucket.agreeCount++;
    else bucket.bothZeroCount++;

    if (
      bucket.sampleHoursIds.length < MAX_SAMPLE_HOURS_IDS &&
      !bucket.sampleHoursIds.includes(params.hoursId)
    ) {
      bucket.sampleHoursIds.push(params.hoursId);
    }
  }

  getBuckets(): ImpactBucket[] {
    return [...this.buckets.values()].sort(
      (a, b) =>
        a.account.localeCompare(b.account) ||
        a.statusCode.localeCompare(b.statusCode) ||
        a.s1PolicyFamily.localeCompare(b.s1PolicyFamily) ||
        a.yearMonth.localeCompare(b.yearMonth),
    );
  }

  getTotals(): ImpactTotals {
    let months = 0;
    let reversalRiskCount = 0;
    let newChargeRiskCount = 0;
    let agreeCount = 0;
    let bothZeroCount = 0;
    let totalHours = 0;
    let s1NetCents = 0;
    let reversalRiskCents = 0;
    let newChargeRiskCents = 0;

    for (const b of this.buckets.values()) {
      months += b.months;
      reversalRiskCount += b.reversalRiskCount;
      newChargeRiskCount += b.newChargeRiskCount;
      agreeCount += b.agreeCount;
      bothZeroCount += b.bothZeroCount;
      totalHours += b.totalHours;
      s1NetCents += b.s1NetCents;
      reversalRiskCents += b.reversalRiskCents;
      newChargeRiskCents += b.newChargeRiskCents;
    }

    return {
      months,
      reversalRiskCount,
      newChargeRiskCount,
      agreeCount,
      bothZeroCount,
      totalHours: Number(totalHours.toFixed(4)),
      s1NetDollars: centsToDollars(s1NetCents),
      reversalRiskDollars: centsToDollars(reversalRiskCents),
      newChargeRiskDollars: centsToDollars(newChargeRiskCents),
    };
  }
}

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatImpactBucketsCsv(buckets: readonly ImpactBucket[]): string {
  const header = [
    "account",
    "status_code",
    "status_name",
    "s1_policy_family",
    "year_month",
    "months",
    "reversal_risk_count",
    "new_charge_risk_count",
    "agree_count",
    "both_zero_count",
    "total_hours",
    "s1_net_dollars",
    "reversal_risk_dollars",
    "new_charge_risk_dollars",
    "sample_hours_ids",
  ];
  const lines = [header.join(",")];
  for (const b of buckets) {
    lines.push(
      [
        b.account,
        b.statusCode,
        b.statusName,
        b.s1PolicyFamily,
        b.yearMonth,
        b.months,
        b.reversalRiskCount,
        b.newChargeRiskCount,
        b.agreeCount,
        b.bothZeroCount,
        b.totalHours.toFixed(2),
        centsToDollars(b.s1NetCents),
        centsToDollars(b.reversalRiskCents),
        centsToDollars(b.newChargeRiskCents),
        b.sampleHoursIds.join(";"),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export type ImpactPresetName =
  | "er-configured"
  | "er-s1-policy"
  | "hwp-assumed"
  | "hwp-cobra"
  | "hwp-disability"
  | "hwp-fmla";

export const ALL_IMPACT_PRESETS: readonly ImpactPresetName[] = [
  "er-configured",
  "er-s1-policy",
  "hwp-assumed",
  "hwp-cobra",
  "hwp-disability",
  "hwp-fmla",
];

export function buildHwpPresetPolicy(
  addCode?: "COBRA" | "DISABILITY" | "FMLA",
): CandidateStatusPolicy {
  const billed = new Set<string>(BAO_HOURLY_HWP_CONFIG.billedStatusCodes);
  const nonBilled = new Set<string>(BAO_HOURLY_HWP_CONFIG.nonBilledStatusCodes);
  if (addCode) {
    billed.add(addCode);
    nonBilled.delete(addCode);
  }
  return { kind: "flat", billedCodes: billed, nonBilledCodes: nonBilled };
}
