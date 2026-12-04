import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoOpenEnrollmentWindowsHelp: SystemHelpEntry = {
  id: "system:open-enrollment-windows",
  paths: ["/config/trust/open-enrollment-windows"],
  summary: "Set the BAO Open Enrollment plan year and dates that control when staff can start the enrollment workflow for a worker.",
  details: `
    <h3>Purpose</h3><p>Control when staff can start BAO Open Enrollment for a worker. The enrollment takes effect on January 1 of the selected plan year.</p>
    <h3>Before you start</h3><p>You need administrator access, BAO, Trust Elections, and Trust Benefits enabled. A window controls the available dates; it is not an election for any worker.</p>
    <h3>How to use this page</h3><ol><li>Review the saved windows and their <strong>Open now</strong> or <strong>Closed</strong> status.</li><li>Select <strong>Add Window</strong>, or use the row's edit action to set <strong>Plan year</strong>, <strong>Opens on</strong>, <strong>Closes on</strong>, and optional <strong>Notes</strong>.</li><li>Save when the plan year and dates are correct. The close date must be on or after the open date, and only one window can exist for each plan year. Saving an <strong>Open now</strong> window requires confirmation because it may immediately change when staff can launch Open Enrollment.</li><li>Before deleting a window, consider that it can stop new Open Enrollment launches during those dates. Confirm the delete prompt to remove it.</li></ol>
    <h3>Results and status meanings</h3><p><strong>Open now</strong> means today's date is within the saved open and close dates, including both endpoints. Staff can then start the workflow if the worker also passes its enrollment checks. Editing or deleting a window does not change elections already posted.</p>
    <h3>Limitations and common problems</h3><p>A window alone does not satisfy the worker's other enrollment checks, select benefits, or post an election. The enrollment wizard also requires the relevant components and refuses workers blocked by its existing eligibility or COBRA rules. Fix date or duplicate-plan-year errors before saving again.</p>`,
};

export const baoOpenEnrollmentHelp: SystemHelpEntry = {
  id: "system:bao-open-enrollment",
  paths: ["/workers/%/elections/current", "/workers/%/elections/list"],
  summary: "Start guided Open Enrollment during a configured enrollment window and review the plan year before making selections.",
  details: `
    <h3>Purpose</h3><p>Use <strong>Open Enrollment</strong> to choose benefits for the plan year shown on the action.</p>
    <h3>Before you start</h3><p>BAO, elections, and benefits must be enabled. You need enrollment access to this worker; worker accounts can enroll only their own linked worker. An active enrollment window is required, and an active COBRA case prevents this regular enrollment path.</p>
    <h3>How to use this page</h3><ol><li>Wait for the availability check. If the action is unavailable, read the displayed reason.</li><li>Check the plan year, then select <strong>Open Enrollment</strong>.</li><li>Complete the offered employer, policy, benefits, dependents, signature, and review steps before posting.</li></ol>
    <h3>Results and status meanings</h3><p>Starting creates a draft, not a posted election. The effective date is fixed to January 1 of the window's plan year. Posting can affect later coverage and billing; it does not collect premiums.</p>
    <h3>Limitations and common problems</h3><p>The action is absent when BAO is disabled or removed. A pending or failed availability check does not authorize launch; wait or reload to try again. Server checks remain authoritative if the window or worker's eligibility changes before the draft starts.</p>
  `,
};
