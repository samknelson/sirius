import { alterHooks } from "../../../shared/alter";
import { systemHelpEntriesHook, type SystemHelpEntry } from "../../../server/help/system";
export const legalReportHelp: SystemHelpEntry = {
  id: "system:gbhet-legal-report",
  paths: ["/reports/report_gbhet_legal_compliance"],
  summary: "Compare qualifying GBHET work months with recorded legal-benefit coverage three months later, reviewing missing evidence before drawing compliance conclusions.",
  details: `
    <h3>Purpose</h3><p>Find workers with at least 80 work-month hours missing the legal benefit after the three-month lag.</p>
    <h3>Before you start</h3><p>Administrator access, GBHET Legal, and required source-query availability are needed. This is the implemented report criterion, not a general benefit-policy statement.</p>
    <h3>How to use this page</h3><ol><li>Check From Work Month and To Work Month in YYYY-MM format; blanks include all months.</li><li>Run and inspect the source work month and resulting benefit month, such as January work to April benefit.</li><li>Review actual hours and coverage evidence before any separately authorized repair.</li></ol>
    <h3>Limitations and common problems</h3><p>The report does not grant benefits or certify legal compliance. Missing or stale source data can produce findings requiring investigation.</p>`,
};
export function registerLegalReportHelp() {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "sitespecific.gbhet.legal.report-help", component: "sitespecific.gbhet.legal", priority: 0,
    description: "Contribute legal-benefit compliance report guidance", metadata: {},
    alter: entries => [...entries, legalReportHelp],
  });
}
