# GBHET merge: cross-site review

Reviewed November 28, 2026. This is a working document for code cleanup, not product documentation. Its contents are intentionally excluded from Git.

## 1. Exact scope

**This reviews what changed in main from immediately before yesterday morning's GBHET merge through the start of this review. It is not a review of all work since November 17.**

- Before: `fa7806ee9504346c338eea78cbc3761825f74c28`, main on November 27 at **9:00:06 a.m. Eastern**.
- Merge: `ecffe77d7bc0123f6f2c02bec4271cf35da03d87`, November 27 at **9:42:20 a.m. Eastern**. The before commit is its first parent.
- Completed source extraction: `48402ef4a7bd18fa12b519a22cf4159e0f0afad5`, November 27.
- After: `89bb61652c7e45847d9faf64ace17c020f9eaf39`, this task's starting HEAD, November 28.

Method: direct before/after tree comparison, with rename/move tracing and selective history inspection. Older dates encountered while tracing a branch change do not widen the baseline. An older branch change counts only if it became a change to main in this comparison. Unchanged pre-merge behavior is not labeled a new regression.

Code inside `components/sitespecific.gbhet*` is accepted and excluded from correctness review. This includes the umbrella, Legal, Pension, and Shifts directories. Their public ownership/removal documentation is consulted only to establish the retained application's contract.

Later independent work is included because it changed main after the merge, but identified separately: the Drizzle upgrade, database-error lint, payment-batch conflict repair, optional container PDF support, and Freeman/T631 source exclusions.

## 2. Executive summary

**This was more than a GBHET code relocation.** The merge brought changes to shared worker identity/import behavior, worker search, bulk delivery, compliance reporting, ledger operations, wizard execution, authentication/static serving, and upgrade handling. Those changes remain relevant to other clients after GBHET source is removed.

Three retained-code issues deserve special attention:

1. **High — the new administrative payment rebuild deletes old entries before attempting replacements.** Disabled plugins, failures, or interruption can leave balances missing previously recorded credits. The operation covers every payment, not just GBHET.
2. **High — alternate-tax-ID provisioning bypasses maintenance-aware startup deferral.** Restarting an application against a database already in maintenance reaches an unconditional INSERT after read-only enforcement is armed.
3. **Medium — downloading an offline postal CSV marks a whole mixed-channel message sent.** Remaining email/SMS/in-app participants can then stop being processed automatically.

Two additional changes merit explicit policy acceptance rather than being described as confirmed defects: alternate-tax identity is now a shared import/startup policy, and charge entries now use the plugin's transaction date rather than falling back to creation time.

The review does **not** establish that any live client has already suffered these outcomes. No production data was queried and no financial rebuild, import, delivery, or maintenance restart was executed.

## 3. Prioritized findings

### F1. High: destructive payment rebuild can permanently remove entries without replacement

**Classification:** confirmed unsafe source-level failure path; actual affected balances not measured.

**Who and when:** administrators of any ledger-enabled client who run **Delete & Rebuild All Payment Entries**, particularly with plugins disabled, changed configuration, execution/write failures, or process interruption.

**Evidence**

- `server/modules/ledger/payments.ts:408-458`: the new admin route loads all payments, deletes payment-linked entries for each payment, and then calls charge processing. There is no encompassing delete-and-rebuild transaction in this route.
- `server/storage/ledger.ts:1510-1517`: deletion selects solely by reference type and ID; it does not restrict the delete to entries the currently enabled plugins can recreate.
- `server/modules/ledger/payments.ts:432-448`: failures are accumulated after deletion; an error response entry does not restore deleted entries. The ordinary execution path can also return no replacement transactions.
- `server/plugins/ledger/charge/executor.ts:185-228`: entry creation continues after individual failures and returns a failure count instead of throwing all the way out.
- `client/src/pages/config/ledger/settings.tsx:207-211,240-257`: the interface accurately describes the destructive action and offers a missing-entry check. It does not require that check before the live action.

