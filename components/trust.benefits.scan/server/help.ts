import type { SystemHelpEntry } from "../../../server/help/system";

export const benefitsScanHelp: SystemHelpEntry = {
  id: "system:benefits-scan",
  paths: ["/workers/%/benefits/scan"],
  summary: "Preview or apply a worker's monthly benefit scan and review the reasons for created, deleted, or unchanged coverage.",
  details: `
    <h3>Purpose</h3><p>Evaluate configured eligibility rules for a selected month.</p>
    <h3>Before you start</h3><p>This is a staff action. Trust Benefits, Trust Elections, and Benefit Scan must be enabled. Check elections, hours, policy assignments, exemptions, and required rule configuration first. Live mode can create and delete benefit records.</p>
    <h3>How to use this page</h3><ol><li>Select Year and Month.</li><li>Leave Mode on <strong>Test</strong> and select <strong>Run Test Scan</strong>.</li><li>Review the per-benefit reasons and proposed changes.</li><li>Only after checking the consequences, switch to <strong>Live</strong> and select <strong>Run Live Scan</strong> if authorized.</li></ol>
    <h3>Results and status meanings</h3><p>Test results preview changes without applying them. Live results report created and deleted records; a no-change result does not mean every rule passed. Read the individual reasons.</p>
    <h3>Limitations and common problems</h3><p>A queued or in-progress scan is not a completed decision. If evaluation fails, correct the reported prerequisite and preview again. Do not repeatedly apply a scan to compensate for missing source data.</p>`,
};

// This pre-existing ID also serves the retained event queue. Extend the core entry,
// rather than registering a duplicate or leaving scan page matches behind in core.
export const scanMonitoringHelp: SystemHelpEntry = {
  id: "system:background-work-monitoring",
  paths: ["/admin/ebs", "/admin/wmb-scan-queue", "/admin/wmb-scan/%"],
  summary: "Review scheduled events and benefit-scan queue evidence, distinguishing waiting, running, failed, and completed work before retry or cleanup actions.",
  details: `
    <h3>Purpose</h3><p>Inspect the saved state and results of deferred events or monthly benefit scans.</p>
    <h3>Before you start</h3><p>Administrator access, Trust Benefits, Trust Elections, and Benefit Scan are required for scan pages. These are different queues; an event scheduler is not a benefit decision history.</p>
    <h3>How to use this page</h3><ol><li>Check the queue type, period, record, and current filters.</li><li>Open the saved item and inspect results or failure information.</li><li>Before retry, run, cancel, or cleanup controls, review whether work can send notifications or change coverage records.</li></ol>
    <h3>Limitations and common problems</h3><p>Waiting work can depend on environment scheduling and component state. A stale browser view is not proof the worker stopped. Inspect committed effects before retrying; removal of queue evidence is not a reversal of business effects.</p>`,
};
