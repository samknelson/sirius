import { z } from "zod";
import { alterHooks } from "../../../shared/alter";

/** Trusted writers own their source vocabulary; HTTP write schemas do not accept it. */
export const trustBenefitEligibilityExemptionSourceSchema = z.object({
  kind: z.string().min(1),
}).passthrough();
export type TrustBenefitEligibilityExemptionSource =
  z.infer<typeof trustBenefitEligibilityExemptionSourceSchema>;
export interface ExemptionSourceReadResult {
  source: TrustBenefitEligibilityExemptionSource | null;
  sourceLabel: string | null;
}

export const exemptionSourceReadHook = alterHooks.declareSync<
  ExemptionSourceReadResult, { rowId: string; rawSource: unknown }
>({
  id: "trust-exemption.source-read",
  description: "Validate and project component-owned eligibility exemption provenance",
  semantics: "Pure parsing only. Return an explicit safe source shape and label, never raw private data. Unknown ownership stays non-manual and unlinked.",
});

export function trustBenefitEligibilityExemptionDataFor(
  source: TrustBenefitEligibilityExemptionSource,
): { source: TrustBenefitEligibilityExemptionSource } {
  return { source: trustBenefitEligibilityExemptionSourceSchema.parse(source) };
}

export function readTrustBenefitEligibilityExemptionSourceInfo(
  row: { id: string; data: unknown },
): ExemptionSourceReadResult {
  const { data } = row;
  if (data === null || data === undefined) return { source: null, sourceLabel: null };
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Eligibility exemption ${row.id} has non-object data; its provenance cannot be read`);
  }
  const rawSource = (data as Record<string, unknown>).source;
  if (rawSource === undefined || rawSource === null) return { source: null, sourceLabel: null };
  return alterHooks.runSync(exemptionSourceReadHook, {
    source: { kind: "unrecognized" }, sourceLabel: "System-created",
  }, { rowId: row.id, rawSource });
}

export function readTrustBenefitEligibilityExemptionSource(
  row: { id: string; data: unknown },
): TrustBenefitEligibilityExemptionSource | null {
  return readTrustBenefitEligibilityExemptionSourceInfo(row).source;
}
