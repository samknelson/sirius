import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoReportHelp: SystemHelpEntry[] = [
  {
    id: "system:dc-net-grant-report",
    paths: ["/reports/report_bao_dc_net_grants"],
    summary: "Review trailing-year Disability Credit grant activity by work month, keeping net grant events separate from future queued grants and coverage months.",
    details: `
      <h3>Purpose</h3><p>Export net Disability Credit activity derived live from grant events, grouped by work month.</p>
      <h3>Before you start</h3><p>BAO staff access and required source-query availability are needed. The report includes at least the trailing year of work-month activity.</p>
      <h3>How to use this page</h3><ol><li>Review existing runs or create DC Net Grant Activity.</li><li>Continue through Inputs and Run.</li><li>Inspect net results and their work-month labels before downloading.</li></ol>
      <h3>Limitations and common problems</h3><p>Net activity can reflect grant reversals; it is not a count of future queued months or proof of benefit coverage. Use the worker case and monthly grant evidence to investigate a discrepancy.</p>`,
  },
  {
    id: "system:dc-upload-review-report",
    paths: ["/reports/report_bao_dc_upload_review"],
    summary: "Review live Disability Credit upload anomalies before staff corrections, distinguishing retired status rows, unreported FMLA gaps, and reconciliation findings.",
    details: `
      <h3>Purpose</h3><p>Export current findings from hours, cases, and grants for staff review.</p>
      <h3>Before you start</h3><p>BAO staff access and required source-query availability are needed.</p>
      <h3>How to use this page</h3><ol><li>Open or create DC Upload Review.</li><li>Continue through Inputs and Run.</li><li>Review each finding's worker, month, employer, and detail before any separate correction.</li></ol>
      <h3>Results and status meanings</h3><p>Findings include retired Disability status rows, unreported gaps after FMLA, and actionable reconciliation conditions. A gap is missing evidence, not proof of a denied claim.</p>
      <h3>Limitations and common problems</h3><p>This report does not itself approve, deny, grant, or repair a case. An older saved run can differ from today's live findings; inspect the underlying evidence before acting.</p>`,
  },
];
