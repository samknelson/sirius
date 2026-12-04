import { sql, relations } from "drizzle-orm";
import { foreignKey, pgTable, pgEnum, text, varchar, boolean, timestamp, date, primaryKey, jsonb, doublePrecision, integer, bigint, unique, serial, bigserial, index, uniqueIndex, numeric, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { onlinePaymentSettingsSchema } from "./ledger/online-payments";
import { isValidYmd, type Ymd } from "./utils/date";

export {
  DEFAULT_ONLINE_PAYMENT_SETTINGS,
  ONLINE_LEDGER_PAYMENT_TYPE_IDS,
  ONLINE_PAYMENT_AUTHORIZATION_VARIABLE,
  ONLINE_PAYMENT_METHOD_TYPES,
  ONLINE_PAYMENT_PAYER_TYPES,
  ledgerPaymentTypeIdForProviderMethod,
  onlinePaymentAuthorizationTextsSchema,
  onlinePaymentMethodTypeSchema,
  onlinePaymentPayerTypeSchema,
  onlinePaymentSettingsSchema,
  type OnlinePaymentAuthorizationTexts,
  type OnlinePaymentMethodType,
  type OnlinePaymentPayerType,
  type OnlinePaymentSettings,
} from "./ledger/online-payments";

export {
  optionsDispatchJobType,
  pluginConfigsDispatch,
  insertPluginConfigDispatchSchema,
  type InsertPluginConfigDispatch,
  type PluginConfigDispatch,
  dispatchJobs,
  dispatchJobStatusEnum,
  insertDispatchJobTypeSchema,
  insertDispatchJobSchema,
  dispatches,
  dispatchStatusEnum,
  insertDispatchSchema,
  workerDispatchStatus,
  workerDispatchStatusEnum,
  insertWorkerDispatchStatusSchema,
  workerDispatchEligDenorm,
  insertWorkerDispatchEligDenormSchema,
  dispatchJobEmployerContacts,
  insertDispatchJobEmployerContactSchema,
  type InsertDispatchJobEmployerContact,
  type DispatchJobEmployerContact,
  type DispatchJobStatus,
  type InsertDispatchJobType,
  type DispatchJobType,
  type InsertDispatchJob,
  type DispatchJob,
  type DispatchStatus,
  type InsertDispatch,
  type Dispatch,
  type WorkerDispatchStatusOption,
  type InsertWorkerDispatchStatus,
  type WorkerDispatchStatus,
  type InsertWorkerDispatchEligDenorm,
  type WorkerDispatchEligDenorm,
} from "./schema/dispatch/schema";

export {
  dispatchJobFore,
  insertDispatchJobForeSchema,
  type DispatchJobFore,
  type InsertDispatchJobFore,
} from "./schema/dispatch/fore-schema";

export {
  dispatchJobFacility,
  insertDispatchJobFacilitySchema,
  type DispatchJobFacility,
  type InsertDispatchJobFacility,
} from "./schema/dispatch/facility-schema";

export {
  dispatchJobEvent,
  insertDispatchJobEventSchema,
  type DispatchJobEvent,
  type InsertDispatchJobEvent,
} from "./schema/dispatch/bullpen-schema";

export {
  workerDispatchDepartment,
  dispatchJobDepartment,
  workerDispatchDepartmentPreferenceEnum,
  insertWorkerDispatchDepartmentSchema,
  insertDispatchJobDepartmentSchema,
  type WorkerDispatchDepartment,
  type InsertWorkerDispatchDepartment,
  type DispatchJobDepartment,
  type InsertDispatchJobDepartment,
  type WorkerDispatchDepartmentPreference,
} from "./schema/dispatch/department-schema";

export {
  workerDispatchDnc,
  dispatchWorkerDncTypeEnum,
  insertWorkerDispatchDncSchema,
  type DispatchWorkerDncType,
  type InsertWorkerDispatchDnc,
  type WorkerDispatchDnc,
} from "./schema/dispatch/dnc-schema";

export {
  workerDispatchHfe,
  insertWorkerDispatchHfeSchema,
  type InsertWorkerDispatchHfe,
  type WorkerDispatchHfe,
} from "./schema/dispatch/hfe-schema";

export {
  workerDispatchAsi,
  insertWorkerDispatchAsiSchema,
  type InsertWorkerDispatchAsi,
  type WorkerDispatchAsi,
} from "./schema/dispatch/asi-schema";

export {
  workerDispatchEba,
  insertWorkerDispatchEbaSchema,
  type InsertWorkerDispatchEba,
  type WorkerDispatchEba,
} from "./schema/dispatch/eba-schema";

export {
  dispatchJobGroups,
  insertDispatchJobGroupSchema,
  type InsertDispatchJobGroup,
  type DispatchJobGroup,
} from "./schema/dispatch/job-group-schema";

export {
  facilities,
  insertFacilitySchema,
  type InsertFacility,
  type Facility,
} from "./schema/facility/schema";

export {
  eligibilityPluginConfigSchema,
  jobTypeEligibilitySchema,
  type EligibilityPluginConfig,
  type JobTypeEligibility,
  type EligibilityPluginMetadata,
  type JobTypeData,
  jobTypePrimarySettingEnum,
  type JobTypePrimarySetting,
  jobTypeBullpenEnum,
  type JobTypeBullpenSetting,
  type DispatchJobData,
  type NotificationMedia,
  type PollPhaseStatus,
  type PollPhaseResult,
  type PollResult,
} from "./schema/dispatch/eligibility-config";

export {
  wsClients,
  wsClientStatusEnum,
  insertWsClientSchema,
  wsClientGrants,
  insertWsClientGrantSchema,
  wsClientCredentials,
  insertWsClientCredentialSchema,
  wsClientIpRules,
  insertWsClientIpRuleSchema,
  wsStats,
  insertWsStatsSchema,
  type WsClientStatus,
  type InsertWsClient,
  type WsClient,
  type InsertWsClientGrant,
  type WsClientGrant,
  type InsertWsClientCredential,
  type WsClientCredential,
  type InsertWsClientIpRule,
  type WsClientIpRule,
  type InsertWsStats,
  type WsStats,
} from "./schema/webservices/schema";

export {
  wcCache,
  wcCacheOutcomeEnum,
  insertWcCacheSchema,
  wcStats,
  insertWcStatsSchema,
  type WcCacheOutcome,
  type InsertWcCache,
  type WcCache,
  type InsertWcStats,
  type WcStats,
} from "./schema/webclient/schema";

// Session storage table for Replit Auth
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").notNull().unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  accountStatus: varchar("account_status").default("pending").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  /**
   * When the account last signed in. Behaviour, not provenance: it is not a
   * record of the account being changed, and nothing else records it.
   *
   * The account's own creation and last-changed stamps are NOT here — they
   * live in `entity_metadata`, which also names the person responsible. See
   * docs/provenance-columns.md.
   */
  lastLogin: timestamp("last_login"),
  /**
   * The person's own IANA time zone, or null when they have not chosen one.
   *
   * DISPLAY ONLY. Nothing stored anywhere is written in this zone — it decides
   * what a given viewer is shown and nothing else. Null does not mean "use the
   * system zone": it means "no explicit choice", which resolves to the
   * viewer's own runtime zone when site policy allows personal zones. See
   * resolveEffectiveTimeZone in shared/utils/timezone.ts, which is the only
   * place that decision is made.
   */
  timezone: varchar("timezone"),
  data: jsonb("data"),
});

export const authProviderTypeEnum = pgEnum("auth_provider_type", [
  "replit",
  "okta",
  "saml",
  "oauth",
  "local",
  "clerk",
]);

export const authIdentities = pgTable(
  "auth_identities",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: varchar("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerType: authProviderTypeEnum("provider_type").notNull(),
    externalId: varchar("external_id").notNull(),
    email: varchar("email"),
    displayName: varchar("display_name"),
    profileImageUrl: varchar("profile_image_url"),
    passwordHash: varchar("password_hash"),
    refreshToken: text("refresh_token"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").default(sql`now()`),
    updatedAt: timestamp("updated_at").default(sql`now()`),
    lastUsedAt: timestamp("last_used_at"),
  },
  (table) => [
    index("idx_auth_identities_user").on(table.userId),
    uniqueIndex("idx_auth_identities_provider_external_unique").on(
      table.providerType,
      table.externalId
    ),
  ]
);

export const authIdentitiesRelations = relations(authIdentities, ({ one }) => ({
  user: one(users, {
    fields: [authIdentities.userId],
    references: [users.id],
  }),
}));

export type AuthIdentity = typeof authIdentities.$inferSelect;
export type InsertAuthIdentity = typeof authIdentities.$inferInsert;
export type AuthProviderType = (typeof authProviderTypeEnum.enumValues)[number];

/** A role's own history lives in `entity_metadata`, not in a column here. */
export const roles = pgTable("roles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
});

export const userRoles = pgTable("user_roles", {
  userId: varchar("user_id").notNull(),
  roleId: varchar("role_id").notNull(),
  assignedAt: timestamp("assigned_at").default(sql`now()`).notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.roleId] }),
}));

export const rolePermissions = pgTable("role_permissions", {
  roleId: varchar("role_id").notNull(),
  permissionKey: text("permission_key").notNull(), // Changed from permissionId to permissionKey
  assignedAt: timestamp("assigned_at").default(sql`now()`).notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.roleId, table.permissionKey] }),
}));

export const contacts = pgTable("contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title"),
  given: text("given"),
  middle: text("middle"),
  family: text("family"),
  generational: text("generational"),
  credentials: text("credentials"),
  displayName: text("display_name").notNull(),
  email: text("email"),
  birthDate: date("birth_date"),
  gender: varchar("gender").references(() => optionsGender.id, { onDelete: 'set null' }),
  genderNota: text("gender_nota"),
  genderCalc: text("gender_calc"),
}, (table) => [
  // Case-insensitive uniqueness (migration 1125): two contacts must not hold
  // emails differing only by case — matches the S1 loaders' lower() dedupe.
  uniqueIndex("contacts_email_lower_unique").on(sql`lower(${table.email})`),
  index("contacts_worker_export_family_given_idx").on(table.family, table.given),
  index("contacts_worker_export_given_family_idx").on(table.given, table.family),
  // Duplicate-worker matching: the same-date-of-birth candidate block.
  index("contacts_birth_date_idx").on(table.birthDate),
]);

export const workers = pgTable("workers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  // The policy-aware database default returns NULL while S1/external is
  // authoritative.  It only advances the retained serial sequence after the
  // administrator deliberately enables the S2 allocation authority.
  siriusId: varchar("sirius_id").default(sql`worker_sirius_id_default()`).unique(),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  ssn: text("ssn").unique(),
  bargainingUnitId: varchar("bargaining_unit_id").references(() => bargainingUnits.id, { onDelete: 'set null' }),
  data: jsonb("data"),
}, (table) => [
  index("workers_contact_id_idx").on(table.contactId),
]);

/**
 * Duplicate-worker matching side tables (migration 1229). Derived data only:
 * rows are rewritten by `server/storage/workers/match-index.ts` whenever a
 * worker's SSN or name changes through storage, and the
 * `worker_match_index_sync` cron (re)indexes any worker whose
 * `worker_match_index_state.version` is missing or older than
 * WORKER_MATCH_CONFIG.indexVersion. Never edited by hand, never shown.
 *
 * `worker_ssn_keys` holds the nine "SSN with position k removed" keys
 * (`k:<8 digits>`) of a worker's valid SSN, so one-digit-off SSNs meet on
 * an equality lookup. `worker_name_tokens` holds the normalized name tokens.
 */
export const workerSsnKeys = pgTable("worker_ssn_keys", {
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  key: varchar("key").notNull(),
}, (table) => [
  primaryKey({ columns: [table.workerId, table.key] }),
  index("worker_ssn_keys_key_idx").on(table.key),
]);

export const workerNameTokens = pgTable("worker_name_tokens", {
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  token: varchar("token").notNull(),
}, (table) => [
  primaryKey({ columns: [table.workerId, table.token] }),
  index("worker_name_tokens_token_idx").on(table.token),
]);

export const workerMatchIndexState = pgTable("worker_match_index_state", {
  workerId: varchar("worker_id").primaryKey().references(() => workers.id, { onDelete: 'cascade' }),
  version: integer("version").notNull(),
});

/**
 * A pair of workers a person decided are NOT the same person. Stored in
 * canonical order (worker_a_id < worker_b_id) so a pair has one row; the
 * match library skips every pair listed here. Either worker's deletion
 * removes the row.
 */
export const workerNotDuplicate = pgTable("worker_not_duplicate", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workerAId: varchar("worker_a_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  workerBId: varchar("worker_b_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  decidedBy: varchar("decided_by").references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp("decided_at").default(sql`now()`).notNull(),
  note: text("note"),
}, (table) => [
  unique("worker_not_duplicate_pair_unique").on(table.workerAId, table.workerBId),
  index("worker_not_duplicate_worker_b_idx").on(table.workerBId),
  check("worker_not_duplicate_ordered_check", sql`${table.workerAId} < ${table.workerBId}`),
]);

/**
 * Names a contact is known by besides its legal name (duplicate-workers v2,
 * section 4). The legal name stays on `contacts` (given/middle/family); the
 * `legal` kind exists only so this table can later be swapped for a fuller
 * name model without a reshape. `alias` rows come from uploads whose SSN
 * matched but whose name differed (scenario D); `preferred` is at most one
 * name the worker goes by. `employer_id` names the employer that reported
 * the name. Alias tokens feed the duplicate-worker name index, so every
 * write here refreshes the index in the same transaction
 * (server/storage/contact-names.ts).
 *
 * No unique index on purpose: the storage dedupes by normalized name, and a
 * worker merge repoints rows freely (two identical aliases after a merge
 * are harmless).
 */
export const contactNames = pgTable("contact_names", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  given: text("given"),
  middle: text("middle"),
  family: text("family"),
  kind: varchar("kind").notNull(),
  source: varchar("source"),
  employerId: varchar("employer_id").references(() => employers.id, { onDelete: 'set null' }),
  firstSeen: timestamp("first_seen").default(sql`now()`).notNull(),
  lastSeen: timestamp("last_seen").default(sql`now()`).notNull(),
}, (table) => [
  index("contact_names_contact_id_idx").on(table.contactId),
]);

export type ContactName = typeof contactNames.$inferSelect;

/**
 * Every change of a worker's ACTUAL SSN (`workers.ssn`), written in the same
 * transaction as the change. `old_ssn`/`new_ssn` are full SSNs: staff-only,
 * never logged. `checked_by/at` record a staff spot-check of a documented
 * change (Recent SSN changes).
 */
export const workerSsnHistory = pgTable("worker_ssn_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  oldSsn: text("old_ssn"),
  newSsn: text("new_ssn"),
  changedBy: varchar("changed_by").references(() => users.id, { onDelete: 'set null' }),
  changedAt: timestamp("changed_at").default(sql`now()`).notNull(),
  employerId: varchar("employer_id").references(() => employers.id, { onDelete: 'set null' }),
  documentFileId: varchar("document_file_id").references(() => entityFiles.id, { onDelete: 'set null' }),
  reason: varchar("reason").notNull(),
  note: text("note"),
  checkedBy: varchar("checked_by").references(() => users.id, { onDelete: 'set null' }),
  checkedAt: timestamp("checked_at"),
}, (table) => [
  index("worker_ssn_history_worker_idx").on(table.workerId, table.changedAt),
  index("worker_ssn_history_changed_at_idx").on(table.changedAt),
]);

export type WorkerSsnHistory = typeof workerSsnHistory.$inferSelect;

export type WorkerNotDuplicate = typeof workerNotDuplicate.$inferSelect;

/**
 * Possible duplicate worker pairs found by the nightly
 * `worker_duplicate_scan` cron (migration 1230). One row per canonical
 * ordered pair (worker_a_id < worker_b_id). The scan upserts level/reasons
 * and moves last_seen; a pair that stops scoring is never deleted (its
 * last_seen simply stops advancing). Closing a pair sets status:
 * `merged` (the worker merge closes every open pair naming the removed
 * worker), `not_duplicate` (staff decision, also recorded in
 * worker_not_duplicate) or `worker_deleted` (a worker in the pair no longer
 * exists). The worker ids deliberately carry NO foreign key: closed pairs
 * outlive the merged/deleted worker as review history.
 */
export const workerDuplicateCandidates = pgTable("worker_duplicate_candidates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workerAId: varchar("worker_a_id").notNull(),
  workerBId: varchar("worker_b_id").notNull(),
  level: varchar("level").notNull(),
  reasons: jsonb("reasons").notNull().default(sql`'[]'::jsonb`),
  firstSeen: timestamp("first_seen").default(sql`now()`).notNull(),
  lastSeen: timestamp("last_seen").default(sql`now()`).notNull(),
  status: varchar("status").notNull().default("open"),
  closedAt: timestamp("closed_at"),
  closedBy: varchar("closed_by").references(() => users.id, { onDelete: 'set null' }),
  mergedIntoWorkerId: varchar("merged_into_worker_id"),
}, (table) => [
  unique("worker_duplicate_candidates_pair_unique").on(table.workerAId, table.workerBId),
  index("worker_duplicate_candidates_worker_b_idx").on(table.workerBId),
  index("worker_duplicate_candidates_status_idx").on(table.status, table.level, table.firstSeen),
  check("worker_duplicate_candidates_ordered_check", sql`${table.workerAId} < ${table.workerBId}`),
]);

