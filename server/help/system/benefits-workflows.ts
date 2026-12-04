import type { SystemHelpEntry } from "./index";

const dependentAgeHelp = `
      <p>Some relationship types may be staff-only when adding dependents through guided enrollment. Workers see only types enabled by an administrator. If the accurate type is missing or becomes unavailable, ask staff for help; do not choose an inaccurate type. Staff can still choose every configured type, subject to the age checks below. This setting does not change existing relationships, posted elections, eligibility rules, or dependents already covered.</p>
      <p>When adding a dependent through guided enrollment, age is based on the dependent's date of birth and today's application calendar date, not the subscriber's age or the plan effective date. From the 25th birthday until the day before the 26th birthday, Parent, Parent of Adopted Child, Parent of Handicapped Child, QMSCO Child, and Step Parent show a nonblocking warning with the upcoming 26th birthday. You can still add the dependent during this warning period.</p>
      <p>Starting on the dependent's 26th birthday, only Domestic Partner, Ex Spouse, Guardian, Responsible Party, and Spouse can be added. Other choices are unavailable, including Parent of Handicapped Child; there is no exception in this add flow. A February 29 birthday is treated as March 1 in non-leap years. These checks do not remove existing dependents or change eligibility or coverage termination rules.</p>
      <p>If a combination is refused, correct the date of birth or choose the accurate permitted relationship; do not misstate the relationship to bypass the rule. Changing the date of birth or SSN requires <strong>Check for existing record</strong> again. Other entered information stays available for correction. A supporting document is still required. <strong>Add Dependent</strong> immediately creates or links real records, even before posting the enrollment.</p>`;

