import type { SystemHelpEntry } from "./index";
import { editorFormattingDetails } from "./editor-formatting";

export const financeUploadHelp: SystemHelpEntry[] = [
  {
    id: "system:ledger-accounts",
    paths: ["/ledger/accounts", "/ledger/accounts/%", "/ledger/accounts/%/edit", "/ledger/accounts/%/payments", "/ledger/accounts/%/batches", "/ledger/accounts/%/transactions", "/ledger/accounts/%/summary", "/ledger/accounts/%/participants", "/ledger/accounts/%/settings"],
    audiences: ["admin", "staff"],
    summary: "Find ledger accounts and participant balances, then review payments and transactions before changing account settings or financial records.",
    details: `
      <h3>Purpose</h3><p>An account defines the ledger being tracked; an entity account links a participant such as a worker or employer to that ledger.</p>
      <h3>Before you start</h3><p>Ledger and the relevant account or entity access are required. Staff account administration and a participant's statement access are different capabilities. Batch tabs require the batch feature. Account currency is permanent after creation. Before creating an account, choose the correct unit and purpose. The participant type, participant ID, and parent ledger account are permanent immediately, even before financial activity exists.</p>
      <h3>How to use this page</h3><ol><li>Find the correct account and check its unit and purpose.</li><li>Open <strong>Participants</strong> to find an entity account; use the worker-only, nonzero-balance filter when reviewing remaining balances such as incentive credits (this read-only list does not create, approve, or send a payment).</li><li>Compare Payments, Transactions, and Summary for the same period.</li><li>Review downstream financial effects before saving account settings.</li></ol>
      <h3>Results and status meanings</h3><p>Charges increase an obligation; credits reduce it according to the payment type. A saved payment, pending provider attempt, or batch membership alone is not posted money. Allocations determine which participant and statement month receives an amount.</p>
      <h3>Limitations and common problems</h3><p>Check dates, account units, allocation, and status before treating a balance as a discrepancy. An account total is not interchangeable with one participant's monthly statement. A changed participant, parent account, or currency is refused without saving the other changes in that request. Ask authorized staff to review historical activity and source evidence; ownership editing is not a correction or transfer workflow. An entity account with financial history cannot be deleted. Do not delete and recreate records to repair history.</p>
      ${editorFormattingDetails}`,
  },
  {
    id: "system:worker-ledger-accounts-staff",
    paths: ["/workers/%/ledger/accounts"],
    audiences: ["staff"],
    summary: "Review this worker's ledger accounts and balances, and confirm the participant and parent account before creating an entity account.",
    details: `
      <h3>Purpose</h3><p>Review the ledger accounts linked to this worker and open an account to inspect statements, payments, and transactions.</p>
      <h3>Before you start</h3><p>Staff ledger access is required. Before selecting <strong>Create Entry</strong>, confirm you are on the correct worker and select the correct <strong>Ledger Account</strong>. The participant type, participant ID, and parent ledger account are permanent immediately, even before financial activity exists.</p>
      <h3>How to use this page</h3><ol><li>Review each account's balance and status before creating a new entry.</li><li>Open an entity account to inspect monthly statements, payments, and transactions.</li></ol>
      <h3>Limitations and common problems</h3><p>An entity account with financial history cannot be deleted, and ownership cannot be edited to transfer activity. Ask an administrator if an assisted online payment is needed on the worker's behalf.</p>`,
  },
  {
    id: "system:worker-ledger-accounts-self",
    paths: ["/workers/%/ledger/accounts"],
    audiences: ["worker"],
    summary: "View your benefit and payment accounts, check current balances, and open an account to review statements or make an online payment.",
    details: `
      <h3>Purpose</h3><p>See the accounts linked to your worker record and check your posted balances.</p>
      <h3>How to use this page</h3><ol><li>Select an account to view its monthly statements, payments, and transactions.</li><li>When online payments are enabled for your account, use <strong>Pay online</strong> from the Payments menu to pay an available balance.</li></ol>
      <h3>Results and status meanings</h3><p>A pending online payment does not immediately clear a balance until the payment provider confirms it. Contact fund staff if a balance or statement looks unexpected.</p>`,
  },
  {
    id: "system:employer-ledger-accounts",
    paths: ["/employers/%/ledger/accounts"],
    audiences: ["staff", "employer"],
    summary: "Review this employer's ledger accounts and balances, and open an account to inspect statements, payments, and transactions.",
    details: `
      <h3>Purpose</h3><p>Locate the ledger accounts linked to this employer and open an account to inspect statements and posted activity.</p>
      <h3>Before you start</h3><p>Access to this employer's ledger is required. Staff creating an account entry must confirm the employer and parent <strong>Ledger Account</strong> before saving, because participant and parent account ownership are permanent immediately.</p>
      <h3>How to use this page</h3><ol><li>Review each account's current balance and unit.</li><li>Open an account to inspect monthly invoices, payments, and transactions.</li></ol>
      <h3>Limitations and common problems</h3><p>An account total is not interchangeable with one statement month. Contact fund staff if a posted balance or allocation needs review.</p>`,
  },
  {
    id: "system:entity-account-statements",
    paths: ["/ea/%", "/ea/%/invoices", "/ea/%/invoices/%/%", "/ea/%/payments", "/ea/%/transactions", "/ea/%/summary"],
    summary: "Review a participant's statements, payments, and transactions for the selected account and period, separating posted obligations from pending funds.",
    details: `
      <h3>Purpose</h3><p>Use Invoices for statement-month detail, Payments for payment records, Transactions for ledger entries, and Summary for totals.</p>
      <h3>Before you start</h3><p>You need permission to view this entity account. Check the participant and ledger account before interpreting amounts. The participant type, participant ID, and parent ledger account are permanent after creation; account currency is also permanent. Choose the correct participant and ledger account at creation, not by editing ownership later.</p>
      <h3>How to use this page</h3><ol><li>Choose the statement month and year where offered.</li><li>Review charges, credits, and allocated payments for that month.</li><li>Open the underlying records to investigate an unexpected amount.</li></ol>
      <h3>Results and status meanings</h3><p>Cleared posted allocations contribute to financial evidence; pending online funds are not yet posted credit. Account-wide balance and one statement-month balance can differ. Credits in another month do not prove a particular premium month has been paid.</p>
      <h3>Limitations and common problems</h3><p>Reading an invoice does not send it, collect payment, or establish benefit coverage. If a payment is absent, check its account, allocation month, and status before recording it again. Ask authorized staff to review source evidence before correcting historical activity. An ownership edit is not available and would not move attached charges or payments. Existing authorized payment-allocation corrections are separate from entity-account ownership; no automatic reversal or transfer is promised.</p>`,
  },
  {
    id: "system:staff-payment-entry",
    paths: ["/ledger/payment/%", "/ledger/payment/%/edit", "/ledger/payment/%/logs", "/ledger/accounts/%/payments/new", "/ea/%/payments/new", "/ea/%/payments/new/%"],
    summary: "Record and allocate staff-entered payments or adjustments, checking payment direction and clearing status before changing posted ledger effects.",
    details: `
      <h3>Purpose</h3><p>Maintain a payment record and allocate its amount to the intended participant statements.</p>
      <h3>Before you start</h3><p>Staff financial access is required. Check Payment Type and its charge or credit effect. Recording an offline payment is not the same operation as charging a provider.</p>
      <h3>How to use this page</h3><ol><li>Choose Payment Type and enter Amount.</li><li>Review Status, Date Received, Date Cleared, and Memo as offered.</li><li>Allocate the full amount to participants and statement months. Where <strong>Upload source</strong> is offered for employer withholding, select the actual hours uploads instead of inventing statement allocations.</li><li>When creating a payment or adjustment outside a batch, optionally use <strong>Select image</strong>. Check the filename, use <strong>Replace image</strong> or <strong>Remove</strong> before saving, and open <strong>Preview image</strong> where available. Selection stays local; Cancel uploads nothing.</li><li>Review totals and the effect of clearing before saving. If selected, the image uploads through Entity Files only after the payment saves, before the saved record opens.</li></ol>
      <h3>Results and status meanings</h3><p>Draft, Canceled, Cleared, and Error are payment states, not proof of a bank transfer. Clearing and later corrections can create, replace, or remove ledger entries. Adjustments use the cleared state. Participant allocations must equal the payment amount, and statement allocations must match their participant amount.</p>
      <h3>Limitations and common problems</h3><p>Before deleting or editing a cleared record, review affected statements and charges. Provider-managed online payments cannot be edited or deleted here. New uploads require an administrator to configure <strong>Payments</strong> under <strong>Config → Entity Files</strong> with a usable filesystem and allowed file rules. The image picker offers JPEG, PNG, GIF, WebP, BMP, and TIFF; the server still enforces configured file restrictions. Existing attachment viewing and new-upload prerequisites can differ.</p><p>Payments migrated from S1 can show <strong>Statement month (S1)</strong> and <strong>Category (S1)</strong>. These are read-only records of what S1 held. The statement month decides which month the payment's allocations count toward; it does not change the payment's received or cleared dates. The badge <strong>Deferred from S1: split across months after cutover</strong> means S1 marked the payment "Defer to S2" without a month, so its allocations still follow their own dates until staff split it after cutover. To find every such payment, use <a href="/ledger/payments/deferred-from-s1">Payments deferred from S1</a>.</p><p>If payment validation or saving fails, the selected image stays on the form and has not uploaded. Correct the account, type, or allocation mismatch rather than changing the amount merely to pass. If the screen says the payment was saved but its attachment was not uploaded, do not create another payment. Use <strong>Retry attachment</strong> to upload to that saved payment only, or continue to the saved payment and manage its <strong>Files</strong> there. Neither recovery action repeats posting or consumes an upload source again. Resolve the displayed upload or configuration error before retrying; keep this page open to retain the local selection.</p>`,
  },
  {
    id: "system:payment-batches",
    paths: ["/ledger/payment-batch/%", "/ledger/payment-batch/%/edit", "/ledger/payment-batch/%/payments", "/ledger/payment-batch/%/logs"],
    summary: "Group staff payment records into batches while keeping batch membership separate from payment status and posted ledger allocations.",
    details: `
      <h3>Purpose</h3><p>Review a payment batch, its payments, files, and activity history.</p>
      <h3>Before you start</h3><p>Staff access and the payment-batch component are required. A batch organizes payment records; it is not proof that funds cleared.</p>
      <h3>How to use this page</h3><ol><li>Review batch details and its ledger account.</li><li>On Payments, inspect existing payments before adding another.</li><li>Check each payment's type, allocation, and state separately.</li><li>Use Logs to review recorded batch activity.</li></ol>
      <h3>Limitations and common problems</h3><p>Before removing a payment, distinguish removing its batch assignment from deleting the underlying payment. Deleting financial records can affect posted entries. A payment already assigned to a batch can be refused; locate that assignment instead of recreating the payment. New attachments require the Payment Batches Entity Files area to be configured.</p>`,
  },
  {
    id: "system:monthly-upload-monitor",
    paths: ["/employers/monthly-uploads"],
    summary: "Monitor employer uploads over a five-month period using the selected year, month, upload type, and optional status filter.",
    details: `
      <h3>Purpose</h3><p>Use this administrator monitoring page to locate employer upload work, not to assume it has posted successfully.</p>
      <h3>How to use this page</h3><ol><li>Choose Year, Month, and Upload Type.</li><li>Choose Status (Optional) and apply the filters.</li><li>Open the relevant upload to review its saved progress and results.</li></ol>
      <h3>Results and status meanings</h3><p>Draft and In Progress are unfinished work; Error needs investigation. Completed identifies the wizard's saved state, not an independent reconciliation of every resulting financial record. No Upload differs from an upload that exists but is unfinished.</p>
      <h3>Limitations and common problems</h3><p>Status filtering can find an upload anywhere in the displayed period. Check the specific month before contacting an employer. An empty result can reflect the filters; clear them before concluding no employers exist.</p>`,
  },
  {
    id: "system:employer-compliance-monitor",
    paths: ["/employers/compliance"],
    summary: "Compare six months of employer reporting status and selected ledger balances before following up on missing uploads or outstanding obligations.",
    details: `
      <h3>Purpose</h3><p>Review upload completeness and balances for active employers.</p>
      <h3>Before you start</h3><p>Staff access and Ledger are required. Bulk-message actions additionally depend on their own access and component checks.</p>
      <h3>How to use this page</h3><ol><li>Choose Year, Anchor Month, Upload Type, and Ledger Accounts.</li><li>Use Search, Company, Status, and Balance filters to narrow the view.</li><li>Review individual month cells and balances before selecting employers.</li><li>Before exporting or preparing bulk follow-up, check the selected recipients and protect the downloaded financial information.</li></ol><!-- bulk-handoff -->
      <h3>Results and status meanings</h3><p>Missing current month, Current month not completed, and prior-month overdue filters answer different questions. A received upload is not necessarily processed. Cell status comes only from the month's monthly upload; a line such as <strong>2 corrections</strong> counts that month's correction uploads, which never make a month look incomplete or complete. Balance depends on the chosen accounts and period.</p>
      <h3>Limitations and common problems</h3><p>A canceled upload is not a new completed submission. Inspect saved run results before asking for resubmission. Selection and message preparation are not delivery confirmation.</p>`,
  },
  {
    id: "system:employer-upload-launcher",
    paths: ["/employers/%/wizards"],
    audiences: ["admin", "staff"],
    summary: "Find or start an employer upload, review migrated S1 uploads and corrections, and check saved progress before posting data.",
    details: `
      <h3>Purpose</h3><p>Use Wizards to locate employer submissions and create a supported upload for this employer.</p>
      <p>Uploads marked <strong>Migrated from S1</strong> are ordinary wizards that came from S1. You can open them and run Map, Validate, Verify New Workers, and Preview. <strong>Process</strong> on a migrated upload stays off until S1 cutover and shows "Processing migrated S1 uploads is turned on at cutover." Migrated uploads cannot be deleted, and their S1 files cannot be renamed or deleted.</p>
      <p>A <strong>BAO Monthly Hours Correction</strong> is listed under its month, after the monthly upload it corrects, with a <strong>Correction</strong> label.</p>
      <h3>Before you start</h3><p>Employer access and an offered wizard type are required. Staff monitoring pages do not grant an employer permission to submit for another organization.</p>
      <h3>How to use this page</h3><ol><li>Review existing work for the intended period before selecting <strong>Create New Wizard</strong>.</li><li>Select Wizard Type and complete its creation form with the correct employer and period.</li><li>Review the input format and mapping in the opened wizard.</li><li>Complete validation and inspect row issues and any preview before Process.</li></ol>
      <h3>Results and status meanings</h3><p>For monthly hours uploads, validation checks input; Process posts accepted work and can affect hours, worker records, and ledger consumers. A preview is not posting. Other offered types have their own steps; do not reuse an hours mapping for an unrelated feed.</p>
      <p>For BAO monthly hours, a second monthly upload for the same employer and period is refused. To change a completed month, create a <strong>BAO Monthly Hours Correction</strong> for that year and month and check <strong>I have a correction file to upload.</strong> A correction is refused with "Corrections can't be uploaded until the monthly upload is complete." until the monthly upload's status is completed; after that, any number of corrections can be added. Each correction row is the worker's corrected total for the month, not a difference. A correction file has no withholding field, and the same SSN may appear only once. Corrected qualifying hours can increase or reduce approved Disability Credit to the remaining shortfall against its saved continuation threshold. At or above that threshold, DC hours are removed. Only threshold-related removals can be restored automatically, subject to an approved case and available annual month capacity; other removals need staff review. Processing and later benefit rescans are separate from validation and preview.</p>
      <h3>Limitations and common problems</h3><p>If a type is absent, ask staff to check configuration and access. If Process status cannot be read, reopen the existing run instead of creating a duplicate submission.</p>`,
  },
  {
    id: "system:employer-upload-launcher-employer",
    paths: ["/employers/%/wizards"],
    audiences: ["employer"],
    summary: "Start or reopen your employer monthly hours uploads and corrections, and review saved validation and preview results before processing.",
    details: `
      <h3>Purpose</h3><p>View your organization's existing uploads and start a new monthly hours upload or correction when needed.</p>
      <h3>How to use this page</h3><ol><li>Check whether an upload already exists for the year and month before selecting <strong>Create New Wizard</strong>.</li><li>Choose the offered upload type and period, then follow the wizard steps in order.</li><li>To correct a completed monthly hours upload, start a <strong>BAO Monthly Hours Correction</strong> for that month and upload each affected worker's corrected monthly total.</li></ol>
      <h3>Results and status meanings</h3><p>Validation and Preview check your file without posting. Only <strong>Process</strong> posts hours and charges. A second monthly upload for the same month is not allowed once one exists.</p>
      <h3>Limitations and common problems</h3><p>If status cannot be read or an upload is already in progress, reopen the existing upload instead of creating a duplicate. Contact fund staff if an expected upload type is unavailable or a completed month needs help.</p>`,
  },
  {
    id: "system:bao-monthly-hours-wizard",
    paths: ["/wizards/%"],
    audiences: ["admin", "staff"],
    wizardTypes: ["bao_monthly_hours", "bao_monthly_hours_correction"],
    summary: "Run a BAO monthly hours upload or correction through mapping, validation, worker verification, preview, and once-only processing.",
    details: `
      <h3>Purpose</h3><p>Follow the steps for this BAO monthly hours upload or correction run.</p>
      <p>A banner reading <strong>Migrated from S1</strong> marks an upload that came from S1 and states the status S1 last recorded. It runs like any other upload: Map, Validate, Verify New Workers, and Preview work now. <strong>Process</strong> stays off until S1 cutover and shows "Processing migrated S1 uploads is turned on at cutover." because S1's daily sync would otherwise overwrite the posted month. Migrated uploads cannot be deleted, and files that came from S1 cannot be renamed or deleted.</p>
      <p><strong>Verify New Workers (BAO monthly hours)</strong></p>
      <p>Select <strong>Check Workers</strong> to check every row of the file for a worker who may already be in our records. No row is ever held back: every row is posted and billed, or, in Stop and resolve mode, the whole upload waits until stopped rows are resolved. Each flagged row is labelled <strong>Scenario A: apparent SSN keying error</strong>, <strong>Scenario B: genuinely changed SSN</strong>, <strong>Scenario C: invalid tax ID</strong>, or <strong>Scenario D: name variation</strong>, with the reasons for the match.</p>
      <p>Each flagged row has an impact panel showing what Process will do: the worker record change (for example "Adds Reported SSN ending 1113 as an alternate ID" or "Creates a new worker"), where the hours go, which benefits month they count toward, and the employer balance. "Same as if this row had matched exactly." means the bill does not depend on the worker; an ECHP row says its amount depends on which worker the hours go to. The panel also names any follow-up review item and, in Stop and resolve mode, why the row stops and how to resolve it. A summary bar above the rows counts flagged rows by scenario and totals their hours and dollars, and in Stop and resolve mode shows how many rows block the upload. Rows matched automatically through an ID or name already on file are listed separately.</p>
      <p>The administrator setting <strong>Upload mode</strong> under <strong>Config → Workers → Duplicate worker uploads</strong> decides what happens next (administrators can also jump there from the mode label at the top of Verify Workers):</p>
      <ul>
      <li><strong>Post and flag</strong>: Process posts and bills every row under the decision shown on its panel, and each flagged row opens a Worker Identity Review item for the fund. Employers see "We matched this row to an existing worker. The fund may follow up." and never see a worker they do not report.</li>
      <li><strong>Stop and resolve</strong>: Process is refused while any row is stopped. Stopped rows open a review item marked <strong>Employer is waiting</strong>. On stopped rows, employers see "We think you need to fix your file and upload it again." with <strong>Fix file and re-upload</strong> as the primary action, and a collapsed <strong>See other ways to resolve this</strong> toggle (omitted on hard-reject rows) offering only the options that apply to that case:
      <ul>
        <li><strong>Scenario A (strong, worker reported by this employer)</strong>: <strong>Contact the fund</strong>, or confirm the consequence acknowledgment (showing the worker, SSN on file, uploaded SSN, and earlier uploads from this employer reporting the SSN on file) to record actor and timestamp on the review item and worker log, post to that worker, save Reported SSN (unconfirmed), and open "Which SSN is right?".</li>
        <li><strong>Scenario A (medium)</strong>: <strong>Contact the fund</strong> only.</li>
        <li><strong>Scenario B (worker reported by this employer)</strong>: <strong>This is the same worker, and the SSN changed</strong> (document optional; saves Reported SSN unconfirmed, posts hours, attaches any document, and opens "Employer reports this worker's SSN changed" without replacing the actual SSN), <strong>This is a different person, create a new worker</strong> (creates the worker with the uploaded SSN and records the pair as not a duplicate), or <strong>Contact the fund</strong>.</li>
        <li><strong>New worker with a possible duplicate (medium match, unrelated SSN)</strong>: <strong>This is a new worker</strong> or <strong>Contact the fund</strong>.</li>
        <li><strong>Anything else flagged</strong>: <strong>Contact the fund</strong>.</li>
      </ul>
      When the fund resolves the review item, the row is unblocked.</li>
      <li><strong>Not set (warnings only)</strong>: matches are warnings only. Rows post as before, no review items are opened, and nothing is refused (except hard validation rejects).</li>
      </ul>
      <p>On Validate, any row whose uploaded SSN belongs to a different existing worker while name and birth date match another worker (B3: "This SSN belongs to a different worker in our records. Please correct the SSN in your file.") or whose SSN matches an existing worker with a different name and birth date (D8: "This SSN is on file for someone with a different name and date of birth. Please correct your file. A date of birth can't be changed without documentation; contact the fund if our records are wrong.") is rejected as a hard validation error in every upload mode. On a D8 reject, if a worker reported by the uploading employer matches the row's name and birth date at Strong or Medium, the error appends "A worker you report, [Name, SSN ending 1234], has this name and date of birth. Did you mean their SSN?" (with a worker link for staff) without ever naming workers the employer does not report. Any row with an invalid SSN, ITIN, or placeholder SSN that matches no existing worker is also rejected with "This SSN isn't valid and doesn't match a worker we have. Please correct your file." in every upload mode unless an administrator turns on <strong>Let invalid tax IDs with no match post</strong>. An invalid SSN that matches an existing worker by alternate ID or strong name and date of birth still passes validation and continues to Verify New Workers.</p>
      <p>On Process, a Scenario D name-variation row saves the uploaded name as an alias of the worker. Scenario A and C rows save the uploaded number as a Reported SSN (unconfirmed) or Alternate tax ID with the employer and upload; a new worker created in Scenario C (when unmatched invalid tax IDs are allowed) has no SSN. Employer-reported Scenario B SSN changes never replace the worker's actual SSN directly: they save Reported SSN (unconfirmed), attach any optional document, and open "Employer reports this worker's SSN changed" for staff to decide via Confirm correct SSN. If an alternate ID is already on another worker's record, the row still posts and is sent to the fund for review.</p>
      <p>Staff see every matched worker and can change the decision on a panel: attach the row to a listed or another worker, create a new worker, or choose Scenario B (with or without an SSN document). Run <strong>Preview</strong> again after a change. A new file or mapping, or a change to the upload mode, clears the check; run it again.</p>
      <p><strong>Corrections (BAO monthly hours)</strong></p>
      <p>A completed BAO monthly hours upload shows a <strong>Corrections</strong> section listing that month's corrections with their date, status, and an <strong>Open</strong> link. Select <strong>Add a correction</strong>, keep the year and month, check <strong>I have a correction file to upload.</strong>, and continue. A correction's page shows a <strong>Correction</strong> banner with a link to the original monthly upload.</p>
      <p>A correction has the same steps as the monthly upload. Each row is the worker's corrected total for the month: Process replaces only the listed workers' hours for this employer and month (the FMLA split still applies), leaves every other worker unchanged, creates new workers as decided in Verify New Workers, and charges post only the billing difference. Enter 0 hours to zero a worker. The same SSN twice in one file fails validation. Corrections never collect withholding and do not change any upload's stored withholding. <strong>Preview</strong> shows each worker's hours posted now next to the corrected hours and the estimated billing difference at current rates.</p>
      <p>On a monthly upload, Preview warns "A correction exists for this month. Processing this one will overwrite those workers' hours with this file's values." when a correction exists for the same month. After a correction is completed, only an administrator can re-run its steps.</p>
      <h3>Results and status meanings</h3><p>Processing a correction can change approved Disability Credit for past months. DC adjusts to the remaining shortfall using the saved threshold and qualifying employer/FMLA hours, and is removed when those hours meet or exceed the threshold. A threshold-only removal may regain credit if the case remains approved and annual capacity permits; other removals are not automatically revived. Do not create a duplicate submission or assume a completed upload guarantees a restoration. Check the case log, annual allowance, and normal benefit-scan results.</p>
      <h3>Limitations and common problems</h3><p>BAO monthly-hours uploads and corrections cannot run <strong>Process</strong> again after admission, even after failure; a correction is then locked like a monthly upload. If status cannot be read or a heartbeat is stale, refresh and investigate rather than resubmitting. <strong>Delete Wizard</strong> is refused once processing is admitted.</p>`,
  },
  {
    id: "system:bao-monthly-hours-wizard-employer",
    paths: ["/wizards/%"],
    audiences: ["employer"],
    wizardTypes: ["bao_monthly_hours", "bao_monthly_hours_correction"],
    summary: "Upload, validate, verify workers, preview, and submit your monthly hours or correction file for this employer.",
    details: `
      <h3>Purpose</h3><p>Complete your monthly hours submission or correction step by step before submitting.</p>
      <h3>How to use this page</h3><ol><li>Upload your spreadsheet and map its columns.</li><li>Run <strong>Validate</strong> and correct any rejected rows (such as an SSN that belongs to someone with a different name and birth date, or an invalid SSN that does not match a known worker).</li><li>Run <strong>Check Workers</strong> on Verify New Workers. For any stopped row, fixing your file and re-uploading is the primary action; open <strong>See other ways to resolve this</strong> when available to contact the fund or confirm the row-specific option that applies.</li><li>Review <strong>Preview</strong> carefully before selecting <strong>Process</strong>. For a correction, enter each affected worker's corrected monthly total (or 0 to zero out hours).</li></ol>
      <h3>Results and status meanings</h3><p>Validation and Preview do not post hours or charges. Once <strong>Process</strong> starts, the upload is locked and cannot be submitted a second time or deleted.</p>
      <h3>Limitations and common problems</h3><p>If status cannot be read, refresh this page rather than creating a duplicate upload. If a row is stopped for worker verification, fix the file and upload it again, or open <strong>See other ways to resolve this</strong> to view the options allowed for that row (such as contacting the fund with the shown row reference, reporting an SSN change with an optional document, confirming a new worker, or acknowledging a strong Scenario A match for fund review).</p>`,
  },
  {
    id: "system:shared-wizard-runner",
    paths: ["/wizards/%"],
    audiences: ["general"],
    wizardFallback: true,
    summary: "Review this saved wizard's status and follow its offered steps in order before running or deleting the job.",
    details: `
      <h3>Purpose</h3><p>Follow the steps for the wizard type shown on this saved run.</p>
      <h3>Before you start</h3><p>Access is checked for the wizard's type and linked entity; sign-in alone is not sufficient. Each step describes the required inputs and effects for this wizard.</p>
      <h3>How to use this page</h3><ol><li>Check the wizard type, entity, period, and saved status.</li><li>Follow the offered steps in order, correcting validation issues before processing.</li><li>Before Process or another run action, review its warning: imports may write records, while reports may generate downloadable files.</li><li>Inspect saved results and row issues after completion; protect downloaded personal or financial data.</li></ol>
      <h3>Results and status meanings</h3><p>Validation, preview, processing, and results are separate stages. In-progress or queued work is not complete. A browser refresh or missing heartbeat is not proof that server work stopped. A confirmed failed run shows its saved failure details. The page offers a retry only when that step is explicitly safe to repeat; a retry receives a new run identity and the earlier attempt remains recorded. Other failed runs require an administrator to review possible partial effects. A completed safe step may offer a repeat action.</p>
      <h3>Limitations and common problems</h3><p>If status cannot be read, reopen or refresh the existing wizard and do not resubmit: unreadable status is not proof of failure. A stale or missing heartbeat also does not confirm that work stopped; refresh and ask an administrator to investigate. Use a retry action only when the page offers one after a confirmed failure. <strong>Delete Wizard</strong> permanently removes the run and associated files, not a guaranteed reversal of posted business data. Deletion can be refused once processing is admitted.</p>`,
  },
  {
    id: "system:employer-gateway-customer",
    paths: ["/employers/%/ledger/customer"],
    summary: "Review the employer's payment-provider customer for the selected gateway without confusing that identity with a ledger account or payment authorization.",
    details: `
      <h3>Purpose</h3><p>Review Customer information and, where offered, open the provider's customer record.</p>
      <h3>Before you start</h3><p>Employer ledger access and a configured gateway are required. External provider access is separate from access to this page.</p>
      <h3>How to use this page</h3><ol><li>Select the intended gateway when a gateway picker is shown.</li><li>Check the customer identity for this employer.</li><li>Use <strong>View in Provider</strong> only if you are authorized to access that external system.</li></ol>
      <h3>Limitations and common problems</h3><p>A missing or failed customer lookup does not prove that no ledger balance exists. Customer identity does not grant method-management or payment-use authority. Do not copy provider identifiers into messages as a substitute for the actual statement.</p>`,
  },
  {
    id: "system:employer-payment-methods",
    paths: ["/employers/%/ledger/payment_methods"],
    summary: "Manage the employer's saved payment methods by gateway, keeping method setup, default choice, and permission to charge separate.",
    details: `
      <h3>Purpose</h3><p>Review saved employer methods and use only the management actions offered for your access.</p>
      <h3>Before you start</h3><p>Ledger, employer account access, gateway configuration, and method-management authority are required. Viewing this tab does not authorize attaching or charging a method.</p>
      <h3>How to use this page</h3><ol><li>Check the employer and gateway section.</li><li>Use provider-hosted setup for sensitive card or bank information; never put those details in names, notes, or tokens.</li><li>If provider setup succeeded but saving the attachment failed, use the offered attachment retry rather than setting up another method.</li><li>Before deleting a method, review the warning that deletion cannot be undone here.</li></ol>
      <h3>Results and status meanings</h3><p>A default is a saved preference, not a charge or consent to every future payment. Gateway compatibility and payment-use grants are checked separately.</p>
      <h3>Limitations and common problems</h3><p>If permissions or gateway details cannot load, resolve the displayed error before changing methods. Deleting a saved method does not cancel an existing payment attempt or refund a posted payment.</p>`,
  },
];