export type WorkerDuplicateCandidate = typeof workerDuplicateCandidates.$inferSelect;

// Worker ban types — admin-configurable options rows. Each row names a ban
// type and selects (in data.pluginIds) which registered worker-ban plugins
// the type applies. `worker_bans.type` stores the id of one of these rows
// (soft reference — validated at the API layer, no FK).
export const optionsWorkerBanType = pgTable("options_worker_ban_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  siriusId: text("sirius_id").unique(),
  data: jsonb("data"),
});

/**
 * Note types (unified options kind `note-type`). `data.contextIds` holds the
 * note contexts a type applies to, validated against the note-context
 * registry (`server/services/entity-notes/registry.ts`) on save.
 */
export const optionsNoteType = pgTable("options_note_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  siriusId: text("sirius_id").unique(),
  data: jsonb("data"),
});

/**
 * File types (unified options kind `file-type`) — the notes list's twin for
 * attachments. `data.contextIds` holds the entity-file contexts a type
 * applies to, validated against the file-context registry
 * (`server/services/entity-files/registry.ts`) on save.
 *
 * Unlike a note's type, an attachment's type is OPTIONAL: `entity_files`
 * predates this list and an area with no types must still accept uploads.
 */
export const optionsFileType = pgTable("options_file_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  siriusId: text("sirius_id").unique(),
  data: jsonb("data"),
});

/**
 * Staff notes attached to a record.
 *
 * `context_id` / `entity_id` are a polymorphic pair (the house convention —
 * see `files`), so there is no FK to the parent: existence is checked at the
 * API layer against the note-context registry and orphans are swept by
 * the `entity_notes_orphan_sweep` cron. `context_id` names the registered note
 * context (worker, employer, …), the same spelling `entity_files` uses for
 * its contexts. `type_id` DOES have a real FK, on delete
 * restrict, so a note type in use cannot be deleted out from under its notes.
 */
export const entityNotes = pgTable("entity_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contextId: varchar("context_id").notNull(),
  entityId: varchar("entity_id").notNull(),
  typeId: varchar("type_id").notNull().references(() => optionsNoteType.id, { onDelete: 'restrict' }),
  subject: text("subject").notNull(),
  body: text("body"),
  data: jsonb("data"),
  timestamp: timestamp("timestamp").default(sql`now()`).notNull(),
  userId: varchar("user_id").references(() => users.id, { onDelete: 'set null' }),
}, (table) => [
  index("idx_entity_notes_entity").on(table.contextId, table.entityId),
  index("idx_entity_notes_type_id").on(table.typeId),
]);

export const workerBans = pgTable("worker_bans", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  type: varchar("type"),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date"),
  denormActive: boolean("denorm_active").default(true),
  message: text("message"),
  data: jsonb("data"),
});

export const employers = pgTable("employers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").unique(),
  name: text("name").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  typeId: varchar("type_id").references(() => optionsEmployerType.id, { onDelete: 'set null' }),
  industryId: varchar("industry_id").references(() => optionsIndustry.id, { onDelete: 'set null' }),
  denormPolicyId: varchar("denorm_policy_id").references(() => policies.id, { onDelete: 'set null' }),
  businessCalendarId: varchar("business_calendar_id"),
}, (table) => [
  foreignKey({
    name: "employers_business_calendar_id_fkey",
    columns: [table.businessCalendarId],
    foreignColumns: [businessCalendars.id],
  }).onDelete("set null"),
]);

export const policies = pgTable("policies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").notNull().unique(),
  name: text("name"),
  data: jsonb("data"),
});

export const bargainingUnits = pgTable("bargaining_units", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").notNull().unique(),
  name: text("name").notNull(),
  data: jsonb("data"),
});

/**
 * An employer's policy as of a date. `date` is the assignment's EFFECTIVE
 * date — business data, and the only date this table keeps.
 *
 * When an entry was recorded, and by whom, is provenance and lives in
 * `entity_metadata` like every other logged table's (the bespoke `created_at`
 * this table used to carry was retired by migrations 1096/1097). The history
 * page reads it from there, and so does the tiebreak that decides which of
 * two entries sharing an effective date is the employer's current policy.
 */
export const employerPolicyHistory = pgTable("employer_policy_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  date: date("date").notNull(),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  policyId: varchar("policy_id").notNull().references(() => policies.id, { onDelete: 'cascade' }),
  data: jsonb("data"),
});

export const employerContacts = pgTable("employer_contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  contactTypeId: varchar("contact_type_id"),
  // Relationship-specific job position (free text, e.g. "Director of Human
  // Resources"). Lives on the association, not the person: one contact can
  // hold a different position at each employer.
  position: text("position"),
}, (table) => [
  foreignKey({
    name: "employer_contacts_contact_type_id_options_employer_contact_type",
    columns: [table.contactTypeId],
    foreignColumns: [optionsEmployerContactType.id],
  }).onDelete("set null"),
]);

export const workerHours = pgTable("worker_hours", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  day: integer("day").notNull(),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  employmentStatusId: varchar("employment_status_id").notNull(),
  hours: doublePrecision("hours"),
  home: boolean("home").default(false).notNull(),
  jobTitle: text("job_title"),
}, (table) => ({
  // Declared in TABLE-column order with an explicit name (see trust_wmb's
  // constraint comment): drizzle-kit push introspects constraint columns in
  // table order, so any other declared order false-positives on db-push runs.
  uniqueWorkerEmployerYearMonthDay: unique("worker_hours_worker_id_employer_id_year_month_day_unique").on(table.year, table.month, table.day, table.workerId, table.employerId),
  fkEmploymentStatusId: foreignKey({
    name: "worker_hours_employment_status_id_options_employment_status_id_",
    columns: [table.employmentStatusId],
    foreignColumns: [optionsEmploymentStatus.id],
  }).onDelete("cascade"),
  // deriveHomeEmployerId (server/storage/worker-hours.ts) filters by
  // worker_id on every upsert; the unique constraint above leads with `year`,
  // so without this index each call seq-scans the whole table (measured on
  // the S1 hours load: 6.4M seq scans / 1.34T tuples read). Name matches the
  // index created live on the load target on 2026-08-10; migration 1121
  // creates it everywhere else.
  workerIdIdx: index("worker_hours_worker_id_idx").on(table.workerId),
}));

export const trustProviders = pgTable("trust_providers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  data: jsonb("data"),
});

export const trustProviderContacts = pgTable("trust_provider_contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  providerId: varchar("provider_id").notNull().references(() => trustProviders.id, { onDelete: 'cascade' }),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  contactTypeId: varchar("contact_type_id"),
  // Relationship-specific job position, same semantics as
  // employer_contacts.position.
  position: text("position"),
}, (table) => [
  foreignKey({
    name: "trust_provider_contacts_contact_type_id_options_trust_provider_",
    columns: [table.contactTypeId],
    foreignColumns: [optionsTrustProviderType.id],
  }).onDelete("set null"),
]);

export const trustBenefits = pgTable("trust_benefits", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").unique(),
  name: text("name").notNull(),
  benefitType: varchar("benefit_type").references(() => optionsTrustBenefitType.id, { onDelete: 'set null' }),
  colorOptionId: varchar("color_option_id").references(() => optionsColor.id, { onDelete: "restrict" }),
  showOnWorkerList: boolean("show_on_worker_list").default(true).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  description: text("description"),
  /**
   * Optional link to the trust provider that underwrites this benefit.
   * Used by provider premium accounting (e.g. the BAO premium charge
   * plugin) to know which provider account to post premiums to.
   */
  providerId: varchar("provider_id").references(() => trustProviders.id, { onDelete: 'set null' }),
});

export const trustWmb = pgTable("trust_wmb", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  benefitId: varchar("benefit_id").notNull().references(() => trustBenefits.id, { onDelete: 'cascade' }),
  // Which worker_relations row sourced this benefit. NULL = the worker's own
  // benefit (subscriber); set = the benefit came through a relationship
  // (dependent coverage via the subscriber's election). Declared WITHOUT a
  // drizzle-level .references() on purpose: worker_relations is owned by the
  // optional worker.relations component (may be absent from a deployment),
  // and importing its schema here would create a module cycle. The DB-level
  // FK (ON DELETE SET NULL) is added conditionally by core migration 1116
  // when the table exists; the startup drift gate does not compare FKs.
  sourceRelationId: varchar("source_relation_id"),
}, (table) => ({
  // Declared in TABLE-column order (month, year, worker, employer, benefit)
  // with an explicit name, on purpose. drizzle-kit push's diff is
  // column-order-sensitive, but its introspection returns constraint columns
  // in table order (its information_schema query has no ORDER BY on the
  // constraint ordinal). Declaring the constraint in any other order makes
  // every `ALLOW_DB_PUSH=1 npx tsx scripts/db-push.ts` run false-positive an
  // "add constraint" + interactive truncate prompt. The live DB constraint
  // remains (worker_id, employer_id, benefit_id, month, year) — the startup
  // drift gate compares column SETS (order-insensitive), so both orders are
  // accepted and no migration is needed. Do not "fix" this order back.
  uniqueWorkerEmployerBenefitMonthYear: unique("trust_wmb_worker_id_employer_id_benefit_id_month_year_unique").on(table.month, table.year, table.workerId, table.employerId, table.benefitId),
  coverageReadiness: index("trust_wmb_benefit_calendar_worker_idx").on(table.benefitId, table.year, table.month, table.workerId),
}));

// WMB Scan Status - tracks scan runs. Multiple runs may coexist for the same
// month/year (e.g. a full run plus a later employer-scoped run); each run
// carries a scope (all workers, or one employer).
export const trustWmbScanStatus = pgTable("trust_wmb_scan_status", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  scopeType: varchar("scope_type").notNull().default("all"), // all, employer
  scopeEmployerId: varchar("scope_employer_id").references(() => employers.id, { onDelete: 'cascade' }),
  status: varchar("status").notNull().default("queued"), // queued, running, completed, failed, stale
  totalQueued: integer("total_queued").notNull().default(0),
  processedSuccess: integer("processed_success").notNull().default(0),
  processedFailed: integer("processed_failed").notNull().default(0),
  benefitsStarted: integer("benefits_started").notNull().default(0),
  benefitsContinued: integer("benefits_continued").notNull().default(0),
  benefitsTerminated: integer("benefits_terminated").notNull().default(0),
  queuedAt: timestamp("queued_at").default(sql`now()`).notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  lastError: text("last_error"),
});

// WMB Scan Queue - tracks individual worker scan jobs
export const trustWmbScanQueue = pgTable("trust_wmb_scan_queue", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  statusId: varchar("status_id").notNull().references(() => trustWmbScanStatus.id, { onDelete: 'cascade' }),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  status: varchar("status").notNull().default("pending"), // pending, processing, success, failed, invalidated, skipped
  triggerSource: varchar("trigger_source").notNull().default("monthly_batch"), // monthly_batch, manual, worker_update
  resultSummary: jsonb("result_summary"),
  scheduledFor: timestamp("scheduled_for"),
  pickedAt: timestamp("picked_at"),
  completedAt: timestamp("completed_at"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
}, (table) => ({
  // A worker appears at most once per scan run; the same worker/month can
  // exist across multiple runs (full run + employer-scoped run).
  uniqueStatusWorker: unique().on(table.statusId, table.workerId),
  // Worker reads must not scan every run; keep the claim/remaining-run
  // indexes small by excluding terminal history (task 612).
  workerIdx: index("trust_wmb_scan_queue_worker_idx").on(table.workerId),
  dependentResultIdx: index("trust_wmb_scan_queue_dependent_result_idx")
    .using("gin", sql`(${table.resultSummary} -> 'people'::text)`),
  pendingClaimIdx: index("trust_wmb_scan_queue_pending_claim_idx")
    .on(table.scheduledFor.asc().nullsLast(), table.id.asc())
    .where(sql`(status)::text = 'pending'::text`),
  activeRunIdx: index("trust_wmb_scan_queue_active_run_idx").on(table.statusId)
    .where(sql`(status)::text = ANY (ARRAY['pending'::text, 'processing'::text])`),
}));

export const variables = pgTable("variables", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  value: jsonb("value").notNull(),
});

export const optionsGender = pgTable("options_gender", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  code: varchar("code").notNull().unique(),
  nota: boolean("nota").default(false).notNull(),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsWorkerIdType = pgTable("options_worker_id_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  sequence: integer("sequence").notNull().default(0),
  validator: text("validator"),
  data: jsonb("data"),
});

export const optionsTrustBenefitType = pgTable("options_trust_benefit_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsColor = pgTable("options_color", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  color: varchar("color").notNull(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
}, (table) => [
  unique("options_color_color_unique").on(table.color),
  check("options_color_color_format_check", sql`${table.color} ~ '^#[0-9A-Fa-f]{6}$'`),
]);

export const optionsLedgerPaymentType = pgTable("options_ledger_payment_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  currencyCode: varchar("currency_code", { length: 10 }).notNull().default("USD"),
  category: varchar("category", { length: 20 }).notNull().default("financial").$type<"financial" | "adjustment">(),
  direction: varchar("direction", { length: 6 }).notNull().default("credit").$type<"charge" | "credit">(),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
}, (table) => [
  check("options_ledger_payment_type_direction_check", sql`${table.direction} IN ('charge', 'credit')`),
]);

export const optionsEmployerContactType = pgTable("options_employer_contact_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  data: jsonb("data"),
});

export const optionsEmployerType = pgTable("options_employer_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsDepartment = pgTable("options_department", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  data: jsonb("data"),
});

export const optionsClassifications = pgTable("options_classifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  code: varchar("code", { length: 255 }).unique(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsIndustry = pgTable("options_industries", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  code: varchar("code", { length: 255 }).unique(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  data: jsonb("data"),
});

export const optionsWorkerWs = pgTable("options_worker_ws", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsWorkerMs = pgTable("options_worker_ms", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  code: varchar("code", { length: 255 }).unique(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  description: text("description"),
  industryId: varchar("industry_id").notNull().references(() => optionsIndustry.id),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsEmploymentStatus = pgTable("options_employment_status", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  code: varchar("code").notNull(),
  employed: boolean("employed").default(false).notNull(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsTrustProviderType = pgTable("options_trust_provider_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  data: jsonb("data"),
});

export const optionsCommTags = pgTable("options_comm_tags", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  data: jsonb("data"),
});

export const optionsEventType = pgTable("options_event_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").unique(),
  name: text("name").notNull(),
  description: text("description"),
  category: varchar("category").notNull().default("public"),
  config: jsonb("config"),
  data: jsonb("data"),
});

export const events = pgTable("events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  eventTypeId: varchar("event_type_id").notNull().references(() => optionsEventType.id, { onDelete: 'restrict' }),
  title: text("title").notNull(),
  description: text("description"),
  config: jsonb("config"),
  data: jsonb("data"),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
});

export const eventOccurrences = pgTable("event_occurrences", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  eventId: varchar("event_id").notNull().references(() => events.id, { onDelete: 'cascade' }),
  startAt: timestamp("start_at").notNull(),
  endAt: timestamp("end_at"),
  status: varchar("status").notNull().default("active"),
  notes: text("notes"),
  data: jsonb("data"),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
});

export const eventParticipants = pgTable("event_participants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  eventId: varchar("event_id").notNull().references(() => events.id, { onDelete: 'cascade' }),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  role: varchar("role").notNull(),
  status: varchar("status"),
  data: jsonb("data"),
  registeredAt: timestamp("registered_at").defaultNow(),
});

export const workerIds = pgTable("worker_ids", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  typeId: varchar("type_id").notNull().references(() => optionsWorkerIdType.id, { onDelete: 'cascade' }),
  value: text("value").notNull(),
  /**
   * Facts about a SYSTEM id type row (shared/worker-identity.ts
   * SystemWorkerIdData: alternate-tax-ID subtype, reporting employer/upload
   * row, when and why it was recorded). Ids and dates only; null on
   * ordinary ids.
   */
  data: jsonb("data"),
}, (table) => ({
  uniqueTypeValue: unique().on(table.typeId, table.value),
}));

export const workerWsh = pgTable("worker_wsh", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  date: date("date").notNull(),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  wsId: varchar("ws_id").notNull().references(() => optionsWorkerWs.id, { onDelete: 'cascade' }),
  data: jsonb("data"),
  /**
   * When the entry was made — kept as BUSINESS DATA, not as provenance.
   *
   * Unlike `worker_msh` below, this table has no unique constraint on
   * (worker_id, date), so a worker can hold two work-status entries for the
   * same effective date — a same-day correction. Which of the two is the
   * worker's CURRENT work status is decided by this column: the entry made
   * last wins (`getCurrentWorkStatusId`, the HTA inactivity scan). That answer
   * feeds the `worker_ws` denorm and, through it, dispatch eligibility, so the
   * ordering key has to be something the mutation itself writes — provenance
   * is maintained best-effort and off the caller's transaction, and a lost
   * provenance row must never be able to flip a worker's current status.
   *
   * See `docs/provenance-columns.md` (KEEP table). Its twin on `worker_msh`
   * was retired in migration 1099.
   */
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
});

