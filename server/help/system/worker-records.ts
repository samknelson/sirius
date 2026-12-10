import type { SystemHelpEntry } from "./index";

export const workerRecordHelp: SystemHelpEntry[] = [
  {
    id: "system:worker-directory",
    paths: ["/workers", "/workers/add"],
    summary: "Find workers using the available filters, check existing identities before creating a record, and protect sensitive information in exports.",
    details: `
      <h3>Purpose</h3><p>Use the worker directory to find a person and open their record.</p>
      <p>For staff, <strong>Export CSV</strong> opens <strong>Choose worker export sets</strong>. Exported personal information must be stored and shared securely. Full SSNs and system historical/reported SSN and tax-ID values require the separate <strong>Sensitive identifiers</strong> choice, unchecked each time you open the dialog. An applied SSN search suppresses all of these sensitive values even if requested.</p>
      <p><strong>Identity</strong> is always included: display and given/middle/family names, Sirius ID, Work Status, and every nonsensitive configured ID type, including types hidden on lists. Multiple values are separated by semicolons; matching column labels remain separate columns. Contact, Employment, and Membership default on; Benefits defaults on only when available. Your choices change the file's columns, not its matching workers.</p>
      <p><strong>Contact</strong> adds address line 2, address deliverability, and email/text opt-out status. Missing contact methods have blank status. No consent record means <strong>Not Opted In</strong>; false means <strong>Opted Out</strong>; true means <strong>Opted In</strong>. An address with no known deliverability is <strong>Unknown</strong>; no address is blank. Verified addresses show Deliverable; Undeliverable, Vacant, and Returned Mail retain their meanings.</p>
      <p><strong>Membership</strong> includes Bargaining Unit only when that feature is enabled. With card checks enabled it also includes <strong>Card Check Signature Date</strong>: the latest dated signed card check in YYYY-MM-DD format. Pending and revoked cards do not supply a date; blank means no dated signed card was found. Benefits requires the Benefits feature.</p>
      <p>Select <strong>Download CSV</strong> to export all matching applied results in the current sort order, not just the current page, checked rows, or unapplied draft filters. Loading and downloading show progress messages. Use <strong>Retry</strong> for a metadata error, or retry Download CSV after a download error. Download complete means the file was sent to your browser, not that you have opened or saved it. Close and reopen to start with default choices.</p>
      <h3>Before you start</h3><p>Directory access uses the worker-list policy; adding workers requires staff access. Filter and export availability depend on your permissions and enabled features.</p>
      <h3>How to use this page</h3><ol><li>Use the Name/ID search for names, Sirius IDs, or configured worker IDs. If you have SSN access, you can also search a full SSN or exactly its last four digits.</li><li>Expand the filter sections you need: Contact, Membership, Employment, Work Status, Benefits, and Political. Only sections and controls supported by enabled features appear. Contact contains email, phone, and address search.</li><li>Choose filter values, then select <strong>Apply</strong>. Editing a selection does not change the displayed results until you apply it. Closing a section keeps its draft selections.</li><li>Use <strong>All</strong>, <strong>None</strong>, or <strong>Invert</strong> in multiselects. These actions include choices hidden by the dropdown search. None removes that filter; it does not request zero workers. Group All/None changes only that metadata group.</li><li>Review applied filter chips. Remove a chip to remove that applied restriction, or use <strong>Clear</strong> to reset the search and filters.</li><li>Open a matching record and confirm it is the intended person. Before <strong>Export CSV</strong>, check the applied filters: the download can contain sensitive personal information. Export and select-all use the applied population, not unsubmitted draft changes.</li><li>If no matching person exists and you have create access, open Add and complete the required identity fields.</li></ol>
      <h3>Results and status meanings</h3><p>Selecting an employer for a new search defaults to <strong>Currently employed, including leave</strong>. This uses the configured Employed flag on the latest employment status at a selected employer, not a status name or employment elsewhere. Choose <strong>Ever worked there</strong> for historical employment or the specific-status mode to choose latest employment statuses. An explicit mode stays selected when you edit the employer list; removing every employer clears employer-dependent settings. Restored legacy employer filters retain their historical meaning.</p><p><strong>Work Status</strong> describes the worker overall and is separate from employer-relative Employment. Membership statuses are grouped by their configured industry.<!-- worker-directory-extensions --></p><p>Configured list worker IDs appear as labeled lines below the name, in configured order. Missing values are omitted. When list ID types are configured, they replace the Sirius-ID subtitle; the job-title subtitle remains. Without configured list types, the Sirius-ID subtitle remains.</p>
      <h3>Limitations and common problems</h3><p>SSN access permits searching, not viewing saved numbers. Worker pages never display saved SSN digits, and worker CSV exports omit the SSN column whether or not an SSN filter is applied.</p><p>A filtered empty list is not proof that a person is absent. Clear filters and check identifiers before creating a duplicate. A refused identifier or unavailable Sirius ID allocation requires staff review, not a fabricated identifier. Keep exports only in approved locations.</p>`,
  },
  {
    id: "system:worker-merge",
    paths: ["/workers/merge"],
    summary: "Merge a duplicate worker record into the record you keep, after reviewing what moves, what blocks the merge and the current ledger balances.",
    details: `
      <h3>Purpose</h3><p>Use this page when the same person has two worker records. Everything attached to the duplicate (hours, benefit history, elections, notes, files, cases, phone numbers, addresses, messages, logins and S1 identity mappings) moves to the record you keep, and the duplicate is then removed.</p>
      <h3>Before you start</h3><p>You need the <strong>worker.merge</strong> permission. It is granted to no role by default, and administrators do not get it automatically; an administrator must add it to a role on purpose. With it, a <strong>Merge duplicate</strong> button appears at the top of each worker page. Searching by full SSN also needs SSN search access; the SSN itself is never shown.</p>
      <h3>How to use this page</h3><ol><li><strong>Pick workers:</strong> search by name, Sirius ID or full SSN for both records and compare them side by side. The record with more hours history is suggested as the one to keep; use <strong>Keep this one instead</strong> to switch.</li><li><strong>Preview:</strong> select <strong>Preview merge</strong> and read every section: <strong>Fix before merging</strong>, <strong>Please review</strong>, <strong>What else will happen</strong>, <strong>What moves</strong>, <strong>Duplicate rows removed</strong>, <strong>Balances right now</strong> and <strong>Still to do by hand</strong>. <strong>Merge…</strong> stays disabled while anything is listed under Fix before merging.</li><li><strong>Confirm:</strong> enter the required reason and select <strong>Merge</strong>. This cannot be undone.</li><li><strong>Results:</strong> review the facts, the charges check (balances before and after), what moved, removed duplicate rows, other changes and the work still to do by hand. The technical log is collapsed at the bottom.</li></ol>
      <h3>Results and status meanings</h3><p>A merge never changes the ledger. Hours that move do not create charges, and the merge is rolled back if any ledger entry or balance would change. Hours rows that are identical on both records are removed from the duplicate and listed; hours for the same day and employer that differ block the merge and name the month and employer. Two active elections for the same benefit block the merge; overlapping coverage is a warning. The duplicate's login moves only when the kept worker has none; otherwise it is disabled. The duplicate's SSN, Sirius ID and email are cleared (the email is copied when the kept worker has none) and saved in the merge log. Benefit scan results move with the worker and are kept as coverage evidence; when both workers have a completed scan for the same month the merge is blocked until you review that month. Enrollment and other wizards that name the duplicate are updated to name the kept worker. Open pairs naming the duplicate on the <a href="/workers/possible-duplicates">Possible Duplicate Workers</a> page close automatically. A note is added to the kept worker, and the full report is in its Logs tab.</p>
      <h3>Limitations and common problems</h3><p>If anything in the records changed after the preview (including edits that do not add or remove rows), nothing is merged; review the new preview. Ledger accounts, saved payment methods or online payment checkouts on the duplicate must be resolved by hand first. If the preview reports a table with no handling rule, nothing can be merged until the product is updated. Computed summaries such as coverage and eligibility are recalculated in the background, so they may take a short time to update. Employer and contact-only merges are not supported here.</p>`,
  },
  {
    id: "system:worker-deletion",
    paths: ["/workers/%/delete"],
    summary: "Review the worker and deletion warning before permanently removing their record and associated contact information.",
    details: `
      <h3>Purpose</h3><p>Delete a worker only when removal, rather than a dated status correction, is the intended action.</p>
      <h3>Before you start</h3><p>The worker-delete permission is required. Deletion is permanent through this page and can be refused by related data constraints. Review linked hours, relationships, financial records, cases, and the associated contact before acting.</p>
      <h3>How to use this page</h3><ol><li>Confirm the worker's identity and Sirius ID.</li><li>Read the displayed list of records affected, including contact, phone numbers, addresses, and worker IDs.</li><li>Only if removal is authorized, select <strong>Delete Worker</strong> and confirm the named worker.</li></ol>
      <h3>Limitations and common problems</h3><p>There is no restore action here. Do not delete a worker merely to fix a name, employment end date, or duplicate financial obligation. If deletion fails, investigate linked records rather than repeatedly confirming or promising all external records were removed.</p>`,
  },
  {
    id: "system:worker-identity",
    paths: ["/workers/%/name", "/workers/%/birth-date", "/workers/%/gender", "/workers/%/work-status", "/workers/%/member-status"],
    summary: "Review and correct worker identity or dated status information, checking identifiers and history before saving changes used by other workflows.",
    details: `
      <h3>Purpose</h3><p>Maintain the worker's name, identifiers, birth date, gender, and available work or member status history.</p>
      <h3>Before you start</h3><p>Each field tab has its own access rules; being able to view a worker does not grant every edit. IDs and status maintenance are staff functions. Status tabs also depend on their enabled features.</p>
      <h3>How to use this page</h3><ol><li>Confirm the person and identifier type before editing.</li><li>Use the field's editor and correct any format or duplicate validation errors.</li><li>For dated statuses, check the effective date and existing history rather than overwriting a different period.</li><li>Save and inspect the displayed value or history.</li></ol>
      <h3>Limitations and common problems</h3><p>Saved SSNs show only whether a number is set, never its digits, including for administrators. In the SSN editor, leaving the masked value unchanged keeps the saved number; replace it with a complete number to correct it, or clear the field and save to remove it. Cancel does not save a change. A corrected SSN keeps existing Alternate Tax IDs.</p><p>Names are not unique identifiers. A member or work status is not by itself proof of benefit coverage or dispatch availability. Removing a dated history entry can change the status derived for that period; review downstream use first.</p>`,
  },
  {
    id: "system:worker-ids",
    paths: ["/workers/%/ids"],
    summary: "Review the worker's SSN, its change history, and other worker IDs, including the system SSN IDs recorded from employer uploads and SSN corrections.",
    details: `
      <h3>Purpose</h3><p>Maintain the worker's Social Security Number and additional identification numbers, and see every SSN-shaped value the fund knows this worker by.</p>
      <h3>Before you start</h3><p>This tab is for staff. An SSN must be valid and cannot belong to another worker.</p>
      <h3>How to use this page</h3><ol><li>Check the person before editing. To correct the SSN, select <strong>Edit</strong> in <strong>Social Security Number</strong>, enter the nine digits and select <strong>Save</strong>.</li><li>To add another ID, select <strong>Add ID</strong>, choose a <strong>Type</strong>, enter the <strong>Value</strong> and save. Use the edit and delete buttons on a row to change or remove it.</li><li>Review <strong>SSN Changes</strong> for earlier SSNs (last four digits), when and why each change happened, who made it and any SSN document.</li></ol>
      <h3>Results and status meanings</h3><p>Rows marked <strong>System</strong> are kept by the system and cannot be added, edited or deleted here:</p><ul><li><strong>Reported SSN (unconfirmed)</strong>: an employer reported an SSN that differs from the worker's SSN (for example by one digit). A later file with it is a Strong match to this worker until staff confirm which SSN is right.</li><li><strong>Incorrectly reported SSN</strong>: an SSN confirmed wrong for this worker. It is never the worker's SSN, but a later file with it is matched to this worker automatically.</li><li><strong>Previous SSN</strong>: the worker's SSN before a documented change. A later file with it is matched to this worker automatically.</li><li><strong>Alternate Tax ID</strong>: an ITIN, or an invalid SSN exactly as an employer reported it (shown as <strong>ITIN</strong> or <strong>Invalid SSN as reported</strong>). A later file with it is matched to this worker automatically.</li></ul><p>System rows name the employer whose upload reported the value when it is known. The worker's overview shows the same IDs, the legal name, any preferred name and the other names employers reported (<strong>Also Known As</strong>, with the employer and dates), and a <strong>Needs SSN</strong> badge when the worker has no SSN.</p>
      <h3>Limitations and common problems</h3><p>Every change to the SSN is recorded in SSN Changes. Merging workers moves all of these IDs and the SSN history to the kept worker. System IDs, worker IDs and SSNs are sensitive: do not copy them into notes or messages.</p>`,
  },
  {
    id: "system:contact-information",
    paths: ["/workers/%/email", "/workers/%/phone-numbers", "/workers/%/addresses", "/users/%/contact/email", "/users/%/contact/phone-numbers", "/users/%/contact/addresses", "/employer-contacts/%/email", "/employer-contacts/%/phone-numbers", "/employer-contacts/%/addresses", "/facility/%/email", "/facility/%/phone-numbers", "/facility/%/addresses"],
    summary: "Maintain the displayed contact's email, phone numbers, or addresses while keeping contact accuracy separate from verification and communication consent.",
    details: `
      <h3>Purpose</h3><p>Review and update the contact information used by linked records and communication workflows.</p>
      <h3>Before you start</h3><p>Read and edit permissions vary by entity and field. Check whose contact is being edited: a contact may be shared through linked user or organization records.</p>
      <h3>How to use this page</h3><ol><li>Review existing entries and the preferred or active choice where offered.</li><li>Enter the actual email, phone, or postal address using the editor's format requirements.</li><li>Check effective dates, verification, and opt-in indicators where shown.</li><li>Before removing an entry, consider messages and workflows that use it; save only the intended change.</li></ol>
      <h3>Limitations and common problems</h3><p>Saving an address does not prove successful map lookup or postal delivery. Saving a phone or email does not itself establish verification or consent. A contact correction is not a new login identity or an automatic message resend. If a lookup or save fails, use the displayed error rather than creating duplicate entries.</p>`,
  },
  {
    id: "system:worker-relationships",
    paths: ["/workers/%/relations"],
    summary: "Maintain dated relationships between workers, checking direction and relationship type before changes affect dependent and enrollment evidence.",
    details: `
      <h3>Purpose</h3><p>Record how two worker records are related.</p>
      <h3>Before you start</h3><p>The relationships feature and appropriate worker access are required. Both workers must be identified correctly; an enrollment's selected dependents are separate from the relationship record.</p>
      <h3>How to use this page</h3><ol><li>Review existing relations before selecting <strong>Add Relation</strong>.</li><li>Check <strong>Worker 1 (from)</strong>, <strong>Worker 2 (to)</strong>, and <strong>Relation type</strong>.</li><li>Set Start date and End date where appropriate, then save.</li><li>Before <strong>Remove Relation</strong>, review dependent elections and coverage that refer to it.</li></ol>
      <h3>Limitations and common problems</h3><p>Direction matters; do not reverse people merely to obtain a desired label. A relation alone does not enroll or cover a dependent. Date changes or removal can change evidence used by later scans; review the affected election separately.</p>`,
  },
  {
    id: "system:employment-hours",
    paths: ["/workers/%/employment/current", "/workers/%/employment/history", "/workers/%/employment/monthly", "/workers/%/employment/daily", "/hours/%"],
    summary: "Review employer and period-specific work records, and check downstream coverage and ledger effects before correcting or deleting reported hours.",
    details: `
      <h3>Purpose</h3><p>Use Current and History for employment context and Monthly or Daily for reported hours. Open an hours entry to inspect its source fields.</p>
      <h3>Before you start</h3><p>Worker employment access allows the available read views; editing and deleting hours are staff actions. Check employer, employment status, year, month, and day.</p>
      <h3>How to use this page</h3><ol><li>Select the relevant work period and employer.</li><li>Compare totals with individual entries; hours and monetary amounts are not interchangeable.</li><li>If authorized, edit the intended entry and verify Hours, Job Title, and Home where offered.</li><li>Before saving or deleting, review billing and benefit consumers of this work period.</li></ol>
      <h3>Results and status meanings</h3><p>Work-month records can grant coverage in a later month according to configured rules. A zero total with records differs from no reported records. Saving hours can affect downstream charge and scan work, but does not prove all queued recalculation has completed.</p>
      <h3>Limitations and common problems</h3><p>Resolve duplicate-period or required-employer errors against the actual source report. Do not insert another row to compensate for a slow refresh. Deleting hours is not an automatic refund or a guaranteed reversal of coverage.</p>`,
  },
  {
    id: "system:worker-time-off-sick",
    paths: ["/workers/%/employment/tos", "/config/workers/tos"],
    summary: "Review or configure Time Off Sick records and their dated limits without treating recorded time off as an automatic coverage decision.",
    details: `
      <h3>Purpose</h3><p>Use the worker tab for time-off evidence and configuration for the Time Off Sick rules offered by this deployment.</p>
      <h3>Before you start</h3><p>The Time Off Sick feature is required. Worker maintenance is staff-only; configuration requires administrator access.</p>
      <h3>How to use this page</h3><ol><li>Check the worker and the relevant dates or configured limits.</li><li>Review existing records before adding or correcting time off.</li><li>Check the affected period before saving or removing a record.</li></ol>
      <h3>Limitations and common problems</h3><p>This is not a substitute for local leave policy or an approval outside the system. Changes do not prove that dependent eligibility or queued consumers have been recalculated.</p>`,
  },
  {
    id: "system:worker-skills-certifications",
    paths: ["/workers/%/skills", "/workers/%/certifications", "/worker-certification/%"],
    summary: "Review worker skills and dated certifications, distinguishing a recorded qualification from current validity or eligibility for a particular assignment.",
    details: `
      <h3>Purpose</h3><p>Maintain offered skills and certification records and inspect individual certification details.</p>
      <h3>Before you start</h3><p>Skills and Certifications have separate optional components. View and maintenance permissions differ; certification editing is a staff action. Required option definitions must exist.</p>
      <h3>How to use this page</h3><ol><li>Review existing skills or certifications before adding one.</li><li>For a certification, select Certification, Start Date, End Date, Status, and any evidence message.</li><li>Check the dates and the source evidence before saving or changing status.</li></ol>
      <h3>Results and status meanings</h3><p>A certification's status and effective period both matter. Revoked or expired evidence is not a current qualification. A recorded skill does not itself assign a worker to a job.</p>
      <h3>Limitations and common problems</h3><p>If no choices are offered, ask an administrator to check the enabled feature and option definitions. Review downstream eligibility before removing a qualification; this page does not promise instant reassignment.</p>`,
  },
  {
    id: "system:worker-ratings",
    paths: ["/workers/%/ratings"],
    summary: "Record configured worker ratings on the zero-to-four scale, using None to remove a value rather than recording a zero.",
    details: `
      <h3>Purpose</h3><p>Review performance ratings under the configured rating-type hierarchy.</p>
      <h3>Before you start</h3><p>This is a staff tab and requires Worker Ratings. Rating types must be configured first.</p>
      <h3>How to use this page</h3><ol><li>Locate the intended rating type.</li><li>Select a value from 0–4; the selection saves the rating.</li><li>Select <strong>None</strong> only when the value should be removed.</li></ol>
      <h3>Limitations and common problems</h3><p>Zero is a recorded rating, not missing information. No types configured differs from a worker with no ratings. If saving fails, review the error and current value before changing another row.</p>`,
  },
  {
    id: "system:bargaining-unit-account-rates",
    paths: ["/bargaining-units/%/edit"],
    summary: "Edit bargaining-unit details independently of Ledger, and manage named account dues rates only when Ledger is available.",
    details: `
      <h3>Purpose</h3><p>Maintain unit details and, when available, the separate <strong>Account Dues Rates</strong> used by account-based workflows.</p>
      <h3>Before you start</h3><p>Editing units and rates requires administrator access. Viewing, adding, editing, or removing account rates also requires Ledger and its account schema. Bargaining Units does not require Ledger for ordinary unit management.</p>
      <h3>How to use this page</h3><ol><li>Edit unit details and select <strong>Save Changes</strong>. This does not change account dues rates.</li><li>When Account Dues Rates is available, select an active account, enter a rate name and a non-negative rate, then select <strong>Add</strong>. A blank new rate name uses Default.</li><li>Use a row's edit control to change its name or rate and save that row. Removing a rate deletes that entry; review it before confirming.</li></ol>
      <h3>Results and status meanings</h3><p>Rate actions save separately from <strong>Save Changes</strong>. If Ledger is disabled, absent, or missing its account schema, account-rate actions are refused. Saved rates and account identities remain unchanged, and other unit edits remain available.</p>
      <h3>Limitations and common problems</h3><p>A load error is not an empty rate list. Reload after the problem is resolved. An administrator must explicitly review component settings and any required schema repair in Components; this page never enables Ledger or repairs it automatically. Deleting the entire bargaining unit is a separate action, not a way to remove an individual rate.</p>`,
  },
  {
    id: "system:union-records",
    paths: ["/workers/%/union/bargaining-unit", "/workers/%/union/steward", "/bargaining-units", "/bargaining-units/%", "/stewards", "/config/bargaining-units", "/config/steward-settings", "/employers/%/union/stewards"],
    summary: "Review bargaining-unit and steward assignments with their employer scope and dates before changing shared union records or settings.",
    details: `
      <h3>Purpose</h3><p>Maintain available bargaining-unit and steward records and inspect assignments from worker or employer tabs.</p>
      <h3>Before you start</h3><p>These features are optional and use separate tab and action checks. Configuration requires its own access; being linked to an employer does not grant all staff maintenance actions.</p>
      <h3>How to use this page</h3><ol><li>Confirm the worker, employer, and shared definition being changed.</li><li>Review dated assignments before adding or correcting a record.</li><li>Check affected memberships before deleting a bargaining unit or changing steward settings.</li></ol>
      <h3>Limitations and common problems</h3><p>A shared definition can be used by many workers. An assignment does not by itself establish benefit coverage. If removal is refused because of linked records, investigate those links rather than deleting unrelated data.</p>`,
  },
  {
    id: "system:worker-bans",
    paths: ["/workers/%/bans"],
    summary: "Review dated worker bans and their configured behavior before adding, changing, or removing restrictions that can affect dispatch acceptance.",
    details: `
      <h3>Purpose</h3><p>Maintain worker ban records. Ban notifications are configured separately.</p>
      <h3>Before you start</h3><p>The worker tab depends on Dispatch; writes require staff access. Ban types determine behavior and any required arguments.</p>
      <h3>How to use this page</h3><ol><li>Review existing bans and active dates.</li><li>Choose Type and complete its required fields, Start Date, optional End Date, and Message.</li><li>Before saving or <strong>Remove Ban</strong>, review how this type restricts the worker and whether configured notifications may be triggered.</li></ol>
      <h3>Results and status meanings</h3><p>A ban's type and scope matter; not every ban is an unconditional block. Acceptance checks still enforce applicable restrictions even if an older eligibility list was loaded.</p>
      <h3>Limitations and common problems</h3><p>Removing a ban does not guarantee eligibility, availability, or an assignment. Changing notification settings is not the same as creating or removing a ban.</p>`,
  },
  {
    id: "system:worker-linked-user",
    paths: ["/workers/%/user", "/employer-contacts/%/user", "/users/%"],
    summary: "Review the linked sign-in account and access settings before creating or changing a user associated with a worker or organization contact.",
    details: `
      <h3>Purpose</h3><p>Review the user account associated with the displayed person or contact.</p>
      <h3>Before you start</h3><p>Worker linkage is a staff function; contact-user linkage uses the organization's management policy. User administration has separate checks. Login features and required roles must be configured.</p>
      <h3>How to use this page</h3><ol><li>Verify the person's existing contact email and any linked account.</li><li>Review active state, required roles, and optional roles where offered.</li><li>Before saving, check which person's sign-in access and organization scope will change.</li></ol>
      <h3>Limitations and common problems</h3><p>A worker, contact, and user are different records. Do not create another user merely because a sign-in provider changed. Required roles can be assigned automatically; optional roles must not be used to bypass scope checks. Contact linkage can expose organization data to that user, so verify identity first.</p>`,
  },
  {
    id: "system:record-dashboard",
    paths: ["/workers/%/dashboard", "/users/%/dashboard"],
    summary: "Review the dashboard for the displayed linked user, recognizing that available content follows that user's access and configured dashboard plugins.",
    details: `
      <h3>Purpose</h3><p>Inspect the dashboard associated with a worker's linked user or the displayed user record.</p>
      <h3>Before you start</h3><p>Access to these record tabs is required. Viewing another user's dashboard does not transfer their identity or authorize every action they might perform.</p>
      <h3>How to use this page</h3><ol><li>Check whose user record supplies the dashboard.</li><li>Review the available plugin content and follow only authorized links.</li></ol>
      <h3>Limitations and common problems</h3><p>Missing content can reflect an absent linked user, plugin configuration, component state, or the target user's access. It is not proof that the underlying records do not exist. Use masquerade only through its separately authorized workflow, not as an assumption about this tab.</p>`,
  },
  {
    id: "system:worker-access-tokens",
    paths: ["/workers/%/aat"],
    summary: "Maintain worker access-link credentials carefully: regenerating the access UUID invalidates previously issued links, while these values are not sign-in passwords.",
    details: `
      <h3>Purpose</h3><p>Review Access UUID and Access Code for worker access-link workflows.</p>
      <h3>Before you start</h3><p>Worker-own access and the access-token feature are required. Treat these values and any resulting links as private credentials; never paste them into local help, notes, or shared messages.</p>
      <h3>How to use this page</h3><ol><li>Check whether an Access UUID already exists before selecting <strong>Generate</strong>.</li><li>Before <strong>Regenerate</strong>, understand that previously handed-out links stop working.</li><li>Use <strong>Save</strong> for an intended code change or <strong>Clear</strong> to remove the saved code.</li></ol>
      <h3>Limitations and common problems</h3><p>These credentials are not used to sign in. Their effect depends on the consuming link: authorized worker response links can accept an EDLS answer, while older schedule links remain read-only. Clearing a code is not the same as regenerating the UUID. There is no promise of restoring an old credential here.</p>`,
  },
];
