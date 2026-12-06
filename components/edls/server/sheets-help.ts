import { alterHooks } from "../../../shared/alter";
import { systemHelpEntriesHook, type SystemHelpEntry } from "../../../server/help/system";

export function registerEdlsSheetsHelp(): void {
  alterHooks.register(systemHelpEntriesHook, {
    id: "edls.sheets-help",
    component: "edls",
    priority: 0,
    description: "Explain EDLS sheet search filters",
    metadata: {},
    alter: (entries): SystemHelpEntry[] => [...entries, {
      id: "system:edls-sheet-search",
      paths: ["/edls/sheets"],
      summary: "Find EDLS sheets using dates, status, event, show status, department, supervisor and job number.",
      details: `
        <h3>Purpose</h3><p>Use the sheet search filters to find scheduling sheets without changing them.</p>
        <h3>Before you start</h3><p>You need EDLS access. Supervisor choices come from the supervisor role configured in EDLS settings.</p>
        <h3>How to use this page</h3><ol><li>Choose dates and any other filters you need.</li><li>Select a <strong>Supervisor</strong> to find sheets assigned to that supervisor, or <strong>All Supervisors</strong> to remove this restriction.</li><li>Select <strong>Search</strong> to apply your choices. Changing a filter alone does not update the results.</li><li>Use the pagination controls to move through matching sheets.</li></ol>
        <h3>Results and status meanings</h3><p>All applied filters work together. Supervisor matches the sheet supervisor, not an individual crew supervisor or the assignee. Applying a search starts on the first page. Applied filters remain in the page address when you reload or return to the search.</p>
        <h3>Limitations and common problems</h3><p>If no sheets match, widen the dates or remove filters and search again. If supervisor choices cannot load, an error appears. A saved supervisor no longer in the available choices is shown as <strong>Unavailable supervisor</strong>; select <strong>All Supervisors</strong> to clear it.</p>`,
    }],
  });
}