export const workerMsh = pgTable("worker_msh", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  date: date("date").notNull(),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  msId: varchar("ms_id").notNull().references(() => optionsWorkerMs.id, { onDelete: 'cascade' }),
  industryId: varchar("industry_id").notNull().references(() => optionsIndustry.id, { onDelete: 'cascade' }),
  data: jsonb("data"),
  createdAt: timestamp("created_at").default(sql`now()`),
}, (table) => ({
  // Declared in TABLE-column order with an explicit name (see trust_wmb's
  // constraint comment): drizzle-kit push introspects constraint columns in
  // table order, so any other declared order false-positives on db-push runs.
  uniqueWorkerIndustryDate: unique("worker_msh_worker_id_industry_id_date_unique").on(table.date, table.workerId, table.industryId),
}));

export const contactPostal = pgTable("contact_postal", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  friendlyName: text("friendly_name"),
  street: text("street").notNull(),
  street2: text("street2"),
  city: text("city").notNull(),
  state: text("state").notNull(),
  postalCode: text("postal_code").notNull(),
  country: text("country").notNull(),
  isPrimary: boolean("is_primary").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  source: text("source").$type<'worker_self' | 'employer_feed' | 'admin' | 'import' | 'system'>().default('admin').notNull(),
  deliverabilityStatus: text("deliverability_status").$type<'unknown' | 'verified' | 'undeliverable' | 'vacant' | 'returned_mail'>().default('unknown').notNull(),
  lastVerifiedAt: timestamp("last_verified_at"),
  needsReview: boolean("needs_review").default(false).notNull(),
  validationResponse: jsonb("validation_response"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  accuracy: text("accuracy"),
}, (table) => ({
  chkSource: check(
    "chk_source",
    sql`${table.source} IN ('worker_self', 'employer_feed', 'admin', 'import', 'system')`
  ),
  chkDeliverabilityStatus: check(
    "chk_deliverability_status",
    sql`${table.deliverabilityStatus} IN ('unknown', 'verified', 'undeliverable', 'vacant', 'returned_mail')`
  ),
  idxContactId: index("idx_contact_postal_contact_id").on(table.contactId),
  idxContactPrimary: index("idx_contact_postal_contact_primary")
    .on(table.contactId, table.isPrimary)
    .where(sql`${table.isActive} = true`),
  idxNeedsReview: index("idx_contact_postal_needs_review")
    .on(table.needsReview)
    .where(sql`${table.needsReview} = true`),
}));

export const phoneNumbers = pgTable("contact_phone", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  friendlyName: text("friendly_name"),
  phoneNumber: text("phone_number").notNull(),
  isPrimary: boolean("is_primary").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  validationResponse: jsonb("validation_response"),
});

// When a bookmark was added, and by whom, is provenance: it lives in
// `entity_metadata`, written by storage logging (see
// `docs/provenance-columns.md`). The bookmark reads that date back through
// the storage layer's provenance join, which is also where its newest-first
// order comes from.
export const bookmarks = pgTable("bookmarks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  entityType: text("entity_type").notNull(),
  entityId: varchar("entity_id").notNull(),
});

export const ledgerPaymentMethods = pgTable("ledger_paymentmethods", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  entityType: text("entity_type").notNull(),
  entityId: varchar("entity_id").notNull(),
  paymentMethod: text("payment_method").notNull(),
  providerMethodRef: text("provider_method_ref"),
  consent: jsonb("consent"),
  // Required link to the wc-vendors plugin config this method belongs to.
  // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
  // than the polymorphic plugin_configs id. NOT NULL — a payment method is
  // unusable without knowing its gateway. ON DELETE RESTRICT prevents deleting
  // a gateway config that still has payment methods attached.
  gatewayConfigId: varchar("gateway_config_id").notNull(),
  // Generic, gateway-agnostic opaque settings blob.
  data: jsonb("data").default(sql`'{}'::jsonb`),
  isActive: boolean("is_active").default(true).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
}, (table) => [
  unique("ledger_paymentmethods_gateway_provider_unique").on(table.gatewayConfigId, table.providerMethodRef),
  foreignKey({
    name: "ledger_paymentmethods_gateway_config_id_fkey",
    columns: [table.gatewayConfigId],
    foreignColumns: [pluginConfigsWcVendors.id],
  }).onDelete("restrict"),
]);

// Per-(entity, gateway config) provider customer mapping. Replaces the old
// single `employers.stripe_customer_id` column so an entity can have a distinct
// provider customer reference per gateway config (e.g. two Stripe accounts).
export const ledgerGatewayCustomers = pgTable("ledger_gateway_customers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  entityType: text("entity_type").notNull(),
  entityId: varchar("entity_id").notNull(),
  // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
  // than the polymorphic plugin_configs base. ON DELETE RESTRICT mirrors the
  // payment-method link: a gateway config with customer mappings cannot be
  // deleted out from under them.
  gatewayConfigId: varchar("gateway_config_id").notNull(),
  // Opaque provider customer reference (e.g. Stripe `cus_...`).
  customerRef: text("customer_ref").notNull(),
  createdAt: timestamp("created_at").default(sql`now()`),
}, (table) => ({
  entityGatewayUnique: unique("ledger_gateway_customers_entity_gateway_unique").on(
    table.entityType,
    table.entityId,
    table.gatewayConfigId,
  ),
  fkGatewayConfigId: foreignKey({
    name: "ledger_gateway_customers_gateway_config_id_fkey",
    columns: [table.gatewayConfigId],
    foreignColumns: [pluginConfigsWcVendors.id],
  }).onDelete("restrict"),
}));

export const insertLedgerGatewayCustomerSchema = createInsertSchema(ledgerGatewayCustomers).omit({
  id: true,
  createdAt: true,
});
export type InsertLedgerGatewayCustomer = z.infer<typeof insertLedgerGatewayCustomerSchema>;
export type LedgerGatewayCustomer = typeof ledgerGatewayCustomers.$inferSelect;

export const ledgerAccounts = pgTable("ledger_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  currencyCode: text("currency_code").default('USD').notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  data: jsonb("data"),
  // Optional external identifier, unique when present. NULLs don't collide
  // under Postgres UNIQUE semantics, so any number of accounts may have none.
  siriusId: varchar("sirius_id").unique(),
  // Optional link to the wc-vendors plugin config this account uses. The
  // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
  // than the polymorphic plugin_configs base, and is ON DELETE SET NULL so
  // deleting the gateway config simply unlinks the account.
  gatewayConfigId: varchar("gateway_config_id"),
}, (table) => [
  foreignKey({
    name: "ledger_accounts_gateway_config_id_fkey",
    columns: [table.gatewayConfigId],
    foreignColumns: [pluginConfigsWcVendors.id],
  }).onDelete("set null"),
]);

export const ledgerPayments = pgTable("ledger_payments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").notNull().$type<'draft' | 'pending' | 'canceled' | 'cleared' | 'error'>(),
  allocated: boolean("allocated").notNull().default(false),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  paymentType: varchar("payment_type").notNull().references(() => optionsLedgerPaymentType.id),
  ledgerEaId: varchar("ledger_ea_id").notNull().references(() => ledgerEa.id),
  details: jsonb("details"),
  dateReceived: timestamp("date_received"),
  dateCleared: timestamp("date_cleared"),
  memo: text("memo"),
  checkoutState: text("checkout_state"),
  checkoutKey: text("checkout_key"),
  checkoutProviderRef: text("checkout_provider_ref"),
  checkoutGatewayId: varchar("checkout_gateway_id"),
  checkoutAccountId: varchar("checkout_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
  checkoutWorkerId: varchar("checkout_worker_id").references(() => workers.id, { onDelete: "restrict" }),
  checkoutCreatorId: varchar("checkout_creator_id").references(() => users.id, { onDelete: "restrict" }),
  checkoutMethodId: varchar("checkout_method_id"),
  checkoutCurrency: varchar("checkout_currency", { length: 10 }),
  checkoutData: jsonb("checkout_data"),
  checkoutCreatedAt: timestamp("checkout_created_at"),
  checkoutUpdatedAt: timestamp("checkout_updated_at"),
}, (table) => [
  foreignKey({
    name: "ledger_payments_checkout_gateway_fkey",
    columns: [table.checkoutGatewayId],
    foreignColumns: [pluginConfigsWcVendors.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "ledger_payments_checkout_method_fkey",
    columns: [table.checkoutMethodId],
    foreignColumns: [ledgerPaymentMethods.id],
  }).onDelete("restrict"),
  unique("ledger_payments_checkout_key_unique").on(table.checkoutKey),
  unique("ledger_payments_checkout_provider_unique").on(table.checkoutGatewayId, table.checkoutProviderRef),
  index("ledger_payments_checkout_recovery_idx").on(table.checkoutUpdatedAt, table.id),
  index("ledger_payments_checkout_ea_idx").on(table.ledgerEaId, table.checkoutState),
  check("ledger_payments_checkout_state_check", sql`${table.checkoutState} IS NULL OR ${table.checkoutState} IN ('created','requires_action','processing','succeeded','failed','canceled','expired')`),
]);
export const ledgerEa = pgTable("ledger_ea", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  accountId: varchar("account_id").notNull().references(() => ledgerAccounts.id),
  entityType: varchar("entity_type").notNull(),
  entityId: varchar("entity_id").notNull(),
  data: jsonb("data"),
}, (table) => ({
  uniqueAccountEntity: unique().on(table.accountId, table.entityId),
}));

export const ledger = pgTable("ledger", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  chargePlugin: varchar("charge_plugin").notNull(),
  chargePluginKey: varchar("charge_plugin_key").notNull(),
  chargePluginConfigId: varchar("charge_plugin_config_id"),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  eaId: varchar("ea_id").notNull().references(() => ledgerEa.id, { onDelete: 'restrict' }),
  referenceType: varchar("reference_type"),
  referenceId: varchar("reference_id"),
  date: timestamp("date"),
  memo: text("memo"),
  data: jsonb("data"),
  statementYmd: date("statement_ymd").notNull(),
}, (table) => ({
  uniqueChargePluginKey: unique().on(table.chargePlugin, table.chargePluginKey),
  // EE Contributions evaluates outstanding statement months per employee
  // account; keep the account predicate and statement-month grouping indexable.
  eaIdStatementYmdIdx: index("ledger_ea_id_statement_ymd_idx").on(table.eaId, table.statementYmd),
}));

export const wizards = pgTable("wizards", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  date: timestamp("date").default(sql`now()`).notNull(),
  type: varchar("type").notNull(),
  status: varchar("status").notNull(),
  currentStep: varchar("current_step"),
  entityId: varchar("entity_id"),
  data: jsonb("data"),
});

export const wizardEmployerMonthly = pgTable("wizard_employer_monthly", {
  wizardId: varchar("wizard_id").primaryKey().references(() => wizards.id, { onDelete: 'cascade' }),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
}, (table) => [
  index("idx_wizard_employer_monthly_period").on(table.year, table.month),
  index("idx_wizard_employer_monthly_employer").on(table.employerId),
]);

/**
 * Worker Identity Review (duplicate-workers v2, section 6): one decision per
 * flagged upload row for staff to confirm or change. Nothing here holds
 * hours: the row posted under `provisional` (or, in stop_and_resolve, the
 * upload waits — `employer_waiting`). `payload` is the uploaded row (full
 * SSN, name, DOB: staff-only, never logged). `scenario` is A/B/C/D, or
 * `new_worker` for a possible duplicate that is none of the four.
 * At most one OPEN item per (wizard, row). Replaces worker_match_review.
 */
export const workerIdentityReview = pgTable("worker_identity_review", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  scenario: varchar("scenario").notNull(),
  wizardId: varchar("wizard_id").references(() => wizards.id, { onDelete: 'cascade' }),
  rowIndex: integer("row_index"),
  employerId: varchar("employer_id").references(() => employers.id, { onDelete: 'set null' }),
  workerId: varchar("worker_id").references(() => workers.id, { onDelete: 'set null' }),
  payload: jsonb("payload").notNull(),
  provisional: jsonb("provisional").notNull(),
  status: varchar("status").notNull().default("open"),
  employerWaiting: boolean("employer_waiting").notNull().default(false),
  resolvedBy: varchar("resolved_by").references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp("resolved_at"),
  note: text("note"),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
}, (table) => [
  uniqueIndex("worker_identity_review_open_row_uniq")
    .on(table.wizardId, table.rowIndex)
    .where(sql`(status)::text = 'open'::text`),
  index("worker_identity_review_status_created_idx").on(table.status, table.createdAt),
  index("worker_identity_review_worker_idx").on(table.workerId),
]);

export type WorkerIdentityReview = typeof workerIdentityReview.$inferSelect;

export const wizardFeedMappings = pgTable("wizard_feed_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: varchar("type").notNull(),
  firstRowHash: varchar("first_row_hash").notNull(),
  mapping: jsonb("mapping").notNull(),
}, (table) => [
  index("idx_wizard_feed_mappings_user_type_hash").on(table.userId, table.type, table.firstRowHash),
]);

export const wizardEmploymentStatusMappings = pgTable("wizard_employment_status_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  sourceStatus: text("source_status").notNull(),
  targetStatusId: varchar("target_status_id").notNull(),
}, (table) => [
  unique("idx_wizard_esm_employer_source").on(table.employerId, table.sourceStatus),
  index("idx_wizard_esm_employer").on(table.employerId),
  foreignKey({
    name: "wizard_employment_status_mappings_target_status_id_options_empl",
    columns: [table.targetStatusId],
    foreignColumns: [optionsEmploymentStatus.id],
  }).onDelete("cascade"),
]);

export const wizardReportData = pgTable("wizard_report_data", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  wizardId: varchar("wizard_id").notNull().references(() => wizards.id, { onDelete: 'cascade' }),
  pk: varchar("pk").notNull(),
  data: jsonb("data"),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
}, (table) => [
  index("idx_wizard_report_data_wizard_id").on(table.wizardId),
  unique("idx_wizard_report_data_wizard_id_pk").on(table.wizardId, table.pk),
]);

export const files = pgTable("files", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  fileName: varchar("file_name").notNull(),
  storagePath: varchar("storage_path").notNull(),
  mimeType: varchar("mime_type"),
  size: integer("size").notNull(),
  uploadedBy: varchar("uploaded_by").notNull(),
  uploadedAt: timestamp("uploaded_at").default(sql`now()`).notNull(),
  entityType: varchar("entity_type"),
  entityId: varchar("entity_id"),
  // Which environment-defined filesystem (FILESYSTEMS env var) holds the
  // bytes. Pre-existing rows were backfilled to "legacy" by migration 1055.
  fileSystemId: varchar("file_system_id").notNull(),
  // live | missing | pending_delete — maintained by the consistency sweep.
  status: varchar("status").notNull().default('live'),
  metadata: jsonb("metadata"),
}, (table) => [
  unique("files_file_system_id_storage_path_unique").on(table.fileSystemId, table.storagePath),
]);

/**
 * File attachments for the generic entity-files framework.
 *
 * ONE shared table for every registered area (grievance, worker, employer,
 * trust provider, …): `context_id` names the registered context and
 * `entity_id` the record it hangs off. That pair is a soft reference — the
 * same polymorphic shape as `notes`, with no FK to the owning entity — so
 * registering a new area is a code registration plus operator config, never
 * a migration.
 *
 * `file_id` DOES have a real FK (cascade both ways in effect: deleting the
 * files row removes the attachment), and is UNIQUE — a files row belongs to
 * at most one attachment. `name` is the user-editable display name served on
 * download; `data` is freeform jsonb.
 *
 * `type_id` names an `options_file_type` row and is NULLABLE — an attachment
 * may have no type, and an area whose operator has created no types uploads
 * exactly as it did before the list existed. The FK is ON DELETE RESTRICT
 * (same as notes), so a type in use cannot be deleted out from under its
 * files.
 *
 * Every constraint and index is explicitly named because the startup drift
 * gate compares reflected definitions against these declarations.
 */
export const entityFiles = pgTable("entity_files", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contextId: varchar("context_id").notNull(),
  entityId: varchar("entity_id").notNull(),
  fileId: varchar("file_id").notNull(),
  typeId: varchar("type_id"),
  name: varchar("name", { length: 255 }).notNull(),
  data: jsonb("data"),
}, (table) => [
  foreignKey({
    name: "entity_files_file_id_files_id_fk",
    columns: [table.fileId],
    foreignColumns: [files.id],
  }).onDelete("cascade"),
  foreignKey({
    name: "entity_files_type_id_options_file_type_id_fk",
    columns: [table.typeId],
    foreignColumns: [optionsFileType.id],
  }).onDelete("restrict"),
  unique("entity_files_file_id_unique").on(table.fileId),
  index("idx_entity_files_entity").on(table.contextId, table.entityId),
  index("idx_entity_files_type_id").on(table.typeId),
]);

export const insertEntityFileSchema = createInsertSchema(entityFiles).omit({
  id: true,
});
export type EntityFile = typeof entityFiles.$inferSelect;
export type InsertEntityFile = z.infer<typeof insertEntityFileSchema>;

/**
 * One row of provenance per record, for every table whose storage module
 * emits audit logs. Maintained in-application by the storage logging
 * middleware (`server/storage/middleware/logging.ts`) — there is no database
 * trigger, and the contract is explicitly best effort.
 *
 * `entity_id` alone is unique: every id involved is a UUID, so the record's id
 * identifies it across the whole database. `table_name` says which table that
 * record lives in and never changes once written.
 *
 * `seq` is a second, sequential name for the record, assigned once at insert
 * and never reassigned: "entity #12345" permanently means one row in one
 * table. A record whose metadata row is deleted loses its seq with it.
 *
 * The `subrecord_modified_*` pair records activity on a record's children:
 * editing a phone number stamps the phone number's own row, and — because the
 * log entry names the contact as its host — the contact's subrecord pair.
 */
