import { WorkerDirectoryFilterError, normalizeWorkerIdList } from "../../../shared/worker-directory-filters";
/**
 * Filters for the worker's retained benefit-role history summary.
 *
 * The role values are intentionally narrowed to the two meaningful answers
 * here.  "any" is an input-only value and is omitted by the normalizer, as is
 * a blank value.
 */
export interface WorkerBenefitRoleFilters {
  isSubscriber?: "any" | "yes" | "no";
  isDependent?: "any" | "yes" | "no";
  subscriberSinceFrom?: string;
  subscriberSinceThrough?: string;
  dependentSinceFrom?: string;
  dependentSinceThrough?: string;
}

declare module "@shared/worker-directory-filters" {
  interface WorkerDirectoryFilters extends WorkerBenefitRoleFilters {
    benefitId?: string;
    benefitIds?: string[];
    includeBenefits?: boolean;
  }
  interface WorkerDirectoryRecordExtensions {
    benefit_types?: string[] | null;
    benefit_ids?: string[] | null;
    benefits?: Array<{
      id: string; name: string; typeName: string;
      typeIcon: string | null; color: string | null;
    }> | null;
  }
}

export class WorkerBenefitRoleFilterError extends WorkerDirectoryFilterError {
  constructor(message: string) {
    super(message);
    this.name = "WorkerBenefitRoleFilterError";
  }
}

type RoleFilterValue = "any" | "yes" | "no";

const ROLE_FILTER_FIELDS = ["isSubscriber", "isDependent"] as const;
const DATE_FILTER_FIELDS = [
  "subscriberSinceFrom",
  "subscriberSinceThrough",
  "dependentSinceFrom",
  "dependentSinceThrough",
] as const;

/**
 * Normalize values received from query-string-like objects.  `object` is
 * deliberately used instead of `Record<string, unknown>`: callers commonly
 * pass a typed request/query object that has named properties but no index
 * signature.
 *
 * Disabled benefit deployments must not validate or otherwise inspect role
 * filter input.  The summary table is component-owned and may not exist in
 * those deployments.
 */
export function normalizeWorkerBenefitRoleFilters(
  input: object,
  enabled: boolean,
): WorkerBenefitRoleFilters {
  if (!enabled) return {};

  if (input === null || (typeof input !== "object" && typeof input !== "function")) {
    throw new WorkerBenefitRoleFilterError(
      "Worker benefit role filters must be an object",
    );
  }

  const source = input as { [key: string]: unknown };
  const normalized: WorkerBenefitRoleFilters = {};

  for (const field of ROLE_FILTER_FIELDS) {
    const value = source[field];
    if (value === undefined) continue;
    if (typeof value !== "string") {
      throw new WorkerBenefitRoleFilterError(
        `${field} must be one of 'any', 'yes', or 'no'`,
      );
    }

    const trimmed = value.trim() as RoleFilterValue | "";
    if (trimmed === "" || trimmed === "any") continue;
    if (trimmed !== "yes" && trimmed !== "no") {
      throw new WorkerBenefitRoleFilterError(
        `${field} must be one of 'any', 'yes', or 'no'`,
      );
    }
    normalized[field] = trimmed;
  }

  for (const field of DATE_FILTER_FIELDS) {
    const value = source[field];
    if (value === undefined) continue;
    if (typeof value !== "string") {
      throw new WorkerBenefitRoleFilterError(
        `${field} must be a YYYY-MM value`,
      );
    }

    const trimmed = value.trim();
    if (trimmed === "") continue;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) {
      throw new WorkerBenefitRoleFilterError(
        `${field} must be a valid YYYY-MM value`,
      );
    }
    normalized[field] = trimmed;
  }

  const ranges: Array<{
    label: string;
    from?: string;
    through?: string;
  }> = [
    {
      label: "subscriberSince",
      from: normalized.subscriberSinceFrom,
      through: normalized.subscriberSinceThrough,
    },
    {
      label: "dependentSince",
      from: normalized.dependentSinceFrom,
      through: normalized.dependentSinceThrough,
    },
  ];

  for (const range of ranges) {
    if (range.from && range.through && range.from > range.through) {
      throw new WorkerBenefitRoleFilterError(
        `${range.label}From must be on or before ${range.label}Through`,
      );
    }
  }

  return normalized;
}

/** Contributed to both query preparation and browser filter preparation. */
export function normalizeBenefitWorkerFilters(input: object, roleFilters = true): Record<string, unknown> {
  const source = input as Record<string, unknown>;
  return {
    ...normalizeWorkerBenefitRoleFilters(input, roleFilters),
    ...(typeof source.benefitId === "string" && source.benefitId !== "all" ? { benefitId: source.benefitId } : {}),
    benefitIds: normalizeWorkerIdList(source.benefitIds, "benefitIds"),
    ...(typeof source.includeBenefits === "boolean" ? { includeBenefits: source.includeBenefits }
      : source.includeBenefits === "true" || source.includeBenefits === "false"
        ? { includeBenefits: source.includeBenefits === "true" } : {}),
  };
}

/** The client-mode table uses the same OR selection as the SQL population. */
export function matchesWorkerBenefitFilters(record: object, filters: object): boolean {
  const source = filters as { benefitIds?: string[]; benefitId?: string };
  const selected = source.benefitIds?.length ? source.benefitIds
    : source.benefitId && source.benefitId !== "all" ? [source.benefitId] : [];
  if (!selected.length) return true;
  const raw = Reflect.get(record, "benefit_ids") ?? Reflect.get(record, "benefitIds");
  let ids: unknown = raw;
  if (typeof raw === "string") {
    try { ids = JSON.parse(raw); }
    catch { ids = []; }
  }
  const offered = Array.isArray(ids) ? ids : [];
  return selected.some(id => offered.includes(id));
}