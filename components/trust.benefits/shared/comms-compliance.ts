import { z } from "zod";
import { compliancePopulationSchema } from "@shared/worker-comms-compliance";
import { isCalendarYmd } from "@shared/utils/date";

export const benefitPeriodSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("current") }).strict(),
  z.object({ mode: z.literal("ever") }).strict(),
  z.object({ mode: z.literal("lookback"), months: z.number().int().min(1).max(1200) }).strict(),
  z.object({
    mode: z.literal("range"),
    from: z.string().refine(isCalendarYmd, "Use a valid YYYY-MM-DD date"),
    through: z.string().refine(isCalendarYmd, "Use a valid YYYY-MM-DD date"),
  }).strict(),
]).refine(v => v.mode !== "range" || v.from <= v.through, {
  message: "Benefit through must be on or after benefit from", path: ["through"],
});
export type BenefitPeriod = z.infer<typeof benefitPeriodSchema>;
const periodDraftSchema = z.object({
  mode: z.enum(["current", "ever", "lookback", "range"]),
  months: z.string(), from: z.string(), through: z.string(),
});
export type BenefitPeriodDraft = z.infer<typeof periodDraftSchema>;
export function benefitPeriodDraft(population: { benefitPeriod?: BenefitPeriod }, draft?: unknown): BenefitPeriodDraft {
  if (draft !== undefined) return periodDraftSchema.parse(draft);
  const period = population.benefitPeriod;
  return {
    mode: period?.mode ?? "current",
    months: period?.mode === "lookback" ? String(period.months) : "6",
    from: period?.mode === "range" ? period.from : "",
    through: period?.mode === "range" ? period.through : "",
  };
}
export const benefitCompliancePopulationSchema = compliancePopulationSchema.extend({
  benefitIds: z.array(z.string().min(1)).max(200).default([]),
  benefitPeriod: benefitPeriodSchema.optional(),
});
export function normalizeBenefitComplianceInput(input: object, draft?: unknown): Record<string, unknown> {
  const parsed = benefitCompliancePopulationSchema.parse(input);
  const state = benefitPeriodDraft(parsed, draft);
  const period = !parsed.benefitIds.length ? undefined
    : state.mode === "lookback" ? { mode: state.mode, months: Number(state.months) }
    : state.mode === "range" ? { mode: state.mode, from: state.from, through: state.through }
    : { mode: state.mode };
  return { benefitIds: parsed.benefitIds, benefitPeriod: period === undefined ? undefined : benefitPeriodSchema.parse(period) };
}
export interface ResolvedBenefitPeriod {
  mode: BenefitPeriod["mode"] | "all";
  fromMonth: string | null;
  throughMonth: string | null;
  referenceMonth: string;
  label: string;
}
declare module "@shared/worker-comms-compliance" {
  interface WorkerCommsPopulationExtensions { benefitIds?: string[]; benefitPeriod?: BenefitPeriod }
  interface WorkerCommsReportExtensions { benefitPeriod?: ResolvedBenefitPeriod }
  interface WorkerCommsOptionsExtensions {
    benefits?: { id: string; name: string }[];
    benefitsEnabled?: boolean;
  }
}

/** Monthly source data cannot establish a worker's exact day of coverage. */
export function resolveBenefitPeriod(
  population: { benefitIds?: string[]; benefitPeriod?: BenefitPeriod },
  referenceMonth: string,
): ResolvedBenefitPeriod {
  const period = benefitPeriodSchema.parse(population.benefitPeriod ?? { mode: "current" });
  const base = { referenceMonth };
  if (!population.benefitIds?.length) {
    return { ...base, mode: "all", fromMonth: null, throughMonth: null, label: "No benefit restriction" };
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(referenceMonth)) throw new Error("Invalid benefit reference month");
  if (period.mode === "ever") {
    return { ...base, mode: "ever", fromMonth: null, throughMonth: referenceMonth, label: `Ever through ${referenceMonth}` };
  }
  if (period.mode === "range") {
    const fromMonth = period.from.slice(0, 7), throughMonth = period.through.slice(0, 7);
    return { ...base, mode: "range", fromMonth, throughMonth, label: `${fromMonth} through ${throughMonth} (monthly coverage)` };
  }
  if (period.mode === "lookback") {
    const [year, month] = referenceMonth.split("-").map(Number);
    const firstIndex = year * 12 + month - 1 - (period.months - 1);
    if (firstIndex < 12) throw new Error("Benefit lookback extends before year 1");
    const fromMonth = `${String(Math.floor(firstIndex / 12)).padStart(4, "0")}-${String(firstIndex % 12 + 1).padStart(2, "0")}`;
    return { ...base, mode: "lookback", fromMonth, throughMonth: referenceMonth,
      label: `Last ${period.months} month${period.months === 1 ? "" : "s"}, including current: ${fromMonth} through ${referenceMonth}` };
  }
  return { ...base, mode: "current", fromMonth: referenceMonth, throughMonth: referenceMonth, label: `Current month: ${referenceMonth}` };
}
