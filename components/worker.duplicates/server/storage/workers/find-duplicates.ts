import { sql, type SQL } from "drizzle-orm";
import { getClient } from "../../../../../server/storage/transaction-context";
import { SYSTEM_WORKER_ID_TYPES } from "@shared/worker-identity";
import {
  WORKER_MATCH_CONFIG,
  compareMatchScores,
  indexableNameTokens,
  normalizeIdentity,
  scoreWorkerMatch,
  ssnBlockingKeys,
  type WorkerMatchConfig,
  type WorkerMatchScore,
} from "../../services/worker-match";
import { getCommonNameTokens, loadWorkerMatchExtras } from "./match-index";

export interface WorkerMatchCandidateRow {
  workerId?: string;
  given?: string | null;
  middle?: string | null;
  family?: string | null;
  ssn?: string | null;
  birthDate?: string | null;
}

export interface WorkerMatchCandidateOptions {
  scope: "employer" | "all";
  employerId?: string | null;
  today?: string;
  config?: WorkerMatchConfig;
  pairScan?: boolean;
}

export interface WorkerMatchCandidate {
  workerId: string;
  siriusId: string | null;
  displayName: string | null;
  given: string | null;
  middle: string | null;
  family: string | null;
  birthDate: string | null;
  ssnLast4: string | null;
  score: WorkerMatchScore;
}

export async function findPossibleDuplicateWorkersImpl(
  row: WorkerMatchCandidateRow,
  options: WorkerMatchCandidateOptions,
): Promise<WorkerMatchCandidate[]> {
  const config = options.config ?? WORKER_MATCH_CONFIG;
  const employerId = options.scope === "employer" ? options.employerId?.trim() || null : null;
  if (options.scope === "employer" && !employerId) {
    throw new Error("findWorkerMatchCandidates: scope \"employer\" requires an employerId");
  }
  const incoming = normalizeIdentity(row, { today: options.today, config });
  const ssnKeys = ssnBlockingKeys(incoming.ssn);
  const common = await getCommonNameTokens();
  const tokens = indexableNameTokens(incoming.tokens, config).filter((t) => !common.has(t));
  if (!incoming.birthDate && ssnKeys.length === 0 && tokens.length === 0 && !incoming.ssnDigits) return [];

  const blocks: SQL[] = [];
  if (incoming.birthDate) {
    blocks.push(sql`SELECT w.id AS worker_id, 2 AS weight FROM workers w
      JOIN contacts c ON c.id = w.contact_id WHERE c.birth_date = ${incoming.birthDate}`);
  }
  if (ssnKeys.length) {
    blocks.push(sql`SELECT worker_id, 3 AS weight FROM worker_ssn_keys
      WHERE key IN (${sql.join(ssnKeys.map((k) => sql`${k}`), sql`, `)})`);
  }
  if (tokens.length) {
    blocks.push(sql`SELECT worker_id, 1 AS weight FROM worker_name_tokens
      WHERE token IN (${sql.join(tokens.map((t) => sql`${t}`), sql`, `)})`);
  }
  if (incoming.ssnDigits) {
    blocks.push(sql`SELECT worker_id, 4 AS weight FROM worker_ids
      WHERE value = ${incoming.ssnDigits}
        AND type_id IN (${sql.join(SYSTEM_WORKER_ID_TYPES.map((t) => sql`${t.id}`), sql`, `)})`);
  }
  const selfId = row.workerId ?? null;
  if (options.pairScan && !selfId) {
    throw new Error("findWorkerMatchCandidates: pairScan requires row.workerId");
  }
  const result = await getClient().execute(sql`
    WITH hits AS (${sql.join(blocks, sql` UNION ALL `)}),
    ranked AS (SELECT worker_id, SUM(weight) AS strength FROM hits GROUP BY worker_id)
    SELECT w.id, w.sirius_id, w.ssn, c.display_name, c.given, c.middle, c.family,
           c.birth_date::text AS birth_date
    FROM ranked r
    JOIN workers w ON w.id = r.worker_id
    JOIN contacts c ON c.id = w.contact_id
    WHERE TRUE
      ${employerId
        ? sql`AND EXISTS (SELECT 1 FROM worker_hours wh WHERE wh.worker_id = w.id AND wh.employer_id = ${employerId})`
        : sql``}
      ${options.pairScan ? sql`AND w.id > ${selfId}` : sql``}
      ${selfId
        ? sql`AND w.id <> ${selfId}
            AND NOT EXISTS (SELECT 1 FROM worker_not_duplicate nd
              WHERE nd.worker_a_id = LEAST(w.id, ${selfId}::varchar)
                AND nd.worker_b_id = GREATEST(w.id, ${selfId}::varchar))`
        : sql``}
    ORDER BY r.strength DESC, w.id
    LIMIT ${config.candidateCap}
  `);
  const rows = result.rows as Array<{
    id: string;
    sirius_id: string | null;
    ssn: string | null;
    display_name: string | null;
    given: string | null;
    middle: string | null;
    family: string | null;
    birth_date: string | null;
  }>;

  const extras = await loadWorkerMatchExtras(rows.map((r) => r.id));
  const scored: WorkerMatchCandidate[] = [];
  for (const r of rows) {
    const extra = extras.get(r.id);
    const existing = normalizeIdentity(
      { given: r.given, middle: r.middle, family: r.family, ssn: r.ssn, birthDate: r.birth_date,
        aliases: extra?.aliases, altSsns: extra?.altSsns },
      { today: options.today, config },
    );
    const score = scoreWorkerMatch(incoming, existing, config);
    if (score.level === "none") continue;
    const digits = (r.ssn || "").replace(/\D/g, "");
    scored.push({
      workerId: r.id,
      siriusId: r.sirius_id,
      displayName: r.display_name,
      given: r.given,
      middle: r.middle,
      family: r.family,
      birthDate: r.birth_date,
      ssnLast4: digits.length >= 4 ? digits.slice(-4) : null,
      score,
    });
  }
  scored.sort((a, b) => compareMatchScores(a.score, b.score));
  return options.pairScan ? scored : scored.slice(0, config.topN);
}