**Impact:** prior payment credits or other payment-linked entries can disappear. A plugin that is now disabled need not report an execution failure merely because it produced no transactions. Other payments can already have been changed by the time an error or interruption stops the request. A read-only missing-entry count is not a replacement preview and does not prove the rebuild will preserve balances.

**Baseline distinction:** charge execution already had a soft-failure strategy. The new issue is exposing that strategy behind a new delete-all-then-rebuild operation; this report is not claiming soft failure itself was introduced yesterday. Normal payment saves are not the same operation as this administrative rebuild.

**Review priority:** treat the live rebuild as a potentially destructive financial operation, not a harmless resave. Determine whether anyone used it and whether historical entries require reconciliation before relying on it for cleanup.

### F2. High: maintenance-mode restart reaches an unconditional startup write

**Classification:** confirmed source-level incompatibility; not reproduced against a live maintenance database.

**Who and when:** any deployment booting while its persisted system mode is maintenance, whether or not GBHET components are installed or enabled.

**Evidence**

- `server/app-init.ts:301-309`: schema bring-up is followed by arming maintenance enforcement.
- `server/app-init.ts:572-580`: singleton reconciliation uses the maintenance-aware boundary, but the following alternate-tax-ID provisioning call is awaited directly.
- `server/storage/workers/tax-identity.ts:21-37`: provisioning acquires a lock, checks existing definitions, and executes INSERT with conflict-do-nothing. It does not return early when the canonical row already exists.
- `server/services/maintenance-mode.ts:89-103`: checked-out connections receive read-only defaults while maintenance is active.
- `server/services/boot/startup-deferrals.ts:18-37`: the existing boundary defers named mutating startup work during maintenance; this new call bypasses it.

**Impact:** an already-provisioned ID type does not make the call read-only: INSERT remains a write statement even if a conflict would insert nothing. The call can reject bootstrap before the application becomes available for the administrator to leave maintenance.

**Baseline distinction:** the unconditional alternate-tax-ID startup call is new in the before/after comparison. Maintenance enforcement and the intended deferral mechanism already existed.

**Review priority:** check this startup path before relying on maintenance-mode restarts on any client. This is a shared startup concern, not a Legal import concern.

### F3. Medium: postal export completion can stop other channels on the same message

**Classification:** confirmed mixed-channel control-flow gap; no real message was sent or exported.

**Who and when:** operators of the bulk component with an offline message containing postal plus another channel, when at least one postal recipient is exportable and other-channel recipients are still pending.

**Evidence**

- `server/modules/bulk/mail-csv.ts:77-87`: eligibility requires offline mode and inclusion of postal, not postal-only media.
- `server/modules/bulk/mail-csv.ts:150-155`: any nonempty CSV causes the parent message to become sent and clears its schedule; there is no all-channel completion check.
- `server/plugins/system/cron/plugins/bulkDeliver.ts:99-105`: automatic processing selects queued messages.
- `server/plugins/system/cron/plugins/bulkDeliver.ts:143-145`: while an offline message is queued, only postal is excluded; its other channels are otherwise eligible for automatic processing.
- `tests/bulk/mail-csv.test.ts:54-59,151`: existing tests include a mixed postal/email fixture and expect the parent sent-state write. This does not demonstrate that the remaining email recipients are subsequently processed.

**Impact:** exporting the mailing can remove the parent from automatic processing while leaving email/SMS/in-app recipients pending. Resetting/requeueing or manual delivery may be required. The outcome depends on operation order; a cron run already processing an earlier snapshot may finish some recipients.

**Baseline distinction:** this CSV completion path is new. Marking the mailing sent on download is an intentional requirement; the issue is using the same parent status to control still-pending channels.

**Review priority:** preserve the desired download-means-mailing-completed behavior while deciding the mixed-channel completion contract. Do not assume that a sent parent means every channel was handled.

## 4. Architectural and behavior changes outside GBHET

### A. Worker identity, matching, search, and imports