export const entityMetadata = pgTable("entity_metadata", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  seq: bigserial("seq", { mode: "number" }).notNull(),
  /** Number of successful application writes to this history row. */
  rev: integer("rev").notNull().default(1),
  /** Stable metadata context id whose registry declaration names the table. */
  contextId: varchar("context_id", { length: 255 }).notNull(),
  entityId: varchar("entity_id").notNull(),
  /** When the record was created, or when it was first observed. */
  createdDate: timestamp("created_date"),
  /** Only set when the creation itself was observed; null for a record we met mid-life. */
  createdBy: varchar("created_by"),
  modifiedDate: timestamp("modified_date"),
  modifiedBy: varchar("modified_by"),
  subrecordModifiedDate: timestamp("subrecord_modified_date"),
  subrecordModifiedBy: varchar("subrecord_modified_by"),
}, (table) => [
  foreignKey({
    name: "entity_metadata_created_by_users_id_fk",
    columns: [table.createdBy],
    foreignColumns: [users.id],
  }).onDelete("set null"),
  foreignKey({
    name: "entity_metadata_modified_by_users_id_fk",
    columns: [table.modifiedBy],
    foreignColumns: [users.id],
  }).onDelete("set null"),
  foreignKey({
    name: "entity_metadata_sub_modified_by_users_id_fk",
    columns: [table.subrecordModifiedBy],
    foreignColumns: [users.id],
  }).onDelete("set null"),
  unique("entity_metadata_seq_unique").on(table.seq),
  unique("entity_metadata_entity_id_unique").on(table.entityId),
  index("idx_entity_metadata_context_id").on(table.contextId),
]);

export type EntityMetadata = typeof entityMetadata.$inferSelect;

export const esigStatusEnum = pgEnum("esig_status", ["pending", "signed"]);
export const esigTypeEnum = pgEnum("esig_type", ["online", "offline", "upload"]);

export const esigs = pgTable("esigs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'restrict' }),
  status: esigStatusEnum("status").notNull().default("pending"),
  signedDate: timestamp("signed_date"),
  type: esigTypeEnum("type").notNull(),
  docFileId: varchar("doc_file_id").references(() => files.id, { onDelete: 'set null' }),
  docRender: text("doc_render"),
  docHash: text("doc_hash"),
  esig: jsonb("esig"),
  docType: text("doc_type"),
});

export const winstonLogs = pgTable("winston_logs", {
  id: serial("id").primaryKey(),
  level: varchar("level", { length: 20 }),
  message: text("message"),
  timestamp: timestamp("timestamp").default(sql`now()`),
  source: varchar("source", { length: 50 }),
  meta: jsonb("meta"),
  module: varchar("module", { length: 100 }),
  operation: varchar("operation", { length: 100 }),
  entityId: varchar("entity_id", { length: 255 }),
  hostEntityId: varchar("host_entity_id", { length: 255 }),
  description: text("description"),
  userId: varchar("user_id", { length: 255 }),
  userEmail: varchar("user_email", { length: 255 }),
  ipAddress: varchar("ip_address", { length: 45 }),
}, (table) => [
  index("idx_winston_logs_entity_id").on(table.entityId),
  index("idx_winston_logs_host_entity_id").on(table.hostEntityId),
  index("idx_winston_logs_module").on(table.module),
  index("idx_winston_logs_operation").on(table.operation),
  index("idx_winston_logs_user_id").on(table.userId),
]);

export type WinstonLog = typeof winstonLogs.$inferSelect;

export {
  cardcheckDefinitions,
  cardcheckStatusEnum,
  cardchecks,
  insertCardcheckDefinitionSchema,
  insertCardcheckSchema,
  type CardcheckDefinition,
  type InsertCardcheckDefinition,
  type Cardcheck,
  type InsertCardcheck,
} from "./schema/cardcheck/schema";

export {
  workerStewardAssignments,
  insertWorkerStewardAssignmentSchema,
  type WorkerStewardAssignment,
  type InsertWorkerStewardAssignment,
} from "./schema/worker/steward/schema";

export {
  sitespecificBtuCsg,
  insertBtuCsgSchema,
  type BtuCsgRecord,
  type InsertBtuCsgRecord,
  sitespecificBtuEmployerMap,
  insertBtuEmployerMapSchema,
  type BtuEmployerMap,
  type InsertBtuEmployerMap,
  btuTerritories,
  insertBtuTerritorySchema,
  type BtuTerritory,
  type InsertBtuTerritory,
  btuTerritoryReps,
  insertBtuTerritoryRepSchema,
  type BtuTerritoryRep,
  type InsertBtuTerritoryRep,
  btuTerritoryWorkers,
  insertBtuTerritoryWorkerSchema,
  type BtuTerritoryWorker,
  type InsertBtuTerritoryWorker,
  sitespecificBtuSchoolTypes,
  insertBtuSchoolTypeSchema,
  type BtuSchoolType,
  type InsertBtuSchoolType,
  sitespecificBtuRegions,
  insertBtuRegionSchema,
  type BtuRegion,
  type InsertBtuRegion,
  sitespecificBtuSchoolAttributes,
  insertBtuSchoolAttributesSchema,
  type BtuSchoolAttributes,
  type InsertBtuSchoolAttributes,
  btuScheduleItemSchema,
  type BtuScheduleItem,
} from "./schema/sitespecific/btu/schema";

export {
  bulkMediumEnum,
  bulkMessageStatusEnum,
  bulkMessages,
  insertBulkMessageSchema,
  type BulkMessage,
  type InsertBulkMessage,
  bulkMessagesEmail,
  insertBulkMessagesEmailSchema,
  type BulkMessagesEmail,
  type InsertBulkMessagesEmail,
  bulkMessagesSms,
  insertBulkMessagesSmsSchema,
  type BulkMessagesSms,
  type InsertBulkMessagesSms,
  bulkMessagesPostal,
  insertBulkMessagesPostalSchema,
  type BulkMessagesPostal,
  type InsertBulkMessagesPostal,
  bulkMessagesInapp,
  insertBulkMessagesInappSchema,
  type BulkMessagesInapp,
  type InsertBulkMessagesInapp,
  bulkParticipantStatusEnum,
  bulkParticipants,
  insertBulkParticipantSchema,
  type BulkParticipant,
  type InsertBulkParticipant,
} from "./schema/bulk/schema";

export {
  companies,
  insertCompanySchema,
  type Company,
  type InsertCompany,
  employerCompanies,
  insertEmployerCompanySchema,
  type EmployerCompany,
  type InsertEmployerCompany,
} from "./schema/employer/company-schema";

export {
  ledgerPaymentBatches,
  insertLedgerPaymentBatchSchema,
  type LedgerPaymentBatch,
  type InsertLedgerPaymentBatch,
  ledgerPaymentBatchAssignments,
  insertLedgerPaymentBatchAssignmentSchema,
  type LedgerPaymentBatchAssignment,
  type InsertLedgerPaymentBatchAssignment,
} from "./schema/ledger/payment-batch/schema";

export {
  sftpClientDestinations,
  insertSftpClientDestinationSchema,
  type SftpClientDestination,
  type InsertSftpClientDestination,
  sftpConnectionSchema,
  ftpConnectionSchema,
  connectionDataSchema,
  type ConnectionData,
  type SftpConnectionData,
  type FtpConnectionData,
  PROTOCOL_DEFAULTS,
} from "./schema/system/sftp-client-schema";

export {
  sessionHistory,
  insertSessionHistorySchema,
  type SessionHistory,
  type InsertSessionHistory,
} from "./schema/system/session-history-schema";

export {
  pluginConfigsTrustProviderEdi,
  insertPluginConfigTrustProviderEdiSchema,
  type PluginConfigTrustProviderEdi,
  type InsertPluginConfigTrustProviderEdi,
} from "./schema/trust/provider-edi-schema";

export {
  sitespecificBtuPoliticalOfficials,
  insertBtuPoliticalOfficialSchema,
  type BtuPoliticalOfficial,
  type InsertBtuPoliticalOfficial,
  sitespecificBtuPoliticalWorkerReps,
  insertBtuPoliticalWorkerRepSchema,
  type BtuPoliticalWorkerRep,
  type InsertBtuPoliticalWorkerRep,
  sitespecificBtuPoliticalDistrictCache,
  insertBtuPoliticalDistrictCacheSchema,
  type BtuPoliticalDistrictCache,
  type InsertBtuPoliticalDistrictCache,
} from "./schema/sitespecific/btu/political-schema";

export * from "./schema/sitespecific/gbhet-pension/schema";

export * from "./schema/sitespecific/bao/schema";

export {
  sitespecificFreemanCrewleads,
  insertFreemanCrewleadSchema,
  type FreemanCrewlead,
  type InsertFreemanCrewlead,
} from "./schema/sitespecific/freeman/schema";

export {
  sitespecificFreemanEdlsMigrate,
  insertFreemanEdlsMigrateSchema,
  type FreemanEdlsMigrateRow,
  type InsertFreemanEdlsMigrateRow,
} from "./schema/sitespecific/freeman/edls-migrate-schema";

export {
  optionsGrievanceStatus,
  insertOptionsGrievanceStatusSchema,
  type OptionsGrievanceStatus,
  type InsertOptionsGrievanceStatus,
  optionsGrievanceCategory,
  insertOptionsGrievanceCategorySchema,
  type OptionsGrievanceCategory,
  type InsertOptionsGrievanceCategory,
  optionsGrievanceSteps,
  insertOptionsGrievanceStepsSchema,
  type OptionsGrievanceStep,
  type InsertOptionsGrievanceStep,
  optionsGrievanceComplaints,
  insertOptionsGrievanceComplaintSchema,
  type OptionsGrievanceComplaint,
  type InsertOptionsGrievanceComplaint,
  optionsGrievanceRemedies,
  insertOptionsGrievanceRemedySchema,
  type OptionsGrievanceRemedy,
  type InsertOptionsGrievanceRemedy,
  optionsGrievanceRoles,
  insertOptionsGrievanceRoleSchema,
  type OptionsGrievanceRole,
  type InsertOptionsGrievanceRole,
  grievances,
  insertGrievanceSchema,
  GRIEVANCE_CARDINALITIES,
  type GrievanceCardinality,
  type Grievance,
  type InsertGrievance,
  grievanceWorkers,
  insertGrievanceWorkerSchema,
  type GrievanceWorker,
  type InsertGrievanceWorker,
  grievanceEmployers,
  insertGrievanceEmployerSchema,
  type GrievanceEmployer,
  type InsertGrievanceEmployer,
  grievanceUsers,
  insertGrievanceUserSchema,
  type GrievanceUser,
  type InsertGrievanceUser,
  grievanceComplaints,
  insertGrievanceComplaintSchema,
  type GrievanceComplaint,
  type InsertGrievanceComplaint,
  grievanceRemedies,
  insertGrievanceRemedySchema,
  type GrievanceRemedy,
  type InsertGrievanceRemedy,
  grievanceStepsDenorm,
  insertGrievanceStepsDenormSchema,
  type GrievanceStepsDenorm,
  type InsertGrievanceStepsDenorm,
  GRIEVANCE_TIMELINE_DAY_TYPES,
  type GrievanceTimelineDayType,
  grievanceTimelineTemplates,
  insertGrievanceTimelineTemplateSchema,
  type GrievanceTimelineTemplate,
  type InsertGrievanceTimelineTemplate,
  grievanceTimelineTemplateSteps,
  insertGrievanceTimelineTemplateStepSchema,
  type GrievanceTimelineTemplateStep,
  type InsertGrievanceTimelineTemplateStep,
  grievanceNameDenorm,
  insertGrievanceNameDenormSchema,
  type GrievanceNameDenorm,
  type InsertGrievanceNameDenorm,
  grievanceStatusHistory,
  insertGrievanceStatusHistorySchema,
  type GrievanceStatusHistory,
  type InsertGrievanceStatusHistory,
  grievanceTimelineAdjustmentSchema,
  type GrievanceTimelineAdjustment,
  TIMELINE_ADJUSTMENT_DATA_KEY,
  readTimelineAdjustment,
} from "./schema/grievance/schema";

export {
  optionsGrievanceSettlementType,
  insertOptionsGrievanceSettlementTypeSchema,
  type OptionsGrievanceSettlementType,
  type InsertOptionsGrievanceSettlementType,
  grievanceSettlements,
  insertGrievanceSettlementSchema,
  type GrievanceSettlement,
  type InsertGrievanceSettlement,
} from "./schema/grievance/settlement-schema";

export {
  grievanceContractSections,
  insertGrievanceContractSectionSchema,
  type GrievanceContractSection,
  type InsertGrievanceContractSection,
  grievanceContracts,
  insertGrievanceContractSchema,
  type GrievanceContract,
  type InsertGrievanceContract,
} from "./schema/grievance/contract-schema";

export {
  contracts,
  insertContractSchema,
  type Contract,
  type InsertContract,
  contractArticles,
  insertContractArticleSchema,
  type ContractArticle,
  type InsertContractArticle,
  contractSections,
  insertContractSectionSchema,
  type ContractSection,
  type InsertContractSection,
} from "./schema/contract/schema";

export {
  optionsSkills,
  insertOptionsSkillsSchema,
  type OptionsSkill,
  type InsertOptionsSkill,
  workerSkills,
  insertWorkerSkillsSchema,
  type WorkerSkill,
  type InsertWorkerSkill,
} from "./schema/worker/skills/schema";

export {
  optionsWorkerBadgeTypes,
  insertOptionsWorkerBadgeTypeSchema,
  workerBadgesDenorm,
  insertWorkerBadgeDenormSchema,
  type WorkerBadgeType,
  type InsertWorkerBadgeType,
  type WorkerBadgeDenorm,
  type InsertWorkerBadgeDenorm,
} from "./schema/worker/badges/schema";

export {
  optionsCertifications,
  insertOptionsCertificationsSchema,
  type OptionsCertification,
  type InsertOptionsCertification,
  workerCertificationStatusEnum,
  workerCertifications,
  insertWorkerCertificationSchema,
  type WorkerCertification,
  type InsertWorkerCertification,
} from "./schema/worker/certifications/schema";

export {
  optionsWorkerRatings,
  insertOptionsWorkerRatingsSchema,
  type OptionsWorkerRating,
  type InsertOptionsWorkerRating,
  workerRatings,
  insertWorkerRatingsSchema,
  type WorkerRating,
  type InsertWorkerRating,
} from "./schema/worker/ratings/schema";

export {
  workerTos,
  insertWorkerTosSchema,
  type WorkerTos,
  type InsertWorkerTos,
} from "./schema/worker/tos/schema";

export {
  workerAat,
  insertWorkerAatSchema,
  type WorkerAat,
  type InsertWorkerAat,
} from "./schema/worker/aat/schema";

export {
  optionsWorkerRelationType,
  insertOptionsWorkerRelationTypeSchema,
  type OptionsWorkerRelationType,
  type InsertOptionsWorkerRelationType,
  workerRelations,
  insertWorkerRelationSchema,
  type WorkerRelation,
  type InsertWorkerRelation,
} from "./schema/worker/relations/schema";

export {
  openEnrollmentWindows,
  insertOpenEnrollmentWindowSchema,
  createOpenEnrollmentWindowRequestSchema,
  updateOpenEnrollmentWindowRequestSchema,
  type OpenEnrollmentWindow,
  type InsertOpenEnrollmentWindow,
  type CreateOpenEnrollmentWindowRequest,
  type UpdateOpenEnrollmentWindowRequest,
} from "./schema/sitespecific/bao/schema";

export {
  workerTrustElections,
  insertWorkerTrustElectionSchema,
  createWorkerTrustElectionRequestSchema,
  updateWorkerTrustElectionRequestSchema,
  ENROLLMENT_TYPES,
  type EnrollmentType,
  type WorkerTrustElection,
  type WorkerTrustElectionView,
  type InsertWorkerTrustElection,
  type CreateWorkerTrustElectionRequest,
  type UpdateWorkerTrustElectionRequest,
} from "./schema/trust/elections-schema";

export {
  trustBenefitEligibilityExemptions,
  insertTrustBenefitEligibilityExemptionSchema,
  createTrustBenefitEligibilityExemptionRequestSchema,
  updateTrustBenefitEligibilityExemptionRequestSchema,
  TRUST_EXEMPTION_SOURCE_BAO_APPEAL,
   TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION,
  trustBenefitEligibilityExemptionSourceSchema,
  trustBenefitEligibilityExemptionDataFor,
  readTrustBenefitEligibilityExemptionSource,
  type TrustBenefitEligibilityExemption,
  type InsertTrustBenefitEligibilityExemption,
  type TrustBenefitEligibilityExemptionSource,
  type TrustBenefitEligibilityExemptionView,
  type CreateTrustBenefitEligibilityExemptionRequest,
  type UpdateTrustBenefitEligibilityExemptionRequest,
} from "./schema/trust/eligibility-exemptions-schema";

export {
  edlsSheets,
  edlsSheetStatusEnum,
  insertEdlsSheetsSchema,
  type EdlsSheet,
  type EdlsSheetStatus,
  type InsertEdlsSheet,
  edlsCrews,
  insertEdlsCrewsSchema,
  type EdlsCrew,
  type InsertEdlsCrew,
  edlsAssignments,
  insertEdlsAssignmentsSchema,
  updateAssignmentExtraSchema,
  type EdlsAssignment,
  type InsertEdlsAssignment,
  type AssignmentExtra,
  type UpdateAssignmentExtra,
  optionsEdlsTasks,
  insertEdlsTaskSchema,
  type EdlsTask,
  type InsertEdlsTask,
  optionsEdlsShowStatus,
  insertEdlsShowStatusSchema,
  type EdlsShowStatus,
  type InsertEdlsShowStatus,
  workerEdls,
  insertWorkerEdlsSchema,
  type WorkerEdls,
  type InsertWorkerEdls,
} from "./schema/edls/schema";

