import { z } from "zod";

export const TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION = "s1_appeal_election" as const;
export const s1ExemptionSourceSchema = z.object({
  kind: z.literal(TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION),
  electionNid: z.string().regex(/^\d+$/),
  electionName: z.string().min(1),
  policyNid: z.string().regex(/^\d+$/).nullable().optional(),
  policyName: z.string().min(1).nullable().optional(),
  startYmd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endYmd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  active: z.boolean().nullable().optional(),
});
