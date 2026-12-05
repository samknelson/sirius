import { EligibilityPlugin } from "../../../../../../trust.benefits/server/plugins/trust/eligibility/base";
import {
  EligibilityContext,
  EligibilityResult,
  EligibilityPluginMetadata,
  BaseEligibilityConfig,
} from "../../../../../../trust.benefits/server/plugins/trust/eligibility/types";
import { registerEligibilityPlugin } from "../../../../../../trust.benefits/server/plugins/trust/eligibility/registry";
import { storage } from "../../../../../../../server/storage/database";
import {
  lastDayOfMonthYmd,
  monthName,
  toOrdinal,
  fromOrdinal,
  resolveBaoThreshold,
  resolveLowestActiveEmployerThreshold,
} from "./bao-shared";

/**
 * Defaults that mirror the legacy PHP implementation:
 * - 100 hours when no threshold is configured on the member status,
 * - a "buildup" completes at 3 consecutive at-or-above-threshold months,
 * - a "break" completes at 12 consecutive below-threshold months,
 * - a worker sitting in a 10+ month low-hours stretch is flagged with a
 *   non-blocking warning.
 */
const DEFAULT_THRESHOLD = 100;
const DEFAULT_BUILDUP_MONTHS = 3;
const DEFAULT_BREAK_MONTHS = 12;
const DEFAULT_WARNING_BREAK_COUNT = 10;
/**
 * Months between the last qualifying month and the month coverage begins.
 * The BAO rule is "3 consecutive qualifying months, then coverage on the 6th
 * month" — e.g. Jan/Feb/Mar qualifying → coverage in June. That is a 3-month
 * look-back from the coverage (as-of) month to the last qualifying month.
 */
const DEFAULT_LAG_MONTHS = 3;

interface BaoBuildupConfig extends BaseEligibilityConfig {
  defaultThreshold?: number;
  buildupMonths?: number;
  breakMonths?: number;
  warningBreakCount?: number;
  lagMonths?: number;
}

/**
 * Rich result of a buildup determination. The eligibility plugin maps this
 * onto `EligibilityResult`, but the helper is intentionally exported so other
 * parts of the app can read the underlying numbers without constructing a
 * full eligibility context.
 */
export interface BuildupStatus {
  /** True when buildup is complete (the worker is eligible). */
  success: boolean;
  /** Human-readable explanation of the outcome. */
  reason: string;
  /** Threshold actually used for the walk. */
  threshold: number;
  /** False when no member-status threshold was found and the default was used. */
  thresholdResolved: boolean;
  /** The supplied as-of month/year. */
  asofMonth: number;
  asofYear: number;
  /** The benefit month/year the walk counted back from. */
  threemonthsprevMonth: number;
  threemonthsprevYear: number;
  /** Whether the benefit month itself had any hours / met the threshold. */
  threemonthsprevNonzero: boolean;
  threemonthsprevElig: boolean;
  /** Running consecutive counters at the point the walk stopped. */
  buildupCount: number;
  breakCount: number;
  /** Trailing ("current", i.e. most recent) buildup run length. */
  currentBuildupCount: number;
  currentBuildupOver: boolean;
  /** Trailing ("current") break run length and where it started. */
  currentBreakCount: number;
  currentBreakOver: boolean;
  currentBreakFirstYear: number;
  currentBreakFirstMonth: number;
  currentBreakFirstHrs: number;
  /** True when the current break is long enough to warrant a warning. */
  warning: boolean;
  /** False when the worker has no hours history at or before the benefit month. */
  hasHours: boolean;
  /** Each walked month (descending), with its summed hours. */
  monthDetails: Array<{ year: number; month: number; hours: number }>;
}

export interface FetchBuildupOptions {
  /**
   * Legacy benefit-month selector retained for the ECHP charge callers that
   * rely on it: when true the benefit month is the as-of month itself, when
   * false/omitted it is three months earlier. Ignored when `lagMonths` is set.
   */
  isElection?: boolean;
  /**
   * Explicit number of months to look back from the as-of (coverage) month to
   * the last qualifying month. When provided it overrides `isElection`. The
   * BAO eligibility rule passes this (default 3) so the lag applies on both
   * first-time and ongoing scans.
   */
  lagMonths?: number;
  /** Explicit threshold override; when set, the employer→industry→status chain is skipped. */
  threshold?: number;
  /** Employer whose industry drives threshold resolution when no explicit threshold is given. */
  employerId?: string;
  /** Fallback threshold when neither an explicit threshold nor a status threshold is found. */
  defaultThreshold?: number;
  buildupMonths?: number;
  breakMonths?: number;
  warningBreakCount?: number;
}

