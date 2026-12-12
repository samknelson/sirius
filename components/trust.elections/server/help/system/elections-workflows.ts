import type { SystemHelpEntry } from "../../../../../server/help/system";

export const electionWorkflowHelp: SystemHelpEntry[] = [
  {
    id: "system:elections-current",
    paths: ["/workers/%/elections/current", "/workers/%/elections/list"],
    audiences: ["admin", "staff"],
    summary: "Review the worker's current benefit election, selected benefits, dependents, and effective dates without confusing enrollment with recorded coverage.",
    details: `
      <h3>Purpose</h3><p>Review the election currently applicable to this worker.</p>
      <h3>Before you start</h3><p>The elections feature and worker access are required. Staff can enroll workers; worker accounts can complete eligible guided enrollment only for their own linked worker. <strong>New Election</strong> and manual election editing and review remain staff-only.</p>
      <p>Benefit choices and guided benefit enrollment require the Benefits feature. If its editor is unavailable, manual edits preserve saved benefit selections while employer and date fields remain available. Unavailable relationship controls also preserve existing relationship selections.</p>
      <!-- trust-benefits-guided-enrollment -->
      <h3>How to use this page</h3><ol><li>Check effective dates, employer, selected benefits, and dependent relationships.</li><li>Report incorrect relationships or dates to staff before signing or submitting another enrollment.</li><li>Use Benefits to check actual recorded coverage.</li></ol>
      <h3>Limitations and common problems</h3><p>An election expresses selections; it does not establish eligibility, paid premiums, or coverage by itself. No current election may reflect dates or unfinished processing rather than a lost record.</p>`,
  },
  {
    id: "system:elections-current-worker",
    paths: ["/workers/%/elections/current", "/workers/%/elections/list"],
    audiences: ["worker"],
    summary: "Review your current benefit elections and dependents, or start an eligible guided enrollment when offered.",
    details: `
      <h3>Purpose</h3><p>View your recorded benefit elections and start an eligible guided enrollment (First-time Enrollment, Open Enrollment, or Life Event) when available.</p>
      <h3>Before you start</h3><p>Wait for availability checks to finish before starting an enrollment. If you have an active COBRA case, use your COBRA tab instead. Manual election edits remain staff-only.</p>
      <h3>How to use this page</h3><ol><li>Check your effective dates, selected benefits, and listed dependents.</li><li>If an enrollment action is offered, complete each step, upload any required supporting documents, and sign before posting.</li><li>Report any incorrect relationship or date to fund staff rather than submitting a second enrollment.</li></ol>
      <!-- trust-benefits-guided-enrollment -->
      <h3>Results and status meanings</h3><p>Posting submits your election choices; it does not by itself collect premiums or guarantee monthly coverage. Check your Benefits tab for recorded coverage.</p>`,
  },
  {
    id: "system:enrollment-review",
    paths: ["/trust/enrollment-queue", "/trust/election/%", "/trust/election/%/edit"],
    audiences: ["admin", "staff"],
    summary: "Review enrollment work and election dates, distinguish drafts from posted elections, and check dependents before completing staff actions.",
    details: `
      <h3>Purpose</h3><p>Use the worker election list and enrollment queue to find and review enrollment work.</p>
      <h3>Before you start</h3><p>Staff access and elections configuration are required. Enrollment types have different launch guards and date requirements; only offered actions are available for this worker.</p>
      <p>If benefit or relationship editors are unavailable, manual election edits preserve those saved selections. Review employer and date changes carefully before saving.</p>
      <h3>How to use this page</h3><ol><li>Find the worker or filter the queue for the enrollment type and state you need.</li><li>Open the record and check employer, effective dates, benefits, and dependent selections.</li><li>In the Benefits step, compare offered choices with the worker's current election.</li><li>Gender is optional in the Dependents step. Choose an option only when the information is known; leave it blank to keep an existing designation unchanged. “Specify Gender” requires a description.</li><li>Complete the offered review and signature steps before posting.</li></ol>
      <h3>Results and status meanings</h3><p><strong>Currently elected</strong> marks an offered benefit included in the worker's current election, when one exists. It is informational only: it does not select the checkbox or change eligibility. A draft or unfinished wizard is not a posted election. Posting makes the election available to downstream eligibility and billing; it does not by itself create every coverage month or collect premiums.</p>
      <!-- trust-benefits-dependent-age -->
      <h3>Limitations and common problems</h3><p>Check an existing draft before starting another enrollment. A disabled launch may indicate an existing election or an unavailable enrollment window. Correct date and relationship validation errors rather than changing the enrollment type to bypass them. Editing consequential dates or selections can affect downstream coverage and charges.</p>`,
  },
];
