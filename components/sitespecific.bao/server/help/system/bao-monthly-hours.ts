import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoMonthlyHoursHelp: SystemHelpEntry = {
  id: "system:bao-monthly-hours-processing",
  paths: ["/employers/%/wizards", "/wizards/%"],
  summary: "BAO monthly hours: use the existing employer/period upload and review Disability Credit effects before an authorized correction.",
  details: `
    <h3>Purpose</h3><p>This additional guidance applies only to BAO monthly-hours uploads, not to unrelated wizard types.</p>
    <h3>Before you start</h3><p>BAO and access to the employer and upload type are required. Staff correction rights are separate from an employer's upload access.</p>
    <h3>How to use this page</h3><p>A second wizard for the same employer and period is refused. Ask authorized staff to correct and reprocess the existing upload, including past periods; this page does not provide a separate correction editor for completed uploads.</p>
    <h3>Results and status meanings</h3><p>Corrected qualifying hours can increase or reduce approved Disability Credit to the remaining shortfall against its saved continuation threshold and qualifying employer/FMLA hours. At or above that threshold, DC hours are removed. Only threshold-related removals can be restored automatically, subject to an approved case and available annual month capacity; other removals need staff review. Processing and later benefit rescans are separate from validation and preview.</p>
    <h3>Limitations and common problems</h3><p>Do not create a duplicate submission or assume a completed upload guarantees a restoration. Ask staff to check the case log, annual allowance, and normal benefit-scan results. BAO monthly-hours <strong>Process</strong> cannot be run again after admission, even after failure. Deletion can be refused once processing is admitted.</p>`,
};
