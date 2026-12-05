import type { SystemHelpEntry } from "../../../../../server/help/system";

export const providerRecordsHelp: SystemHelpEntry = {
  id: "system:provider-records",
  paths: ["/trust/provider/%", "/trust/provider/%/edit", "/trust/provider/%/contacts"],
  summary: "Review provider identity and related contacts without treating provider membership as proof of worker coverage.",
  details: `
      <h3>Purpose</h3><p>Maintain a provider record and inspect related contacts.</p>
      <h3>Before you start</h3><p>Provider features and the relevant tab access are required. Scoped provider access does not grant staff editing or EDI administration. Editing requires staff permission. Linking a Ledger Account also requires Ledger to be enabled and available; other provider edits do not.</p>
      <h3>How to use this page</h3><ol><li>Confirm the provider and inspect its identifiers.</li><li>Review linked contacts and their separate organization associations.</li><li>On Edit, change Name and select Save Changes. When Ledger is available, choose a Ledger Account or select None to clear the link. Without Ledger, use Clear linked account to remove an existing link, or Keep existing link to undo that choice before saving.</li></ol>
      <h3>Results and status meanings</h3><p>Name-only edits keep the saved account link unchanged, even when Ledger is unavailable. Clearing takes effect only after Save Changes and removes only the provider's reference; it does not delete the ledger account or past postings. If Ledger is turned off before you save a new link, the save is refused without changing the provider. If accounts cannot be loaded, you can still save a name-only edit.</p>
      <h3>Limitations and common problems</h3><p>A provider contact and benefit definition are separate records. Maintaining a provider does not establish a worker's current eligibility.</p>`,
};