// Zod schemas for validation
export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
});

// For Replit Auth upsert operations
export const upsertUserSchema = createInsertSchema(users).omit({
  lastLogin: true,
  isActive: true,
});

// For admin user creation (email-based provisioning)
export const createUserSchema = z.object({
  email: z.string().email("Valid email is required"),
  firstName: z.string().optional().nullable(),
  lastName: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const insertRoleSchema = createInsertSchema(roles).omit({
  id: true,
});

export const insertContactSchema = createInsertSchema(contacts).omit({
  id: true,
});

export const insertWorkerSchema = createInsertSchema(workers).omit({
  id: true,
  contactId: true, // Contact will be managed automatically
  data: true, // Generic JSON blob; written only through dedicated storage methods
});

export const insertWorkerBanSchema = createInsertSchema(workerBans).omit({
  id: true,
  denormActive: true, // Auto-calculated based on end_date
}).extend({
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional().nullable(),
  // Stores the id of an options_worker_ban_type row (soft reference,
  // validated at the API layer against the configured ban types).
  type: z.string().optional().nullable(),
});

export const insertEntityNoteSchema = createInsertSchema(entityNotes).omit({
  id: true,
  timestamp: true,
}).extend({
  body: z.string().optional().nullable(),
  data: z.record(z.unknown()).optional().nullable(),
  userId: z.string().optional().nullable(),
});

export const insertEmployerSchema = createInsertSchema(employers).omit({
  id: true,
});

export const insertPolicySchema = createInsertSchema(policies).omit({
  id: true,
});

export const insertBargainingUnitSchema = createInsertSchema(bargainingUnits).omit({
  id: true,
});

export const insertEmployerContactSchema = createInsertSchema(employerContacts).omit({
  id: true,
});

export const insertTrustProviderContactSchema = createInsertSchema(trustProviderContacts).omit({
  id: true,
});

export const insertWorkerHoursSchema = createInsertSchema(workerHours).omit({
  id: true,
}).refine((data) => {
  // Validate day is within 1-31
  if (data.day < 1 || data.day > 31) {
    return false;
  }
  
  // Validate day against the actual days in the month
  const daysInMonth = new Date(data.year, data.month, 0).getDate();
  return data.day <= daysInMonth;
}, {
  message: "Invalid day for the specified month and year",
  path: ["day"],
});

export const insertTrustProviderSchema = createInsertSchema(trustProviders).omit({
  id: true,
});

export const insertTrustBenefitSchema = createInsertSchema(trustBenefits).omit({
  id: true,
});

export const insertOptionsColorSchema = createInsertSchema(optionsColor).omit({
  id: true,
});

export const insertTrustWmbSchema = createInsertSchema(trustWmb).omit({
  id: true,
});

export const insertTrustWmbScanStatusSchema = createInsertSchema(trustWmbScanStatus).omit({
  id: true,
  queuedAt: true,
});

export const insertTrustWmbScanQueueSchema = createInsertSchema(trustWmbScanQueue).omit({
  id: true,
});

export const insertVariableSchema = createInsertSchema(variables).omit({
  id: true,
});

export const insertContactPostalSchema = createInsertSchema(contactPostal, {
  street2: z.string().nullable().transform(value => value?.trim() || null).optional(),
  source: z.enum(['worker_self', 'employer_feed', 'admin', 'import', 'system']).optional(),
  deliverabilityStatus: z.enum(['unknown', 'verified', 'undeliverable', 'vacant', 'returned_mail']).optional(),
}).omit({
  id: true,
});

export const insertPhoneNumberSchema = createInsertSchema(phoneNumbers).omit({
  id: true,
});

export const insertBookmarkSchema = createInsertSchema(bookmarks).omit({
  id: true,
});

export const insertLedgerPaymentMethodSchema = createInsertSchema(ledgerPaymentMethods).omit({
  id: true,
});

export const ledgerAccountDataSchema = z.object({
  onlinePayments: onlinePaymentSettingsSchema.optional(),
  invoicesEnabled: z.boolean().optional(),
  invoiceHeader: z.string().optional(),
  invoiceFooter: z.string().optional(),
}).strict();

export const insertLedgerAccountSchema = createInsertSchema(ledgerAccounts).omit({
  id: true,
}).extend({
  data: ledgerAccountDataSchema.optional().nullable(),
  // Blank means absent. An empty string is a real value to Postgres, so
  // without this the SECOND account saved with an empty Sirius ID box would
  // collide with the first under the unique constraint.
  siriusId: z.string().trim().nullish().transform((v) => (v ? v : null)).optional(),
});

export const insertLedgerPaymentSchema = createInsertSchema(ledgerPayments).omit({
  id: true,
  checkoutState: true, checkoutKey: true, checkoutProviderRef: true, checkoutGatewayId: true,
  checkoutAccountId: true, checkoutWorkerId: true, checkoutCreatorId: true, checkoutMethodId: true,
  checkoutCurrency: true, checkoutData: true, checkoutCreatedAt: true, checkoutUpdatedAt: true,
});

export const insertLedgerEaSchema = createInsertSchema(ledgerEa).omit({
  id: true,
});

// Identity fields in update payloads are compatibility assertions, never edits.
export const updateLedgerEaSchema = insertLedgerEaSchema.partial();
export const updateLedgerAccountSchema = insertLedgerAccountSchema.partial();
export type UpdateLedgerEa = z.infer<typeof updateLedgerEaSchema>;
export type UpdateLedgerAccount = z.infer<typeof updateLedgerAccountSchema>;

export type InsertLedgerEa = z.infer<typeof insertLedgerEaSchema>;
export type SelectLedgerEa = typeof ledgerEa.$inferSelect;

export const insertLedgerSchema = createInsertSchema(ledger, {
  date: z.coerce.date().nullish(),
}).omit({
  id: true,
}).extend({
  // statementYmd may be derived from `date` by the storage layer when omitted.
  statementYmd: z.string().refine(isValidYmd, { message: "statementYmd must be YYYY-MM-DD" }).optional() as z.ZodType<Ymd | undefined>,
});

export type InsertLedger = z.infer<typeof insertLedgerSchema>;
export type Ledger = typeof ledger.$inferSelect;

export const insertWizardSchema = createInsertSchema(wizards).omit({
  id: true,
  date: true,
});

export const insertWizardEmployerMonthlySchema = createInsertSchema(wizardEmployerMonthly);

export const insertWizardFeedMappingSchema = createInsertSchema(wizardFeedMappings).omit({
  id: true,
});

export const insertWizardEmploymentStatusMappingSchema = createInsertSchema(wizardEmploymentStatusMappings).omit({
  id: true,
});

export const insertWizardReportDataSchema = createInsertSchema(wizardReportData).omit({
  id: true,
  createdAt: true,
});

export const insertGenderOptionSchema = createInsertSchema(optionsGender).omit({
  id: true,
});

export const insertWorkerIdTypeSchema = createInsertSchema(optionsWorkerIdType).omit({
  id: true,
});

export const insertWorkerIdSchema = createInsertSchema(workerIds).omit({
  id: true,
});

export const insertWorkerWshSchema = createInsertSchema(workerWsh).omit({
  id: true,
});

export const insertWorkerMshSchema = createInsertSchema(workerMsh).omit({
  id: true,
});

export const insertEmployerPolicyHistorySchema = createInsertSchema(employerPolicyHistory).omit({
  id: true,
});

export const insertTrustBenefitTypeSchema = createInsertSchema(optionsTrustBenefitType).omit({
  id: true,
});

export const insertLedgerPaymentTypeSchema = createInsertSchema(optionsLedgerPaymentType, {
  direction: z.enum(["charge", "credit"]),
}).omit({
  id: true,
});

export const insertEmployerContactTypeSchema = createInsertSchema(optionsEmployerContactType).omit({
  id: true,
});

export const insertEmployerTypeSchema = createInsertSchema(optionsEmployerType).omit({
  id: true,
});

export const insertDepartmentSchema = createInsertSchema(optionsDepartment).omit({
  id: true,
});

export const insertClassificationSchema = createInsertSchema(optionsClassifications).omit({
  id: true,
}).extend({
  name: z.string().trim().min(1, "Name is required"),
  code: z.string().trim().nullable().optional(),
  siriusId: z.string().trim().nullable().optional(),
  data: z.record(z.unknown()).nullable().optional(),
});

export const insertTrustProviderTypeSchema = createInsertSchema(optionsTrustProviderType).omit({
  id: true,
});

export const insertEventTypeSchema = createInsertSchema(optionsEventType).omit({
  id: true,
});

export const insertCommTagSchema = createInsertSchema(optionsCommTags).omit({
  id: true,
});

export type OptionsCommTag = typeof optionsCommTags.$inferSelect;
export type InsertOptionsCommTag = z.infer<typeof insertCommTagSchema>;

export const insertWorkerWsSchema = createInsertSchema(optionsWorkerWs).omit({
  id: true,
}).extend({
  name: z.string().trim().min(1, "Name is required"),
  description: z.string().trim().nullable().or(z.literal("")).transform(val => val === "" ? null : val).optional(),
  sequence: z.number().optional().default(0),
});

export const updateWorkerWsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").optional(),
  description: z.string().trim().nullable().or(z.literal("")).transform(val => val === "" ? null : val).optional(),
  sequence: z.number().optional(),
}).strict();

export const insertEmploymentStatusSchema = createInsertSchema(optionsEmploymentStatus).omit({
  id: true,
}).extend({
  name: z.string().trim().min(1, "Name is required"),
  code: z.string().trim().min(1, "Code is required"),
  employed: z.boolean().optional().default(false),
  description: z.string().trim().nullable().or(z.literal("")).transform(val => val === "" ? null : val).optional(),
  sequence: z.number().optional().default(0),
  data: z.object({ color: z.string().optional() }).nullable().optional(),
});

export const updateEmploymentStatusSchema = z.object({
  name: z.string().trim().min(1, "Name is required").optional(),
  code: z.string().trim().min(1, "Code is required").optional(),
  employed: z.boolean().optional(),
  description: z.string().trim().nullable().or(z.literal("")).transform(val => val === "" ? null : val).optional(),
  sequence: z.number().optional(),
  data: z.object({ color: z.string().optional() }).nullable().optional(),
}).strict();

export const assignRoleSchema = z.object({
  userId: z.string(),
  roleId: z.string(),
});

export const assignPermissionSchema = z.object({
  roleId: z.string(),
  permissionKey: z.string(), // Changed from permissionId to permissionKey
});

// TypeScript types
export type InsertUser = z.infer<typeof insertUserSchema>;
export type UpsertUser = z.infer<typeof upsertUserSchema>;
export type User = typeof users.$inferSelect;
export type CreateUser = z.infer<typeof createUserSchema>;

export type InsertRole = z.infer<typeof insertRoleSchema>;
export type Role = typeof roles.$inferSelect;

export type InsertContact = z.infer<typeof insertContactSchema>;
export type Contact = typeof contacts.$inferSelect;

export type InsertWorker = z.infer<typeof insertWorkerSchema>;
// `data` (jsonb) is an internal storage blob (e.g. sitespecific.bao.beneficiaries,
// which holds PII). It is deliberately excluded from the public Worker type and
// stripped in the storage layer so it never leaks through generic worker
// endpoints — it is only ever accessed via the dedicated getData/setData
// accessors and the component-gated beneficiaries storage namespace.
// `denormMsIds` / `denormWsId` / `denormHomeEmployerId` / `denormEmployerIds` /
// `denormJobTitle` are no longer physical columns on `workers`; they are derived
// from the `worker_msh_denorm` / `worker_wsh_denorm` / `worker_employment_denorm`
// tables by the worker read methods that need them (e.g. `getWorker`). Kept on
// the DTO so existing consumers see the same shape. The employment fields reflect
// the worker's HOME employment row: `denormHomeEmployerId` is the home row's
// employer, `denormJobTitle` is the home row's job title, and `denormEmployerIds`
// is the set of all employer ids across employment rows.
export type Worker = Omit<typeof workers.$inferSelect, "data"> & {
  denormMsIds?: string[] | null;
  denormWsId?: string | null;
  denormHomeEmployerId?: string | null;
  denormEmployerIds?: string[] | null;
  denormJobTitle?: string | null;
};

export type InsertWorkerBan = z.infer<typeof insertWorkerBanSchema>;
export type WorkerBan = typeof workerBans.$inferSelect;

export type InsertEntityNote = z.infer<typeof insertEntityNoteSchema>;
export type EntityNote = typeof entityNotes.$inferSelect;
export type OptionsNoteType = typeof optionsNoteType.$inferSelect;

export type InsertEmployer = z.infer<typeof insertEmployerSchema>;
export type Employer = typeof employers.$inferSelect;

export type InsertPolicy = z.infer<typeof insertPolicySchema>;
export type Policy = typeof policies.$inferSelect;

export type InsertBargainingUnit = z.infer<typeof insertBargainingUnitSchema>;
export type BargainingUnit = typeof bargainingUnits.$inferSelect;

export type InsertEmployerContact = z.infer<typeof insertEmployerContactSchema>;
export type EmployerContact = typeof employerContacts.$inferSelect;

export type InsertTrustProviderContact = z.infer<typeof insertTrustProviderContactSchema>;
export type TrustProviderContact = typeof trustProviderContacts.$inferSelect;

export type InsertWorkerHours = z.infer<typeof insertWorkerHoursSchema>;
export type WorkerHours = typeof workerHours.$inferSelect;

export type InsertTrustProvider = z.infer<typeof insertTrustProviderSchema>;
export type TrustProvider = typeof trustProviders.$inferSelect;

export type InsertTrustBenefit = z.infer<typeof insertTrustBenefitSchema>;
export type TrustBenefit = typeof trustBenefits.$inferSelect;
export type TrustBenefitWithColor = TrustBenefit & {
  color: string | null;
  colorOptionName?: string | null;
  benefitTypeName?: string | null;
  benefitTypeIcon?: string | null;
  benefitTypeSequence?: number | null;
  benefitTypeData?: undefined;
  benefitTypeShowOnEnrollmentWizards?: boolean | undefined;
  benefitTypeOnlyOne?: boolean | undefined;
};

export type InsertOptionsColor = z.infer<typeof insertOptionsColorSchema>;
export type OptionsColor = typeof optionsColor.$inferSelect;

export type InsertTrustWmb = z.infer<typeof insertTrustWmbSchema>;
export type TrustWmb = typeof trustWmb.$inferSelect;

export type InsertTrustWmbScanStatus = z.infer<typeof insertTrustWmbScanStatusSchema>;
export type TrustWmbScanStatus = typeof trustWmbScanStatus.$inferSelect;

export type InsertTrustWmbScanQueue = z.infer<typeof insertTrustWmbScanQueueSchema>;
export type TrustWmbScanQueue = typeof trustWmbScanQueue.$inferSelect;

export type InsertVariable = z.infer<typeof insertVariableSchema>;
export type Variable = typeof variables.$inferSelect;

export type InsertContactPostal = z.infer<typeof insertContactPostalSchema>;
export type ContactPostal = typeof contactPostal.$inferSelect;

export type InsertPhoneNumber = z.infer<typeof insertPhoneNumberSchema>;
export type PhoneNumber = typeof phoneNumbers.$inferSelect;

export type InsertBookmark = z.infer<typeof insertBookmarkSchema>;
export type Bookmark = typeof bookmarks.$inferSelect;

export type InsertLedgerPaymentMethod = z.infer<typeof insertLedgerPaymentMethodSchema>;
export type LedgerPaymentMethod = typeof ledgerPaymentMethods.$inferSelect;

export type InsertLedgerAccount = z.infer<typeof insertLedgerAccountSchema>;
export type LedgerAccount = typeof ledgerAccounts.$inferSelect;

export type InsertLedgerPayment = z.infer<typeof insertLedgerPaymentSchema>;
export type LedgerPayment = Omit<typeof ledgerPayments.$inferSelect, typeof import("./ledger/payment-lifecycle").PRIVATE_PAYMENT_FIELDS[number]>;

/** A payment list row with its metadata creation date exposed under the API name. */
export type LedgerPaymentWithCreatedDate = LedgerPayment & {
  createdDate: Date | null;
};
export type AllocatedEntity = {
  eaId: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
};

export type LedgerPaymentWithEntity = LedgerPaymentWithCreatedDate & {
  entityType: string;
  entityId: string;
  entityName: string | null;
  allocatedEntities: AllocatedEntity[];
};

export type InsertWizard = z.infer<typeof insertWizardSchema>;
export type Wizard = typeof wizards.$inferSelect;

export type InsertWizardFeedMapping = z.infer<typeof insertWizardFeedMappingSchema>;
export type WizardFeedMapping = typeof wizardFeedMappings.$inferSelect;

export type InsertWizardEmploymentStatusMapping = z.infer<typeof insertWizardEmploymentStatusMappingSchema>;
export type WizardEmploymentStatusMapping = typeof wizardEmploymentStatusMappings.$inferSelect;