/**
 * Compute a worker's buildup status as of a month. Loads the worker's full
 * monthly hours once, resolves the threshold (unless one is supplied), and
 * walks months backward from the benefit month tracking buildup/break runs.
 */
export async function fetchBuildupStatus(
  workerId: string,
  asOf: { year: number; month: number },
  options: FetchBuildupOptions = {},
): Promise<BuildupStatus> {
  const defaultThreshold = options.defaultThreshold ?? DEFAULT_THRESHOLD;
  const buildupMonths = options.buildupMonths ?? DEFAULT_BUILDUP_MONTHS;
  const breakMonths = options.breakMonths ?? DEFAULT_BREAK_MONTHS;
  const warningBreakCount = options.warningBreakCount ?? DEFAULT_WARNING_BREAK_COUNT;

  const asofYear = asOf.year;
  const asofMonth = asOf.month;

  // Benefit (last qualifying) month, derived from the as-of/coverage month by
  // applying the configured lag. An explicit `lagMonths` wins; otherwise fall
  // back to the legacy ECHP behavior (as-of month for elections, else three
  // months prior).
  const lagOffset = options.lagMonths ?? (options.isElection ? 0 : 3);
  const benefitOrdinal = toOrdinal(asofYear, asofMonth) - lagOffset;
  const { year: threemonthsprevYear, month: threemonthsprevMonth } =
    fromOrdinal(benefitOrdinal);

  const asOfYmd = lastDayOfMonthYmd(asofYear, asofMonth);
  const { threshold, resolved } = await resolveBaoThreshold(
    workerId,
    options.threshold === undefined ? options.employerId : undefined,
    asOfYmd,
    defaultThreshold,
  );
  const effectiveThreshold = options.threshold ?? threshold;
  const thresholdResolved = options.threshold !== undefined ? true : resolved;

  // Build a single hours-per-month total across all employers/statuses.
  const monthlyRows = await storage.workerHours.getWorkerHoursMonthly(workerId);
  const hoursByOrdinal = new Map<number, number>();
  let earliestHoursOrdinal: number | undefined;
  for (const row of monthlyRows) {
    const year = Number(row.year);
    const month = Number(row.month);
    if (!Number.isFinite(year) || !Number.isFinite(month)) continue;
    const ord = toOrdinal(year, month);
    const hrs = Number(row.totalHours) || 0;
    hoursByOrdinal.set(ord, (hoursByOrdinal.get(ord) ?? 0) + hrs);
    if (earliestHoursOrdinal === undefined || ord < earliestHoursOrdinal) {
      earliestHoursOrdinal = ord;
    }
  }

  const base: BuildupStatus = {
    success: false,
    reason: "",
    threshold: effectiveThreshold,
    thresholdResolved,
    asofMonth,
    asofYear,
    threemonthsprevMonth,
    threemonthsprevYear,
    threemonthsprevNonzero: false,
    threemonthsprevElig: false,
    buildupCount: 0,
    breakCount: 0,
    currentBuildupCount: 0,
    currentBuildupOver: false,
    currentBreakCount: 0,
    currentBreakOver: false,
    currentBreakFirstYear: 0,
    currentBreakFirstMonth: 0,
    currentBreakFirstHrs: 0,
    warning: false,
    hasHours: false,
    monthDetails: [],
  };

  // No hours at or before the benefit month — nothing to walk.
  if (earliestHoursOrdinal === undefined || earliestHoursOrdinal > benefitOrdinal) {
    return {
      ...base,
      reason: `No hours entries found at or before ${monthName(threemonthsprevMonth)} ${threemonthsprevYear} (threshold ${effectiveThreshold}).`,
    };
  }

  let buildupCount = 0;
  let breakCount = 0;
  let currentBuildupCount = 0;
  let currentBuildupOver = false;
  let currentBreakCount = 0;
  let currentBreakOver = false;
  let currentBreakFirstYear = 0;
  let currentBreakFirstMonth = 0;
  let currentBreakFirstHrs = 0;
  let threemonthsprevNonzero = false;
  let threemonthsprevElig = false;
  const monthDetails: Array<{ year: number; month: number; hours: number }> = [];

  let outcome: { success: boolean; reason: string } | undefined;

  for (let ord = benefitOrdinal; ord >= earliestHoursOrdinal; ord--) {
    const { year: y, month: m } = fromOrdinal(ord);
    const hrs = hoursByOrdinal.get(ord) ?? 0;
    monthDetails.push({ year: y, month: m, hours: hrs });

    const atOrAbove = hrs >= effectiveThreshold;

    // Benefit month flags.
    if (m === threemonthsprevMonth && y === threemonthsprevYear) {
      if (hrs > 0) threemonthsprevNonzero = true;
      if (atOrAbove) threemonthsprevElig = true;
    }

    // Trailing "current" break: counts low-hours months until the first
    // at-or-above month is seen (walking backward from the benefit month).
    if (atOrAbove) {
      currentBreakOver = true;
    } else if (!currentBreakOver) {
      currentBreakCount++;
      currentBreakFirstYear = y;
      currentBreakFirstMonth = m;
      currentBreakFirstHrs = hrs;
    }

    // Trailing "current" buildup: counts at-or-above months until the first
    // low month is seen.
    if (atOrAbove) {
      if (!currentBuildupOver) currentBuildupCount++;
    } else {
      currentBuildupOver = true;
    }

    // Consecutive-run counters that reset on a change.
    buildupCount = atOrAbove ? buildupCount + 1 : 0;
    breakCount = atOrAbove ? 0 : breakCount + 1;

    // Buildup complete.
    if (buildupCount >= buildupMonths) {
      let reason = `Buildup complete (threshold ${effectiveThreshold}): ${buildupMonths} consecutive months at or above threshold, most recently starting ${monthName(m)} ${y}.`;
      reason +=
        currentBreakCount > 0
          ? ` There have since been ${currentBreakCount} month(s) of low hours.`
          : " There are no subsequent low-hours months.";
      outcome = { success: true, reason };
      break;
    }

    // Break complete.
    if (breakCount >= breakMonths) {
      outcome = {
        success: false,
        reason: `Break complete (threshold ${effectiveThreshold}): ${breakMonths} consecutive months below threshold starting ${monthName(m)} ${y} (${Math.round(hrs)} hrs).`,
      };
      break;
    }
  }

  if (!outcome) {
    outcome = {
      success: false,
      reason: `No completed buildup (threshold ${effectiveThreshold}) found at or before ${monthName(threemonthsprevMonth)} ${threemonthsprevYear}.`,
    };
  }

  const warning = warningBreakCount > 0 && currentBreakCount >= warningBreakCount;

  return {
    success: outcome.success,
    reason: outcome.reason,
    threshold: effectiveThreshold,
    thresholdResolved,
    asofMonth,
    asofYear,
    threemonthsprevMonth,
    threemonthsprevYear,
    threemonthsprevNonzero,
    threemonthsprevElig,
    buildupCount,
    breakCount,
    currentBuildupCount,
    currentBuildupOver,
    currentBreakCount,
    currentBreakOver,
    currentBreakFirstYear,
    currentBreakFirstMonth,
    currentBreakFirstHrs,
    warning,
    hasHours: true,
    monthDetails,
  };
}

