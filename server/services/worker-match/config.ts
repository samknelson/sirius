/**
 * Every tunable number in duplicate-worker matching, in ONE place.
 *
 * The rules in the build spec (Part A) are a starting point that gets tuned
 * after the calibration run against production data (Part H). Calibration
 * must only ever need to touch this object: the normalizer, the level
 * comparators, the scorer and the candidate query all read from here and
 * hard-code none of these values.
 *
 * `indexVersion` is the exception that is not a threshold: it stamps how the
 * candidate side tables (SSN keys, name tokens) were computed. Bump it
 * whenever a change here or in normalize.ts would produce different index
 * rows (e.g. a new suffix token); the index sync cron then re-indexes every
 * worker stamped with an older version.
 */
export const WORKER_MATCH_CONFIG = {
  /**
   * Version of the normalization that produced the stored index rows.
   * 2: alias names (contact_names) feed worker_name_tokens.
   */
  indexVersion: 2,

  // ---- A1: normalization -------------------------------------------------
  /** Name tokens dropped as generational suffixes. */
  suffixTokens: ["jr", "sr", "ii", "iii", "iv"] as readonly string[],
  /** SSNs that are never a real person's number (beyond the patterns below). */
  invalidSsnValues: ["123456789"] as readonly string[],
  /** SSN area prefixes that are never issued. */
  invalidSsnPrefixes: ["000", "666", "9"] as readonly string[],
  /** Dates of birth before this ISO date are treated as placeholder/missing. */
  placeholderBirthDateBefore: "1901-01-01",

  // ---- A2: name levels ---------------------------------------------------
  /** Jaro-Winkler similarity at or above which two tokens count as close. */
  jaroWinklerMin: 0.9,
  /** Winkler prefix scale (standard 0.1) and the longest prefix it rewards. */
  jaroWinklerPrefixScale: 0.1,
  jaroWinklerMaxPrefix: 4,
  /** Edit distance at or below which two tokens count as close. */
  maxEditDistance: 1,
  /** …relaxed to this for long tokens. */
  maxEditDistanceLongToken: 2,
  /** Both tokens at least this many letters long use the relaxed distance. */
  longTokenMinLength: 8,
  /** Smallest token set that may be a "subset" or "close" match. */
  minTokensForPartialMatch: 2,

  // ---- A6: candidate query (blocking) -------------------------------------
  /** Name tokens shorter than this never drive the name block. */
  minBlockingTokenLength: 2,
  /** The N most common stored name tokens never drive the name block. */
  commonTokenCount: 50,
  /**
   * A token is only "common" when at least this many workers carry it, so a
   * small database never treats a one-off surname as common.
   */
  commonTokenMinWorkers: 25,
  /** How long the common-token list is cached in memory. */
  commonTokenCacheMs: 60 * 60 * 1000,
  /** Most candidates fetched (then scored) for one incoming row. */
  candidateCap: 200,
  /** Scored candidates returned to the caller. */
  topN: 5,

  // ---- index sync ---------------------------------------------------------
  /** Workers (re)indexed per batch by the index sync cron. */
  indexBatchSize: 500,
  /** Most batches one cron run processes before yielding. */
  indexMaxBatchesPerRun: 40,

  // ---- nightly duplicate scan (Possible Duplicate Workers report) ---------
  /** Workers whose identities are loaded (and then scanned) per batch. */
  scanBatchSize: 500,
  /** Pairs per calibration-sample level (Strong and Medium each). */
  calibrationSampleSize: 50,
};

export type WorkerMatchConfig = typeof WORKER_MATCH_CONFIG;