export type InsertWizardReportData = z.infer<typeof insertWizardReportDataSchema>;
export type WizardReportData = typeof wizardReportData.$inferSelect;

export const wizardStepProgressSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'completed']),
  completedAt: z.string().optional(),
  payload: z.any().optional(),
});

export const wizardStepStatusSchema = z.object({
  isComplete: z.boolean(),
  updatedAt: z.string(),
});

export const wizardDataSchema = z.object({
  progress: z.record(z.string(), wizardStepProgressSchema).optional(),
  stepStatus: z.record(z.string(), wizardStepStatusSchema).optional(),
  metadata: z.object({
    lastUpdatedBy: z.string().optional(),
    lastUpdatedAt: z.string().optional(),
  }).optional(),
}).passthrough();

export type WizardStepProgress = z.infer<typeof wizardStepProgressSchema>;
export type WizardStepStatus = z.infer<typeof wizardStepStatusSchema>;
export type WizardData = z.infer<typeof wizardDataSchema>;

export const insertFileSchema = createInsertSchema(files).omit({
  id: true,
  uploadedAt: true,
});

export const insertEsigSchema = createInsertSchema(esigs).omit({
  id: true,
});

export type InsertFile = z.infer<typeof insertFileSchema>;
export type File = typeof files.$inferSelect;

export type InsertEsig = z.infer<typeof insertEsigSchema>;
export type Esig = typeof esigs.$inferSelect;

export type InsertGenderOption = z.infer<typeof insertGenderOptionSchema>;
export type GenderOption = typeof optionsGender.$inferSelect;

export type InsertWorkerIdType = z.infer<typeof insertWorkerIdTypeSchema>;
export type WorkerIdType = typeof optionsWorkerIdType.$inferSelect;

export type InsertWorkerId = z.infer<typeof insertWorkerIdSchema>;
export type WorkerId = typeof workerIds.$inferSelect;

export type InsertWorkerWsh = z.infer<typeof insertWorkerWshSchema>;
export type WorkerWsh = typeof workerWsh.$inferSelect;

export type InsertWorkerMsh = z.infer<typeof insertWorkerMshSchema>;
export type WorkerMsh = typeof workerMsh.$inferSelect;

export type InsertEmployerPolicyHistory = z.infer<typeof insertEmployerPolicyHistorySchema>;
export type EmployerPolicyHistory = typeof employerPolicyHistory.$inferSelect;

export type InsertTrustBenefitType = z.infer<typeof insertTrustBenefitTypeSchema>;
export type TrustBenefitType = typeof optionsTrustBenefitType.$inferSelect;

export type InsertLedgerPaymentType = z.infer<typeof insertLedgerPaymentTypeSchema>;
export type LedgerPaymentType = typeof optionsLedgerPaymentType.$inferSelect;

export type InsertEmployerContactType = z.infer<typeof insertEmployerContactTypeSchema>;
export type EmployerContactType = typeof optionsEmployerContactType.$inferSelect;

export type InsertEmployerType = z.infer<typeof insertEmployerTypeSchema>;
export type EmployerType = typeof optionsEmployerType.$inferSelect;

export type InsertDepartment = z.infer<typeof insertDepartmentSchema>;
export type Department = typeof optionsDepartment.$inferSelect;

export type InsertClassification = z.infer<typeof insertClassificationSchema>;
export type Classification = typeof optionsClassifications.$inferSelect;

export type InsertTrustProviderType = z.infer<typeof insertTrustProviderTypeSchema>;
export type TrustProviderType = typeof optionsTrustProviderType.$inferSelect;

export type InsertEventType = z.infer<typeof insertEventTypeSchema>;
export type EventType = typeof optionsEventType.$inferSelect;

export const insertEventSchema = createInsertSchema(events).omit({
  id: true,
  createdAt: true,
});
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type Event = typeof events.$inferSelect;

export const insertEventOccurrenceSchema = createInsertSchema(eventOccurrences).omit({
  id: true,
  createdAt: true,
});
export type InsertEventOccurrence = z.infer<typeof insertEventOccurrenceSchema>;
export type EventOccurrence = typeof eventOccurrences.$inferSelect;

export const insertEventParticipantSchema = createInsertSchema(eventParticipants).omit({
  id: true,
});
export type InsertEventParticipant = z.infer<typeof insertEventParticipantSchema>;
export type EventParticipant = typeof eventParticipants.$inferSelect;

export type InsertWorkerWs = z.infer<typeof insertWorkerWsSchema>;
export type WorkerWs = typeof optionsWorkerWs.$inferSelect;

export type InsertEmploymentStatus = z.infer<typeof insertEmploymentStatusSchema>;
export type EmploymentStatus = typeof optionsEmploymentStatus.$inferSelect;

export type UserRole = typeof userRoles.$inferSelect;
export type RolePermission = typeof rolePermissions.$inferSelect;
export type AssignRole = z.infer<typeof assignRoleSchema>;
export type AssignPermission = z.infer<typeof assignPermissionSchema>;

// Address parsing schemas
export const parseAddressRequestSchema = z.object({
  rawAddress: z.string().min(1, "Address cannot be empty"),
  context: z.object({
    country: z.string().optional(),
    region: z.string().optional(),
  }).optional(),
});

export const structuredAddressSchema = z.object({
  street: z.string().optional(),
  street2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  // Additional fields for international support
  sublocality: z.string().optional(),
  province: z.string().optional(),
  locality: z.string().optional(),
});

export const addressSuggestionSchema = z.object({
  field: z.string(),
  value: z.string(),
  confidence: z.number().min(0).max(1).optional(),
});

export const addressParseValidationSchema = z.object({
  isValid: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  source: z.enum(["local", "google"]),
  confidence: z.number().min(0).max(1).optional(),
  suggestions: z.array(addressSuggestionSchema).optional(),
  providerMetadata: z.record(z.any()).optional(),
});

// Discriminated union for success/failure responses
export const parseAddressResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    structuredAddress: structuredAddressSchema,
    validation: addressParseValidationSchema,
  }),
  z.object({
    success: z.literal(false),
    validation: addressParseValidationSchema,
    message: z.string(),
  }),
]);

// Address parsing types
export type ParseAddressRequest = z.infer<typeof parseAddressRequestSchema>;
export type StructuredAddress = z.infer<typeof structuredAddressSchema>;
export type AddressSuggestion = z.infer<typeof addressSuggestionSchema>;
export type AddressParseValidation = z.infer<typeof addressParseValidationSchema>;
export type ParseAddressResponse = z.infer<typeof parseAddressResponseSchema>;

// Helper function to generate display name from name components
export function generateDisplayName(components: {
  title?: string | null;
  given?: string | null;
  middle?: string | null;
  family?: string | null;
  generational?: string | null;
  credentials?: string | null;
}): string {
  const parts: string[] = [];
  
  if (components.title) parts.push(components.title);
  if (components.given) parts.push(components.given);
  if (components.middle) parts.push(components.middle);
  if (components.family) parts.push(components.family);
  if (components.generational) parts.push(components.generational);
  
  let name = parts.join(' ');
  
  if (components.credentials) {
    name += `, ${components.credentials}`;
  }
  
  return name || 'Unnamed Contact';
}

// SSN utilities - import from centralized module
import { parseSSN, formatSSN as formatSSNUtil, validateSSN as validateSSNUtil } from './utils/ssn';

// Re-export for use in other modules
export { parseSSN, validateSSN } from './utils/ssn';

// Helper function to format SSN for display (backward compatibility wrapper)
export function formatSSN(ssn: string | null | undefined): string {
  if (!ssn) return '';
  try {
    // Try to parse and format
    const parsed = parseSSN(ssn);
    return formatSSNUtil(parsed, 'dashed');
  } catch {
    // If parsing fails, return as-is
    return ssn;
  }
}

// Helper function to unformat SSN (remove dashes) - now uses parseSSN
export function unformatSSN(ssn: string): string {
  try {
    return parseSSN(ssn);
  } catch {
    // Fallback to stripping non-digits
    return ssn.replace(/\D/g, '');
  }
}

// Employer Monthly Plugin Configuration Schema
export const employerMonthlyPluginConfigSchema = z.record(
  z.string(), // roleId
  z.array(z.string()) // array of wizard type names
);

export type EmployerMonthlyPluginConfig = z.infer<typeof employerMonthlyPluginConfigSchema>;

// Charge Plugin Configs
//
// Charge no longer owns a dedicated table (Task #355). Charge configs live in
// the unified `plugin_configs` (plugin_kind = 'charge') base table plus the
// `plugin_configs_charge` subsidiary (scope / employer / account). This type is
// the resolved, composed shape every charge caller consumes: base columns with
// the base `data` blob surfaced as `settings`, joined with the subsidiary's
// relational dimensions. The charge storage namespace maps the two rows into
// this shape so callers (executor, crons, wizards) keep working unchanged.
export type ChargePluginConfig = {
  id: string;
  pluginId: string;
  name: string | null;
  enabled: boolean;
  scope: string;
  employerId: string | null;
  account: string | null;
  settings: unknown;
};

// ---------------------------------------------------------------------------
// Unified plugin configuration storage (Task #353 — additive foundation)
//
// A single base table (`plugin_configs`) holds the fields common to every
// plugin kind's configuration row. Per-kind relational / queryable dimensions
// live in subsidiary tables keyed 1:1 by the base row id (class-table
// inheritance): each subsidiary's primary key IS a cascade-delete FK back to
// `plugin_configs.id`. Kind-specific opaque settings stay in the base `data`
// jsonb column.
//
// This is the additive foundation only — no kind has been cut over to it yet;
// the legacy per-kind config tables remain the source of truth.
// ---------------------------------------------------------------------------
export const pluginConfigs = pgTable("plugin_configs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  // PluginKind discriminator (e.g. "charge", "dispatch-eligibility",
  // "trust-eligibility", "dashboard", "client-injection").
  pluginKind: varchar("plugin_kind").notNull(),
  pluginId: text("plugin_id").notNull(), // the registered plugin's id within its kind
  enabled: boolean("enabled").default(false).notNull(),
  name: text("name"), // optional descriptive name for this configuration
  // Optional, unique, editable stable identifier. Manual rows leave it null
  // (multiple NULLs are allowed by the unique constraint); component-owned
  // rows use the scheme `auto.<componentId>.<localId>` so the component
  // lifecycle can reconcile them by sirius_id.
  siriusId: varchar("sirius_id").unique(),
  // CORE ordering dimension (deterministic listing / precedence) shared by
  // every kind — intentionally on the base table, not a subsidiary.
  ordering: integer("ordering").default(0).notNull(),
  // Per-row singleton marker. Set by the storage layer from the plugin type's
  // manifest `singleton` flag at create time (omitted from the insert schema so
  // it can never be set from request input). Drives the partial unique index
  // below, making the singleton backstop fully per-TYPE instead of hardcoded to
  // a specific kind: any plugin type that declares `singleton: true` is covered
  // with no schema/migration change.
  isSingleton: boolean("is_singleton").default(false).notNull(),
  data: jsonb("data").default(sql`'{}'::jsonb`), // kind-specific opaque settings blob
  // No created_at / updated_at: a configuration's provenance and change
  // history live in `entity_metadata` and the audit log, written by the
  // storage logging middleware (see `pluginConfigLoggingConfig`), which record
  // who changed the row and what changed as well as when.
}, (table) => [
  // Singleton plugin types permit exactly one config row per plugin id.
  // Non-singleton types (charge, trust-eligibility, …) legitimately have many
  // rows per (kind, plugin_id), so this uniqueness is a PARTIAL index scoped to
  // rows the storage layer flagged `is_singleton`. This is the race-safe
  // backstop behind the app-level singleton check, and it covers EVERY
  // singleton type (any kind) without a predicate that names a specific kind.
  // The reflected predicate for a boolean column is just the bare column name
  // (`WHERE is_singleton`), which normalizes cleanly for the startup drift gate
  // — no `::text` cast needed (unlike the previous string-literal predicate).
  uniqueIndex("plugin_configs_singleton_uniq")
    .on(table.pluginKind, table.pluginId)
    .where(sql`${table.isSingleton}`),
]);

export const insertPluginConfigSchema = createInsertSchema(pluginConfigs)
  .omit({
    id: true,
    // Derived by the storage layer from the plugin type's manifest singleton
    // flag — never accepted from request input.
    isSingleton: true,
  })
  .extend({
    data: z.unknown().optional().default({}),
  });

export type InsertPluginConfig = z.infer<typeof insertPluginConfigSchema>;
export type PluginConfig = typeof pluginConfigs.$inferSelect;

// Charge subsidiary — relational dimensions hoisted out of the opaque settings
// blob (scope / employer / account). Mirrors legacy charge_plugin_configs.
export const pluginConfigsCharge = pgTable("plugin_configs_charge", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  scope: varchar("scope").notNull(), // 'global' or 'employer'
  employerId: varchar("employer_id").references(() => employers.id, { onDelete: 'cascade' }),
  // Required FK: every charge config must target a ledger account. Delete is
  // RESTRICT so a referenced account cannot be removed out from under a config
  // (which would otherwise violate this NOT NULL).
  account: varchar("account").notNull().references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
});

export const insertPluginConfigChargeSchema = createInsertSchema(pluginConfigsCharge);
export type InsertPluginConfigCharge = z.infer<typeof insertPluginConfigChargeSchema>;
export type PluginConfigCharge = typeof pluginConfigsCharge.$inferSelect;

// Trust benefit eligibility subsidiary — owned by the `trust.benefits`
// component. Defined in shared/schema/trust/benefit-eligibility-schema.ts and
// re-exported here so existing `@shared/schema` importers keep working.
export {
  pluginConfigsBenefitEligibility,
  insertPluginConfigBenefitEligibilitySchema,
  type InsertPluginConfigBenefitEligibility,
  type PluginConfigBenefitEligibility,
  trustWmbEvents,
  insertTrustWmbEventSchema,
  type InsertTrustWmbEvent,
  type TrustWmbEvent,
  workerBenefitRoleHistoryDenorm,
  insertWorkerBenefitRoleHistoryDenormSchema,
  type InsertWorkerBenefitRoleHistoryDenorm,
  type WorkerBenefitRoleHistoryDenorm,
} from "./schema/trust/benefit-eligibility-schema";

// Dashboard subsidiary — role-based visibility hoisted out of the opaque
// settings blob. Each dashboard config targets one or MORE roles (a varchar
// array); a viewer sees the widget when they hold ANY of the config's roles.
// An array column cannot carry an FK, so the RESTRICT protection that used to
// live on the old single `role` FK is enforced in the storage layer instead:
// `storage.users.deleteRole` refuses to delete a role that any dashboard
// config's roles array still references.
export const pluginConfigsDashboard = pgTable("plugin_configs_dashboard", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  roles: varchar("roles").array().notNull(),
});

export const insertPluginConfigDashboardSchema = createInsertSchema(pluginConfigsDashboard);
export type InsertPluginConfigDashboard = z.infer<typeof insertPluginConfigDashboardSchema>;
export type PluginConfigDashboard = typeof pluginConfigsDashboard.$inferSelect;

// Quicksearch subsidiary — which roles a quicksearch configuration is offered
// to. Mirrors the dashboard subsidiary exactly (a varchar array, no FK
// possible), and carries the same weight for quicksearch: the roles ARE the
// access decision, so a viewer holding ANY of a config's roles may see any
// record that config's searcher returns. Role deletion is guarded in
// `storage.users.deleteRole` alongside the dashboard check.
export const pluginConfigsQuicksearch = pgTable("plugin_configs_quicksearch", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  roles: varchar("roles").array().notNull(),
});

export const insertPluginConfigQuicksearchSchema = createInsertSchema(pluginConfigsQuicksearch);
export type InsertPluginConfigQuicksearch = z.infer<typeof insertPluginConfigQuicksearchSchema>;
export type PluginConfigQuicksearch = typeof pluginConfigsQuicksearch.$inferSelect;

// Webclient-vendor subsidiary — exists primarily as a type-safe FK target so
// other tables (e.g. ledger_accounts.gateway_config_id) can reference a
// specific wc-vendors config without pointing at the polymorphic
// plugin_configs base. It carries no columns of its own yet beyond the shared
// id FK (meaningful columns may be added later). Every wc-vendors config
// gets exactly one row — created by the adapter's toRows on write and by an
// idempotent boot-time backfill for pre-existing configs — so the generic
// inner-joined search keeps returning them.
export const pluginConfigsWcVendors = pgTable("plugin_configs_wc_vendors", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
});

export const insertPluginConfigWcVendorsSchema = createInsertSchema(pluginConfigsWcVendors);
export type InsertPluginConfigWcVendors = z.infer<typeof insertPluginConfigWcVendorsSchema>;
export type PluginConfigWcVendors = typeof pluginConfigsWcVendors.$inferSelect;

// Event-notifier subsidiary — hoists the per-config "active media" selection
// out of the opaque settings blob into a real, filterable envelope column.
// A plugin declares which media it *can* send through (supportedMedia); the
// admin picks the active subset per config, persisted here as a comma-joined
// list (e.g. "email,sms"). Every event-notifier config gets exactly one row —
// created by the adapter's toRows on write and by an idempotent boot-time
// backfill for pre-existing configs — so the generic inner-joined search keeps
// returning them.
export const pluginConfigsEventNotifier = pgTable("plugin_configs_event_notifier", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  media: text("media"),
});

