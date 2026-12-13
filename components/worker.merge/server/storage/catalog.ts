/**
 * Worker merge reference catalog.
 *
 * Every foreign key that points at `workers(id)` or `contacts(id)` must have
 * exactly one handling rule here. The engine reads the LIVE foreign-key
 * inventory from the database (pg_constraint) and refuses to preview a merge
 * when it finds a key that is not listed — a new table can therefore never be
 * silently cascaded away when the duplicate worker is deleted.
 *
 * Entries for optional-component tables that are absent from a deployment are
 * harmless: the engine only acts on keys that exist.
 *
 * Polymorphic references (entity_type/entity_id or context/entity pairs and
 * FK-less worker columns) cannot be discovered from the catalog of
 * constraints, so they are listed by hand in POLYMORPHIC_REFERENCES. Worker
 * and contact ids are UUIDs, so matching on the id value alone is exact.
 */

export type ReferenceTarget = "worker" | "contact";

/**
 * - repoint: move the rows to the kept worker/contact. Unique-key collisions
 *   use `collision` (default: block naming the table).
 * - derived: rows are computed from other data (denorm/scan output). They are
 *   not moved; they cascade with the duplicate and the kept worker is marked
 *   for recompute.
 * - block: any row on the duplicate refuses the merge (fix by hand).
 * - self: the worker's own contact link (handled by the contact phase).
 */
export type ReferenceAction = "repoint" | "derived" | "block" | "self";

/**
 * Collision handling for a repointed row that would violate a unique key on
 * the kept worker:
 * - block: refuse, naming the table (default).
 * - identical-drop: drop the duplicate's row when every non-id column is the
 *   same; otherwise refuse (worker_hours refusals name month and employer).
 * - same-day-drop: drop the duplicate's row and report it.
 * - drop: drop the duplicate's row silently-but-reported (bookmarks etc).
 * - scan-evidence: both workers were scanned for the same month. A duplicate
 *   row without a result (pending/failed) is dropped; a completed or running
 *   scan is evidence that cannot be consolidated, so it blocks.
 * - worker-id-type: both workers hold a `worker_ids` row of the same type.
 *   Identical values drop cleanly; differing ordinary IDs keep the kept
 *   worker's value and drop the duplicate's (saved in the audit snapshot);
 *   differing system SSN types keep the kept worker's row, drop the
 *   duplicate's (saved in the audit snapshot, masked to last 4 in notices),
 *   and open a direct Worker Identity Review item on the kept worker.
 */
export type CollisionPolicy =
  | "block"
  | "identical-drop"
  | "same-day-drop"
  | "drop"
  | "scan-evidence"
  | "worker-id-type";

export interface ReferenceRule {
  action: ReferenceAction;
  collision?: CollisionPolicy;
  /** Plain-language label for "What moves". */
  label: string;
  /** Kept-worker page where moved rows can be reviewed ({id} = kept worker). */
  link?: string;
  /** Message for action "block". */
  blockMessage?: string;
}

const W = "/workers/{id}";

