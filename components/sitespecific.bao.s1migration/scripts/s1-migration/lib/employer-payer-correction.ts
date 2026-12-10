/**
 * Employer payer correction (ruling: Mitchell, 2026-12-09 — "S1 is the source
 * of truth"). Staff routinely record a payment against the placeholder
 * employer PAYMENTS PENDING and later set the real payer, or move a payment
 * between employers. When S1 does that, S2 follows automatically: the row
 * is rebound to the (new employer, account) ledger_ea in the daily sync
 * without the reviewed repair-financial-links approval.
 *
 * Only employer → different employer qualifies. A worker or contact on
 * either side, or any account change other than a qualifying category move,
 * still needs the reviewed repair path (historical_identity_repair_required).
 *
 * The caller has already proven migration ownership of the row (s1-migration
 * provenance for the same S1 id) before asking.
 */
import { isQualifyingCategoryMove, type CategoryRouting } from "./category-accounts";

export const EMPLOYER_PAYER_CORRECTED = "employer_payer_corrected";

export function isEmployerPayerCorrection(params: {
  routing: CategoryRouting;
  s1AccountNid: number;
  category: string | null;
  oldEntity: { entityType: string; entityId: string };
  newEntity: { entityType: string; entityId: string };
  oldAccountId: string;
  newAccountId: string;
}): boolean {
  const { oldEntity, newEntity } = params;
  if (oldEntity.entityType !== "employer" || newEntity.entityType !== "employer") return false;
  if (oldEntity.entityId === newEntity.entityId) return false;
  if (params.oldAccountId === params.newAccountId) return true;
  // The payer move may coincide with a recategorization; the account part is
  // judged exactly as it would be for the same payer.
  return isQualifyingCategoryMove({
    routing: params.routing, s1AccountNid: params.s1AccountNid, category: params.category,
    sameEntity: true, newAccountId: params.newAccountId, oldAccountId: params.oldAccountId,
  });
}
