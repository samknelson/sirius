import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoCareIncentivesHelp: SystemHelpEntry = {
  id: "system:bao-care-incentives",
  paths: ["/wizards/%", "/workers/bao-care-incentives"],
  audiences: ["admin", "staff"],
  wizardTypes: ["bao_care_incentives"],
  summary: "Import BAO primary-care eligibility appointments as worker ledger credits and internal notes, then review workers with remaining balances.",
  details: `
    <h3>Purpose</h3>
    <p>Use BAO Care Incentives to match an eligibility report to existing workers, credit one configured amount per appointment, and record an internal note on each credited worker. The account-participant view can show workers whose balance in the incentive account is not zero.</p>
    <h3>Before you start</h3>
    <p>An administrator must enable the BAO Care Incentive charge plugin and configure exactly one enabled global charge configuration. Select a dedicated worker ledger account, a positive rate in whole cents, and a note type that applies to Worker records. Worker notes must also be enabled under Config → Entity Notes. If any prerequisite is missing or ambiguous, the wizard refuses to validate or process.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Create a <strong>BAO Care Incentives</strong> wizard and upload a CSV or Excel report.</li>
      <li>Map separate columns for the worker identifier and service date. Dates may use YYYY-MM-DD or MM/DD/YYYY.</li>
      <li>Select one or more ID sources. The wizard uses exact matches only; it does not create workers or change their IDs.</li>
      <li>Validate the report and review the matched workers. If selected ID sources point to different workers, choose the correct existing worker. Leave uncertain rows unresolved.</li>
      <li>Confirm the reviewed report before processing. Each eligible, nonduplicate row creates a ledger credit and an internal worker note.</li>
      <li>To review remaining balances, open the configured ledger account's <strong>Participants</strong> tab and choose the worker-only, nonzero-balance view.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p>Rows without a match or with an unresolved conflict are skipped without a credit or note. Repeated worker and service-date pairs in the same report, or pairs credited in an earlier upload, are reported as duplicates and are not credited again. The credit uses the configured rate in effect when it is processed and includes the service date in its memo. Retrying a failed row does not create a second credit or note.</p>
    <p>The nonzero-balance view is a read-only review list. It links to the worker and Entity Account; it does not create, approve, or send a payment.</p>
    <h3>Limitations and common problems</h3>
    <p>If Validate has failed, review its saved error, correct any missing prerequisites, and choose <strong>Retry run</strong> on the same wizard. After the ownership-check fix, an attempt that failed with “This run no longer owns the wizard” can validate the existing upload and continue to <strong>Review Matches</strong>; you do not need to upload it again or reset its data. A run still marked in progress cannot be retried: refresh its status and ask an administrator to investigate, even if its heartbeat is old.</p>
    <p>Only Sirius ID and configured worker ID types are offered as matching sources. A conflict must be resolved using one of the workers found by those sources; unresolved rows remain skipped. If an import's rate, account, note type, or other setup changes after confirmation, processing stops rather than silently using the new configuration. Start a new wizard after changing the report, map, or ID sources.</p>
  `,
};
