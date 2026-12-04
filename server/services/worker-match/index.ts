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
  indexableNameTokens,
  nameTokens,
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
  classifyMatch,
  compareMatchScores,
  orderedWorkerPair,
  scoreWorkerMatch,
  type WorkerMatchLevel,
  type WorkerMatchReasons,
  type WorkerMatchScore,
} from "./score";
