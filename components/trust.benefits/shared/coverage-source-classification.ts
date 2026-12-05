import { alterHooks } from "../../../shared/alter";

/** Site-supplied source criteria, shared by SQL and in-memory coverage readers. */
export interface CoverageSourceClassification {
  readonly cobraEmployerSiriusIds: readonly string[];
}

export const EMPTY_COVERAGE_SOURCE_CLASSIFICATION: CoverageSourceClassification =
  Object.freeze({ cobraEmployerSiriusIds: Object.freeze([] as string[]) });

export const coverageSourceClassificationHook = alterHooks.declareSync<
  CoverageSourceClassification, Record<string, never>
>({
  id: "coverage.source-classification",
  description: "Supply employer Sirius IDs identifying COBRA coverage sources",
  semantics: "Starts empty. Enabled owners contribute exact, case-sensitive source IDs; SQL and in-memory readers use the same criteria. This does not change entitlement or grant access.",
});

export function getCoverageSourceClassification(): CoverageSourceClassification {
  const result = alterHooks.runSync(coverageSourceClassificationHook, EMPTY_COVERAGE_SOURCE_CLASSIFICATION, {});
  if (!result || !Array.isArray(result.cobraEmployerSiriusIds) ||
      result.cobraEmployerSiriusIds.some(id => typeof id !== "string" || !id.length)) {
    throw new Error("Invalid coverage source classification criteria");
  }
  return Object.freeze({
    cobraEmployerSiriusIds: Object.freeze([...new Set(result.cobraEmployerSiriusIds)]),
  });
}

export function isCobraCoverageSource(
  siriusId: string | null | undefined, criteria: CoverageSourceClassification,
): boolean {
  return siriusId != null && criteria.cobraEmployerSiriusIds.includes(siriusId);
}
