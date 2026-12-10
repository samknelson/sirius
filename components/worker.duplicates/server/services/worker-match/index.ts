/**
 * Duplicate-worker match library (build spec Part A).
 *
 * Pure normalization, level comparison and scoring. The one storage query
 * that fetches candidates lives in worker storage
 * (`storage.workers.findWorkerMatchCandidates`), and the candidate side
 * tables are maintained by `server/storage/workers/match-index.ts`.
 * Every tunable number is in `WORKER_MATCH_CONFIG`.
 */
export { WORKER_MATCH_CONFIG, type WorkerMatchConfig } from "./config";
export {
  identityIndexTokens,
  indexableNameTokens,
  isPlaceholderSsn,
  nameTokens,
  normalizeName,
  ssnLookupDigits,
  type NameInput,
  type NormalizedName,
  normalizeBirthDate,
  normalizeIdentity,
  normalizeSsn,
  ssnBlockingKeys,
  type NormalizedIdentity,
  type WorkerIdentityInput,
} from "./normalize";
export {
  NAME_LEVEL_ORDER,
  compareBirthDates,
  compareNames,
  compareSsns,
  editDistance,
  jaroWinkler,
  tokensClose,
  type DobLevel,
  type NameLevel,
  type SsnComparison,
  type SsnLevel,
} from "./levels";
export {
  MATCH_LEVEL_ORDER,
  bestNameLevel,
  classifyMatch,
  compareMatchScores,
  orderedWorkerPair,
  scoreWorkerMatch,
  type WorkerMatchLevel,
  type WorkerMatchReasons,
  type WorkerMatchScore,
} from "./score";

export {
  SCENARIO_REVIEW_REASONS,
  SCENARIO_STOP_MESSAGES,
  classifyUploadRowScenario,
  systemIdKindName,
  type ClassifyScenarioInput,
  type ProvisionalDecision,
  type ScenarioCandidate,
  type ScenarioKind,
  type ScenarioOverride,
  type ScenarioResult,
} from "./scenario";