export const FK_RULES: Record<string, ReferenceRule> = {
  // --- workers(id) ---
  "btu_territory_workers.worker_id": { action: "repoint", collision: "identical-drop", label: "Territory assignments" },
  "cardchecks.worker_id": { action: "repoint", label: "Card checks", link: `${W}/union/cardchecks` },
  "dispatch_job_fore.worker_id": { action: "repoint", collision: "identical-drop", label: "Dispatch job foreman assignments" },
  // Partial unique index enforces at most one accepted primary dispatch per worker;
  // two accepted primary dispatches must be reconciled by hand.
  "dispatches.worker_id": { action: "repoint", collision: "block", label: "Dispatches", link: `${W}/dispatch/list` },
  "edls_assignments.worker_id": { action: "repoint", collision: "same-day-drop", label: "EDLS assignments", link: `${W}/edls/assignments` },
  // Unique per (worker_id, year); conflicting pension annual summaries must be
  // reconciled by hand before merging.
  "gbhet_pension_annual_summary.worker_id": { action: "repoint", collision: "block", label: "Pension annual summaries" },
  "grievance_workers.worker_id": { action: "repoint", collision: "identical-drop", label: "Grievances", link: `${W}/grievances` },
  "ledger_payments.checkout_worker_id": {
    action: "block", label: "Online payment checkouts",
    blockMessage: "The duplicate worker started online payment checkouts. Ledger records are never moved by a merge; resolve them by hand first.",
  },
  "sitespecific_bao_cobra_cases.covered_person_worker_id": { action: "repoint", label: "COBRA cases (covered person)", link: `${W}/sitespecific/bao/cobra` },
  "sitespecific_bao_cobra_cases.subscriber_worker_id": { action: "repoint", label: "COBRA cases (subscriber)", link: `${W}/sitespecific/bao/cobra` },
  // Partial unique index allows at most one live Disability Credit month per
  // (worker_id, work_month_ymd); conflicting months must be reconciled by hand.
  "sitespecific_bao_dc_case_months.worker_id": { action: "repoint", collision: "block", label: "Disability Credit months", link: `${W}/sitespecific/bao/disability-credit` },
  "sitespecific_bao_dc_cases.worker_id": { action: "repoint", label: "Disability Credit cases", link: `${W}/sitespecific/bao/disability-credit` },
  "sitespecific_bao_dc_denial_letters.worker_id": { action: "repoint", label: "Disability Credit denial letters", link: `${W}/sitespecific/bao/disability-credit` },
  // Unique per (wizard_id, worker_id); financial withholding allocations must be
  // reconciled by hand if both workers appear in the same upload.
  "sitespecific_bao_withholding_allocations.worker_id": { action: "repoint", collision: "block", label: "Withholding allocations" },
  "sitespecific_btu_csg.worker_id": { action: "repoint", label: "CSG records" },
  "sitespecific_btu_political_worker_reps.worker_id": { action: "repoint", collision: "drop", label: "Political representatives" },
  // Unique per (job_id, worker_id); conflicting interview outcomes for the same
  // job must be resolved by hand.
  "sitespecific_t631_job_interviews.worker_id": { action: "repoint", collision: "block", label: "Job interviews" },
  "trust_benefit_eligibility_exemptions.subscriber_worker_id": { action: "repoint", label: "Benefit eligibility exemptions", link: `${W}/benefits/exemptions` },
  "trust_wmb.worker_id": { action: "repoint", collision: "identical-drop", label: "Monthly benefit eligibility", link: `${W}/benefits/history` },
  "trust_wmb_events.worker_id": { action: "repoint", collision: "identical-drop", label: "Benefit start/stop events", link: `${W}/benefits/history` },
  // Completed scan results are historical evidence (terminations and coverage
  // spans read them), not a disposable cache: they move with the worker.
  "trust_wmb_scan_queue.worker_id": { action: "repoint", collision: "scan-evidence", label: "Benefit scan results", link: `${W}/benefits/scan` },
  // At most one access token per worker; the kept worker keeps theirs and the
  // duplicate's token is dropped (saved in the merge audit snapshot).
  "worker_aat.worker_id": { action: "repoint", collision: "drop", label: "Access tokens" },
  "worker_badges_denorm.worker_id": { action: "derived", label: "Badges" },
  "worker_bans.worker_id": { action: "repoint", label: "Bans", link: `${W}/bans` },
  "worker_benefit_role_history_denorm.worker_id": { action: "derived", label: "Benefit role history" },
  "worker_certifications.worker_id": { action: "repoint", label: "Certifications", link: `${W}/certifications` },
  "worker_dispatch_asi.worker_id": { action: "repoint", collision: "identical-drop", label: "Dispatch ASI" },
  "worker_dispatch_department.worker_id": { action: "repoint", collision: "identical-drop", label: "Dispatch departments" },
  "worker_dispatch_dnc.worker_id": { action: "repoint", collision: "identical-drop", label: "Do-not-call entries" },
  "worker_dispatch_eba.worker_id": { action: "repoint", collision: "same-day-drop", label: "Employment availability days" },
  "worker_dispatch_elig_denorm.worker_id": { action: "derived", label: "Dispatch eligibility" },
  "worker_dispatch_hfe.worker_id": { action: "repoint", collision: "identical-drop", label: "Hold-for-employer entries" },
  "worker_dispatch_status.worker_id": { action: "repoint", collision: "identical-drop", label: "Dispatch status" },
  "worker_edls.worker_id": { action: "repoint", collision: "identical-drop", label: "EDLS settings" },
  "worker_employment_denorm.worker_id": { action: "derived", label: "Employment summary" },
  "worker_hours.worker_id": { action: "repoint", collision: "identical-drop", label: "Hours", link: `${W}/employment/monthly` },
  // Unique on both (type_id, value) across all workers and (worker_id, type_id)
  // per worker. Same-type collisions (employer Employee IDs or the four system
  // SSN types) are resolved by the dedicated worker-id-type policy.
  "worker_ids.worker_id": { action: "repoint", collision: "worker-id-type", label: "Worker IDs", link: `${W}/ids` },
  "worker_ssn_history.worker_id": { action: "repoint", label: "SSN change history", link: `${W}/ids` },
  "worker_identity_review.worker_id": { action: "repoint", label: "Worker identity review items" },
  "worker_msh.worker_id": { action: "repoint", collision: "identical-drop", label: "Member status history", link: `${W}/member-status` },
  "worker_msh_denorm.worker_id": { action: "derived", label: "Member status summary" },
  // Duplicate-matching side tables (rebuilt from the kept worker's SSN/name)
  // and "not a duplicate" decisions about the removed record: both cascade
  // with the duplicate. A decision about the removed record no longer
  // describes a live pair once it is merged away.
  "worker_ssn_keys.worker_id": { action: "derived", label: "Duplicate-matching SSN keys" },
  "worker_name_tokens.worker_id": { action: "derived", label: "Duplicate-matching name tokens" },
  "worker_match_index_state.worker_id": { action: "derived", label: "Duplicate-matching index state" },
  "worker_not_duplicate.worker_a_id": { action: "derived", label: "Not-a-duplicate decisions" },
  "worker_not_duplicate.worker_b_id": { action: "derived", label: "Not-a-duplicate decisions" },
  "worker_ratings.worker_id": { action: "repoint", collision: "identical-drop", label: "Ratings", link: `${W}/ratings` },
  "worker_relations.worker_1": { action: "repoint", label: "Relationships (from)", link: `${W}/relations` },
  "worker_relations.worker_2": { action: "repoint", label: "Relationships (to)", link: `${W}/relations` },
  "worker_skills.worker_id": { action: "repoint", collision: "identical-drop", label: "Skills", link: `${W}/skills` },
  "worker_steward_assignments.worker_id": { action: "repoint", collision: "identical-drop", label: "Steward assignments", link: `${W}/union/steward` },
  // Partial unique index enforces at most one active Time Off Sick record per
  // worker; two active records must be closed or reconciled by hand.
  "worker_tos.worker_id": { action: "repoint", collision: "block", label: "Time off sick", link: `${W}/employment/tos` },
  "worker_trust_elections.worker_id": { action: "repoint", label: "Benefit elections", link: `${W}/elections/list` },
  "worker_wsh.worker_id": { action: "repoint", label: "Work status history", link: `${W}/work-status` },
  "worker_wsh_denorm.worker_id": { action: "derived", label: "Work status summary" },

  // --- contacts(id) ---
  "workers.contact_id": { action: "self", label: "Worker contact" },
  "btu_territory_reps.contact_id": { action: "repoint", collision: "identical-drop", label: "Territory representative roles" },
  "bulk_participants.contact_id": { action: "repoint", collision: "drop", label: "Bulk message recipients" },
  // Unique per (medium, contact_id, send_key) when send_key is non-null; sent
  // message records with colliding idempotency keys are not silently deleted.
  "comm.contact_id": { action: "repoint", collision: "block", label: "Messages sent", link: `${W}/comm/history` },
  "contact_phone.contact_id": { action: "repoint", label: "Phone numbers", link: `${W}/phone-numbers` },
  "contact_postal.contact_id": { action: "repoint", label: "Addresses", link: `${W}/addresses` },
  // Aliases and preferred names. No unique key: both workers' names are kept.
  "contact_names.contact_id": { action: "repoint", label: "Aliases and preferred name" },
  "dispatch_job_employer_contacts.contact_id": {
    action: "block", label: "Dispatch job employer contacts",
    blockMessage: "The duplicate's contact is used as an employer contact on dispatch jobs. Resolve that by hand first.",
  },
  "employer_contacts.contact_id": {
    action: "block", label: "Employer contact roles",
    blockMessage: "The duplicate's contact is also an employer contact. Worker merge does not merge employer contacts; separate them by hand first.",
  },
  "event_participants.contact_id": { action: "repoint", label: "Event participation" },
  "facilities.contact_id": {
    action: "block", label: "Facilities",
    blockMessage: "The duplicate's contact is a facility contact. Resolve that by hand first.",
  },
  "grievances.employer_contact_id": {
    action: "block", label: "Grievance employer contacts",
    blockMessage: "The duplicate's contact is named as a grievance employer contact. Resolve that by hand first.",
  },
  "sitespecific_btu_regions.as_contact_id": { action: "repoint", label: "Region contacts" },
  "sitespecific_btu_regions.ol_contact_id": { action: "repoint", label: "Region contacts" },
  "sitespecific_btu_regions.ss_contact_id": { action: "repoint", label: "Region contacts" },
  "trust_provider_contacts.contact_id": {
    action: "block", label: "Provider contact roles",
    blockMessage: "The duplicate's contact is also a provider contact. Separate them by hand first.",
  },
};

