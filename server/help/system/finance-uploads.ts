import type { SystemHelpEntry } from "./index";

export const financeUploadHelp: SystemHelpEntry[] = [
  {
    id: "system:ledger-accounts",
    paths: ["/ledger/accounts", "/ledger/accounts/%", "/ledger/accounts/%/edit", "/ledger/accounts/%/payments", "/ledger/accounts/%/batches", "/ledger/accounts/%/transactions", "/ledger/accounts/%/summary", "/ledger/accounts/%/participants", "/ledger/accounts/%/settings", "/workers/%/ledger/accounts", "/employers/%/ledger/accounts"],
    summary: "Find ledger accounts and participant balances, then review payments and transactions before changing account settings or financial records.",
    details: `
      <h3>Purpose</h3><p>An account defines the ledger being tracked; an entity account links a participant such as a worker or employer to that ledger.</p>
      <h3>Before you start</h3><p>Ledger and the relevant account or entity access are required. Staff account administration and a participant's statement access are different capabilities. Batch tabs require the batch feature. Account currency is permanent after creation. Before creating an account, choose the correct unit and purpose. Before selecting <strong>Create Entry</strong> from a worker's or employer's Accounts page, confirm you are on the correct participant and select the correct <strong>Ledger Account</strong>. The participant type, participant ID, and parent ledger account are permanent immediately, even before financial activity exists.</p>
      <h3>How to use this page</h3><ol><li>Find the correct account and check its unit and purpose.</li><li>Open Participants or the worker's or employer's Accounts to find the relevant entity account.</li><li>Compare Payments, Transactions, and Summary for the same period.</li><li>Review downstream financial effects before saving account settings.</li></ol>
      <h3>Results and status meanings</h3><p>Charges increase an obligation; credits reduce it according to the payment type. A saved payment, pending provider attempt, or batch membership alone is not posted money. Allocations determine which participant and statement month receives an amount.</p>
      <h3>Limitations and common problems</h3><p>Check dates, account units, allocation, and status before treating a balance as a discrepancy. An account total is not interchangeable with one participant's monthly statement. A changed participant, parent account, or currency is refused without saving the other changes in that request. Ask authorized staff to review historical activity and source evidence; ownership editing is not a correction or transfer workflow. An entity account with financial history cannot be deleted. Do not delete and recreate records to repair history.</p>`,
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
    paths: ["/ledger/payment/%", "/ledger/accounts/%/payments/new", "/ea/%/payments/new", "/ea/%/payments/new/%"],
    summary: "Record and allocate staff-entered payments or adjustments, checking payment direction and clearing status before changing posted ledger effects.",
    details: `
      <h3>Purpose</h3><p>Maintain a payment record and allocate its amount to the intended participant statements.</p>
      <h3>Before you start</h3><p>Staff financial access is required. Check Payment Type and its charge or credit effect. Recording an offline payment is not the same operation as charging a provider.</p>
      <h3>How to use this page</h3><ol><li>Choose Payment Type and enter Amount.</li><li>Review Status, Date Received, Date Cleared, and Memo as offered.</li><li>Allocate the full amount to participants and statement months. Where <strong>Upload source</strong> is offered for employer withholding, select the actual hours uploads instead of inventing statement allocations.</li><li>When creating a payment or adjustment outside a batch, optionally use <strong>Select image</strong>. Check the filename, use <strong>Replace image</strong> or <strong>Remove</strong> before saving, and open <strong>Preview image</strong> where available. Selection stays local; Cancel uploads nothing.</li><li>Review totals and the effect of clearing before saving. If selected, the image uploads through Entity Files only after the payment saves, before the saved record opens.</li></ol>
      <h3>Results and status meanings</h3><p>Draft, Canceled, Cleared, and Error are payment states, not proof of a bank transfer. Clearing and later corrections can create, replace, or remove ledger entries. Adjustments use the cleared state. Participant allocations must equal the payment amount, and statement allocations must match their participant amount.</p>
      <h3>Limitations and common problems</h3><p>Before deleting or editing a cleared record, review affected statements and charges. Provider-managed online payments cannot be edited or deleted here. New uploads require an administrator to configure <strong>Payments</strong> under <strong>Config → Entity Files</strong> with a usable filesystem and allowed file rules. The image picker offers JPEG, PNG, GIF, WebP, BMP, and TIFF; the server still enforces configured file restrictions. Existing attachment viewing and new-upload prerequisites can differ.</p><p>If payment validation or saving fails, the selected image stays on the form and has not uploaded. Correct the account, type, or allocation mismatch rather than changing the amount merely to pass. If the screen says the payment was saved but its attachment was not uploaded, do not create another payment. Use <strong>Retry attachment</strong> to upload to that saved payment only, or continue to the saved payment and manage its <strong>Files</strong> there. Neither recovery action repeats posting or consumes an upload source again. Resolve the displayed upload or configuration error before retrying; keep this page open to retain the local selection.</p>`,
  },
  {
    id: "system:payment-batches",
    paths: ["/ledger/payment-batch/%"],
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
      <h3>How to use this page</h3><ol><li>Choose Year, Anchor Month, Upload Type, and Ledger Accounts.</li><li>Use Search, Company, Status, and Balance filters to narrow the view.</li><li>Review individual month cells and balances before selecting employers.</li><li>Before exporting or preparing bulk follow-up, check the selected recipients and protect the downloaded financial information.</li></ol>
      <h3>Results and status meanings</h3><p>Missing current month, Current month not completed, and prior-month overdue filters answer different questions. A received upload is not necessarily processed. Balance depends on the chosen accounts and period.</p>
      <h3>Limitations and common problems</h3><p>A canceled upload is not a new completed submission. Inspect saved run results before asking for resubmission. Selection and message preparation are not delivery confirmation.</p>`,
  },
  {
    id: "system:employer-upload-launcher",
    paths: ["/employers/%/wizards"],
    summary: "Find or start an authorized employer upload and review its period, input, validation, preview, and processing results before posting data.",
    details: `
      <h3>Purpose</h3><p>Use Wizards to locate employer submissions and create a supported upload for this employer.</p>
      <p>Historical S1 uploads are read-only records labeled <strong>Historical</strong>; an S1 corrections upload is also labeled <strong>Correction</strong> and is a separate record from the original upload for that month. Open one to view and download its migrated S1 files. Historical uploads cannot be resumed, processed, rerun, or edited, and their files cannot be renamed, replaced, or deleted. This limitation applies even when their recorded status is draft or completed; the correction guidance below applies only to ordinary S2 uploads.</p>
      <h3>Before you start</h3><p>Employer access and an offered wizard type are required. Staff monitoring pages do not grant an employer permission to submit for another organization.</p>
      <h3>How to use this page</h3><ol><li>Review existing work for the intended period before selecting <strong>Create New Wizard</strong>.</li><li>Select Wizard Type and complete its creation form with the correct employer and period.</li><li>Review the input format and mapping in the opened wizard.</li><li>Complete validation and inspect row issues and any preview before Process.</li></ol>
      <h3>Results and status meanings</h3><p>For monthly hours uploads, validation checks input; Process posts accepted work and can affect hours, worker records, and ledger consumers. A preview is not posting. Other offered types have their own steps; do not reuse an hours mapping for an unrelated feed.</p>
      <p>For BAO monthly hours, a second wizard for the same employer and period is refused. Ask authorized staff to correct and reprocess the existing upload, including past periods; this page does not provide a separate correction editor for completed uploads. Corrected qualifying hours can increase or reduce approved Disability Credit to the remaining shortfall against its saved continuation threshold. At or above that threshold, DC hours are removed. Only threshold-related removals can be restored automatically, subject to an approved case and available annual month capacity; other removals need staff review. Processing and later benefit rescans are separate from validation and preview.</p>
      <h3>Limitations and common problems</h3><p>If a type is absent, ask staff to check configuration and access. If Process status cannot be read, reopen the existing run instead of creating a duplicate submission.</p>`,
  },
  {
    id: "system:shared-wizard-runner",
    paths: ["/wizards/%"],
    summary: "Review saved wizard status and available steps; historical S1 employer uploads are read-only, with any migrated S1 files available to download.",
    details: `
      <h3>Purpose</h3><p>Follow the steps for the wizard type shown on this saved run.</p>
      <p>A <strong>Historical employer upload</strong> shows the source upload ID, original type/status, and reporting period instead of runnable steps. Complete in S1 maps to completed; draft stays draft. An S1 corrections upload is labeled <strong>Correction</strong>. The <strong>Files</strong> section lists each migrated S1 file with its name, type (<strong>Current file</strong>, or <strong>Prior file</strong> for a file S1 recorded as replaced), S1 upload date and size, with a <strong>Download</strong> link. "No file was migrated for this upload. It may be missing in S1." means no file was attached; a missing file does not change the recorded status. No completed S2 steps or processing results are implied, and a conflicting saved Post flag is shown rather than hidden. These records and their files cannot be edited, renamed, deleted, resumed, processed, or rerun, and no files can be added; the normal step and correction instructions below do not apply to them.</p>
      <h3>Before you start</h3><p>Access is checked for the wizard's type and linked entity; sign-in alone is not sufficient. The launcher and steps describe the input and effects for this particular type.</p>
      <h3>How to use this page</h3><ol><li>Check the wizard type, entity, period, and saved status.</li><li>Follow the offered steps in order, correcting validation issues before processing.</li><li>Before Process or another run action, review its warning: imports may write records, while reports may generate downloadable files.</li><li>Inspect saved results and row issues after completion; protect downloaded personal or financial data.</li></ol>
      <h3>Results and status meanings</h3><p>Validation, preview, processing, and results are separate stages. In-progress or queued work is not complete. A browser refresh or missing heartbeat is not proof that server work stopped. A confirmed failed run shows its saved failure details. The page offers a retry only when that step is explicitly safe to repeat; a retry receives a new run identity and the earlier attempt remains recorded. Other failed runs require an administrator to review possible partial effects. A completed safe step may offer a repeat action.</p>
      <p>For BAO monthly hours only, authorized correction and reprocessing of the existing employer/period upload can change approved Disability Credit for past months. DC adjusts to the remaining shortfall using the saved threshold and qualifying employer/FMLA hours, and is removed when those hours meet or exceed the threshold. A threshold-only removal may regain credit if the case remains approved and annual capacity permits; other removals are not automatically revived. Do not create a duplicate submission or assume a completed upload guarantees a restoration. Ask staff to check the case log, annual allowance, and normal benefit-scan results.</p>
      <h3>Limitations and common problems</h3><p>If status cannot be read, reopen or refresh the existing wizard and do not resubmit: unreadable status is not proof of failure. A stale or missing heartbeat also does not confirm that work stopped; refresh and ask an administrator to investigate. Use a retry action only when the page offers one after a confirmed failure. Otherwise preserve the failure details and ask an administrator to reconcile possible partial effects before doing anything again. BAO monthly-hours <strong>Process</strong> cannot be run again after admission, even after failure. <strong>Delete Wizard</strong> permanently removes the run and associated files, not a guaranteed reversal of posted business data. Deletion can be refused once processing is admitted.</p>`,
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
