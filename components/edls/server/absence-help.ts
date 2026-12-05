import { alterHooks } from "../../../shared/alter";
import { systemHelpEntriesHook, type SystemHelpEntry } from "../../../server/help/system";

export function registerEdlsAbsenceHelp(): void {
  alterHooks.register(systemHelpEntriesHook, {
    id: "edls.absence-help",
    component: "edls",
    priority: 0,
    description: "Explain EDLS absence scheduling and its standalone sick-time prerequisite",
    metadata: {},
    alter: (entries): SystemHelpEntry[] => [...entries, {
      id: "system:edls-absence-scheduling",
      paths: ["/edls/tos"],
      summary: "Review active sick-time records alongside EDLS assignments without changing the worker's absence record.",
      details: `
        <h3>Purpose</h3><p>Use <strong>EDLS → Absences</strong> to review workers with active Time Off Sick records alongside their scheduled assignments.</p>
        <h3>Before you start</h3><p>EDLS and Time Off Sick must be enabled, and you need EDLS access. EDLS requires Time Off Sick; Time Off Sick can be used without EDLS.</p>
        <h3>How to use this page</h3><ol><li>Review the active absence list and the assignments shown for each worker.</li><li>Use the available supervisor, facility and job-group filters to narrow the scheduling view.</li><li>Open a sheet link to inspect its schedule. Manage absence dates and descriptions on the worker's <strong>Time Off Sick</strong> tab.</li></ol>
        <h3>Results and status meanings</h3><p>The list combines saved absence records with EDLS scheduling information. Filtering the list does not start, stop or edit an absence.</p>
        <h3>Limitations and common problems</h3><p>If scheduling filters hide a worker, that does not prove their absence ended. Disabling EDLS does not remove the standalone Time Off Sick records, worker tab, absence banner or reminders.</p>`,
    }],
  });
}