export const insertPluginConfigEventNotifierSchema = createInsertSchema(pluginConfigsEventNotifier);
export type InsertPluginConfigEventNotifier = z.infer<typeof insertPluginConfigEventNotifierSchema>;
export type PluginConfigEventNotifier = typeof pluginConfigsEventNotifier.$inferSelect;

// Cron subsidiary — keeps the cron `schedule` (a cron expression) as a
// first-class, queryable envelope column rather than burying it in the opaque
// `data` blob. Cron plugins are singletons, so every cron config gets exactly
// one row — created by the adapter's `toRows` on write and by the boot-time
// singleton seeder for built-in jobs — so the generic inner-joined search keeps
// returning them.
export const pluginConfigsCron = pgTable("plugin_configs_cron", {
  id: varchar("id").primaryKey().references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  schedule: varchar("schedule").notNull(),
});

export const insertPluginConfigCronSchema = createInsertSchema(pluginConfigsCron);
export type InsertPluginConfigCron = z.infer<typeof insertPluginConfigCronSchema>;
export type PluginConfigCron = typeof pluginConfigsCron.$inferSelect;

// Denorm workflow status spine. One row per (entity, plugin-config): tracks
// whether an entity's denormalized data for a given plugin config is current,
// stale, or errored — NOT the payload itself (each plugin owns its own payload
// table(s) and may write as many rows as it likes). `config_id` is ON DELETE
// CASCADE so a config's denorm rows die with it. `entity_type` is a plain
// plugin-defined string (no enum) — each plugin decides what to write.
export const denormStatusEnum = pgEnum("denorm_status", ["ok", "stale", "error"]);

export const denorm = pgTable("denorm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  entityId: varchar("entity_id").notNull(),
  entityType: varchar("entity_type").notNull(),
  configId: varchar("config_id")
    .notNull()
    .references(() => pluginConfigs.id, { onDelete: 'cascade' }),
  status: denormStatusEnum("status").notNull(),
  computedAt: timestamp("computed_at"),
  staleAt: timestamp("stale_at"),
  message: varchar("message"),
  // Monotonically advances whenever source work invalidates this row.  A
  // recomputer snapshots it before doing its read and may mark the row current
  // only if it still matches, so an invalidation that arrives mid-compute is
  // never cleared by an older result.
  generation: integer("generation").notNull().default(1),
  // A bounded processor leases a stale generation before it computes. A
  // superseding invalidation clears this lease, and an abandoned lease expires
  // so a crash cannot strand durable work.
  claimToken: varchar("claim_token"),
  claimAt: timestamp("claim_at"),
}, (table) => [
  uniqueIndex("denorm_entity_config_uniq").on(table.entityId, table.configId),
  index("denorm_status_idx").on(table.status),
  index("denorm_config_idx").on(table.configId),
  index("denorm_config_status_stale_idx").on(table.configId, table.status, table.staleAt),
  index("denorm_stale_claim_idx").on(table.configId, table.status, table.claimAt, table.staleAt),
]);

// Privacy-safe, bounded attribution for coverage readiness work. Rows are
// aggregated by plugin configuration and a fixed operation category; no
// worker IDs, source payloads, or per-operation history are retained.
export const coverageReadinessWork = pgTable("coverage_readiness_work", {
  configId: varchar("config_id")
    .notNull()
    .references(() => pluginConfigs.id, { onDelete: "cascade" }),
  operation: varchar("operation").notNull(),
  callCount: bigint("call_count", { mode: "number" }).notNull().default(0),
  affectedCount: bigint("affected_count", { mode: "number" }).notNull().default(0),
  lastAffectedCount: integer("last_affected_count").notNull().default(0),
  lastAt: timestamp("last_at").notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "coverage_readiness_work_pk", columns: [table.configId, table.operation] }),
  check("coverage_readiness_work_operation_check", sql`${table.operation} IN (
    'role_history_source_change',
    'termination_evidence_change',
    'scan_month_reset',
    'scan_worker_requeue',
    'scan_worker_reset',
    'scan_worker_bulk_reset',
    'scan_completion_inferred_evidence',
    'wmb_scan_completion_handoff',
    'migration_termination_reconciliation',
    'employer_classification_change'
  )`),
]);

export const insertDenormSchema = createInsertSchema(denorm);
export type InsertDenorm = z.infer<typeof insertDenormSchema>;
export type Denorm = typeof denorm.$inferSelect;
export type DenormStatus = (typeof denormStatusEnum.enumValues)[number];

/**
 * Generic span payload owned through denorm's (entity, plugin-config) spine.
 * subjectId is producer-defined (coverage uses the actual benefit id).
 * startMonth/lastMonth are inclusive first-of-month boundaries. IDs are
 * replaceable implementation details, never external evidence identities.
 */
export const denormSpan = pgTable("denorm_span", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
  subjectId: varchar("subject_id").notNull(),
  startMonth: date("start_month").notNull(),
  lastMonth: date("last_month").notNull(),
  terminationMonth: date("termination_month"),
  data: jsonb("data").notNull(),
}, table => [
  index("denorm_span_owner_idx").on(table.denormId),
  index("denorm_span_subject_month_idx").on(table.subjectId, table.startMonth, table.lastMonth),
  index("denorm_span_subject_termination_idx").on(table.subjectId, table.terminationMonth),
  check("denorm_span_months_check", sql`extract(day from ${table.startMonth}) = 1 AND extract(day from ${table.lastMonth}) = 1 AND ${table.lastMonth} >= ${table.startMonth} AND (${table.terminationMonth} IS NULL OR (extract(day from ${table.terminationMonth}) = 1 AND ${table.terminationMonth} > ${table.lastMonth}))`),
]);

/** Companion diagnostics are replaced in the SAME apply transaction as spans. */
export const denormIssue = pgTable("denorm_issue", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
  subjectId: varchar("subject_id").notNull(),
  month: date("month").notNull(),
  reason: varchar("reason").notNull(),
  data: jsonb("data").notNull(),
}, table => [
  index("denorm_issue_owner_idx").on(table.denormId),
  index("denorm_issue_subject_month_idx").on(table.subjectId, table.month),
  check("denorm_issue_month_check", sql`extract(day from ${table.month}) = 1`),
]);

// Per-worker denormalized current member statuses (payload table for the
// `worker_ms` denorm plugin). One row per (worker, member-status), where
// each row is the latest member status for one industry. `denorm_id` ties the
// rows back to their workflow status row in `denorm`. Replaces the former
// `workers.denorm_ms_ids` array column.
export const workerMshDenorm = pgTable("worker_msh_denorm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id")
    .notNull()
    .references(() => denorm.id, { onDelete: 'cascade' }),
  workerId: varchar("worker_id")
    .notNull()
    .references(() => workers.id, { onDelete: 'cascade' }),
  msId: varchar("ms_id")
    .notNull()
    .references(() => optionsWorkerMs.id, { onDelete: 'cascade' }),
}, (table) => [
  uniqueIndex("worker_msh_denorm_worker_ms_uniq").on(table.workerId, table.msId),
  index("worker_msh_denorm_denorm_idx").on(table.denormId),
]);

export const insertWorkerMshDenormSchema = createInsertSchema(workerMshDenorm).omit({
  id: true,
});
export type InsertWorkerMshDenorm = z.infer<typeof insertWorkerMshDenormSchema>;
export type WorkerMshDenorm = typeof workerMshDenorm.$inferSelect;

// Per-worker denormalized current work status (payload table for the
// `worker_ws` denorm plugin). A worker has exactly ONE current work status, so
// `worker_id` is UNIQUE and the table holds 0-or-1 row per worker (the row is
// only present when the worker has a work status). `denorm_id` ties the row back
// to its workflow status row in `denorm`. Replaces the former
// `workers.denorm_ws_id` column.
export const workerWshDenorm = pgTable("worker_wsh_denorm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id")
    .notNull()
    .references(() => denorm.id, { onDelete: 'cascade' }),
  workerId: varchar("worker_id")
    .notNull()
    .references(() => workers.id, { onDelete: 'cascade' }),
  wsId: varchar("ws_id")
    .notNull()
    .references(() => optionsWorkerWs.id, { onDelete: 'cascade' }),
}, (table) => [
  uniqueIndex("worker_wsh_denorm_worker_uniq").on(table.workerId),
  index("worker_wsh_denorm_denorm_idx").on(table.denormId),
]);

export const insertWorkerWshDenormSchema = createInsertSchema(workerWshDenorm).omit({
  id: true,
});
export type InsertWorkerWshDenorm = z.infer<typeof insertWorkerWshDenormSchema>;
export type WorkerWshDenorm = typeof workerWshDenorm.$inferSelect;

// Per-worker denormalized current employment (payload table for the
// `worker_employment` denorm plugin). One row per (worker, employer), where each
// row is the worker's latest employment with that employer derived from hours
// history (`worker_hours`). At most one row per worker carries `home = true`
// (the worker's home employer; a worker may have none), and `job_title` is
// stored on every row. The
// `denorm_id` ties the rows back to their workflow status row in `denorm`.
// Replaces the former `workers.denorm_home_employer_id`,
// `workers.denorm_employer_ids`, and `workers.denorm_job_title` columns.
export const workerEmploymentDenorm = pgTable("worker_employment_denorm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id")
    .notNull()
    .references(() => denorm.id, { onDelete: 'cascade' }),
  workerId: varchar("worker_id")
    .notNull()
    .references(() => workers.id, { onDelete: 'cascade' }),
  employerId: varchar("employer_id")
    .notNull()
    .references(() => employers.id, { onDelete: 'cascade' }),
  home: boolean("home").notNull().default(false),
  jobTitle: text("job_title"),
}, (table) => [
  uniqueIndex("worker_employment_denorm_worker_employer_uniq").on(table.workerId, table.employerId),
  index("worker_employment_denorm_denorm_idx").on(table.denormId),
]);

export const insertWorkerEmploymentDenormSchema = createInsertSchema(workerEmploymentDenorm).omit({
  id: true,
});
export type InsertWorkerEmploymentDenorm = z.infer<typeof insertWorkerEmploymentDenormSchema>;
export type WorkerEmploymentDenorm = typeof workerEmploymentDenorm.$inferSelect;

// ===========================================================================
// Deferred Event Bus (EBS)
// ===========================================================================
// The EBS lets a denorm plugin schedule a future real event-bus event. Each
// denorm entity owned by an EBS-scheduling plugin corresponds to exactly ONE
// scheduled event, keyed by the denorm `entity_id` (a plugin-defined
// `unique_id`). `ebs_denorm` is that plugin's payload table (one row per
// scheduled event): which `event_type` to emit, its `payload`, and the
// [`send_on`, `dont_send_after`] delivery window. A generic core cron
// (`ebs_pump`) drains due rows, emits them via the event bus, and records the
// outcome in `ebs_status`; delivery itself is handled by ordinary
// event-notifier plugins subscribed to the emitted event.
//
// `denorm_id` FKs `denorm(id)` ON DELETE CASCADE, so a scheduled event dies
// with its denorm status row (e.g. when the widow sweep removes a denorm row
// whose underlying entity is gone). `unique_id` mirrors the denorm entity_id
// and is what joins to the decoupled `ebs_status` table.
export const ebsDenorm = pgTable("ebs_denorm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  denormId: varchar("denorm_id")
    .notNull()
    .references(() => denorm.id, { onDelete: 'cascade' }),
  uniqueId: varchar("unique_id").notNull(),
  pluginId: varchar("plugin_id").notNull(),
  eventType: varchar("event_type").notNull(),
  payload: jsonb("payload").notNull(),
  // The owning subject the scheduled event is *about* (e.g. the worker), so the
  // bus can be operated at subject granularity (find/purge every scheduled event
  // for a subject) without decoding each `unique_id`. Indexed; opaque to the pump.
  subjectId: varchar("subject_id").notNull(),
  sendOn: timestamp("send_on").notNull(),
  dontSendAfter: timestamp("dont_send_after").notNull(),
}, (table) => [
  uniqueIndex("ebs_denorm_denorm_uniq").on(table.denormId),
  uniqueIndex("ebs_denorm_unique_id_uniq").on(table.uniqueId),
  index("ebs_denorm_send_on_idx").on(table.sendOn),
  index("ebs_denorm_subject_idx").on(table.subjectId),
]);

export const insertEbsDenormSchema = createInsertSchema(ebsDenorm).omit({
  id: true,
});
export type InsertEbsDenorm = z.infer<typeof insertEbsDenormSchema>;
export type EbsDenorm = typeof ebsDenorm.$inferSelect;

// Terminal delivery record for a scheduled event, keyed by `unique_id`.
// DECOUPLED from `ebs_denorm` (no FK) on purpose: it must survive the widow
// deletion of its `ebs_denorm`/`denorm` rows so a later recompute cannot
// re-create and re-fire an event that has already been delivered (or expired).
// The presence of ANY row for a `unique_id` means "terminal — do not process";
// `status` distinguishes a successful send from a window that lapsed unfired.
// `purge_after` (derived from the source event's `dont_send_after`) drives a
// row-safe retention purge: a status row is only dropped once its scheduling
// window is long past, so the purge can never re-open a still-in-window event.
export const ebsDeliveryStatusEnum = pgEnum("ebs_delivery_status", ["sent", "expired"]);

export const ebsStatus = pgTable("ebs_status", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  uniqueId: varchar("unique_id").notNull(),
  status: ebsDeliveryStatusEnum("status").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  purgeAfter: timestamp("purge_after").notNull(),
}, (table) => [
  unique("ebs_status_unique_id_uniq").on(table.uniqueId),
  index("ebs_status_purge_idx").on(table.purgeAfter),
]);

export const insertEbsStatusSchema = createInsertSchema(ebsStatus).omit({
  id: true,
  createdAt: true,
});
export type InsertEbsStatus = z.infer<typeof insertEbsStatusSchema>;
export type EbsStatus = typeof ebsStatus.$inferSelect;
export type EbsDeliveryStatus = (typeof ebsDeliveryStatusEnum.enumValues)[number];

// Base Rate History Schema - for use in charge plugins
export const baseRateHistoryEntrySchema = z.object({
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  rate: z.number().positive("Rate must be positive"),
});

export type BaseRateHistoryEntry = z.infer<typeof baseRateHistoryEntrySchema>;

// Helper function to create rate history schema with validation
export const createRateHistorySchema = (minEntries = 1) => {
  return z.array(baseRateHistoryEntrySchema).min(minEntries, `At least ${minEntries} rate entry is required`);
};

// Shared run history for configured jobs. Snapshots remain after a configuration
// is deleted, while the nullable FK identifies the exact configuration when it
// still exists. Cron runs use operation='execute'; Oneoffs can also use preflight.
export const jobRuns = pgTable("job_runs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  configurationId: varchar("configuration_id").references(() => pluginConfigs.id, { onDelete: "set null" }),
  pluginKind: varchar("plugin_kind").notNull(),
  pluginId: text("plugin_id").notNull(),
  operation: varchar("operation").notNull().default("execute"),
  status: varchar("status").notNull(), // 'running', 'success', 'error'
  mode: varchar("mode").notNull().default("live"), // 'live' or 'test'
  output: text("output"),
  error: text("error"),
  input: jsonb("input"),
  progress: jsonb("progress"),
  checkpoint: jsonb("checkpoint"),
  heartbeatAt: timestamp("heartbeat_at"),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
  confirmationHash: text("confirmation_hash"),
  confirmationUsedAt: timestamp("confirmation_used_at"),
  startedAt: timestamp("started_at").default(sql`now()`).notNull(),
  completedAt: timestamp("completed_at"),
  triggeredBy: varchar("triggered_by"), // 'scheduler' or user id
}, (table) => [
  index("job_runs_configuration_started_idx").on(table.configurationId, table.startedAt),
  index("job_runs_kind_plugin_started_idx").on(table.pluginKind, table.pluginId, table.startedAt),
]);

export const insertJobRunSchema = createInsertSchema(jobRuns).omit({
  id: true,
  startedAt: true,
});

export type InsertJobRun = z.infer<typeof insertJobRunSchema>;
export type JobRun = typeof jobRuns.$inferSelect;

/**
 * Reusable tokenized message templates.
 *
 * `context_ids` is intentionally a soft reference to the token-context
 * registry: contexts are declared in code rather than stored in a table, so
 * existence is an application-boundary concern when write paths are added.
 * `content` is the medium's authored field map (subject, body, etc.); its
 * medium-specific shape is likewise validated by those future write paths.
 */
export const letterTemplates = pgTable("letter_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  contextIds: text("context_ids").array().notNull().default(sql`'{}'::text[]`),
  content: jsonb("content").notNull().default(sql`'{}'::jsonb`),
  medium: varchar("medium").notNull(),
  name: text("name").notNull(),
  siriusId: varchar("sirius_id").unique(),
  data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
});

export type LetterTemplate = typeof letterTemplates.$inferSelect;
export type InsertLetterTemplate = typeof letterTemplates.$inferInsert;

