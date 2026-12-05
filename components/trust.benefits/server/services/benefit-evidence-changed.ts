import { alterHooks } from "@shared/alter";

/** Evidence owners publish ranges; the scan owner decides whether/how to enqueue. */
export const benefitEvidenceChangedHook = alterHooks.declare<
  number,
  { workerId: string; startYmd: string; endYmd: string | null; source: string }
>({
  id: "trust-benefits.evidence-range-changed",
  description: "Invalidate benefit decisions affected by a changed evidence range",
  semantics: "Called after evidence commits, including both previous and new ranges on date edits. Return the number of consumers notified; no scan owner means no scan.",
});
