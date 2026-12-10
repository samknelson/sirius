import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoPaymentAllocationHelp: SystemHelpEntry = {
  id: "system:bao-payment-allocation",
  paths: ["/ea/%/payments/new", "/ea/%/payments/new/%", "/ledger/payment/%/edit"],
  summary: "Allocate an employer payment from hours-upload withholding, or review the fixed upload source on an existing payment.",
  details: `
    <h3>Purpose</h3><p>Use <strong>Upload source</strong> to allocate a payment from the employee withholding recorded by selected employer hours uploads rather than entering statement allocations.</p>
    <h3>Before you start</h3><p>BAO must be enabled, and you need staff payment-management access to the account. Source choices appear on the employer entity-account payment creation page when eligible uploads are available; they are not offered on every payment form. If uploads cannot be loaded, resolve the displayed error before relying on the choices.</p>
    <h3>How to use this page</h3><ol><li>Check the employer and account, choose Payment Type, and enter Amount.</li><li>Choose <strong>Upload source</strong>, then select the actual hours uploads covered by this payment.</li><li>Make the payment amount equal the displayed selected total. Do not invent statement allocations for these same uploads.</li><li>Review status and clearing effects, then save. An optional image follows the ordinary payment attachment workflow.</li></ol>
    <h3>Results and status meanings</h3><p>Each worker's withholding share is credited to their ledger when the payment clears and reversed when it is voided. On an existing upload-source payment, <strong>Upload source allocation</strong> explains its origin; the upload selection cannot be changed in that editor.</p>
    <h3>Limitations and common problems</h3><p>A missing selection or amount mismatch is refused before submission. Server validation remains authoritative if another payment has used an upload. If the payment saves but its image does not, use <strong>Retry attachment</strong> or continue to that saved payment. Do not create another payment: attachment recovery does not repeat financial creation or consume the source again.</p>
  `,
};
