import type { SystemHelpEntry } from "./index";

export const workerIdentityReviewHelp: SystemHelpEntry[] = [
  {
    id: "system:worker-identity-review",
    paths: ["/workers/identity-review", "/workers/identity-review/%"],
    summary: "Review the decisions employer uploads made about which worker an uploaded row belongs to, and confirm or change them.",
    details: `
      <h3>Purpose</h3><p>When an employer upload cannot be sure which worker a row belongs to (for example a mistyped SSN, a changed SSN, an invalid tax ID or a name that differs), it records an item here. Each item shows what was uploaded, the worker the row went to, and how long the item has been open. Items do not hold hours: the hours were already posted, except for rows where the employer is waiting.</p>
      <h3>Before you start</h3><p>Staff access is needed to view these pages, confirm items, confirm an SSN, and resolve a row for an employer. <strong>Move these hours to this worker</strong>, <strong>Not the same person</strong>, <strong>Merge workers</strong> and <strong>Record the merge</strong> also need the <strong>worker.merge</strong> permission. The <strong>Workers</strong> menu shows the number of open items next to <strong>Worker Identity Review</strong>.</p>
      <h3>How to use this page</h3><ol><li>Items marked <strong>Employer is waiting</strong> are listed first: the employer cannot submit that upload until the row is decided. Other items follow, oldest first.</li><li>Select <strong>Review</strong> to open an item. The other matching workers are checked again each time you open it.</li><li>Select <strong>Confirm</strong> if the upload got it right.</li><li>For an SSN keying error or a changed SSN, use <strong>Confirm correct SSN</strong>: pick the reported SSN and whether the worker's current SSN or the reported one is correct. The other one stays on the worker as an incorrectly reported SSN.</li><li>If the hours belong to another existing worker, select <strong>Move these hours to this worker</strong>. Review the balance preview, enter a reason, and select <strong>Move the hours</strong>.</li><li>If the two workers are the same person, select <strong>Merge workers</strong> to open the merge page with both selected. After merging there, come back to the item and select <strong>Record the merge</strong>; it stays available even when no other matching worker is left.</li><li>If the uploaded person is someone else, select <strong>Not the same person</strong>. The hours move to a new worker created from the uploaded name, and the two workers are recorded as different people.</li><li>When the employer is waiting, choose <strong>Use this worker</strong>, <strong>SSN changed</strong> or <strong>Accept as a new worker</strong>. The decision is written into the employer's upload so they can submit it. <strong>Accept as a new worker</strong> is offered only when the uploaded SSN does not already belong to a worker.</li></ol>
      <h3>Results and status meanings</h3><p>Every action closes the item and records who decided, when, and the optional note. Moves never change employer charges; the move refuses if balances would not match or the hours cannot be told apart. Items about a worker with no valid SSN close by themselves when a valid SSN arrives, from a later upload or when staff enter one.</p>
      <h3>Limitations and common problems</h3><p>If someone else closed the item first, the action is refused and nothing changes; reload the page. <strong>Record the merge</strong> is refused until the merge has actually been done. A row cannot be resolved for the employer once their upload has started processing, or if the upload was checked again and the row is no longer in its results; ask the employer to re-run Verify Workers.</p>
    `,
  },
  {
    id: "system:worker-ssn-changes",
    paths: ["/workers/ssn-changes"],
    summary: "Look over every change to a worker's SSN in the last 90 days and mark each one checked.",
    details: `
      <h3>Purpose</h3><p>This page lists every change to a worker's SSN in the last 90 days, newest first, so staff can spot-check them.</p>
      <h3>Before you start</h3><p>Staff access is needed. SSNs are shown as their last 4 digits only.</p>
      <h3>How to use this page</h3><ol><li>Review the worker, the old and new SSN, how the change happened, the employer, and who made it and when.</li><li>Open the document link when one was attached to the change.</li><li>Select <strong>Checked</strong> once you have looked at the change.</li></ol>
      <h3>Results and status meanings</h3><p>A checked change shows a check mark with who checked it and when. Checking does not change the worker. <strong>System</strong> means the change was made by an automatic process rather than a signed-in user.</p>
    `,
  },
];
