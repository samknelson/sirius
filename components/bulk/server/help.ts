import type { SystemHelpEntry } from "../../../server/help/system";

export const bulkHelp: SystemHelpEntry[] = [
  {
    id: "system:bulk-message-preparation",
    paths: ["/bulk/list", "/bulk/%", "/bulk/%/edit", "/bulk/%/message", "/bulk/%/recipients/list", "/bulk/%/recipients/add", "/bulk/%/logs"],
    summary: "Prepare reusable bulk content and an explicit recipient list, then inspect tokens and channel eligibility before queuing actual delivery.",
    details: `
      <h3>Purpose</h3><p>Maintain the bulk message, selected recipients, and content for each offered medium.</p>
      <h3>Before you start</h3><p>Bulk Messaging must be enabled. Access requires administrator or staff.bulk permission; ordinary staff access alone is not sufficient. Recipient addition and delivery have their own validation.</p>
      <h3>How to use this page</h3><ol><li>Open the intended message and check its description and state.</li><li>Add and review recipients and their media. The saved participant list is not every future result of the original search.</li><li>Save each medium's required fields in Message; use Studio for tokenized content.</li><li>Check token coverage and defaults for recipients with missing data.</li><li>Review recipient status and Logs before delivery. Protect recipient exports as personal information.</li></ol>
      <h3>Results and status meanings</h3><p>Saving content or adding a recipient does not send. A participant can be processed with a linked communication or fail before one is created. Inspect the communication's own delivery status when present.</p>
      <h3>Limitations and common problems</h3><p>Duplicate participants for the same medium are skipped. Contact, consent, and provider restrictions can prevent delivery even when someone is in the recipient list. Enqueue controls offer a new or existing message and optional templates. Applying a template to an existing draft changes its authored fields for all recipients. A compliance draft keeps its original report figures and run date; incompatible report contexts are refused.</p>`,
  },
  {
    id: "system:bulk-message-delivery",
    paths: ["/bulk/%/deliver", "/bulk/%/test"],
    summary: "Check real test destinations and recipient readiness before delivery, then follow participant and communication outcomes rather than the message label alone.",
    details: `
      <h3>Purpose</h3><p>Use Test for a selected contact and Deliver to manage the saved message's delivery queue.</p>
      <h3>Before you start</h3><p>Bulk-edit access is required. A test actually sends to the selected contact and can incur charges. Check Test Medium and destination before selecting <strong>Send Test</strong>.</p>
      <h3>How to use this page</h3><ol><li>Review saved content, token coverage and the recipient list.</li><li>If testing, deliberately select an authorized test contact and inspect the resulting communication.</li><li>Set a future Send Date if needed and select <strong>Queue for Delivery</strong>.</li><li>For offline postal work, download the mailing CSV. This completes the mailing handoff and records recipient history; there is no separate Mark Sent step.</li><li>Monitor Delivery Progress and recipient failures.</li></ol>
      <h3>Results and status meanings</h3><p>Queued work waits for delivery processing. Offline CSV downloads default to outstanding recipients; choose all recipients only for a deliberate re-download. Re-downloads do not duplicate completed history. Sent records the offline handoff, not physical delivery. Undeliverable addresses are errors, not successful mailings. Cancel removes queued intent, not messages already sent. Reset to Draft does not undo delivery.</p>
      <h3>Limitations and common problems</h3><p>Do not assume resetting and requeuing safely resends every recipient. Investigate failed and linked communication records before retrying. Correct explicitly undeliverable addresses before exporting them.</p>`,
  },
];

/** Restore only Bulk's additions to shared guides; keep each guide's stable ID. */
export function extendBulkHelp(entry: SystemHelpEntry): SystemHelpEntry {
  const paths = new Set(entry.paths);
  let details = entry.details;
  if (entry.id === "system:studio-public-images") {
    paths.add("/bulk/%/message");
    details = details?.replace("saved letter template or worker compose", "saved letter template, existing bulk draft, or worker compose")
      .replace("saved template or worker's", "saved template, bulk draft, or worker's");
  }
  if (entry.id === "system:compose-message-defaults") paths.add("/bulk/%/message");
  if (entry.id === "system:entity-files-configuration") {
    details = details?.replace("Letter Templates and Workers Public Files", "Letter Templates, Bulk Messages, and Workers Public Files")
      .replace("existing letter template or explicitly targeted worker", "existing letter template, bulk draft, or explicitly targeted worker");
  }
  if (entry.id === "system:employer-compliance-monitor") {
    details = details?.replace("<!-- bulk-handoff -->", "<p>Preparing messages also requires Bulk Messaging and bulk-message access. Select employers, choose recipient contact types, then create a draft or add to an eligible existing draft. Optional templates replace the selected channels' authored fields for every recipient. The draft captures the report figures and run date; adding recipients must not replace that saved report. Review recipients before delivery: preparing a message does not send it.</p>");
  }
  if (entry.id === "system:worker-comms-compliance") {
    details = details?.replace("<!-- bulk-handoff -->", "<p>Bulk handoff requires Bulk Messaging and bulk-message access. Review the population and view, select rows or all matching workers, then use <strong>Bulk Action</strong> to create a new draft or add to an existing eligible draft. Choose optional templates; applying one changes authored fields for all recipients. Unselected templates preserve wording. Neither action sends. Existing targets must be drafts with channels and no delivery started; duplicate recipient/channel entries are skipped. Refresh and select again if workers no longer match at handoff. Deleting a report definition does not delete drafts already created.</p>");
  }
  return { ...entry, paths: [...paths], details };
}
