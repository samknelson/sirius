import { z } from "zod";

export const TRUST_EXEMPTION_SOURCE_BAO_APPEAL = "bao_appeal" as const;
export const baoExemptionSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("bao_exemptions"), wizardId: z.string().uuid() }).strict(),
  z.object({ kind: z.literal(TRUST_EXEMPTION_SOURCE_BAO_APPEAL), caseId: z.string().min(1) }),
]);
export type BaoExemptionSource = z.infer<typeof baoExemptionSourceSchema>;
