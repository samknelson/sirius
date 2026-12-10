import type { SystemHelpEntry } from "../../../../../server/help/system/index";

export const workerPossibleDuplicatesHelp: SystemHelpEntry[] = [
  {
    id: "system:worker-possible-duplicates",
    paths: ["/workers/possible-duplicates"],
    summary: "Review worker pairs the nightly scan thinks may be the same person, then merge them or record them as different people.",
    details: `
      <h3>Purpose</h3><p>Every night a scan compares every worker's name, SSN and date of birth with other workers and lists pairs that may be the same person. This page lists the open pairs and, separately, empty workers left over after their S1 record was deleted. The scan only reports; it never merges or changes a worker.</p>
      <h3>Before you start</h3><p>Staff access is needed to view this page. The <strong>Merge</strong>, <strong>Not a duplicate</strong> and <strong>Delete</strong> buttons appear only for users with the <strong>worker.merge</strong> permission, which no role has by default. The list is empty until the first nightly scan has finished; the time of the last completed scan is shown at the top.</p>
      <h3>How to use this page</h3><ol><li>Pairs are listed strongest first (<strong>Same person</strong>, then <strong>Strong</strong>, then <strong>Medium</strong>), oldest first within each level. Use the level buttons to show one level.</li><li>Compare the two workers' names, Sirius IDs, SSN last 4 and dates of birth, and read <strong>Why they match</strong>. Open a worker's name to review the full record.</li><li>If they are the same person, select <strong>Merge</strong>. The merge page opens with both workers selected; review its preview there before merging.</li><li>If they are different people, select <strong>Not a duplicate</strong>, optionally add a note, and confirm.</li><li>Under <strong>Empty leftover from S1</strong>, review each worker and select <strong>Delete</strong> only if the record should be removed.</li></ol>
      <h3>Results and status meanings</h3><p>A merged pair leaves the list automatically once the merge completes. <strong>Not a duplicate</strong> closes the pair and the scan never suggests it again. <strong>Not found by the last scan</strong> means the pair no longer scores as a match (for example after a correction); it stays listed until someone merges or dismisses it. An S1 leftover is a worker whose S1 record was deleted and that has no hours, benefit elections or ledger accounts. Deleting one permanently removes the worker and its contact record; first it is checked again against every kind of record that can name a worker, and nothing is deleted if anything is still attached (the message names what was found).</p>
      <h3>Limitations and common problems</h3><p>A match is a suggestion, not proof: always compare the records before merging. Pairs are found only once a day, so a worker added today appears after the next scan. The calibration report <strong>Possible Duplicate Workers Calibration</strong> under Reports (administrators only) gives counts by level and a sample of pairs with names and SSN last 4 for reviewing the matching rules. The existing Duplicate SSN report is separate and unchanged.</p>`,
  },
  {
    id: "system:worker-duplicate-calibration-report",
    paths: ["/reports/report_workers_duplicate_calibration"],
    summary: "Export counts of open possible-duplicate worker pairs by level and a random sample of Strong and Medium pairs for reviewing the matching rules.",
    details: `
      <h3>Purpose</h3><p>Use this report to judge whether the duplicate-worker matching rules flag the right pairs before they are used for anything stricter.</p>
      <h3>Before you start</h3><p>Administrator access is required. The report reads the pairs found by the latest nightly Possible Duplicate Workers scan, so run it after a scan has finished.</p>
      <h3>How to use this page</h3><ol><li>Create the report and continue through Inputs and Run.</li><li>Review the <strong>Count</strong> rows (open pairs per level) and the <strong>Sample</strong> rows (up to 50 Strong and 50 Medium pairs, chosen at random).</li><li>Download the results if you need to share them.</li></ol>
      <h3>Results and status meanings</h3><p>Each sample row shows both workers' names, their SSN last 4 and the match description. No full SSN, date of birth or Sirius ID is included.</p>
      <h3>Limitations and common problems</h3><p>The sample changes on every run. Only open pairs are counted; merged or dismissed pairs are not. Names are still personal information, so protect downloaded files.</p>`,
  },
];
