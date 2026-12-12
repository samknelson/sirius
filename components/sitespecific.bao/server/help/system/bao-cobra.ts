import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoCobraHelp: SystemHelpEntry = {
  id: "system:bao-cobra-lifecycle",
  paths: ["/workers/%/sitespecific/bao/cobra", "/cobra/cases", "/cobra/cases/%"],
  audiences: ["admin", "staff"],
  summary: "COBRA case status tracks election and payment progress; monthly benefit coverage requires its own paid statement-month evidence.",
  details: `
    <h3>Worker self-service</h3>
    <p>Staff and workers viewing their own linked worker can start <strong>Elect COBRA Coverage</strong> from the worker's COBRA tab when an open, unelected case is within its election deadline. Wait for case loading to finish; a lookup error is not permission to elect. Choose the available lost coverage, confirm covered people, sign, review the premium, and post. Posting records the election and initial payment deadline; it does not make a payment. Closed, already elected, or expired cases cannot be elected. Staff case administration and manual New Election are not worker self-service actions.</p>
    <h3>Status meanings</h3>
    <ul>
      <li><strong>New</strong>: no election is recorded. Posting a COBRA election normally moves the case to <strong>Pending First Payment</strong>.</li>
      <li><strong>Pending First Payment</strong>: the initial premium obligation is not yet satisfied. It includes every coverage month from the COBRA effective month through the election month.</li>
      <li><strong>Enrolled</strong>: all initial months have positive posted case premiums and sufficient cleared, posted payment allocations in those same statement months, with no overdue later premium.</li>
      <li><strong>Delinquent</strong>: a posted unpaid obligation is past its payment window. Paying the required months can return an open case to Enrolled.</li>
      <li><strong>Closed</strong>: automatic reconciliation never reopens the case. Staff closure and the maximum coverage period take precedence over payment.</li>
    </ul>
    <h3>Timing and prerequisites</h3>
    <p>The election window remains 60 days from the offer date, and the initial payment deadline remains 45 days after election. The initial deadline applies to initial months; later premiums retain the 30-day grace period measured from the first day of their statement month, never ending before the initial payment deadline. The final day is included. Old unpaid months do not receive a new grace period each month.</p>
    <p>Status reconciliation runs after committed COBRA ledger changes and relevant case or election changes. The configured COBRA status scan recovers missed events and date-driven changes when enabled; it does not collect payments. Pending, failed, unallocated, or insufficient payments, unrelated credits, and empty accounts do not prove the initial obligation is satisfied.</p>
    <h3>Case status is not monthly coverage</h3>
    <p>Each benefit month still requires a matching open case and benefit election, a positive posted case premium, an allocated payment, and an exactly zero statement-month balance. Enrolled or grace status alone does not grant coverage for an unpaid month.</p>
    <h3>Cases migrated from S1</h3>
    <p>The previous system had no COBRA cases, so each S1 COBRA election gets a case with source <strong>Migrated from S1</strong>. Its effective date and election date are both the election start, because S1 recorded no election date. Its maximum period is the election end, and it has no offer, election or initial payment deadlines. The S1 sync keeps it Enrolled while the election is open and Closed once the election ends; the status scan then applies the usual payment rules, with every month getting the ordinary grace period. This system does not bill migrated cases, because S1 billed them. The S1 sync does not create a case when a case from this system for the same person is open or overlaps the election. Staff review that conflict instead. Staff cannot choose Migrated from S1 as a source or change a migrated case to it.</p>
    <p>Imported S1 charges and payments on the COBRA account count by statement month. If a premium from this system bills the same month, the imported charge is ignored, but imported payments still count. If another COBRA case for the same person also covers that month, the imported rows cannot be assigned to a case. The month then needs staff review and does not grant coverage.</p>
    <h3>Reviewing a blocked case</h3>
    <p>Staff can use <strong>Preview status reconciliation</strong> on the case details page, review proposed changes or blockers, then select <strong>Apply status reconciliation</strong> when available. Applying rechecks current evidence and changes only case status information. It does not bill, allocate, collect, refund, or change financial amounts.</p>
    <p>Missing or ambiguous billing/status configuration, missing case premiums, or a missing matching COBRA election require staff review. Payments shared with other posted obligations in the same statement month, including premiums for a closed case, cannot safely be attributed to this case and block automatic enrollment. Removing an election or shortening its period can remove premium evidence; this is not automatic permission to close or reinstate a case. Restored medical or dental benefits automatically close only unelected cases; elected-case policy is unchanged. An expired election window prevents posting but does not itself close the case.</p>
  `,
};

export const baoCobraWorkerHelp: SystemHelpEntry = {
  id: "system:bao-cobra-worker",
  paths: ["/workers/%/sitespecific/bao/cobra"],
  audiences: ["worker"],
  summary: "Review your COBRA continuation cases and deadlines, and elect coverage when an open offer is within its election window.",
  details: `
    <h3>Purpose</h3>
    <p>View your COBRA continuation offers, statuses, and deadlines, and start <strong>Elect COBRA Coverage</strong> when an open case is eligible.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Wait for your COBRA cases to finish loading before taking action; a loading error is not permission to elect.</li>
      <li>Select <strong>Elect COBRA Coverage</strong> on an open, unelected case within its 60-day election window.</li>
      <li>Choose from the offered lost coverage, confirm covered people, review the premium, sign, and post.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p>Posting records your COBRA election and starts the 45-day initial payment deadline; it does not collect payment. Monthly COBRA coverage requires paid statement-month premiums. Contact fund staff if your case is closed, expired, or shows an unexpected status.</p>
  `,
};
