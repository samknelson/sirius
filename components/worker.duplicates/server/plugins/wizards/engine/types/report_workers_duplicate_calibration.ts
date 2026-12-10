import { WizardReport, ReportConfig, ReportColumn, ReportRecord } from '../../../../../../../server/plugins/wizards/engine/report.js';
import { storage } from '../../../../../../../server/storage';
import { sql } from 'drizzle-orm';
import { WORKER_MATCH_CONFIG } from '../../../../services/worker-match';
import { DUPLICATE_CANDIDATE_LEVELS, DUPLICATE_LEVEL_LABELS, type DuplicateCandidateLevel } from '../../../../../shared/worker-duplicates';

/**
 * Calibration export for the duplicate-worker match thresholds: open pair
 * counts by level from the nightly scan, plus a random sample of Strong and
 * Medium pairs. Identity is limited to names and SSN last 4 by design (no
 * full SSN, date of birth or Sirius ID), so the file can be shared for
 * threshold review.
 */
export class ReportWorkersDuplicateCalibration extends WizardReport {
  name = 'report_workers_duplicate_calibration';
  displayName = 'Possible Duplicate Workers Calibration';
  description = 'Counts of open possible-duplicate pairs by level and a sample of Strong and Medium pairs (names and SSN last 4 only) for threshold review';
  category = 'Workers';

  getPrimaryKeyField(): string {
    return 'rowKey';
  }

  getColumns(): ReportColumn[] {
    return [
      { id: 'section', header: 'Section', type: 'string', width: 110 },
      { id: 'level', header: 'Level', type: 'string', width: 110 },
      { id: 'pairCount', header: 'Open Pairs', type: 'number', width: 110 },
      { id: 'worker1Name', header: 'Worker 1', type: 'string', width: 200 },
      { id: 'worker1SsnLast4', header: 'Worker 1 SSN Last 4', type: 'string', width: 140 },
      { id: 'worker2Name', header: 'Worker 2', type: 'string', width: 200 },
      { id: 'worker2SsnLast4', header: 'Worker 2 SSN Last 4', type: 'string', width: 140 },
      { id: 'match', header: 'Match', type: 'string', width: 360 },
    ];
  }

  async fetchRecords(
    _config: ReportConfig,
    _batchSize: number = 100,
    onProgress?: (progress: { processed: number; total: number }) => void,
  ): Promise<ReportRecord[]> {
    return storage.readOnly.query(async (db) => {
      const records: ReportRecord[] = [];
      const counts = (await db.execute(sql`
        SELECT level, count(*)::int AS n FROM worker_duplicate_candidates
        WHERE status = 'open' GROUP BY level`)).rows as Array<{ level: string; n: number }>;
      for (const level of DUPLICATE_CANDIDATE_LEVELS) {
        records.push({
          rowKey: `count:${level}`,
          section: 'Count',
          level: DUPLICATE_LEVEL_LABELS[level],
          pairCount: Number(counts.find((c) => c.level === level)?.n ?? 0),
        });
      }

      const last4 = (col: string) => sql.raw(`CASE WHEN length(regexp_replace(coalesce(${col}, ''), '[^0-9]', '', 'g')) >= 4
        THEN right(regexp_replace(${col}, '[^0-9]', '', 'g'), 4) END`);
      const sampleLevels: DuplicateCandidateLevel[] = ['strong', 'medium'];
      for (const level of sampleLevels) {
        const sample = (await db.execute(sql`
          SELECT c.id, ca.display_name AS a_name, ${last4('wa.ssn')} AS a_ssn4,
                 cb.display_name AS b_name, ${last4('wb.ssn')} AS b_ssn4,
                 c.reasons->>0 AS headline
          FROM worker_duplicate_candidates c
          JOIN workers wa ON wa.id = c.worker_a_id JOIN contacts ca ON ca.id = wa.contact_id
          JOIN workers wb ON wb.id = c.worker_b_id JOIN contacts cb ON cb.id = wb.contact_id
          WHERE c.status = 'open' AND c.level = ${level}
          ORDER BY random()
          LIMIT ${WORKER_MATCH_CONFIG.calibrationSampleSize}`)).rows as Array<{
            id: string; a_name: string | null; a_ssn4: string | null; b_name: string | null; b_ssn4: string | null; headline: string | null;
          }>;
        for (const r of sample) {
          records.push({
            rowKey: `sample:${r.id}`,
            section: 'Sample',
            level: DUPLICATE_LEVEL_LABELS[level],
            worker1Name: r.a_name ?? '',
            worker1SsnLast4: r.a_ssn4 ?? '',
            worker2Name: r.b_name ?? '',
            worker2SsnLast4: r.b_ssn4 ?? '',
            match: r.headline ?? '',
          });
        }
      }
      onProgress?.({ processed: records.length, total: records.length });
      return records;
    });
  }
}