- The base feed now uses a shared tax-identity classifier/resolver rather than passing every original value through the lossy SSN parser. Shared placeholders and contradictory identity claims are refused; acceptable alternate identifiers use a reserved worker-ID type.
- New-worker identity claims use transactions and identity-key locks. This protects contact/worker/identifier creation; it is not a claim that every side effect of an entire multi-row import is one atomic operation.
- Name/ID and contact searching are separate inputs. Name/ID search includes worker display/given/family names, Sirius ID, and configured list-visible IDs; contact search covers email and active phone/postal records. Terms within each search are combined rather than treated as one unrestricted combined field.
- Alternate Tax IDs are deliberately excluded from ordinary ID lists, contact exports, and EDLS quicksearch. Their management has additional permission checks. These restrictions affect shared infrastructure, not just Legal uploads.

**Policy to accept explicitly:** the shared identifier classifier may accept an alternate identifier where the previous parser would have stripped characters or rejected it. This changes matching and refusal behavior for non-GBHET feeds using the base engine. The startup provisioner also refuses an existing conflicting name/key/validator definition; it does not silently adopt it. A client already using a custom “Alternate Tax ID” definition can therefore need configuration reconciliation before startup.

**References:** `server/storage/worker-search-conditions.ts:23-84`; `shared/utils/worker-tax-identity.ts:16-54`; `server/storage/workers/tax-identity.ts:21-37,61-120`; `server/plugins/wizards/engine/feed.ts:758-772`; `server/modules/workers/ids.ts:10-19,24-30`; `components/edls/server/plugins/quicksearch/plugins/edls-sheet.ts:93-96,191-195,220-224`.

### B. Bulk-message enrollment and templates

- List actions can create a message or enroll recipients into an existing one. Enrollment creates missing contact/channel pairs without resetting existing delivery records.
- The generic existing-message flow can target queued or sent messages, not just drafts. Queued messages keep their schedule, so newly enrolled contacts can be processed by the next eligible delivery run. A sent message is not automatically requeued by enrollment.
- Applying a template is different from adding recipients: template application requires a draft whose delivery has not started. The generic flow's permissive recipient enrollment is not evidence that templates can overwrite delivered message content.
- Employer Compliance is more restrictive than generic enrollment: its existing-message path requires an unstarted draft, preserves saved report values, checks report scope, and refuses contacts without the required employer context.

**Operational policy:** adding contacts to a queued message can authorize delivery without a separate new queue action. Adding contacts to a sent message creates pending recipients but does not itself restart automatic delivery. These are important workflow semantics, not findings of an authorization bypass.

**References:** `server/modules/bulk/messages.ts:153-225`; `server/modules/bulk/enqueue-recipients.ts:9-28`; `server/services/bulk-enqueue-templates.ts:39-58`; `server/modules/employer-compliance.ts:227-247`; `server/services/compliance-enqueue-snapshot.ts:11-31`; `client/src/components/bulk/existing-message-chooser-content.tsx:63-68`; `server/plugins/system/cron/plugins/bulkDeliver.ts:99-105`.

### C. Postal delivery, consent, and compliance

- Offline postal delivery uses a CSV export rather than an individual provider send. Export selection tracks completed attempts, repairs missing links, records address failures, and writes offline communications/participant links transactionally. A recorded export means prepared for offline mailing, not physical delivery.
- Saved-address email opt-in controls are exposed from contact/worker email management using the existing opt-in endpoints, rather than only from communication screens.
- Employer dashboard and letter calculations share a report service. Bulk letters can use captured report values instead of recalculating earlier recipients' letters when later recipients are added.
- Worker Comms Compliance is a new optional staff-gated shared feature: configurable worker populations are compared against tagged communication evidence, with status/channel/date restrictions applied to the same communication. Bulk handoff rechecks membership rather than trusting arbitrary client-selected IDs. It measures the configured evidence, not guaranteed legal receipt.

**References:** `server/modules/bulk/deliver.ts:139-148`; `server/modules/bulk/mail-csv.ts:73-166`; `server/storage/bulk/offline-postal.ts:34-64,74-166`; `client/src/components/comm/EmailOptinSettings.tsx:43-77`; `server/services/employer-compliance.ts:44-61`; `server/plugins/tokens/plugins/compliance.ts:55-92`; `server/modules/worker-comms-compliance.ts:18-22,55-65`; `server/storage/worker-comms-compliance.ts:8-42`; `server/services/worker-comms-compliance.ts:71-84`.

