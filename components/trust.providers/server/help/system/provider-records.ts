import type { SystemHelpEntry } from "../../../../../server/help/system";

export const providerRecordsHelp: SystemHelpEntry = {
  id: "system:provider-records",
  paths: ["/trust/provider/%", "/trust/provider/%/edit", "/trust/provider/%/contacts"],
  summary: "Review provider identity and related contacts without treating provider membership as proof of worker coverage.",
  details: `
      <h3>Purpose</h3><p>Maintain a provider record and inspect related contacts.</p>
      <h3>Before you start</h3><p>Provider features and the relevant tab access are required. Scoped provider access does not grant staff editing or EDI administration.</p>
      <h3>How to use this page</h3><ol><li>Confirm the provider and inspect its identifiers.</li><li>Review linked contacts and their separate organization associations.</li></ol>
      <h3>Limitations and common problems</h3><p>A provider contact and benefit definition are separate records. Maintaining a provider does not establish a worker's current eligibility.</p>`,
};
