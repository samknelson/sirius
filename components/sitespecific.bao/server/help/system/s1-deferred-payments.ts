import type { SystemHelpEntry } from "../../../../../server/help/system/index";

export const baoS1DeferredPaymentsHelp: SystemHelpEntry = {
    id: "system:s1-deferred-payments",
    paths: ["/ledger/payments/deferred-from-s1"],
    summary: "Review payments S1 marked Defer to S2 without a statement month, so staff can split them across months after cutover.",
    details: `
      <h3>Purpose</h3><p>List the migrated payments that S1 flagged "Defer to S2" and that have no S1 statement month. These are the payments staff will split across months after cutover.</p>
      <h3>Before you start</h3><p>Staff access and the ledger feature are required. The list is read-only and is filled by the S1 daily sync; a payment appears after the sync loads it.</p>
      <h3>How to use this page</h3><ol><li>Review the <strong>Payer</strong>, <strong>Account</strong>, <strong>Amount</strong>, and <strong>Date</strong> of each payment.</li><li>Select <strong>View payment</strong> to open the payment and its allocations.</li></ol>
      <h3>Results and status meanings</h3><p>The date shown is the payment's received date, or its cleared or created date when no received date exists. Until a deferred payment is split, its allocations count toward the months of their own dates. A payment leaves this list when S1 gives it a statement month or clears the defer flag and the next sync runs.</p>
      <h3>Limitations and common problems</h3><p>This page does not split payments or change any amount, date, or allocation. An empty list means no loaded payment is currently deferred. If the list does not load, reload the page; if the problem continues, ask an administrator to check the ledger feature and your access.</p>`,
  };