class BaoBuildupPlugin extends EligibilityPlugin<BaoBuildupConfig> {
  readonly metadata: EligibilityPluginMetadata = {
    id: "sitespecific-bao-buildup",
    name: "BAO - Buildup",
    description:
      "A subscriber is eligible once they have completed buildup: at least the configured number of consecutive months (default 3) with hours at or above the threshold, counting back from the last qualifying month, which is the configured lag (default 3 months) before the coverage month — so qualifying in Jan/Feb/Mar grants coverage in June. " +
      "The threshold is resolved per worker from the employer's industry and the worker's member status in that industry as of the evaluated date (defaulting to 100 when none is set). " +
      "A subscriber is ineligible if hours stayed below threshold for the configured number of consecutive months (default 12) before any buildup completed. A long current low-hours stretch is reported as a non-blocking warning.",
    requiredComponent: "sitespecific.bao",
    configSchema: {
      type: "object",
      properties: {
        defaultThreshold: {
          type: "integer",
          title: "Default hours threshold",
          description:
            "Used when no threshold is configured on the worker's member status for the employer's industry.",
          minimum: 0,
          default: DEFAULT_THRESHOLD,
        },
        buildupMonths: {
          type: "integer",
          title: "Buildup months",
          description:
            "Consecutive months at or above the threshold required to complete buildup.",
          minimum: 1,
          default: DEFAULT_BUILDUP_MONTHS,
        },
        breakMonths: {
          type: "integer",
          title: "Break months",
          description:
            "Consecutive months below the threshold that complete a break and make the worker ineligible.",
          minimum: 1,
          default: DEFAULT_BREAK_MONTHS,
        },
        warningBreakCount: {
          type: "integer",
          title: "Warning break count",
          description:
            "When the current run of low-hours months reaches this length, a non-blocking warning is added. Set to 0 to disable.",
          minimum: 0,
          default: DEFAULT_WARNING_BREAK_COUNT,
        },
        lagMonths: {
          type: "integer",
          title: "Lag months",
          description:
            "Months between the last qualifying buildup month and the month coverage begins. With the default of 3, three consecutive qualifying months (e.g. Jan/Feb/Mar) grant coverage on the 6th month (June).",
          minimum: 0,
          default: DEFAULT_LAG_MONTHS,
        },
      },
    },
  };