### D. Ledger storage, dates, and event ownership

- Shared payments now support upload-linked identity and employer-submitted review status. Upload-linked payments are protected against ordinary hard deletion, and ordinary payment updates can lock the payment row.
- Inline payment reconciliation emits an after-commit notification marked as already handled by the charge owner. The payment listener honors that marker. This clarifies execution ownership; it is not a claim that every old event path demonstrably double-charged.
- Allocation lookup now retains identity in non-cleared states so prior credits can be removed when a receipt returns to draft/review/canceled.
- **Material date change:** the common charge executor now explicitly passes the transaction's date to ledger storage. Previously omission let storage default to the current time. Historical payment/charge processing can therefore place newly created entries in a different accounting period than the old execution path, even with the same amount. Statement date remains a separate concept.

The date change is an intentional-looking financial semantic change requiring acceptance, not a demonstrated arithmetic defect. It makes F1's unqualified historical rebuild more consequential.

**References:** `server/storage/ledger.ts:604-615,846-849,1443-1450`; `server/modules/ledger/payments.ts:15-24,629-665`; `server/plugins/ledger/charge/listener.ts:26-29`; `server/plugins/ledger/charge/plugins/paymentSimpleAllocation.ts:165-169`; `server/plugins/ledger/charge/executor.ts:196-205`. Baseline comparison: that executor call omitted `date` before the merge.

### E. Wizard/feed framework

- Shared dispatcher additions include optional serialized submit, before-run validation, post-persistence hooks, failure status, and a requested next step validated against registered steps. Background work is launched outside the caller's completed transaction.
- Feed mapping can inherit a prior mapping and reconcile header names when columns move. Mapping groups can require alternatives instead of a single hard-coded required field.
- Processing awaits progress persistence and reports completed versus completed-with-errors back to the shared dispatcher. Other feed types can now finish with a different top-level status instead of remaining drafts.

These are real shared lifecycle changes, but the inspected comparison did not establish an additional new cross-client defect. The existing asynchronous run flow should not be described as exactly-once execution merely because it now checks an in-progress flag.

**References:** `server/plugins/wizards/dispatcher.ts:240-252,332-404`; `server/plugins/wizards/plugins/feed-mapping.ts:19-90`; `server/plugins/wizards/plugins/feed-steps.ts:168-202,213-231,382-405`.

### F. Core upgrades, ownership, and removability

- A small existing-runner extension mechanism lets installed components finish their part of a historical core migration before the core version is stamped. This is historical upgrade participation, not permission to run component functionality when disabled.
- Before core migration 1116, the upgrade reconciles core prerequisites from the colliding 1111-1115 histories by their registered identities rather than inferring lineage from a GBHET table.
- Historical migrations have additional shape/absence handling for final-shape publishing and optional tables. These changes affect every applicable client's upgrade path, not just Legal.
- Component manifests/discovery now own the relocated schemas, storage, routes, plugins, client contributions, and historical site work. Removing the source is not a request to delete retained database tables or settings.
- Removal has an approved prerequisite: a database older than core 1013 must first finish upgrading with the family installed. Fresh databases and the known 1115 lineage have a different supported path. Do not describe removability as support for arbitrary unupgraded databases.

**References:** `server/services/boot/migration-runner.ts:28-57`; `scripts/migrate/helpers/repair-core-prerequisites.ts:12-25`; `scripts/migrate/core/1116_rename_btu_cardcheck_vendor.ts:54-57`; `scripts/migrate/core/1016_backfill_charge_plugin_configs.ts`; `components/sitespecific.gbhet/README.md:15-27`.

### G. Authentication, file authority, and unrelated components

