import { alterHooks } from "@shared/alter";
import type { ReadOnlyStorage } from "../../../../../server/storage/read-only";
import type { WorkerScanResultRow } from "../../storage/trust/wmb-events";

/** Only decision fields cross into benefit history; never unrelated family data. */
export interface CoverageDecisionEvidence {
  id: string;
  workerId: string;
  year: number;
  month: number;
  resultSummary: unknown;
}
export interface CoverageDecisionEvidenceContext {
  workerIds: readonly string[];
  maxRows: number;
  firstPeriod?: number;
  lastPeriod?: number;
  readOnly?: ReadOnlyStorage;
  options?: { statementTimeoutMs: number };
}
export const coverageDecisionEvidenceHook = alterHooks.declare<
  CoverageDecisionEvidence[],
  CoverageDecisionEvidenceContext
>({
  id: "trust-benefits.coverage-decision-evidence",
  description: "Read bounded, newest-first evidence supporting maintained benefit endings",
  semantics: "Evidence producers read on the supplied read-only connection or the caller's ambient transaction. No producer means no confirming evidence: existing endings remain explicitly unsupported, never silently confirmed.",
});

export const coverageTerminationReplayHook = alterHooks.declare<
  WorkerScanResultRow[] | null,
  { workerId: string }
>({
  id: "trust-benefits.termination-replay-evidence",
  description: "Replay saved decisions with their original per-person evidence",
  semantics: "Null means the producer is unavailable. The caller must refuse replacement, preserving saved termination history. Never derive prior-month coverage from today's records.",
});
