import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoEntityCasesHelp: SystemHelpEntry = {
  id: "system:bao-entity-cases",
  paths: ["/workers/%/cases", "/employers/%/cases", "/trust/provider/%/cases"],
  summary: "Find BAO cases linked to this record and open the case to review ownership, evidence, deadlines, and decisions.",
  details: `
    <h3>Purpose</h3><p>Use the related Cases tab to locate the actual BAO case rather than maintaining its outcome in an unrelated note.</p>
    <h3>Before you start</h3><p>BAO and the relevant entity and case access are required. The entity tab and linked workflow have separate access checks. BAO cases and grievances are different workflows.</p>
    <h3>How to use this page</h3><ol><li>Confirm the current entity.</li><li>Review the linked cases and their dates or statuses.</li><li>Open the relevant case to inspect evidence and authorized actions.</li></ol>
    <h3>Limitations and common problems</h3><p>An empty list can mean no linked work or unavailable scope, not that no case exists elsewhere. Creating a second case does not resume an existing one. Use the destination's appeal guidance before consequential actions.</p>`,
};
