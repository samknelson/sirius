import type { SystemHelpEntry } from "../../../../../server/help/system";
export const electionOnlyOneReportHelp: SystemHelpEntry = {
  id: "system:election-only-one-report",
  paths: ["/reports/report_elections_only_one_violations"],
  summary: "Find elections with multiple benefits of a currently single-choice benefit type, reviewing historical context before changing an election or shared definition.",
  details: `
    <h3>Purpose</h3><p>Identify elections violating current Only one of this type settings.</p>
    <h3>Before you start</h3><p>Administrator access, Benefits, and Elections are required. This checks current, ended, and future elections against today's benefit-type settings.</p>
    <h3>How to use this page</h3><ol><li>Open or create Only-One Election Violations.</li><li>Continue through Inputs and Run.</li><li>Inspect the election and type definition before any authorized correction.</li></ol>
    <h3>Limitations and common problems</h3><p>A finding does not establish that a historical election was invalid under the rules then in effect. The report does not rewrite elections or recalculate coverage.</p>`,
};