// Communications
export const comm = pgTable("comm", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  medium: varchar("medium").notNull(),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  status: varchar("status").notNull(),
  sent: timestamp("sent"),
  received: timestamp("received"),
  data: jsonb("data"),
  /**
   * Optional caller-supplied send key: "send this exact message at most once,
   * ever". A repeating job (a threshold scan, a reminder sweep) hands over a
   * key it can recompute on every run; the first send claims it and every
   * later send with the same key, to the same contact, on the same medium is
   * refused before anything reaches the provider.
   *
   * The claim is the INSERT of this row under
   * `comm_medium_contact_id_send_key_unique`, not a read-then-write — two
   * racing sends cannot both win. NULL is unconstrained (Postgres treats
   * nulls as distinct), so un-keyed sends are unaffected and a contact can
   * receive any number of them. A blank string is normalized to NULL at the
   * insert boundary (`createComm`), because an empty string IS a value to the
   * constraint and two unrelated un-keyed sends would collide on it.
   *
   * TRADE-OFF — a spent key stays spent. A keyed send that FAILS (recipient
   * not opted in, provider outage, anything) has still consumed its key and
   * will never be retried; the failed communication row stays in the log as
   * the evidence of what happened. The alternative — re-opening the key when
   * a send fails — puts the race back, because "did it fail?" is only
   * knowable after the provider has been called. Callers that need retries
   * must vary the key (e.g. include the attempt or the day in it).
   */
  sendKey: varchar("send_key"),
}, (table) => ({
  sendKeyUnique: unique("comm_medium_contact_id_send_key_unique").on(
    table.medium,
    table.contactId,
    table.sendKey,
  ),
}));

export const insertCommSchema = createInsertSchema(comm).omit({
  id: true,
});

export type InsertComm = z.infer<typeof insertCommSchema>;
export type Comm = typeof comm.$inferSelect;

// Communications - SMS
export const commSms = pgTable("comm_sms", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  commId: varchar("comm_id").notNull().references(() => comm.id, { onDelete: 'cascade' }),
  to: varchar("to"),
  body: text("body"),
  data: jsonb("data"),
});

export const insertCommSmsSchema = createInsertSchema(commSms).omit({
  id: true,
});

export type InsertCommSms = z.infer<typeof insertCommSmsSchema>;
export type CommSms = typeof commSms.$inferSelect;

// Communications - Email
export const commEmail = pgTable("comm_email", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  commId: varchar("comm_id").notNull().references(() => comm.id, { onDelete: 'cascade' }),
  to: text("to"),
  toName: varchar("to_name"),
  from: text("from_address"),
  fromName: varchar("from_name"),
  replyTo: text("reply_to"),
  subject: text("subject"),
  bodyText: text("body_text"),
  bodyHtml: text("body_html"),
  data: jsonb("data"),
});

export const insertCommEmailSchema = createInsertSchema(commEmail).omit({
  id: true,
});

export type InsertCommEmail = z.infer<typeof insertCommEmailSchema>;
export type CommEmail = typeof commEmail.$inferSelect;

// Communications - SMS Opt-in
export const commSmsOptin = pgTable("comm_sms_optin", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  phoneNumber: text("phone_number").notNull().unique(),
  optin: boolean("optin").default(false).notNull(),
  optinUser: varchar("optin_user").references(() => users.id, { onDelete: 'set null' }),
  optinDate: timestamp("optin_date"),
  optinIp: varchar("optin_ip"),
  allowlist: boolean("allowlist").default(false).notNull(),
  publicToken: varchar("public_token").unique(),
  smsPossible: boolean("sms_possible"),
  voicePossible: boolean("voice_possible"),
  validatedAt: timestamp("validated_at"),
  validationResponse: jsonb("validation_response"),
});

const ipAddressRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$|^(?:[a-fA-F0-9]{1,4}:){7}[a-fA-F0-9]{1,4}$/;

export const insertCommSmsOptinSchema = createInsertSchema(commSmsOptin, {
  phoneNumber: z.string().min(1, "Phone number is required"),
  optinIp: z.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable(),
}).omit({
  id: true,
});

export type InsertCommSmsOptin = z.infer<typeof insertCommSmsOptinSchema>;
export type CommSmsOptin = typeof commSmsOptin.$inferSelect;

// Communications - Email Opt-in
export const commEmailOptin = pgTable("comm_email_optin", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  optin: boolean("optin").default(false).notNull(),
  optinUser: varchar("optin_user").references(() => users.id, { onDelete: 'set null' }),
  optinDate: timestamp("optin_date"),
  optinIp: varchar("optin_ip"),
  allowlist: boolean("allowlist").default(false).notNull(),
  publicToken: varchar("public_token").unique(),
  emailValid: boolean("email_valid"),
  validatedAt: timestamp("validated_at"),
  validationResponse: jsonb("validation_response"),
});

export const insertCommEmailOptinSchema = createInsertSchema(commEmailOptin, {
  email: z.string().email("Invalid email address"),
  optinIp: z.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable(),
}).omit({
  id: true,
});

export type InsertCommEmailOptin = z.infer<typeof insertCommEmailOptinSchema>;
export type CommEmailOptin = typeof commEmailOptin.$inferSelect;

// Communications - Postal
export const commPostal = pgTable("comm_postal", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  commId: varchar("comm_id").notNull().references(() => comm.id, { onDelete: 'cascade' }),
  toName: varchar("to_name"),
  toCompany: varchar("to_company"),
  toAddressLine1: text("to_address_line1").notNull(),
  toAddressLine2: text("to_address_line2"),
  toCity: text("to_city").notNull(),
  toState: text("to_state").notNull(),
  toZip: text("to_zip").notNull(),
  toCountry: text("to_country").notNull().default('US'),
  fromName: varchar("from_name"),
  fromCompany: varchar("from_company"),
  fromAddressLine1: text("from_address_line1"),
  fromAddressLine2: text("from_address_line2"),
  fromCity: text("from_city"),
  fromState: text("from_state"),
  fromZip: text("from_zip"),
  fromCountry: text("from_country").default('US'),
  description: text("description"),
  body: text("body"),
  fileUrl: text("file_url"),
  templateId: varchar("template_id"),
  mergeVariables: jsonb("merge_variables"),
  color: boolean("color").default(false).notNull(),
  doubleSided: boolean("double_sided").default(false).notNull(),
  mailType: varchar("mail_type").default('usps_first_class').notNull(),
  extraService: varchar("extra_service"),
  lobLetterId: varchar("lob_letter_id"),
  lobTrackingEvents: jsonb("lob_tracking_events"),
  expectedDeliveryDate: timestamp("expected_delivery_date"),
  data: jsonb("data"),
});

export const insertCommPostalSchema = createInsertSchema(commPostal).omit({
  id: true,
});

export type InsertCommPostal = z.infer<typeof insertCommPostalSchema>;
export type CommPostal = typeof commPostal.$inferSelect;

// Communications - Postal Opt-in
export const commPostalOptin = pgTable("comm_postal_optin", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  canonicalAddress: text("canonical_address").notNull().unique(),
  addressLine1: text("address_line1").notNull(),
  addressLine2: text("address_line2"),
  city: text("city").notNull(),
  state: text("state").notNull(),
  zip: text("zip").notNull(),
  country: text("country").notNull().default('US'),
  optin: boolean("optin").default(false).notNull(),
  optinUser: varchar("optin_user").references(() => users.id, { onDelete: 'set null' }),
  optinDate: timestamp("optin_date"),
  optinIp: varchar("optin_ip"),
  allowlist: boolean("allowlist").default(false).notNull(),
  publicToken: varchar("public_token").unique(),
  deliverable: boolean("deliverable"),
  deliverabilityAnalysis: jsonb("deliverability_analysis"),
  validatedAt: timestamp("validated_at"),
  validationResponse: jsonb("validation_response"),
});

export const insertCommPostalOptinSchema = createInsertSchema(commPostalOptin, {
  canonicalAddress: z.string().min(1, "Canonical address is required"),
  addressLine1: z.string().min(1, "Address line 1 is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().min(1, "State is required"),
  zip: z.string().min(1, "ZIP code is required"),
  country: z.string().min(1, "Country is required"),
  optinIp: z.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable(),
}).omit({
  id: true,
});

export type InsertCommPostalOptin = z.infer<typeof insertCommPostalOptinSchema>;
export type CommPostalOptin = typeof commPostalOptin.$inferSelect;

// Communications - In-App
export const commInapp = pgTable("comm_inapp", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  commId: varchar("comm_id").notNull().references(() => comm.id, { onDelete: 'cascade' }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: varchar("title", { length: 100 }).notNull(),
  body: varchar("body", { length: 500 }).notNull(),
  linkUrl: varchar("link_url", { length: 2048 }),
  linkLabel: varchar("link_label", { length: 50 }),
  status: varchar("status").notNull().default("pending"), // pending, read, expired
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
}, (table) => ({
  userIdIdx: index("comm_inapp_user_id_idx").on(table.userId),
  statusIdx: index("comm_inapp_status_idx").on(table.status),
  userStatusIdx: index("comm_inapp_user_status_idx").on(table.userId, table.status),
}));

export const insertCommInappSchema = createInsertSchema(commInapp, {
  title: z.string().min(1, "Title is required").max(100, "Title must be 100 characters or less"),
  body: z.string().min(1, "Body is required").max(500, "Body must be 500 characters or less"),
  linkUrl: z.string().max(2048, "Link URL must be 2048 characters or less").optional().nullable(),
  linkLabel: z.string().max(50, "Link label must be 50 characters or less").optional().nullable(),
  status: z.enum(["pending", "read", "expired"]).optional(),
}).omit({
  id: true,
  createdAt: true,
});

export type InsertCommInapp = z.infer<typeof insertCommInappSchema>;
export type CommInapp = typeof commInapp.$inferSelect;

// Communications - Tag Links (many-to-many between comm and options_comm_tags)
export const commTags = pgTable("comm_tags", {
  commId: varchar("comm_id").notNull().references(() => comm.id, { onDelete: 'cascade' }),
  commTagId: varchar("comm_tag_id").notNull().references(() => optionsCommTags.id, { onDelete: 'cascade' }),
}, (table) => ({
  pk: primaryKey({ columns: [table.commId, table.commTagId] }),
  commTagIdIdx: index("comm_tags_comm_tag_id_idx").on(table.commTagId),
}));

export const insertCommTagLinkSchema = createInsertSchema(commTags);

export type InsertCommTagLink = z.infer<typeof insertCommTagLinkSchema>;
export type CommTagLink = typeof commTags.$inferSelect;

// Flood control table for rate limiting
export const flood = pgTable("flood", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  event: varchar("event").notNull(),
  identifier: varchar("identifier").notNull(),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
}, (table) => ({
  eventIdentifierIdx: index("flood_event_identifier_idx").on(table.event, table.identifier),
  expiresAtIdx: index("flood_expires_at_idx").on(table.expiresAt),
}));

export const insertFloodSchema = createInsertSchema(flood).omit({
  id: true,
});

export type InsertFlood = z.infer<typeof insertFloodSchema>;
export type Flood = typeof flood.$inferSelect;

// Snapshots — generic point-in-time entity copies (self-contained JSON
// export bundles). Core table: entity types from any domain may participate.
// Snapshots are process output and intentionally do not receive
// entity_metadata record-history rows; capture provenance belongs here.
export const snapshots = pgTable("snapshots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  createdAt: timestamp("created_at").default(sql`now()`),
  authorId: varchar("author_id").references(() => users.id, { onDelete: 'set null' }),
  authorName: text("author_name"),
  entityType: varchar("entity_type", { length: 100 }).notNull(),
  entityId: varchar("entity_id").notNull(),
  label: text("label"),
  data: jsonb("data").notNull(),
}, (table) => ({
  entityIdx: index("snapshots_entity_type_entity_id_created_at_idx").on(table.entityType, table.entityId, table.createdAt),
}));

export const insertSnapshotSchema = createInsertSchema(snapshots).omit({
  id: true,
  createdAt: true,
});

export type InsertSnapshot = z.infer<typeof insertSnapshotSchema>;
export type Snapshot = typeof snapshots.$inferSelect;

// Business Calendars — core tool for business-day computations (e.g. "11
// business days after start"). A calendar composes closure/open "sources":
// weekends, manual closed days, vacations, forced-open days, and holiday
// types from the date-holidays library (region lives in data.region).
export const businessCalendarSources = [
  "weekends",
  "manual-byday",
  "manual-vacation",
  "manual-open",
  "date-holiday-public",
  "date-holiday-bank",
  "date-holiday-observance",
  "date-holiday-school",
  "date-holiday-optional",
] as const;
export type BusinessCalendarSource = (typeof businessCalendarSources)[number];

export const businessCalendarDataSchema = z.object({
  region: z.string().optional(),
  weekends: z.array(z.number().int().min(1).max(7)).optional(),
}).passthrough();
export type BusinessCalendarData = z.infer<typeof businessCalendarDataSchema>;

export const businessCalendars = pgTable("business_calendars", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").unique(),
  name: text("name").notNull(),
  description: text("description"),
  sources: text("sources").array().notNull().default(sql`'{}'::text[]`),
  data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
});

export const businessCalendarManualByday = pgTable("business_calendar_manual_byday", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  calendarId: varchar("calendar_id").notNull(),
  ymd: varchar("ymd").notNull(),
}, (table) => ({
  fkCalendar: foreignKey({
    name: "bcal_manual_byday_calendar_id_fkey",
    columns: [table.calendarId],
    foreignColumns: [businessCalendars.id],
  }).onDelete("cascade"),
  uniqueCalendarYmd: unique("bcal_manual_byday_calendar_id_ymd_unique").on(table.calendarId, table.ymd),
}));

export const businessCalendarManualVacation = pgTable("business_calendar_manual_vacation", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  calendarId: varchar("calendar_id").notNull(),
  startYmd: varchar("start_ymd").notNull(),
  endYmd: varchar("end_ymd").notNull(),
}, (table) => ({
  fkCalendar: foreignKey({
    name: "bcal_manual_vacation_calendar_id_fkey",
    columns: [table.calendarId],
    foreignColumns: [businessCalendars.id],
  }).onDelete("cascade"),
  startBeforeEnd: check("bcal_manual_vacation_range_check", sql`start_ymd <= end_ymd`),
}));

export const businessCalendarManualOpen = pgTable("business_calendar_manual_open", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  calendarId: varchar("calendar_id").notNull(),
  ymd: varchar("ymd").notNull(),
}, (table) => ({
  fkCalendar: foreignKey({
    name: "bcal_manual_open_calendar_id_fkey",
    columns: [table.calendarId],
    foreignColumns: [businessCalendars.id],
  }).onDelete("cascade"),
  uniqueCalendarYmd: unique("bcal_manual_open_calendar_id_ymd_unique").on(table.calendarId, table.ymd),
}));

const ymdString = z.string().refine(isValidYmd, "must be YYYY-MM-DD");

export const insertBusinessCalendarSchema = createInsertSchema(businessCalendars).omit({
  id: true,
}).extend({
  siriusId: z.string().nullish(),
  description: z.string().nullish(),
  sources: z.array(z.enum(businessCalendarSources)).default([]),
  data: businessCalendarDataSchema.default({}),
});

export const insertBusinessCalendarManualBydaySchema = createInsertSchema(businessCalendarManualByday).omit({
  id: true,
}).extend({ ymd: ymdString });

export const insertBusinessCalendarManualVacationSchema = createInsertSchema(businessCalendarManualVacation).omit({
  id: true,
}).extend({ startYmd: ymdString, endYmd: ymdString }).refine(
  (v) => v.startYmd <= v.endYmd,
  { message: "startYmd must be <= endYmd", path: ["endYmd"] },
);

export const insertBusinessCalendarManualOpenSchema = createInsertSchema(businessCalendarManualOpen).omit({
  id: true,
}).extend({ ymd: ymdString });

// ── Help entries ────────────────────────────────────────────────────
// Site-wide configurable help text. Each entry lists one or more URL
// path patterns (SQL LIKE-style, `%` wildcards, e.g.
// `/config/dispatch-job-type/%/eligibility-plugins`). Pages fetch the
// entries matching their current path and render the summary inline,
// with `details` (limited HTML) behind a "more" affordance.
export const helps = pgTable("help", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  paths: text("paths").array().notNull().default(sql`'{}'::text[]`),
  summary: text("summary").notNull(),
  details: text("details"),
  data: jsonb("data"),
});

export const insertHelpSchema = createInsertSchema(helps).omit({
  id: true,
}).extend({
  paths: z.array(z.string().trim().min(1, "path pattern cannot be empty")).min(1, "at least one path pattern is required"),
  summary: z.string().trim().min(1, "summary is required"),
  details: z.string().nullish(),
});

export type InsertHelp = z.infer<typeof insertHelpSchema>;
export type Help = typeof helps.$inferSelect;

export type InsertBusinessCalendar = z.infer<typeof insertBusinessCalendarSchema>;
export type BusinessCalendar = typeof businessCalendars.$inferSelect;
export type InsertBusinessCalendarManualByday = z.infer<typeof insertBusinessCalendarManualBydaySchema>;
export type BusinessCalendarManualByday = typeof businessCalendarManualByday.$inferSelect;
export type InsertBusinessCalendarManualVacation = z.infer<typeof insertBusinessCalendarManualVacationSchema>;
export type BusinessCalendarManualVacation = typeof businessCalendarManualVacation.$inferSelect;
export type InsertBusinessCalendarManualOpen = z.infer<typeof insertBusinessCalendarManualOpenSchema>;
export type BusinessCalendarManualOpen = typeof businessCalendarManualOpen.$inferSelect;

/** A payment method plus its metadata creation date. */
export type LedgerPaymentMethodWithCreatedDate = LedgerPaymentMethod & {
  createdDate: Date | null;
  createdBy?: string | null;
};

export type { CheckoutPayment as LedgerPaymentAttempt, CreateCheckoutPayment as InsertLedgerPaymentAttempt } from "./ledger/payment-lifecycle";
