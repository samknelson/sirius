import { z } from "zod";

const ymString = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be in YYYY-MM format");

export const backfillBaoPremiumChargesRequestSchema = z
  .object({
    providerId: z.string().min(1, "A provider is required"),
    dryRun: z.boolean().default(false),
    startYm: ymString.optional(),
    endYm: ymString.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.startYm && value.endYm && value.startYm > value.endYm) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endYm"],
        message: "End month must be on or after start month",
      });
    }
  });

export type BackfillBaoPremiumChargesRequest = z.infer<
  typeof backfillBaoPremiumChargesRequestSchema
>;

export interface BaoPremiumBackfillSummary {
  providerId: string;
  dryRun: boolean;
  startYm: string | null;
  endYm: string | null;
  benefitCount: number;
  evaluated: number;
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  skippedSwept: number;
  errors: number;
}
