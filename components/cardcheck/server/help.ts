import { systemHelpEntriesHook, type SystemHelpEntry } from "../../../server/help/system";
import { isComponentEnabledSync } from "../../../server/services/component/cache";
import { alterHooks } from "../../../shared/alter";

const cards: SystemHelpEntry = {
  id: "system:cardcheck-records",
  paths: ["/workers/%/union/cardchecks", "/cardchecks/%", "/cardcheck-definitions", "/cardcheck-definitions/%", "/reports/cardchecks"],
  summary: "Review cardcheck evidence and the definition it satisfies before changing a worker's record or a shared cardcheck requirement.",
  details: `<h3>Purpose</h3><p>Track cardchecks and maintain definitions used to assess completeness.</p>
    <h3>Before you start</h3><p>Card Check must be enabled. Worker reading, record maintenance, reports and definition changes have their own access checks. Generic cards do not require BTU.</p>
    <h3>How to use this page</h3><ol><li>Check the worker and cardcheck definition.</li><li>Review dates, signature evidence, and linked files.</li><li>Check the report population and its saved restrictions before downloading results.</li><li>Before editing or removing evidence, check the organizing and report workflows that use it.</li></ol>
    <h3>Limitations and common problems</h3><p>Missing evidence does not establish a person's intent. Editing a shared definition can change completeness for many workers. Do not treat a record edit as a newly obtained signature.</p>`,
};
const btu: SystemHelpEntry[] = [
  {
    id: "system:btu-cardcheck-import", paths: ["/sitespecific/btu/cardcheck-import"],
    summary: "Import BTU cardcheck records using the selected definition and BPS employee identifiers, reviewing validation and unmatched workers before processing.",
    details: `<h3>Purpose</h3><p>Load cardcheck records from a supported file.</p>
      <h3>Before you start</h3><p>Administrator access, BTU, Card Check, required source lookup availability, and an existing definition are needed.</p>
      <h3>How to use this page</h3><ol><li>Review existing runs.</li><li>Upload the file and check Map Columns against its headers.</li><li>Choose the intended definition on Configure.</li><li>Review validation and BPS employee ID matching before Process creates records.</li><li>Inspect results and unmatched rows.</li></ol>
      <h3>Limitations and common problems</h3><p>Do not substitute another identifier type for a missing BPS match. Validation does not obtain a signature or prove all rows posted. Review existing evidence before retrying.</p>`,
  },
  {
    id: "system:btu-signature-import", paths: ["/sitespecific/btu/cardcheck-sig-import"],
    summary: "Preview ZIP signature-file matches by BPS employee ID before importing signatures for the selected BTU cardcheck definition.",
    details: `<h3>Purpose</h3><p>Attach signed cardcheck evidence from signature PDFs.</p>
      <h3>Before you start</h3><p>Administrator access, BTU, Card Check, the correct definition, and supported files are required. Names must be interpretable by BPS identifier matching.</p>
      <h3>How to use this page</h3><ol><li>Upload the ZIP in the saved wizard.</li><li>Select the definition.</li><li>Review Preview for matches, unmatched files, and existing evidence.</li><li>Verify matches before Process imports signatures and creates records.</li><li>Inspect per-file results.</li></ol>
      <h3>Limitations and common problems</h3><p>Re-uploading invalidates preview. No matched files cannot be processed. Correct identity and existing-evidence conflicts before retrying; never attach evidence to a similarly named worker to force a match.</p>`,
  },
  {
    id: "system:btu-cardcheck-scraper", paths: ["/sitespecific/btu/cardcheck-scrape-import"],
    summary: "Review the selected cardcheck definition before a BTU scraper run fetches remote PDFs and creates signature evidence.",
    details: `<h3>Purpose</h3><p>Run the configured remote cardcheck evidence import.</p>
      <h3>Before you start</h3><p>Administrator access, BTU, Card Check, configured external access, and the correct definition are required. Never put credentials in help or wizard notes.</p>
      <h3>How to use this page</h3><ol><li>Review prior runs and Configure.</li><li>Before Process, understand that the run contacts a remote service, fetches documents, and writes signature/cardcheck evidence.</li><li>Review progress and saved results.</li></ol>
      <h3>Limitations and common problems</h3><p>A network failure can leave partial work. Inspect existing evidence before retrying. This is not a consequence-free connectivity test and does not create a new signature by the worker.</p>`,
  },
];
alterHooks.registerSync(systemHelpEntriesHook, {
  id: "cardcheck.help", description: "Offer Card Check guidance and its shared-editor help paths",
  component: "cardcheck", priority: 100, metadata: {},
  alter(entries) {
    const extended = entries.map(entry => entry.id === "system:rich-editor-formatting"
      ? { ...entry, paths: [...entry.paths, "/cardcheck-definitions/%/edit"] }
      : entry.id === "system:linked-user-settings"
        ? { ...entry, paths: [...entry.paths, "/config/workers/list-settings"],
          details: `${entry.details}<h3>Worker-list settings</h3><p>Card Check supplies the Membership column settings. Review display mode, ledger account and authorization definitions before saving; these settings do not change worker evidence.</p>` }
        : entry);
    return [...extended, cards, ...(isComponentEnabledSync("sitespecific.btu") ? btu : [])];
  },
});
