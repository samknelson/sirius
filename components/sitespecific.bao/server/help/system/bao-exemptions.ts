import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoExemptionsHelp: SystemHelpEntry = {
  id: "system:bao-exemptions-upload",
  paths: ["/workers/bao-exemptions", "/wizards/bao-exemptions/%", "/wizards/%"],
  audiences: ["admin", "staff"],
  wizardTypes: ["bao_exemptions"],
  summary: "Upload existing worker identifiers, review benefit-specific eligibility exemptions, and confirm the valid subset before applying grants.",
  details: `
    <h3>Purpose</h3>
    <p><strong>BAO Exemptions</strong> grants dated eligibility exemptions to existing workers. It does not create workers, elections, benefit records, appeal cases, or trustee decisions.</p>
    <h3>Before you start</h3>
    <p>You need staff access with both BAO and Benefit Eligibility Exemptions enabled. The Wizard Entity Files area needs a usable filesystem and directory allowing your upload extension. Active benefits and available eligibility plugins must be configured.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Open <strong>Workers → BAO Exemptions</strong> and select <strong>New Upload</strong>. This starts a bulk upload without choosing an individual worker. Upload a CSV, XLS, or XLSX file of up to 20 MB and 20,000 data rows. Excel uses the first worksheet. Store identifiers as text or use an explicit zero-padded Excel format: digits Excel has already discarded cannot be recovered.</li>
      <li>In <strong>Map Columns</strong>, map <strong>Worker Identifier</strong> and set whether the file has a header.</li>
      <li>In <strong>Configure</strong>, explicitly choose Sirius ID, Worker UUID, SSN, or an offered configured worker ID type. No type is guessed. Values must exactly identify one existing worker; no prefix or approximate search is used. SSNs require all nine digits, with optional standard dashes.</li>
      <li>Select one or more benefits, choosing at least one eligibility check separately for each benefit. Every unique matched worker receives all these benefit/check combinations.</li>
      <li>Set a common start date, optional end date, and optional description. Use real calendar dates. End must be strictly after start; blank means open-ended. Save your settings.</li>
      <li>Run <strong>Validate</strong>, then review <strong>Confirm</strong>: identifier type, dates, each benefit's checks, unique matched workers, proposed exemption count, rejected rows, and duplicate inputs. Return to earlier steps to correct inputs. Changing file, mapping, identifier, benefit scope, or dates requires validation and confirmation again.</li>
      <li>Explicitly acknowledge the valid subset if any rows are rejected or repeated. No processing is available when no exemption applies. Confirmation alone writes no exemptions.</li>
      <li>Before running <strong>Process</strong>, check everything: inputs become permanently locked once processing starts. Processing adds or reuses grants, never replaces or edits existing exemptions. Review the results and download the report; it contains sensitive worker identifiers.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p><strong>created</strong> means a grant was added. <strong>reused</strong> means an existing exemption with the same check set already covers the requested dates; its original source remains unchanged. <strong>duplicate-input</strong> identifies repeated workers, processed only once. <strong>rejected</strong> means no exact unambiguous worker matched. <strong>failed</strong> means the grant/result could not be committed; read the row and benefit reason. Completed processing can still contain failed outcomes.</p>
    <p>New grants appear under the worker's <strong>Benefits → Exemptions</strong>, with <strong>BAO Exemptions</strong> and a link to this upload. Normal exemption events request the usual eligibility recalculation; neither a grant nor completed processing proves immediate coverage.</p>
    <h3>Limitations and common problems</h3>
    <p>Keep the upload and report for reconciliation. Retry only after a confirmed terminal attempt, not an in-progress run or a stale heartbeat. Successful row/benefit results remain recorded across retries; existing covering grants prevent duplicates even if an earlier result could not be saved. A changed worker match refuses processing; use a new upload and review the corrected population. Contact an administrator if a run remains in progress after interruption.</p>
    <p>For changed scope after Process, start a new upload. To correct or remove an existing exemption, use the authorized editor or delete action on the worker's Exemptions tab. This changes neither its originating appeal nor this upload's recorded results. Bulk replacement, revocation, per-row dates/benefits, and scheduled imports are not supported.</p>
  `,
};
