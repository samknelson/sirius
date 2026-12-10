import type { SystemHelpEntry } from "../../../../../server/help/system/index";

export const baoStaleEmploymentHelp: SystemHelpEntry = {
  id: "system:bao-stale-employment-termination",
  paths: [
    "/admin/plugin-configs/cron",
    "/cron-jobs/bao-stale-employment-termination/view",
    "/cron-jobs/bao-stale-employment-termination/run",
    "/cron-jobs/bao-stale-employment-termination/history",
  ],
  summary: "BAO Stale Employment Termination records non-employed history after twelve full intervening work months without a newer employer report.",
  details: `
    <h3>Purpose</h3>
    <p>This BAO-only job changes authoritative worker hours history, not a worker-list display cutoff. Each worker and employer is evaluated independently from its latest retained report, ordered by work year, month, and day.</p>
    <h3>Before you start</h3>
    <p>Administrators configure this singleton in Cron Jobs plugin configuration. It starts disabled with a daily 5 AM site-time schedule and no selected status. Choose an existing <strong>Termination status</strong> whose <strong>Employed</strong> value is false. A missing, deleted, or reclassified status refuses testing and live execution. Scheduling also requires the BAO component and the environment's cron execution policy.</p>
    <p><strong>Before enabling or running live:</strong> already-stale relationships receive historical entries at their first eligible month, not the run month. These entries use normal audit, employment derivation, coverage-scan, and charge processing. Zero hours do not invent wages, uploads, withholding, or allocations. Existing money on other hours records is not reversed. Coverage may change through normal downstream processing.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Save a non-employed termination status in the job's configuration.</li>
      <li>On the job's Run tab, choose <strong>Test Mode</strong> and inspect the prospective count before running live.</li>
      <li>Only after reviewing catch-up consequences, choose live execution or enable the daily schedule.</li>
      <li>Review History and the created, skipped, conflicted, and failed counts.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p>A latest report for January 2024 becomes eligible on February 1, 2025: February 2024 through January 2025 are the twelve full intervening months. January 2025 is too early. A delayed run still writes February 1, 2025. The duration is fixed and follows site calendar months, not upload time or elapsed days.</p>
    <p>Only a latest status explicitly marked employed qualifies. Zero-hour reports count as reports. Non-employed or unknown statuses and relationships with no history do not qualify. Any later report, including future-dated work, postpones the date. Other employers remain independent.</p>
    <p>Test Mode reports prospective entries without hours, billing, or mutation events; ordinary run history is still recorded. Live entries have hours=0, day=1, and the chosen non-employed status, preserving the latest home-employer flag and job title. Repeated runs do not create duplicates. Worker lists keep their existing behavior and reflect history through normal derived-data processing.</p>
    <p>Created means committed; skipped means history no longer qualified at recheck. Conflicted includes an existing target entry or a busy employer upload/correction; nothing is overwritten. Failed items remain retryable and make the run show an error with counts. Review configuration and database availability before retrying; already-created entries are not recreated.</p>
    <h3>Limitations and common problems</h3>
    <p>Preview is a point-in-time count, not a reservation. Reports or status edits between testing and execution can change results. Historical entries are not automatically removed or reversed when a late report arrives. A genuine report later in work-date order follows existing employment rules; an older report does not erase a later termination. Review late-report corrections through normal staff procedures. Do not enable the job as a substitute for reviewing these consequences.</p>
  `,
};
