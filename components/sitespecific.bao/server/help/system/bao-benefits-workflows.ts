import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoBenefitsWorkflowHelp: SystemHelpEntry[] = [
  {
    id: "system:bao-enrollment-next",
    paths: ["/wizards/%"],
    wizardTypes: ["open_enrollment_enrollment", "bao_cobra_enrollment"],
    summary: "BAO enrollment: check Open Enrollment's fixed date and COBRA's case coverage and covered people before selecting Next.",
    details: `
      <h3>Purpose</h3><p>This additional guidance applies to BAO Open Enrollment and COBRA Election, not to unrelated wizards.</p>
      <h3>Before you start</h3><p>BAO must be enabled and the enrollment must be offered for the selected worker or case. Starting a draft does not grant coverage or collect premiums.</p>
      <h3>How to use this page</h3><p>In Open Enrollment, choose the employer and policy using the offered selection, then choose at least one eligible benefit. Open Enrollment's January 1 date is fixed and read-only; check the plan year before posting.</p>
      <p>In COBRA Election, choose only coverage available on the case. In <strong>Covered People</strong>, choose any eligible dependents; the subscriber or dependent named on the case is always covered. <strong>Next</strong> saves the selection before continuing.</p>
      <h3>Results and status meanings</h3><p>COBRA pricing is refreshed from saved coverage and covered people. A pending covered-people choice is not priced as though already saved. Missing or unavailable people data is not a verified empty list. Required choices and saves must finish before continuing.</p>
      <h3>Limitations and common problems</h3><p>Next does not post an election. Review the saved choices, dates, supporting evidence, and signature before the separate final Post action.</p>`,
  },
  {
    id: "system:bao-benefit-exemptions",
    paths: ["/workers/%/benefits/exemptions"],
    summary: "BAO exemption sources distinguish approved appeals from upload evidence.",
    details: `
      <h3>Purpose</h3><p>Identify exemptions created through approved appeal outcomes and BAO Exemptions uploads.</p>
      <h3>Before you start</h3><p>BAO and access to the worker's exemptions are required. An exemption is not itself an election or a benefit record.</p>
      <h3>Results and status meanings</h3><p>BAO Exemptions identifies the source upload, not a trustee approval. Reused exemptions retain their original source.</p>
      <h3>Limitations and common problems</h3><p>Do not replace an appeal's recorded outcome with an unrelated manual exception. Saving an exemption does not prove that all other eligibility conditions pass or that queued scans have finished.</p>`,
  },
  {
    id: "system:disability-credit-worker",
    paths: ["/workers/%/sitespecific/bao/disability-credit"],
    summary: "Review this worker's Disability Credit cases and month outcomes, and start or prepare a case when authorized.",
    details: `
      <h3>Purpose</h3><p>Review the worker's Disability Credit history and available case information.</p>
      <h3>Before you start</h3><p>BAO and access to this worker's Disability Credit tab are required. Staff preparation and designated approver decisions are separate permissions. Staff can use <strong>Start case</strong> for an eligible worker; if the worker is not eligible, staff can use the separate exception-case action and record a reason.</p>
      <h3>How to use this page</h3><ol><li>Staff: select <strong>Start case</strong> and confirm the warning if opening a second case is intentional. After creation, the new case's detail page opens for preparation.</li><li>Staff: use <strong>Open exception case</strong> only when the worker is outside the FMLA eligibility gate, and provide the required reason. This separate action does not use <strong>Start case</strong>.</li><li>Workers: submit the disability form or add a document to an open case using the document action on this page.</li><li>Review the case and the months it covers, then check available month outcomes and case history.</li><li>Ask staff to review missing evidence or a case that has returned to draft.</li></ol>
      <h3>Results and status meanings</h3><p>A successful staff <strong>Start case</strong> action opens the new draft's staff detail page; the confirmation message appears while the worker's case list refreshes. Member document submission remains on this tab. Approval can grant eligible months or queue months for later release. An approved case does not mean every selected month has already received hours. A queued month is not posted hours.</p>
      <p>Later employer-hours corrections, including corrections to past months, can increase or reduce approved Disability Credit to the remaining shortfall against the month's saved continuation threshold. Qualifying employer and FMLA hours count together; Disability Credit does not count toward its own shortfall. At or above the threshold, no Disability Credit hours remain. A month removed only because hours met the threshold may regain credit if its case is still approved and annual month capacity is available. Other removals are not automatically restored. Ask staff to review a missing restoration or a full annual allowance; coverage updates still follow normal processing.</p>
      <h3>Limitations and common problems</h3><p>Missing information is not a denial. Use the case's recorded decision and staff review rather than inferring entitlement from an empty display.</p>`,
  },
  {
    id: "system:disability-credit-staff",
    paths: ["/bao/dc/queue", "/bao/dc/drafts", "/bao/dc/recently-denied", "/bao/dc/fmla-eligible", "/bao/dc/cases/%"],
    summary: "Prepare Disability Credit evidence and months, submit ready cases for approval, and review granted or queued outcomes in the case log.",
    details: `
      <h3>Purpose</h3><p>Use the queues to find cases and the case page to prepare evidence, select months, and follow the approval decision.</p>
      <h3>Before you start</h3><p>BAO staff access is required. Only designated Disability Credit approvers can approve, deny, or return queued cases. Check qualifying basis, required documents, readiness, and grant-configuration warnings.</p>
      <h3>How to use this page</h3><ol><li>Open a draft and complete its readiness checklist and evidence.</li><li>Select permitted DC months and save the selection while the case is in draft.</li><li>Select <strong>Send for Approval</strong> only when readiness passes.</li><li>Approvers review the current case before using <strong>Approve</strong>, <strong>Deny</strong>, or <strong>Return to draft</strong>.</li><li>Review the Disability Credit log for actual grant, queue, release, and reconciliation outcomes.</li></ol>
      <h3>Results and status meanings</h3><p>Changing evidence can return a ready or queued case to draft if readiness no longer passes. Approval can grant or queue individual months. Queued and granted months cannot be edited as ordinary draft selections. <strong>Extend disability</strong> opens a linked case for another review; the approved parent stays approved.</p>
      <p>Reprocessing corrected employer hours for a past work month recalculates approved Disability Credit using the saved continuation threshold, not today's configuration. Credit increases or decreases to fill only the shortfall after qualifying employer and FMLA hours, excluding Fund/DC hours. At or above the threshold, DC hours are removed and annual capacity is released. A threshold-only removal, including no shortfall at approval or release, may be restored only while the case is approved, no other active selection owns that work month, and the annual month limit has room. Administrative, case-lifecycle, and other removals are not revived. Restoration consumes annual capacity again; if capacity is exhausted, no credit is restored automatically. Review the case log and annual usage with authorized staff rather than adding duplicate hours or another submission. Normal benefit rescans still determine recorded coverage.</p>
      <h3>Limitations and common problems</h3><p>Decision and withdrawal actions have consequences; read their reason requirements before acting. A duplicate open case or stale state is refused: reload and review the existing case instead of recreating it. A grant-configuration warning needs correction, not repeated approval attempts.</p>`,
  },
  {
    id: "system:bao-cases-appeals",
    paths: ["/bao/cases", "/bao/cases/new", "/bao/cases/%"],
    summary: "Track case ownership and deadlines, and record benefit appeal evidence and formal outcomes through the appeal's dedicated actions.",
    details: `
      <h3>Purpose</h3><p>Use cases for assigned follow-up and Benefit Appeals for the documented appeal workflow.</p>
      <h3>Before you start</h3><p>BAO staff access is required. Check the case type, worker or related record, assignee, deadline, and applicable note and file configuration. Formal appeal outcomes can create dated eligibility exemptions and trigger communications; review those effects before recording a decision. Do not infer a legal deadline from this help.</p>
      <h3>How to use this page</h3><ol><li>Open or create the appropriate case type.</li><li>Review the assignee and Deadline before saving changes.</li><li>For an appeal, verify Benefit, Denial reason, and SPD citation against the actual evidence.</li><li>Use <strong>Record member letter</strong> to attach the received letter, and the dedicated outcome controls to record the trustee decision.</li></ol>
      <h3>Results and status meanings</h3><p>Ordinary status edits are not a substitute for appeal outcome actions. Closing a case can require Resolution and Resolution date. Appeal outcomes may create dated eligibility exemptions; they do not themselves guarantee coverage. A failed denial communication can leave the appeal Submitted; review the displayed communication warning.</p>
      <h3>Limitations and common problems</h3><p>Review all consequences before recording an outcome or closing a case. Staff and administrator override abilities differ. Correct missing configuration or attachments before retrying; do not record a second outcome to disguise a delivery failure.</p>`,
  },
  {
    id: "system:bao-cobra-case-setup",
    paths: ["/cobra/cases/add"],
    audiences: ["admin", "staff"],
    summary: "Prepare a COBRA case with the correct qualifying event and dates before creating continuation coverage records.",
    details: `
      <h3>Purpose</h3><p>Use the staff case list and case form to locate or maintain continuation cases. The accompanying lifecycle help explains payment and status evidence.</p>
      <h3>Before you start</h3><p>BAO and staff case access are required; editing and administrative corrections have additional checks. Search for an existing active case before creating another for the same worker.</p>
      <h3>How to use this page</h3><ol><li>Find the worker's existing case first.</li><li>When creating a case, review the qualifying event, offer date, coverage dates, and status offered by the form.</li><li>Select <strong>Create Case</strong> only after checking the dates; when editing, review the existing election and billing evidence before saving.</li></ol>
      <h3>Limitations and common problems</h3><p>A case is not an election or a payment. Conflicting active cases and invalid dates need review rather than a second case. Date or status corrections can affect eligibility and billing consumers; do not use them as a substitute for allocating an actual payment.</p>`,
  },
  {
    id: "system:domestic-partner-worker",
    paths: ["/workers/%/sitespecific/bao/dp"],
    summary: "Review posted Domestic Partner member charges by coverage month and distinguish paid, partially paid, and unpaid obligations.",
    details: `
      <h3>Purpose</h3><p>Review the Domestic Partner member-charge account and its monthly payment evidence.</p>
      <h3>Before you start</h3><p>BAO and access to this worker's Domestic Partner tab are required. Billing configuration and an account must be available. Access here does not itself authorize online payment.</p>
      <h3>How to use this page</h3><ol><li>Check the account balance and the coverage month for each charge.</li><li>Review the dependent and posted amounts.</li><li>Use the offered payment link only after checking the actual obligation.</li></ol>
      <h3>Results and status meanings</h3><p><strong>Paid</strong>, <strong>Partially paid</strong>, and <strong>Unpaid</strong> describe the displayed monthly obligations, not general benefit eligibility. Pending provider funds are not cleared posted allocations. A month confirmed as no charge needs no payment.</p><p>Months billed in the previous system appear with an imported label. They count toward the paid, partially paid, and unpaid totals with the other months, paid oldest first. When the same month also has a charge from this system, only that charge counts. A note above the table gives the total of these uncounted S1 charges. An imported month is matched to a dependent only when exactly one Domestic Partner election and relationship covered it. Otherwise it shows as imported history without a dependent.</p>
      <h3>Limitations and common problems</h3><p>Unavailable billing configuration or rates must not be read as a zero obligation. A posted charge remains evidence even when historical reconstruction is unavailable. Ask staff to investigate missing or disputed months rather than paying an invented amount.</p>`,
  },
  {
    id: "system:domestic-partner-report",
    paths: ["/bao/dp/workers"],
    summary: "Review workers with Domestic Partner coverage and billing evidence, keeping unavailable calculations distinct from confirmed no-charge months.",
    details: `
      <h3>Purpose</h3><p>Use the staff report to compare Domestic Partner coverage-month and billing evidence.</p>
      <h3>Before you start</h3><p>BAO staff access is required. Rates, relationships, elections, and posted financial records affect what can be established.</p>
      <h3>How to use this page</h3><ol><li>Review the report's selected period and filters.</li><li>Read the status and any billing warning for each worker.</li><li>Open the worker's Domestic Partner account to investigate posted charges and payments.</li></ol>
      <h3>Limitations and common problems</h3><p>A calculation that cannot be reconstructed is not proof that a surviving posted charge should be removed. Unavailable rates or evidence differ from a confirmed no-charge result. This report does not itself post payments, create coverage, or provide a balance notification.</p>`,
  },
  {
    id: "system:bao-beneficiaries",
    paths: ["/workers/%/sitespecific/bao/beneficiaries"],
    summary: "Review or replace the worker's beneficiary list and check that a nonempty list allocates a total of 100 percent.",
    details: `
      <h3>Purpose</h3><p>Maintain beneficiary names, relationships, contact information, and allocation percentages.</p>
      <h3>Before you start</h3><p>BAO and worker-view access allow reading; editing requires the worker-own access check. Beneficiaries are entered here, not automatically taken from enrollment dependents.</p>
      <h3>How to use this page</h3><ol><li>Review every existing row before changing the list.</li><li>Enter each beneficiary's Name and Percent and any available relationship and contact details.</li><li>Check that percentages total 100 for a nonempty list.</li><li>Before saving, check removed rows: saving replaces the stored list, including removals.</li></ol>
      <h3>Limitations and common problems</h3><p>An empty list is permitted; it does not establish a beneficiary designation. Correct percentage, name, or optional identifier validation errors before saving. This help does not determine legal entitlement or replace organization-specific designation requirements.</p>`,
  },
  {
    id: "system:event-center-hours-purchase",
    paths: ["/workers/%/ledger/sitespecific/bao/echp"],
    summary: "Check the Event Center hours purchase quote and target month before confirming a purchase that records additional hours.",
    details: `
      <h3>Purpose</h3><p>Check purchase eligibility, hours needed, threshold, price, and the target work month.</p>
      <h3>Before you start</h3><p>BAO and worker-own access are required. Current rules, hours, employer/status configuration, and purchase timing must permit the transaction. A quote does not purchase hours or grant coverage.</p>
      <h3>How to use this page</h3><ol><li>Read the eligibility message and target month.</li><li>Review hours worked, hours to purchase, threshold, and Price.</li><li>Before confirming, understand that this records hours and may lead to later billing; it does not collect money in this page.</li><li>Use <strong>Confirm purchase</strong> only when the quote and month are correct.</li></ol>
      <h3>Results and status meanings</h3><p>The server reevaluates eligibility and records an ECHP hours entry when permitted. Charges are handled later by the charge-plugin workflow. Coverage still depends on the relevant election and benefit rules.</p>
      <h3>Limitations and common problems</h3><p>An already-purchased month or no additional hours needed is refused. Retroactive coverage cannot be purchased online; ask staff to review prior months. If the result is unclear, reload the hours and quote before attempting another purchase.</p>`,
  },
];