  /**
   * The buildup walk starts `lagMonths` before the coverage month and steps
   * backward until a buildup or a break completes. A change to month M's
   * hours can therefore affect any coverage month whose walk reaches M, and
   * mixed above/below-threshold patterns can keep the walk going
   * indefinitely — no finite function of the config truly bounds the forward
   * impact. Report an effectively unbounded impact and let the auto-rescan
   * service cap it at its per-event span limit (the conservative documented
   * constant covering the widest look-back).
   */
  hoursForwardImpactMonths(_config: BaoBuildupConfig): number {
    return Number.MAX_SAFE_INTEGER;
  }

  async evaluate(
    context: EligibilityContext,
    config: BaoBuildupConfig,
  ): Promise<EligibilityResult> {
    const lagMonths = config.lagMonths ?? DEFAULT_LAG_MONTHS;
    const defaultThreshold = config.defaultThreshold ?? DEFAULT_THRESHOLD;

    // Normally the threshold comes from the resolved employer's industry. When
    // no employer could be resolved (no active election / explicit employer),
    // fall back to the worker's own hours: pick the lowest threshold across the
    // employers they still actively work for that have hours in the buildup
    // window. Only when even that yields nothing do we keep the old failure.
    let fallbackThreshold: number | undefined;
    let fallbackDerived = false;
    if (!context.employer) {
      const benefitOrdinal =
        toOrdinal(context.asOfYear, context.asOfMonth) - lagMonths;
      const benefit = fromOrdinal(benefitOrdinal);
      const asOfYmd = lastDayOfMonthYmd(context.asOfYear, context.asOfMonth);
      const derived = await resolveLowestActiveEmployerThreshold(
        context.subscriberWorker.id,
        asOfYmd,
        benefit,
        defaultThreshold,
      );
      if (!derived) {
        return {
          eligible: false,
          reason:
            "No employer could be resolved for the subscriber on the evaluated date, so the hours threshold cannot be determined.",
        };
      }
      fallbackThreshold = derived.threshold;
      fallbackDerived = true;
    }

    const status = await fetchBuildupStatus(
      context.subscriberWorker.id,
      { year: context.asOfYear, month: context.asOfMonth },
      {
        lagMonths,
        threshold: fallbackThreshold,
        employerId: context.employer?.id,
        defaultThreshold,
        buildupMonths: config.buildupMonths ?? DEFAULT_BUILDUP_MONTHS,
        breakMonths: config.breakMonths ?? DEFAULT_BREAK_MONTHS,
        warningBreakCount: config.warningBreakCount ?? DEFAULT_WARNING_BREAK_COUNT,
      },
    );

    const reason = fallbackDerived
      ? `${status.reason} (No trust election employer was found, so this threshold was derived from the worker's active hours.)`
      : status.reason;

    const result: EligibilityResult = {
      eligible: status.success,
      reason,
    };

    if (status.warning) {
      result.warning = `Current low-hours stretch is ${status.currentBreakCount} month(s) (since ${monthName(status.currentBreakFirstMonth)} ${status.currentBreakFirstYear}).`;
    }

    return result;
  }
}

const plugin = new BaoBuildupPlugin();
registerEligibilityPlugin(plugin);

export { BaoBuildupPlugin };