- The shared policy fallback loader now calls the actual storage methods. Previously optional calls to nonexistent names could look like missing records and deny non-admin users.
- File-read policy recognizes both legacy user-ID and contact-ID uploader identities, after checking entity-file authority. This intentionally broadens a legacy uploader fallback; it does not replace the primary entity access decision.
- Clerk session restoration skips document requests and continues on API paths; static production HTML is preloaded and served without the prior asynchronous file-send path. These changes address login/document response failures and affect all clients using those paths.
- Direct non-GBHET component edits are comparatively small: database-error inspection in grievance, worker, dispatch, EDLS, Freeman migration, and T631 paths; employer label/sorting presentation; and EDLS exclusion of alternate-tax IDs. They are not wholesale rewrites of those clients' storage.

No additional confirmed authorization bypass was established by these inspected changes. This is not a penetration test or a guarantee that the whole application is secure. Sensitive diagnostic logging was not treated as a review finding, in accordance with the owner's stated concern.

**References:** `server/services/policy-context.ts:104-112`; `shared/access-policies/file/read.ts:66-79`; `server/auth/providers/clerk.ts` (before/after middleware diff); `server/vite.ts:136-177`; `components/grievance/server/modules/grievances/grievances.ts`; `components/sitespecific.t631.interviews/server/modules/sitespecific/t631/interviews.ts`; `components/edls/server/plugins/quicksearch/plugins/edls-sheet.ts`.

### H. Independent changes after the merge

- `2f70deb41`: Drizzle advanced from 0.39.3 to 0.45.2; PostgreSQL diagnostics are explicitly inspected through the shared helper, without mutating errors into a compatibility shape. Business decisions stay with callers.
- `d1879c77b`: an architecture check enforces shared database-error inspection. Broad existing duplicate-error mappings are not automatically made constraint-specific by this migration.
- `d408c2e38`: payment-batch assignment now uses conflict-do-nothing plus a separate winner lookup instead of catching a uniqueness exception inside the caller's transaction. That previously broken continuation is **not** an outstanding finding in this report.
- `9898da33f`: container PDF/browser support is opt-in; ordinary images remain browser-free.
- `8f3e62238`: Freeman and T631 build contexts exclude the GBHET family. Removing optional source does not remove the shared behavior discussed above.
- The comparison also includes build-memory/lockfile/package updates. These are deployment changes, not evidence that a GBHET-specific algorithm now runs on every client.

**References:** `package.json` before/after dependency and build-script diff; `shared/utils/database-error.ts`; `scripts/dev/check-database-error-inspection.ts`; `server/storage/ledger.ts:2170-2191`; `docker/Dockerfile.pdf.dockerignore`; `docker/Dockerfile.freeman.dockerignore`; `docker/Dockerfile.t631.dockerignore`.

## 5. Verification and limits

Performed:

- Verified merge parents, timestamps, baseline, extraction endpoint, and review HEAD.
- Compared retained source with the exact pre-merge main tree, traced relevant callers and failure paths, and inspected relevant existing test expectations.
- Checked scratch initialization with a harmless sentinel: repeated creation preserved contents, Git ignored the sentinel, and no scratch files were tracked.
- Shell syntax check passed for post-merge setup.
- The Docker variant architecture check passed after adding scratch exclusions to all full-application baseline ignores. The PDF smoke-image context already excludes everything except its explicit fixture.

Not performed:

- No live/production queries, migrations, schema pushes, imports, payment rebuilds, postal exports, vendor sends, or maintenance-mode restarts.
- No signed-in UI walkthrough, penetration test, new permanent tests, or full runtime replay of every branch path.
- Existing tests are supporting evidence, not a claim that they were executed during this review.
- Previous extraction verification is historical evidence, not proof that every current deployment/data lineage works today.

The three findings are supported by current control flow, but their real-world frequency and any past data impact remain unknown. No application fixes were implemented; any separately surfaced suggestions require their own approval.

## 6. Retention and delivery

Working file: `scratch/reviews/gbhet-cross-site-review.md`, under `/home/runner/workspace` in this execution workspace. Its contents must stay out of Git, publishing, and Docker contexts.

The directory is local retained working storage, not a backup. Repeated setup must not clear it. Git does not transfer ignored task files into a different main workspace. A file verified here is not proof of a copy elsewhere.

The complete report is also delivered directly in the task's final response, plus an attachment. Neither an attachment catalog entry nor a task merge alone is treated as proof that an ignored report file was transferred.