export const benefitsWorkflowHelp: SystemHelpEntry[] = [
  {
    id: "system:enrollment-next",
    paths: ["/wizards/%"],
    summary: "Next saves the current election choices and supported edits before continuing; posting remains a separate final action.",
    details: `
      <h3>Purpose</h3><p>Use this guidance for enrollment wizards that offer <strong>Next</strong>. Next saves the current step's applicable choices or edits, then advances one step. It does not post an election.</p>
      <h3>Before you start</h3><p>Use an enrollment draft you are authorized to access. Eligibility, date rules, signature requirements, and any configured enrollment windows still apply.</p>
      <h3>How to use this page</h3><ol><li>In First-time Enrollment, choose the employer and policy using the offered selection, then choose at least one eligible benefit. A type marked <strong>Choose one</strong> allows one selection; <strong>Currently elected</strong> is informational.</li><li>In the Dependents step, use <strong>Check for existing record</strong>, upload required evidence, and select <strong>Add Dependent</strong> or the offered remove action. Those record-management actions happen when selected; they are not delayed until Next.</li><li>In Life Event, choose the event with <strong>Next</strong>. Birth and marriage add a dependent; divorce and death select a dependent to remove. In removal mode, choose any gender updates and select <strong>Next</strong> to save all pending edits before continuing.</li><li>In Effective Date, check the displayed date. Only administrators may override a computed date. A date declared fixed by the workflow is read-only.</li><li>In Signature, type the full name, draw a signature, or choose a file. Next uploads the chosen file. An unchanged captured signature needs no recapture.</li><li>Select <strong>Next</strong> once and wait for the save and step change to finish. If Life Event updates a dependent's gender, the dependent's worker contact record is updated; this does not change the source election's relationship list.</li></ol>
      <h3>Results and status meanings</h3><p>Next remains disabled while required entries are missing, invalid, or still loading, including edits to a completed step. Returning to a step displays saved choices. An unchanged captured signature needs no recapture; a replacement signature must be completed. Final <strong>Post</strong> and <strong>Cancel</strong> actions remain separate.</p>
      ${dependentAgeHelp}
      <h3>Limitations and common problems</h3><p>Changes made on a step are not saved until you select <strong>Next</strong>; Previous, leaving the page, or reloading does not save them. If a save fails, remain on the step, read the error, correct the entry or connection, and try <strong>Next</strong> again; the displayed draft stays available. If several Life Event gender updates are being saved and one fails, the message identifies how many were confirmed, successful edits are cleared, and the remaining edits stay available for a safe retry. If saving succeeds but navigation fails, the message says the entry was saved; retry Next to continue. If the wizard reports that it already changed steps, reload to confirm its saved position instead of repeatedly submitting.</p>`,
  },
  {
    id: "system:benefits-recorded-coverage",
    paths: ["/workers/%/benefits/current", "/workers/%/benefits/history"],
    summary: "Compare recorded benefit coverage with eligibility evidence, keeping subscriber coverage separate from benefits provided through another worker.",
    details: `
      <h3>Purpose</h3><p>Use Current and History to review benefit records; use Eligibility to understand the rules and evidence used to assess coverage.</p>
      <h3>Before you start</h3><p>You need access to this worker. Available tabs depend on enabled benefits features and your access; reading coverage does not authorize changing it. Subscriber dependent history requires enabled relationship tracking. If tracking is disabled or not installed, that history is unavailable, not proof that no dependents were covered; recorded worker benefits remain available.</p>
      <h3>How to use this page</h3><ol><li>Check the benefit and its recorded dates.</li><li>Distinguish benefits held by this worker from dependent coverage supplied through someone else.</li><li>Compare the relevant month with Eligibility and any additional benefits views offered by your site's enabled features.</li></ol>
      <h3>Results and status meanings</h3><p>An eligibility result is not an election, payment, or guarantee of coverage. Work months and coverage months can differ; use the month identified by the rule rather than assuming hours grant coverage in the same month.</p>
      <h3>Limitations and common problems</h3><p>No records is not proof of a completed negative coverage decision. Missing hours, unavailable evidence, and pending scans need review. Ask authorized staff to review source records before requesting a scan; do not treat a reload as recalculation.</p>`,
  },
  {
    id: "system:benefits-eligibility-test",
    paths: ["/workers/%/benefits/eligibility"],
    summary: "Test a worker's benefit eligibility using the policy, benefit, month, and subscriber or dependent context you choose.",
    details: `
      <h3>Purpose</h3><p>Use this page to evaluate configured eligibility rules for a worker or one of their dependents.</p>
      <h3>Before you start</h3><p>Check the selected policy, benefit, month, scan type, and dependent before evaluating. An eligibility result is not an election, payment, or guarantee of coverage.</p>
      <h3>How to use this page</h3><ol><li>The Policy selector defaults to the effective policy for the worker's most recent election, based on that election's employer and start date. If no election policy can be resolved, it uses the worker's home-employer policy, then the system default when available.</li><li>Choose a different policy manually when you need to test another policy. Changing the policy clears the selected benefit and applies the benefit default for the new policy when available.</li><li>Once benefit history and benefit types have loaded, Benefit defaults to the worker's most recently recorded benefit whose type is named Medical, using the coverage year and month. If that latest Medical benefit is not offered by the selected policy, or no Medical history exists, Benefit stays unselected; an older matching benefit is not substituted. You can change the benefit before evaluating, and a manual selection is not overwritten when data finishes loading. A benefit is required before evaluation.</li><li>Choose the month, scan type, and optional dependent, then select <strong>Evaluate Eligibility</strong>.</li></ol>
      <h3>Results and status meanings</h3><p>After evaluation completes, the results appear below the form and are brought into view. If the request fails, the error appears there instead. The page moves keyboard focus to the feedback so it can be reviewed. The selected policy is only used for this test; it does not change the worker's assignment.</p>
      <h3>Limitations and common problems</h3><p>Review each rule result and warning. A test does not create or remove coverage. If an error appears, correct the reported issue and run the evaluation again.</p>`,
  },
  {
    id: "system:benefits-scan",
    paths: ["/workers/%/benefits/scan"],
    summary: "Preview or apply a worker's monthly benefit scan and review the reasons for created, deleted, or unchanged coverage.",
    details: `
      <h3>Purpose</h3><p>Evaluate configured eligibility rules for a selected month.</p>
      <h3>Before you start</h3><p>This is a staff action. Trust Benefits, Trust Elections, and Benefit Scan must be enabled. Check elections, hours, policy assignments, exemptions, and required rule configuration first. Live mode can create and delete benefit records.</p>
      <h3>How to use this page</h3><ol><li>Select Year and Month.</li><li>Leave Mode on <strong>Test</strong> and select <strong>Run Test Scan</strong>.</li><li>Review the per-benefit reasons and proposed changes.</li><li>Only after checking the consequences, switch to <strong>Live</strong> and select <strong>Run Live Scan</strong> if authorized.</li></ol>
      <h3>Results and status meanings</h3><p>Test results preview changes without applying them. Live results report created and deleted records; a no-change result does not mean every rule passed. Read the individual reasons.</p>
      <h3>Limitations and common problems</h3><p>A queued or in-progress scan is not a completed decision. If evaluation fails, correct the reported prerequisite and preview again. Do not repeatedly apply a scan to compensate for missing source data.</p>`,
  },
  {
    id: "system:benefit-exemptions",
    paths: ["/workers/%/benefits/exemptions"],
    summary: "Review dated eligibility exemptions and their source before adding or changing exceptions to the worker's benefit rules.",
    details: `
      <h3>Purpose</h3><p>Review exceptions used by eligibility checks and the recorded source of each exception.</p>
      <h3>Before you start</h3><p>This staff tab requires the exemptions feature. An exemption is not itself an election or a benefit record. Check the source, benefit scope, and dates before changing it.</p>
      <h3>How to use this page</h3><ol><li>Review existing exemptions and their source labels.</li><li>Use the available editor only for changes you are authorized to make.</li><li>Check the affected coverage period and preview the relevant benefit scan after correcting evidence.</li></ol>
      <h3>Limitations and common problems</h3><p>Do not replace another workflow's recorded outcome with an unrelated manual exception. Saving an exemption does not prove that all other eligibility conditions pass or that queued scans have finished.</p>`,
  },
  {
    id: "system:elections-current",
    paths: ["/workers/%/elections/current", "/workers/%/elections/list"],
    summary: "Review the worker's current benefit election, selected benefits, dependents, and effective dates without confusing enrollment with recorded coverage.",
    details: `
      <h3>Purpose</h3><p>Review the election currently applicable to this worker.</p>
      <h3>Before you start</h3><p>The elections feature and worker access are required. Staff can enroll workers; worker accounts can complete eligible guided enrollment only for their own linked worker. <strong>New Election</strong> and manual election editing and review remain staff-only.</p>
      <p><strong>Guided enrollment:</strong> <strong>First-time Enrollment</strong> requires no active medical or dental election. <strong>Life Event</strong> requires a current election and changes dependents while carrying benefits forward. Additional guided actions and eligibility restrictions depend on your site's enabled features and configuration; follow the availability reason shown for this worker.</p>
      <p>Wait for availability checks to finish. A failed check does not authorize starting an enrollment: reload to try again or ask staff for help. Complete the offered steps, supporting documents, signature, and review before posting. Posting creates an election and can affect later coverage and billing; it does not collect premiums. Only administrators can override the regular computed effective date. Older unscoped drafts must be completed by staff.</p>
      <p>When adding dependents, provide accurate identity information and upload evidence to this enrollment. If the person already has a worker record, self-service can reuse only an established active dependent relationship of the same type. Otherwise, ask staff to review and link the person; an uploaded document alone does not authorize linking an existing person or changing their contact. Gender is optional; leaving it blank keeps an existing designation. Do not use another person's identity to search for records.</p>
      ${dependentAgeHelp}
      <h3>How to use this page</h3><ol><li>Check effective dates, employer, selected benefits, and dependent relationships.</li><li>Report incorrect relationships or dates to staff before signing or submitting another enrollment.</li><li>Use Benefits to check actual recorded coverage.</li></ol>
      <h3>Limitations and common problems</h3><p>An election expresses selections; it does not establish eligibility, paid premiums, or coverage by itself. No current election may reflect dates or unfinished processing rather than a lost record.</p>`,
  },
  {
    id: "system:enrollment-review",
    paths: ["/trust/enrollment-queue", "/trust/election/%", "/trust/election/%/edit"],
    summary: "Review enrollment work and election dates, distinguish drafts from posted elections, and check dependents before completing staff actions.",
    details: `
      <h3>Purpose</h3><p>Use the worker election list and enrollment queue to find and review enrollment work.</p>
      <h3>Before you start</h3><p>Staff access and elections configuration are required. Enrollment types have different launch guards and date requirements; only offered actions are available for this worker.</p>
      <h3>How to use this page</h3><ol><li>Find the worker or filter the queue for the enrollment type and state you need.</li><li>Open the record and check employer, effective dates, benefits, and dependent selections.</li><li>In the Benefits step, compare offered choices with the worker's current election.</li><li>Gender is optional in the Dependents step. Choose an option only when the information is known; leave it blank to keep an existing designation unchanged. “Specify Gender” requires a description.</li><li>Complete the offered review and signature steps before posting.</li></ol>
      <h3>Results and status meanings</h3><p><strong>Currently elected</strong> marks an offered benefit included in the worker's current election, when one exists. It is informational only: it does not select the checkbox or change eligibility. A draft or unfinished wizard is not a posted election. Posting makes the election available to downstream eligibility and billing; it does not by itself create every coverage month or collect premiums.</p>
      ${dependentAgeHelp}
      <h3>Limitations and common problems</h3><p>Check an existing draft before starting another enrollment. A disabled launch may indicate an existing election or an unavailable enrollment window. Correct date and relationship validation errors rather than changing the enrollment type to bypass them. Editing consequential dates or selections can affect downstream coverage and charges.</p>`,
  },
];
