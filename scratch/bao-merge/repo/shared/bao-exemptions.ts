import { z } from "zod";

export function isCalendarYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const baoExemptionsConfigSchema = z.object({
  workerIdentifierKind: z.string().min(1),
  startYmd: z.string().refine(isCalendarYmd, "Enter a real calendar date (YYYY-MM-DD)"),
  endYmd: z.string().nullable().optional().transform(v => v || null)
    .refine(v => v === null || isCalendarYmd(v), "Enter a real calendar end date"),
  description: z.string().max(4000).nullable().optional().transform(v => v?.trim() || null),
  benefits: z.array(z.object({
    benefitId: z.string().min(1),
    eligibilityPlugins: z.array(z.string().min(1)).min(1).transform(v => [...new Set(v)].sort()),
  }).strict()).min(1).max(100),
}).strict().superRefine((v, ctx) => {
  if (v.endYmd && v.endYmd <= v.startYmd)
    ctx.addIssue({ code: "custom", path: ["endYmd"], message: "End date must be strictly after start date" });
  if (new Set(v.benefits.map(b => b.benefitId)).size !== v.benefits.length)
    ctx.addIssue({ code: "custom", path: ["benefits"], message: "Select each benefit only once" });
}).transform(v => ({ ...v, benefits: v.benefits.sort((a, b) => a.benefitId.localeCompare(b.benefitId)) }));

export type BaoExemptionsConfig = z.infer<typeof baoExemptionsConfigSchema>;