/**
 * Hand-listed polymorphic / FK-less references. `column` holds a worker or
 * contact id (whichever `targets` says).
 *
 * - repoint: move to the kept id (optionally de-duplicating on `dedupeOn`).
 * - block: refuse while the duplicate has rows (ledger identity is permanent).
 * - delete: rows describe the deleted record itself (record history).
 * - denorm: computed rows; removed and the kept worker is marked stale.
 * - denorm-subject: computed rows naming the worker inside another record's
 *   output; that record is marked stale.
 * - keep-history: append-only history that keeps naming the old id.
 */
export interface PolymorphicReference {
  table: string;
  column: string;
  targets: ReferenceTarget[];
  action: "repoint" | "block" | "delete" | "denorm" | "denorm-subject" | "keep-history";
  label: string;
  link?: string;
  /** Extra columns that, together with `column`, identify a duplicate row. */
  dedupeOn?: string[];
  blockMessage?: string;
}

export const POLYMORPHIC_REFERENCES: PolymorphicReference[] = [
  { table: "bookmarks", column: "entity_id", targets: ["worker"], action: "repoint", label: "Bookmarks", dedupeOn: ["user_id", "entity_type"] },
  { table: "entity_notes", column: "entity_id", targets: ["worker", "contact"], action: "repoint", label: "Notes", link: `${W}/notes` },
  { table: "entity_files", column: "entity_id", targets: ["worker", "contact"], action: "repoint", label: "Files", link: `${W}/files` },
  { table: "files", column: "entity_id", targets: ["worker", "contact"], action: "repoint", label: "Stored files" },
  { table: "snapshots", column: "entity_id", targets: ["worker", "contact"], action: "repoint", label: "Snapshots" },
  { table: "wizards", column: "entity_id", targets: ["worker"], action: "repoint", label: "Wizards" },
  { table: "sitespecific_bao_cases", column: "entity_id", targets: ["worker"], action: "repoint", label: "Cases", link: `${W}/cases` },
  { table: "sitespecific_bao_dc_events", column: "worker_id", targets: ["worker"], action: "repoint", label: "Disability Credit events" },
  { table: "sitespecific_bao_premium_file_rows", column: "worker_id", targets: ["worker"], action: "repoint", label: "Premium file rows" },
  {
    table: "ledger_ea", column: "entity_id", targets: ["worker", "contact"], action: "block", label: "Ledger accounts",
    blockMessage: "The duplicate worker has ledger accounts. A ledger account's owner is permanent and a merge never changes the ledger; settle and move these by hand (for example by correcting entries onto the kept worker's account) before merging.",
  },
  {
    table: "ledger_paymentmethods", column: "entity_id", targets: ["worker", "contact"], action: "block", label: "Saved payment methods",
    blockMessage: "The duplicate worker has saved payment methods. Remove them (the worker can add them again on the kept record) before merging.",
  },
  {
    table: "ledger_gateway_customers", column: "entity_id", targets: ["worker", "contact"], action: "block", label: "Payment gateway customers",
    blockMessage: "The duplicate worker has a payment gateway customer record. Resolve it by hand before merging.",
  },
  { table: "entity_metadata", column: "entity_id", targets: ["worker", "contact"], action: "delete", label: "Record history metadata" },
  { table: "denorm", column: "entity_id", targets: ["worker"], action: "denorm", label: "Computed summaries" },
  { table: "denorm_span", column: "subject_id", targets: ["worker"], action: "denorm-subject", label: "Coverage spans" },
  { table: "denorm_issue", column: "subject_id", targets: ["worker"], action: "denorm-subject", label: "Coverage issues" },
  { table: "ebs_denorm", column: "subject_id", targets: ["worker"], action: "denorm-subject", label: "Scheduled reminders" },
  { table: "winston_logs", column: "host_entity_id", targets: ["worker", "contact"], action: "keep-history", label: "Activity log" },
];

export function fkKey(table: string, column: string): string {
  return `${table}.${column}`;
}
