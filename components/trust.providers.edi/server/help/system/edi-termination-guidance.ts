import type { SystemHelpEntry } from "../../../../../server/help/system";
import { EDI_COVERAGE_REASONS } from "../../../shared/edi-coverage-choices";

/** The reasons use the same wording as the screen and the download. */
const REASON_ITEMS = Object.values(EDI_COVERAGE_REASONS)
  .map(({ label, meaning }) => `    <li><strong>${label}</strong>: ${meaning}</li>`).join("\n");

/** Shared built-in prose only; local database help is never changed. */
export const ediTerminationGuidance = `
  <p><strong>Postal address lines</strong></p>
  <p>Address Line 1 and Address Line 2 are sent in the carrier's existing address slots.
  Formats with only one street slot combine both lines within that slot's existing limit.
  Historical combined street text is not automatically split. Correct the contact address
  or replace it from an authoritative two-line import, then generate a new file.
  Address changes do not change coverage or termination settings.</p>
  <p><strong>Membership termination settings</strong></p>
  <p>For Trust Provider EDI membership files, <strong>Explicit subscriber terminations</strong>
  and <strong>Explicit dependent terminations</strong> independently include ended people.
  Neither setting filters active membership. Both off means termination by omission:
  ended people disappear from the file. These controls belong only to the wizard's
  <strong>Parameters</strong> step, not the carrier configuration. New runs start with
  subscriber terminations on, dependent terminations off, and lookback 1, regardless of
  obsolete settings on a live configuration. Local 11 hours files do not use these settings.</p>
  <p><strong>Termination lookback months</strong> is a whole number from 1 to 12, default 1.
  A November report with 1 includes coverage ending October 31 (the termination event is
  in November, the first uncovered month). With 2 it includes September 30 and October 31.
  January includes December 31 of the previous year; March includes February 28 or 29.
  Wider windows can repeat the same termination on successive reports; they are not
  delivery tracking or acknowledgement-based catch-up.</p>
  <p>Review the saved policy and edit <strong>Parameters</strong>, then select <strong>Save</strong>.
  Unsaved edits do not affect generation. Saving clears Results and delivery readiness;
  Generate again to use the new choices. You do not need to reselect Configuration.
  Reselection preserves termination choices but requires saving Parameters again and
  validates the new carrier's parameters. Configuration still owns benefit scope, carrier
  identity, file settings and destination, not termination policy.</p>
  <p>Older runs without run-owned choices retain their saved configuration snapshot's
  values; missing flags mean both off. Parameters shows those actual values, including
  false. Saving makes them run-owned; new-run defaults never activate an older run.
  Existing generated files are not changed just by opening a run. Retry uses saved
  choices. Settings cannot be saved during active generation; wait for a terminal result.
  Historical failures before a settings save do not validate newly saved choices.</p>
  <p>Completed generation policy describes its saved rows, not unsaved form edits.
  Review Results, then download the Provider file and Carrier-layout CSV before sending.
  Results show Termination role, Last covered date and Termination evidence. Deliver
  shows subscriber/dependent termination counts and warns about inferred history.</p>
  <p><strong>Row order</strong>: each family is one contiguous block in the Provider file,
  Results, the Carrier-layout CSV and the SFTP delivery: the subscriber's row first, then
  each dependent's rows. Terminations sit inside their own family's block, after that
  person's active row. A subscriber on more than one benefit in the file gets one
  subscriber-first block per benefit. Generating the same settings again gives the same
  order. A dependent is never sent without their subscriber: when a dependent's subscriber
  has no row in the file for that benefit (for example, an ended dependent whose subscriber
  is not reported), the dependent's rows are held back and Deliver lists them. No subscriber
  row is added for them, and the carrier does not hear about them until their subscriber
  is on a file. The Express Scripts QMSCO-only feed omits subscribers on purpose, so its
  dependents are sent as before. Files generated before this ordering
  keep their saved order until regenerated. Local 11 hours files list rows by year,
  month, worker and employer.</p>
  <p>A missing monthly record alone never creates a termination. Retained termination
  events need last-covered evidence and the person's family for that last covered month.
  Coverage corrections and any later reinstatement suppress old endings. Missing family
  evidence or missing subscriber coverage always stops generation visibly and must be
  corrected rather than guessed; under the temporary exclusion rule, administrators may
  choose a competing coverage source for the current run only when needed as a fallback
  (see <strong>Coverage sources</strong> below). Coverage-inferred
  history describes accepted stored coverage, not proof of a failed scan or complete
  legacy import. Demographics use retained current contact records, not archived addresses.</p>
  <p><strong>Coverage segments</strong>: enabled coverage-source rules identify
  COBRA for membership EDI. Employer names and database row IDs do not.
  October ordinary employer coverage followed by November COBRA starts the COBRA
  segment November 1; December ordinary employer coverage starts a new segment
  December 1. Continuing the same benefit does not add a termination for the old
  classification. Ordinary employer changes do not restart dates, and equivalent
  same-family employer rows are selected deterministically without duplicate output.
  A true benefit ending uses the final classification's segment start and last-covered date.</p>
  <p><strong>Coverage start dates and endings</strong> use maintained coverage spans.
  Spans summarize granted coverage; they do not create eligibility. Source-family
  and COBRA changes start new classification segments, while ordinary employer changes
  do not. A last-covered month alone does not prove a termination: retained ending
  evidence must support it. Family relationships identify the subscriber and dependent;
  relationship dates do not independently decide entitlement.</p>
  <p>Coverage checks distinguish initial backfill, stale or processing records, failed
  records, and ready records. An empty span list is not proof of no coverage while
  maintenance is incomplete. When <strong>Worker benefit coverage spans</strong> (or
  <strong>Trust WMB Terminate Events</strong>, for files that include endings) have
  stale or processing records, the check completes with a non-blocking warning showing
  how many records are stale and uses the last computed coverage spans while background
  maintenance catches up. That stale-maintenance warning is carried onto
  <strong>Generate</strong>, <strong>Results</strong>, and <strong>Deliver</strong>,
  and does not require exclusion acknowledgement on its own. If you need updated spans
  before sending, wait for scheduled maintenance to finish and select
  <strong>Check coverage again</strong>.</p>
  <p>The check and generation still stop rather than estimate dates when: the benefits
  component is disabled; <strong>Worker benefit coverage spans</strong> (or
  <strong>Trust WMB Terminate Events</strong>, when endings are enabled) does not have
  exactly one enabled configuration; any worker in the maintenance population is awaiting
  initial backfill; any maintenance record is in <strong>Error</strong> (failed) status;
  or an included
  member's coverage record has no usable computed span. Ask an administrator to verify
  <strong>Worker benefit coverage spans</strong> under denormalization settings.
  Backfill queues missing initial records; recompute processes stale records.
  Failed records need administrator review before rebuilding. Do not clear coverage
  or run eligibility scans to refresh this reading. Then select
  <strong>Check coverage again</strong>. Backfill queues work; it does not mean
  computation has finished. Maintenance activity alone does not require another check.
  Generation uses the latest usable computed spans available when read; later updates may not be reflected.</p>
  <p><strong>Saved failed coverage check</strong> shows a historical result and its
  recorded finish time (or start time for older checks), not current maintenance
  counts. Older checks without a timestamp say so. Refresh the relevant denorm
  detail page with <strong>Refresh counts</strong>. A pending or requeued WMB scan
  temporarily makes its prior summary unavailable. When it finishes, a changed
  termination or an affected inferred ending can queue new span work.
  <strong>Check coverage again</strong> starts a new read after a confirmed failure;
  once admitted, it replaces the old failure display with progress. A refused or
  unavailable admission does not erase the saved failure. A new check still refuses
  missing initial backfill, failed maintenance records, misconfigured maintenance,
  or any included member whose span has never been computed.</p>
  <p><strong>Coverage ending evidence needs correction</strong> is different from
  unfinished maintenance. An OK maintenance count means computation finished,
  not that every ending has consistent evidence. A
  <strong>termination-coverage-missing</strong> issue means a retained termination
  lacks coverage for the immediately preceding month. Ask an administrator to
  compare the original scan's previous-month evidence and the authoritative
  coverage history. A failed continuation can also delete current-month-only
  coverage; that alone does not prove a previous-month ending. An
  <strong>unsupported-termination</strong> issue means no current scan result for
  that month ends the benefit for the person. A person scanned in the same month
  by their own scan and by a subscriber's scan is supported when either result
  ends the benefit. Do not add coverage,
  delete events, run scans or repeatedly recompute just to pass the check.
  Historical inferred events require their own source-history review. Any
  approved repair must preserve scan evidence and be followed by a fresh check;
  a check never generates or delivers a file.</p>
  <p><strong>Coverage sources</strong> shows which coverage records a membership file
  leaves out, and why, before you generate it. Coverage conflicts when one person has
  more than one coverage record for the same benefit and month with a different
  subscriber or dependent source, or a different COBRA classification. Under the
  temporary exclusion rule, conflicting records are left out automatically, and an
  administrator can optionally choose one competing record for the current wizard run
  only as a fallback when omitting a person from a replacement file could cause a carrier
  to end their coverage. Equivalent same-family, same-class duplicates are not conflicts
  and need no action.</p>
  <p><strong>Warning:</strong> a member left out of a replacement membership file may
  have their coverage ended by the carrier. Review every entry under
  <strong>Excluded from this file</strong> before you continue. To keep a person in the
  file permanently, correct their underlying coverage records, then select
  <strong>Check coverage again</strong>. When a run-only fallback is needed under the
  temporary exclusion rule, select a candidate record on each conflict entry you want to
  resolve, enter an optional note on any entry, and select
  <strong>Use selected sources for this run</strong> to apply all selections together in
  one coverage re-check.</p>
  <ol>
    <li>Open <strong>Coverage sources</strong>. A coverage check starts in the background
    or reconnects to a check that is already running.</li>
    <li>Wait for the check to finish. Progress names the current stage; stages without a
    known total do not show a percentage.</li>
    <li>Review <strong>Excluded from this file</strong> and <strong>Warnings (not excluded)</strong>.
    Each entry names the person, benefit, coverage month, coverage record IDs, employer,
    subscriber or relationship source, COBRA classification and the reason.</li>
    <li>If you need a run-only fallback for one or more choosable conflicts (report-month,
    termination, ended-family, or supplemental conflicts), select one competing coverage
    record and optionally add a note on each conflict you want to resolve. Selections stay
    pending as you search, filter, or move between pages, and you can clear them with
    <strong>Discard selections</strong>. When ready, select
    <strong>Use selected sources for this run</strong> (showing how many sources you
    selected) to apply every pending choice together with one coverage re-check: only the
    chosen records are included in this file, competing records are left out, and if you
    chose a subscriber's own coverage record, dependents who were cascaded out only
    because of that subscriber conflict are restored automatically. If a subscriber is
    resolved to a dependent record instead of their own coverage, their dependents remain
    excluded.</li>
    <li>Review saved picks under <strong>Administrator-chosen coverage sources — this run only</strong>,
    which shows who chose each record, when, and any note. Use <strong>Change choice</strong>
    to pick another candidate or update the note, or <strong>Clear choice</strong> to
    return the conflict to <strong>Excluded from this file</strong>.</li>
    <li>For earlier conflicts that do not affect this file, expand
    <strong>Historical conflicts — no effect on this file</strong>. Its count includes
    all saved historical notices, even when the screen shows only the first entries.</li>
    <li>Select <strong>Download exclusion list</strong> (or <strong>Download coverage report (CSV)</strong>
    when choices are saved) if you need the complete list as a CSV file. The file contains
    personal information; handle it as you handle the carrier file.</li>
    <li>When any unresolved exclusion remains, tick the confirmation and select
    <strong>Acknowledge exclusion list</strong>. An administrator must do this before Generate.
    When all conflicts are resolved by choices and nothing remains excluded, no
    acknowledgement is needed.</li>
    <li>Select <strong>Next</strong> to reach Generate.</li>
  </ol>
  <p><strong>What each reason means</strong></p>
  <ul>
${REASON_ITEMS}
  </ul>
  <p><strong>Historical conflicts — no effect on this file</strong> is collapsed by
  default. These notices describe competing records earlier in uninterrupted coverage.
  A <strong>coverage run</strong> means that uninterrupted coverage period, not a file
  generation job. Matching-class evidence preserves the coverage start date and the member
  remains in the file under the exclusion rule. These notices require no acknowledgement;
  when nothing is excluded, you can continue to Generate. Other warnings and actual
  exclusions remain outside this section. The stricter conflict rule can still stop a
  check for historical conflicts; collapsing them does not relax validation.</p>
  <p>In Coverage sources, each entry links only three kinds of text. The person's name
  in the entry heading opens that worker's profile. Each coverage record ID opens the
  owning worker's <strong>Benefit History</strong>, scrolls to the exact record and
  highlights its ID. In the Source column, the named subscriber in a
  <strong>Dependent of</strong> row opens that saved worker. Benefit names and IDs, person
  IDs, employer names, IDs and Sirius IDs, and relationship IDs are plain text. Earlier
  manual source decisions follow the same rule: only person names and coverage record IDs
  are links. A deleted or missing record shows a not-found message rather than selecting
  a different record. Missing saved identities are not links. Links can be opened in
  another tab, retain destination access checks, and do not acknowledge exclusions,
  change records or generate a file. The same behavior applies to every carrier.</p>
  <p>Every step shows <strong>Provider/carrier</strong> above the step content: the saved
  file type (for example, SMF - Delta Dental Eligibility File) and the saved configuration
  name. Before a configuration is saved it reads <strong>No provider/carrier selected</strong>;
  choosing a radio option does not change it until you select
  <strong>Use This Configuration</strong>. A run whose file type is no longer available
  shows <strong>Unknown or unavailable carrier</strong> rather than another carrier.</p>
  <p>Warnings do not remove anyone from the file. Long lists show the first entries on
  screen with a search box, a reason filter and pages; the download always contains
  every entry. An hours-only file shows <strong>Not applicable</strong> and does not
  read coverage sources.</p>
  <p>Dependents whose family relationship or subscriber coverage is missing for the
  month are not excluded. They stop the check with a correction-required message that
  names the records, because the file cannot invent a subscriber for them.</p>
  <p>Excluding records is a <strong>temporary rule</strong> while existing dual coverage
  is corrected. It is controlled by one site-wide setting,
  <strong>EDI_EXCLUDE_CONFLICTING_COVERAGE</strong>, on the
  <a href="/config/env">environment variables</a> page, and is on unless an administrator
  turns it off. With the rule off, any conflict in the months a file uses, or earlier in
  a person's current coverage run, stops the check with a correction-required message
  naming the records, and nothing is excluded. The step states which rule applies, and
  each generated file records the rule it used.</p>
  <p>To see every remaining conflict across all benefits and months in one place, an
  administrator can run the <a href="/reports/report_trust_coverage_conflicts">Conflicting Coverage</a>
  report under Reports, Trust. Use it to finish the cleanup before the rule is turned off.</p>
  <p>The check, run-only source choices, the acknowledgement and the generated file never
  change coverage, relationship, employer, election, eligibility, maintained coverage-span,
  lifecycle event or S1 records. They do not authorize dual coverage or replace data
  cleanup. Exclusions and chosen sources apply only to this wizard run and never carry
  over automatically to another run. Choosing a source is refused when the strict conflict
  rule is in force (<strong>EDI_EXCLUDE_CONFLICTING_COVERAGE</strong> off), and is never
  available for missing family relationships or missing subscriber coverage.</p>
  <p>The acknowledgement names the exact exclusion list and applied choices on screen and
  records the administrator and the time. Saving or clearing a choice, changing underlying
  coverage records, changing Configuration or Parameters, or changing the conflict rule
  invalidates stale choices and prior acknowledgements. Generation reads coverage again:
  it stops if any saved choice became invalid or exclusions lack an exact acknowledgement.
  If final validation finds updated usable evidence, generation rebuilds the rows once and saves a warning.
  Old or partial output is not downloadable.</p>
  <p>Both excluded groups and administrator-chosen sources are saved with the generated
  file. <strong>Results</strong>, <strong>Deliver</strong>, and the downloaded coverage
  CSV report show how many coverage record groups were left out, the count for each reason,
  any administrator-chosen sources (with who chose each record, when, any note, and the
  run-only reminder), the rule, and the acknowledgement. Review them before sending.</p>
  <p>Only administrators with Providers EDI access can open this step or acknowledge a
  list. Acknowledgement, settings changes and generation cannot overlap with an active
  check. A failed check excludes and acknowledges nothing: resolve what the message
  names, then select <strong>Check coverage again</strong>. An unavailable status is not
  a failed or successful job: use <strong>Refresh status</strong> to reconnect. A missing
  or stale heartbeat does not authorize another run; ask an administrator to investigate
  interrupted work. Background work is not guaranteed to survive a server restart.
  Saving Parameters or Configuration clears the check, the acknowledgement and prior output.</p>
  <p>Coverage checks have resource and database-wait limits to protect other users.
  There is no limit on how long a whole check may take. Exceeding a limit fails the
  whole check; it never accepts a shortened population or partial evidence. The
  refusal includes the exceeded dimension, measured amount, limit, last phase and a
  reference. A phase beginning <strong>Final evidence validation</strong> means Generate
  refused while re-checking the evidence after building the file; no file is offered either way.
  The memory limits (<strong>heapBytes</strong> and <strong>rssBytes</strong>) compare memory
  still in use after the server reclaims temporary memory with a fixed share of the server's own
  memory ceiling, so a brief peak alone does not refuse a run. Give that reference and the wizard run to an administrator; the
  application server console logs contain matching EDI coverage resource entries, not
  the in-app log viewer. Do not repeatedly retry an unchanged oversized run.</p>
  <p>A database failure names the phase and a diagnostic reference instead of showing
  a database query. Give the reference and wizard run to an administrator; matching
  EDI coverage database diagnostics are in the application server console, not the
  in-app log viewer. Follow the message's guidance before selecting
  <strong>Check coverage again</strong>. A cancelled query may be a statement timeout
  or another cancellation; it does not prove lifecycle records are missing.
  A failed database read accepts no partial review and generates no file.</p>
  <p>Older runs that saved legacy manual source decisions show them under
  <strong>Earlier manual source decisions</strong>. They remain read-only and are never
  reactivated or applied when the run is generated again; regeneration uses the current
  rule and any run-scoped choices saved under the current workflow. No step on this page
  sends a carrier file except Deliver.</p>
  <p>Registered membership carrier serializers support generation with either,
  both or neither termination setting enabled. Enabled roles include qualifying
  ended people with their last-covered date in the carrier's existing end-date field.
  Existing status mappings, including blank fields, remain unchanged; no new
  termination codes are assigned. Generation support does not establish carrier
  acceptance of these field combinations. Confirm acceptance with the carrier before
  sending; date-format examples do not prove status-code or blank-field validity.
  Saving settings never sends a file or changes eligibility, COBRA or WMB inference.</p>`;

export const ediWizardTerminationHelp: SystemHelpEntry = {
  id: "system:edi-wizard-terminations",
  paths: ["/wizards/%"],
  audiences: ["admin"],
  wizardTypes: ["trust_provider_edi"],
  summary: "Review Trust Provider EDI termination settings, excluded coverage, and generated records before downloading or delivering carrier files.",
  details: `<h3>Purpose</h3><p>Manage a Trust Provider EDI file generation run from configuration and parameters through coverage checks, results review, and SFTP delivery.</p>
    <h3>Before you start</h3><p>Administrator access and Providers EDI are required. Delivery sends sensitive records to the configured carrier destination.</p>
    <h3>How to use this page</h3>
    ${ediTerminationGuidance}`,
};
