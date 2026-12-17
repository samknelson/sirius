# S1 file attachments

The authoritative specification is `docs/s1-migration/plan-v2.md`, Part B.
Part A configuration is operator-owned; this loader never changes it.
`load-files.ts` runs last in the fleet and records the standard `s1-files`
run envelope in the existing migration run-history view (the view enumerates
stored runs dynamically, without a separate loader catalog).

Prerequisites: a complete raw-file inventory from `stage.ts`, existing owner
mappings, verified maintenance mode, `TZ=America/Los_Angeles`, enabled ledger,
and usable private worker/employer/ledger_payment/wizard file areas (Entity
Files config). The `wizard` area is new with loader logic version 2: without a
usable private `wizard` area the loader exits before any write.

**Logic version 3: upload pointer.** Before handoff (see the employer-wizard
section below), the loader sets the migrated wizard's `uploadedFileId`,
`fileName` and Upload → Map in the same transaction, and under the same
`wizard-attachments:<id>` lock, as the feed's current-file attachment. When S1
replaces the file, the pointer moves, and step data prepared from the old file
is cleared. After handoff, the pointer never moves, and the loader counts
`uploadPointer.s2_owned_file_changed`. A current file that the Upload step would
refuse (anything other than CSV or XLSX/XLS) is attached but not set, and is
counted in `uploadPointer.file_not_runnable`, grouped by extension. A file
that the Upload step's parser rejects is treated the same way. Setting or moving
the pointer also stores the Upload step's Map metadata (`columnCount`,
`previewRows`, `totalRows`), parsed from the file bytes. Counts appear
under `detail.uploadPointer`. Scripts use only
the task's filesystem environment, not app environment overrides. The archive
must not be configured in `FILESYSTEMS`.

```
npx tsx scripts/s1-migration/load-files.ts --migration-mode \
  [--dry-run] [--force-reconcile] [--max-bytes 104857600] [--limit N] \
  [--allow-rejects bytes_missing,owner_unresolved,file_row_missing] \
  [--allow-findings size_differs,mapping_repaired,mapping_dangling] \
  [--missing-file-list /secure/output/missing-files.json]
```

The production fleet allows only `bytes_missing`, `owner_unresolved` and
`file_row_missing`: plan v2 acceptance criterion 2 covers about 440 missing
bytes and 3 unresolved owners; the operator ruled `file_row_missing` acceptable
on 2026-11-22 (2 in production, referencing fids absent from S1 `file_managed`).
The dev profile is unchanged. No file findings or other reject reasons are
automatically approved. `--limit` limits new byte-backed writes, including
owner moves; it does not truncate candidate discovery or authorize deletions.
`--dry-run` reports missing types in `detail.fileTypesToCreate` (eight on a fresh
target), performs archive HEAD checks and writes no database or destination
objects. Type collisions and incompatible definitions still refuse both modes.
The optional report file
contains only fid/sourceNid pairs.

Employer upload files (operator ruling 2026-11-30) attach to the existing
historical upload wizards (`s1-employer-upload-<feed nid>`; corrections to
their own correction wizard). The dry run and run detail add, as counts only
(never file names): `contextCounts.wizard`, `typeCounts` for
`employer-upload-file`/`employer-upload-prior-file`,
`archive_only_feed_no_wizard` (total and `byFeedType`), `same_file_on_wizard`
(a fid on a feed and its own log; not a reject), `bytesToCopy` per context,
`wizardExtensionCounts`, and `wizardBySource` (original vs correction files,
type counts and bytes). Feed files can raise `bytes_missing` (about 257 legacy
feed files) and `too_large`; report them for an operator ruling. Do not add
`too_large` or new extensions to an allow list without that ruling.

Raw-only refresh includes file metadata; skip-raw leaves it untouched.
Incomplete or changing raw extraction never publishes a partial inventory or
deletes stale rows. A changing inventory retries the complete two-pass read up
to three times with a short pause. Exhaustion records `skipped_changing` in the
stage report without failing other staging work. The previous inventory and
evidence row remain untouched; separate latest-attempt admission stays blocked.
The files loader then exits nonzero with `file_inventory_unverified` before
writing files or types. Run a successful raw refresh before retrying files.
Existing installations also need that refresh to establish the admission row.
Other extraction errors still fail staging. Reads are keyset-paged; only metadata is buffered.
Local synthetic rehearsal uses `--archive-directory` and requires local
destination providers. Normal operation uses the AWS default credential chain,
`S1_FILES_ARCHIVE_BUCKET`, and `S1_FILES_ARCHIVE_PREFIX` (default `private/`).
Never use production connections for a synthetic rehearsal.

The dedicated `s1-files` advisory-lock session sends `SELECT 1` every 60
seconds, including source loading and owner preflight. A client error, pool
error, or failed heartbeat stops the loader at the next candidate boundary
with `s1-files failed: database_connection_lost` and a nonzero exit. No driver
error details are printed. Shutdown drains deferred storage work, clears the
heartbeat, destroys the lock client, and attempts pool shutdown independently.
Retry normally after connectivity is restored: committed attachments missing
their mapping are adopted through provenance (`mapping_repaired`), not
duplicated. Uncommitted row writes roll back; uncertain orphan objects remain
for the destination consistency sweep rather than risking committed bytes.

The isolated rehearsal includes an actual backend termination during mapping
and a dry run paused for more than 15 minutes with a two-minute server idle
timeout. Allow roughly 17 minutes for the complete rehearsal.

Missing objects younger than 48 hours are pending, not rejects. Non-private
URIs and older missing objects reject. Authorization/network failures are
separate errors, never missing-byte evidence. The default maximum is 100 MiB.
Deletion is loader-scoped and removes only destination attachments/objects;
more than 50 sweep candidates require explicit `sweep_over_limit` allowance.
Current rejected, pending, and limited source identities remain protected.
Provenance adoption and dangling-map recovery emit findings for review.
`size_differs` is an archive HEAD observation during create/owner-move checks,
not a comparison re-emitted on unchanged daily files. Verification uses the
actual stored size. An unchanged rerun performs no archive GETs or file writes.

A missing resolved context owner rejects only its candidate as `owner_missing`.
Malformed material/election JSON rejects its candidate as `source_json_invalid`.
Malformed merge logs produce a count-only `merge_log_invalid` finding; a readable
from-nid and its upstream chains reject as `merge_unresolved`. Conflicting edges
and cycles likewise reject their dependent handlers, without stopping healthy
candidates. Unreadable from-nids are never guessed. These new reasons/findings
are not allowed by either fleet profile and keep the files step failing until
reviewed. Rejected candidates retain protection from deletion sweeps.

Storage sampling must be zero and migration debug logging unset; filenames,
URIs, material titles, and summaries are not diagnostic fields.
Original names, dates, material metadata, election status and dependent links
remain in the protected attachment records. Existing attachment help remains
sufficient: no new UI actions, permissions, or serving behavior are introduced.
The D1 SQL writes the UTC-naive representation used by the actual Drizzle
`files.uploadedAt` Date codec; a session-local SQL conversion would make the
download metadata report a different instant. Verification checks both SQL
storage and the application read path. The process/session timezone gate remains
America/Los_Angeles as required by the rest of the migration framework.

Run the isolated rehearsal after the scripts check:
`node scripts/s1-migration/dev/rehearse-files.mjs`.
It launches its own disposable PostgreSQL cluster and supplies a clean child
environment with only local source/target databases and local file providers.
Its source adapter translates keyset parameter placeholders for PostgreSQL;
this is not a claim of real MariaDB transport or production performance proof.

Real-data count tolerance, throughput, fund missing-file review, and UI spot
checks are operator acceptance work, not conclusions from synthetic tests.
Release requires a registry `repository@sha256:...` manifest digest built from
the tested source. A source revision or local image ID is not that evidence.

## Data Migration: Employer Wizards

**Implementation approved for merge; data migration not yet verified.** The
operator chose to merge the implementation first and perform protected-environment
rehearsal and authenticated acceptance separately. The approved
representation is actual S2 employer-upload wizards, not placeholders. Their S1
files are attached separately by `load-files.ts` (see above) and are view/download
only; do not imply resume, rerun, or edit support.
Do not backfill completed upload status from hours or auto-created period trackers.

The operator's 2026-11-20 instruction supersedes the original 153-ID allowance:
use the ordinary reason-based reject policy, with `missing_upload_parent` and
`missing_employer_node` allowed when explicitly passed. This includes new source
IDs with those reasons, not only the original 139 missing-employer and 14
missing-parent records. Keep all rejects counted and sampled. The original
cohort manifest is historical evidence only, not a runtime dependency. This
does not authorize deleting/repairing source data or allowing other failures.

The source inventory, reopened DROP decisions, required protected-environment
inspection, intended run order, and outstanding reconciliation evidence are in
[Data Migration: Employer Wizards](../../docs/s1-migration/employer-wizard-history.md).
The fleet stages `sirius_feed` and runs `load-employer-wizards.ts` immediately
after `load-employers.ts`, before policies and the unchanged financial sequence.
Both profiles pass `--allow-rejects missing_upload_parent,missing_employer_node`
to the loader. Ad hoc callers use the same argument; without it, these reasons
also fail the normal reject gate. Already-mapped sources that become unresolved
remain blocking `mapped_source_unresolved` failures.

Run inside the authorized migration environment, after full verified staging of
`sirius_feed`, `sirius_log`, and `grievance_shop` and the employer loader:

```sh
npx tsx scripts/s1-migration/load-employer-wizards.ts --dry-run --limit 100 --allow-rejects missing_upload_parent,missing_employer_node
npx tsx scripts/s1-migration/load-employer-wizards.ts --dry-run --allow-rejects missing_upload_parent,missing_employer_node
# Authorized rehearsal only, with app writers stopped as for the other loaders:
npx tsx scripts/s1-migration/load-employer-wizards.ts --allow-rejects missing_upload_parent,missing_employer_node
# Repeat exactly to prove unchanged identity and correspondence:
npx tsx scripts/s1-migration/load-employer-wizards.ts --allow-rejects missing_upload_parent,missing_employer_node
```

Do not execute the write commands merely because the bounded plan passed.
`--limit` is accepted only with `--dry-run`; it bounds inspected feeds and does
not claim full reconciliation. Dry runs do not initialize schema, write wizard
or identity rows, or retain run reports. Existing staging/crosswalk tables and
the normal migration timezone gate are prerequisites.

Every full run checks for previously mapped feeds missing from staging, keeps
their history, and fails rather than deleting it. A mapped feed whose type
changes or whose relationships become unresolved also blocks. The loader
verifies every destination instead of trusting a fingerprint fast path.
New attempts remain separate even in the same employer/month. It never invokes
upload handlers, creates files, changes hours/financials, or emits completion
notifications.

**Logic version 2 (fund ruling 2026-12-03): runnable uploads.** The loader
writes ordinary `bao_monthly_hours` / `bao_monthly_hours_correction` wizards
(`launchArguments`, `s1Import` v2, `withholdingEnabled` on originals,
`correctsWizardId` on corrections). It converts logic-version-1 records
(`historicalEmployerUpload`) in place, keeping their ids. S1 `complete` becomes
`completed`, and S1 `draft` becomes `draft`. A correction links to the one
original that its `smf:ehrs` parent also handles. Otherwise `correctsWizardId`
is null, and the case is counted in `detail.correctionLinks`
(`no_original` / `several_originals`). The first run can depend on processing
order, and the next run corrects it.

*Handoff rule.* When a record has any step progress, a status other than
draft/completed, or an upload pointer that is not one of its feed's S1 files, S2
owns it. From then on, the loader refreshes only `s1Import`, and verification
and the fingerprint cover only that block. If S1's employer, period, type or
status changed, the loader reports the `s2_owned_source_changed` finding (feed
nid only). Both fleet profiles allow it daily, and final-freeze blocks on it.
Status is compared against `s1Import.handoffSourceStatus` (the S1 status at
handoff), not against the previous refresh. As a result, the finding repeats on
every run until it is reconciled. After staff reconcile the record by hand, an
operator accepts the new S1 status by setting that baseline to it, for example
`UPDATE wizards SET data = jsonb_set(data, '{s1Import,handoffSourceStatus}', '"complete"') WHERE id = 's1-employer-upload-<nid>'`.

*Cutover setting.* Migrated uploads cannot be deleted, and S1-sourced files
cannot be renamed or deleted. Process stays refused until
`S1_MIGRATED_UPLOAD_PROCESSING_ENABLED` is turned on at cutover; every other
step already runs. Write-run standard envelopes appear in existing run monitoring.

**Known unresolved extra anomaly:** Q12 found one feed with source type
`complete`, outside the 4,316 correctly typed candidates. This becomes
`unsupported_source_type`, not either allowed missing-link reason. A current full
rehearsal containing it will fail until its disposition is separately resolved.
Do not broaden `--allow-rejects` to make it disappear.

Real S1 comparisons, an authorized rehearsal, authenticated compliance/report
and help verification, unchanged hours/financial totals, and repeat-run proof
remain acceptance requirements; lack of source access is not a pass.
They are follow-on data-migration acceptance work under the approved
implementation-first merge, not results claimed by this implementation.

## Read-only dashboard and internal operation ownership

### Missing migration execution role

The inspected task definition `sirius-migration:45` referenced a
Flightcontrol/CloudFormation execution role whose owning project had been
removed. The operator approved recreating that exact role independently.
`bash scripts/oneoffs/recreate-s1-migration-execution-role.sh` performs this
one-time IAM repair in the authorized AWS CLI environment, not in Replit.
It verifies the account, absence of the role, and inspected task requirements
before making changes; it refuses to overwrite an existing role. It attaches
the standard AWS ECS execution policy and scopes the added secret-read and
customer-managed-key decrypt permissions to the two inspected database secrets.
It also permits creation of `/sirius-migration`, as the task requires.

The script reads encryption metadata, never secret values, and does not change
the application task role, KMS key policies, task definition, image, or scheduler;
it does not launch a task. Restoring the same role ARN preserves the task
definition reference. IAM propagation and any resource-policy/organization
restrictions still apply. Partial IAM failures require inspection, not deleting
and rerunning the script. The operator supplied successful execution output:
the role was created, both policy operations completed, and the role-existence
check passed. No ECS task was launched by the repair. The operator subsequently
confirmed that ECS started the daily task. Its supplied completed report lacked
both feed staging and the wizard loader; inspection of the supplied build commit
confirmed that it did not contain this implementation. A read-only S2 query
returned zero staged `sirius_feed` rows. The infrastructure repair therefore
worked, but that run did not verify the wizard importer. Verify that the next
migration image contains both staging and fleet changes before treating its
results as importer evidence.

Open **One-off Jobs → S1 Migration** at `/admin/oneoff/s1-migration`.
The previous `/config/s1-migration` link redirects there. Administrator access,
the S1 migration component, and an enabled S1 Migration Oneoff configuration
are required. The normal singleton configuration lifecycle creates it disabled;
enable it through `/admin/plugin-configs/oneoff` when dashboard access is needed.
Enabling this configuration does **not** enable imports or their schedule.

Status, ownership/collisions, and run history remain read-only. The three
`/api/s1-migration/{status,collisions,runs}` GET contracts remain available behind
the Oneoff host's gates. No migration mutation is exposed as an HTTP action.

Existing CLI filenames, arguments, and approval procedures remain unchanged.
Their migration-only operations now live under
`server/plugins/system/oneoff/plugins/s1-migration/`, rather than core storage.
Import the individual operation module, not a CLI entrypoint or the plugin
registration module. See [the ownership manifest](OWNERSHIP-RELOCATION.md)
for the method/caller map and verification limitations.

## Relationship dates — corrected import and reconciliation contract

T15 relationship logic version **3** (also declared in the sync fleet) replaces
the old two-date default. A blank source start permits **only** `2000-01-01`
to satisfy the required-start storage contract. Keep every real source date;
never fabricate an end for an active relationship whose source end is blank.
An explicit `active=No` without a real end retains the documented `node.changed`
end-dating convention, now also for missing-start rows. Missing/invalid changed
evidence rejects as `bad_changed_epoch`; impossible ranges still reject as
`end_before_start`. Do not bypass overlap or identity guards to reopen a row.

Initial import, incremental sync and `--force-reconcile` use the same transform.
On the next separately authorized run using an updated immutable migration image,
the version mismatch reprocesses unchanged source rows and mapped records reconcile
in place. This can remove a formerly fabricated end only where the current source
calls for an open end; it never blanket-clears `2000-01-02` (which can be real).
Already-cleaned rows remain open, unrelated data stays intact, and rejected
updates do not advance their consumed fingerprints. Verification includes dates.
The next unchanged run may fast-skip; force reconciliation always checks again.
An old image can reintroduce the defect: rebuilding and selecting the corrected
migration image is a separate operator action, not accomplished by a web deploy.

Fleet inspection found T15 and `lib/loader-utils.ts` to be the only migration
relationship-date writer/helper with the synthetic-end rule. T16 elections and
T17 benefit history consume relationships, but do not write their dates; their
separate inactive-span conventions are unchanged. Core relation storage and the
migration reconciliation adapter retain required-start, FK, identity and overlap
validation. Benefit entitlement remains owned by eligibility plugins, not carrier
feeds. This change authorizes no staging cleanup, bulk eligibility scan, rollout
or rerun. Regression checks (database-free):

```bash
npx vitest run tests/s1-migration/relationship-dates.test.ts tests/s1-migration/fleet-version-check.test.ts
```

## Saved daily diagnostics — read-only triage

**Rollout boundary:** these diagnostics require a separately authorized rebuild
and rollout of the immutable **migration image** and the task definition that
uses it. Updating the web app alone does not change scheduled migration code.
Confirm the running image includes the change before expecting new fields.
This documentation does not authorize deployment, schedule changes, a production
rerun, force reconciliation, new reject allowances, tolerance changes, or repairs.
An already-running task keeps its old image. No transform/version bump or
forced full-population re-verification is required for this reporting-only change.

Use **One-off Jobs → S1 Migration → Run history** (expand the saved report),
or authenticated `GET /api/s1-migration/runs?limit=200` through the existing
administrator/component/Oneoff access gates. Both expose the same sanitized
saved reports. Record run IDs and start/finish times so child reports are matched
to the correct daily run; matching failure counts do not prove matching records.
If older children have fallen outside the recent-history limit, an authorized
operator with read-only DB access can locate saved runs without executing a CLI:

```sql
BEGIN READ ONLY;
SELECT id, started_at, finished_at,
       args->>'loader' AS loader, args->>'harness' AS harness,
       report->>'command' AS command, report->>'result' AS result
FROM s1_staging.runs
WHERE args->>'loader' IN ('t3t1-contacts-workers', 't19-payments')
   OR args->>'harness' = 'verify-balance-parity'
   OR report->>'command' = 'sync'
ORDER BY id DESC
LIMIT 200;
ROLLBACK;
```

Do not dump raw staging records or arbitrary report fields outside the boundary.
For the next **already authorized** run after image rollout:

1. **Contacts/workers verification:** inspect the saved loader's
   `verify.diagnostics` and the daily `fleet` entry with
   `id="contacts-workers"` → `verify.diagnostics`. `counts` contains uncapped
   totals by stable assertion code; `samples` holds at most 25 assertions,
   with explicit `sampleLimit` and `samplesTruncated`. Samples identify source
   contact/worker NIDs and mapped target UUIDs when available. For contact-link
   drift they include the source contact NID and actual/expected target contact
   UUIDs, not names. SSN assertions contain identifiers only, never SSNs.
   The global placeholder check still counts one assertion per distinct
   placeholder address (not per affected contact); its sample gives one target
   contact UUID and the group's `affectedContacts`, never the address. Shared
   email checks count each ownership assertion and persist no email values.
   Sample exhaustion never stops checking, counting, or failed-record
   fingerprint exclusions. Existing global-placeholder fingerprint behavior
   remains unchanged. This evidence does not expand the normal verify scope:
   unchanged fingerprint-fast-path rows are not re-verified, except for the
   existing global/shared-email checks.
2. **Payment rejects:** the saved `t19-payments` loader already retains
   `detail.rejectSamples.status_missing[*].nid` (and samples for other reject
   reasons). Failed daily payment entries now also contain
   `failureDetail.rejects`, a narrow projection of reason counts and bounded
   source IDs. Its per-reason `samplesTruncated` states whether more failures
   exist than samples. Use those NIDs to locate the ten missing-status payments
   inside the authorized source system, read-only. A payment `verify.status`
   of `pass` does **not** override `rejectGate.status="fail"` or make a missing
   status acceptable; rejected rows are not evidence of verified import.
3. **Balance parity:** saved `verify-balance-parity` runs already contain
   `failures`, `mismatches`, `mismatchSamples`, `perAccount`, `aggregate`, and
   (when present) `unattributed`. A failed daily aggregate now retains these
   safe fields under `parity.balance.diagnostics`: fixed failure reasons,
   uncapped mismatch counts, at most 25 identifier-only samples per reason,
   and fund-account/aggregate drift (no account names or per-person amounts).
   Source samples use `ledgerId` for AR and `nid` for payments; target UUIDs
   identify missing-provenance/unparsable-key cases without copying bad keys.
   Failure messages and account summaries are capped at 25 too, with original
   `failureCount`/`accountCount` and truncation indicators; failed accounts come
   first. The independently saved harness report remains the fuller evidence
   if the aggregate is capped.
4. **Keep the conclusions separate:** inspect actual AR and payment stream
   `driftCents` per account and in aggregate, in addition to mismatch classes.
   Missing payment statuses may contribute to parity failure but do not prove
   its entire cause. Identity parity, month parity, verification, reject gates
   and money drift are independent checks. A skipped historical WMB phase after
   rejected import is expected safety behavior, not an instruction to enable it.
   Report the three inventories separately before requesting any correction.

The supplied November 18 daily JSON records passing staging, all three month
comparisons and financial identity, failed contacts/workers verification,
ten disallowed `status_missing` payments, and balance exit 1 at zero tolerance.
The two supplied contacts/workers JSON reports each store only a failure count
of one: neither the assertion nor its record can be reconstructed from those
JSON files, and sameness cannot be inferred. Older saved payment-loader and
balance-harness reports may already locate payment rejects and parity mismatches;
the supplied aggregate alone cannot. Older/count-only envelopes remain readable
but do not gain evidence retroactively. A child that never produces an envelope
is a separate failure mode, not addressed by these diagnostics.

## Historical financial-link correction — separate operator approval

Before corrected wet money sync on an existing target, follow
[financial worker links](../../docs/s1-migration/financial-worker-links.md).
The separate `repair-financial-links.ts --checkpoint <label>` command defaults
to read-only inventory. Applying its plan requires separate review and
`--wet --approve <exact-evidenceHash>`. Never add this repair to a fleet,
restage as part of it, or bypass historical-identity refusals with force.
For separately approved normal S1-wins sync (not link-only correction),
stream-specific inventory hashes may be supplied with
`--financial-links-checkpoint`, `--approve-payment-links` and
`--approve-ledger-links`; see the operator contract for review and stale-hash
refusal rules.
Compare source and staging at the same verified checkpoint; a newer live AR
count is not a linkage-repair acceptance target. Real remote proof is pending.
For the ordinary scheduler path, exceptional approval procedure, and the
separately authorized daily-run proof still required after the applied repair,
see [daily financial-link operation and proof](../../docs/s1-migration/financial-worker-daily-proof.md).
The existing production rollout task retains image/connectivity and schedule
enablement ownership; this work never authorizes enabling a schedule.

# Daily bounded range staging (Task 540)

Daily staging of the large node bundles is split into disjoint NID ranges.
Each range is fingerprinted again immediately after extraction and its result
is written to `s1_staging.range_evidence`. Stale rows are deleted only inside a
range whose evidence is `verified`; source movement outside that interval is
left in staging for the next run. This makes an interrupted run safe to resume:
already verified ranges are durable evidence, while an incomplete range has no
destructive cleanup authorization. Re-running `stage.ts` remains idempotent.
To resume the same interrupted generation, rerun with
`sync.ts --mode daily --profile production --stage-resume-generation
<generation>` (the generation is printed near the start of the failed stage).
Do not use `--skip-stage` when resuming: it bypasses the range verifier and is
prohibited for an interrupted range run. The normal rerun after deploying the
corrected image is the same daily sync command with
`--stage-resume-generation`; no loader runs until every unfinished range
passes. A daily invocation without that flag gets a new generation and scans
every range, so old evidence can never suppress update detection.

If source movement repeatedly prevents one range from verifying, rerun the
same generation after the source activity settles. Verified ranges are not
rescanned. Failed or pending ranges retain their target rows; no broad cleanup
is performed. Rows inserted above the generation's maximum planned NID, and
changes made after a range's verification instant, are intentionally deferred
to the next new daily generation. Final-freeze does not accept a resume
generation and retains whole-source count equality.

The production-scale, database-free model is covered by
`scripts/s1-migration/dev/smoke-stage-optimization.ts`.

# S1 → S2 Production Migration Runbook

**Status:** verified end-to-end on 2026-08-06 by a full dev rehearsal (fresh target,
complete loader chain, parity gates) against the production-shaped synthetic S1
dataset (seed `20260803`, ~50 workers). Every command below ran exactly as written,
exit 0, in one uninterrupted sequence.

**Sanitization:** this document contains aggregate counters only — no S1
credentials, no hostnames, no record-level values. Keep it that way.

**Scope:** the S1 (Drupal 7 / MariaDB) → S2 data migration: staging, all loaders,
parity gates. Out of scope: file/S3 assets (N22), DNS/cutover mechanics,
credential rotation (all S1 `variable`-table credentials rotate at cutover and
never bulk-migrate).

---

## 1. Environment

| Variable | Meaning |
|---|---|
| `EXTERNAL_DATABASE_URL` | The S2 **target** database. Every loader resolves `EXTERNAL_DATABASE_URL \|\| DATABASE_URL` via `shared/database-url.ts`. Neon `-pooler.` hostnames are rewritten to the direct endpoint automatically. |
| `S1_DATABASE_URL` | The S1 MariaDB (mysql2). **Must carry an explicit port.** Beware trailing whitespace in the value — `generate.mjs` fails with `Incorrect database name 'smf_prod '`. Safe invocation: `S1_DATABASE_URL="$(printf %s "$S1_DATABASE_URL" | tr -d '[:space:]')" …` |
| `TZ` | **`America/Los_Angeles`, always** — the pinned S2 system zone (next subsection). Baked into the `migration` image; a shell running any `scripts/s1-migration/*` command must `export TZ=America/Los_Angeles` first. Every stage/loader/verify/sync/bootstrap process refuses to write anything if it is not running in this zone. |

### Storage audit sampling prerequisite

Loaders using `throttleStorageOpLogs` await authorization before their main
data writes. The target database's `system_mode` variable must positively
report `maintenance` for `S1_LOADER_LOG_SAMPLE=0` (the default: suppress
storage audit entries) or `N>1` (first call per operation, then every Nth).
Live, dev, test, missing/invalid mode, and unreadable configuration all refuse
activation, emit a `Storage audit sampling refused` warning, and fail the
loader without printing a suppression-success message. Normal audit logging
remains enabled after refusal. Use `S1_LOADER_LOG_SAMPLE=1` for full logging
without this sampling prerequisite; it is not permission to bypass any other
migration safety gate.

The mode is reverified from committed target configuration at the start of
every operation while sampling is requested. Leaving maintenance revokes
sampling for subsequent operations; re-entering maintenance requires explicit
reactivation. An operation already in flight retains its starting decision.
Standalone verification does not arm the application's read-only write lock.
Entity metadata remains complete, and deferred work and database-backed audit
writes must still be drained before closing the pool. No environment override
can authorize sampling outside maintenance; none was added.

### Employer-rate repair and final evidence

Run employer-rate repairs through the current migration image, against the same
`EXTERNAL_DATABASE_URL` used by the application:

```bash
npx tsx scripts/s1-migration/load-employer-rates.ts --force-reconcile
npx tsx scripts/s1-migration/sync.ts --mode daily --profile production --skip-stage
```

The loader's envelope must report `logicVersion: 2`, `detail.loaderLogicVersion:
2`, the non-secret `detail.target`, and the configured hourly `accountId`.
Version 2 reads target state before accepting a consumed fingerprint, so a
truncated table is recreated without deleting id-map fingerprints first.

The aggregate sync report independently reads the rate table after the entire
loader fleet. `employerRateDurability.status` must be `pass`; it records the
loader version, target identity, account, and before/after aggregate snapshots
(row count, migration-owned count, and a deterministic employer/date/rate
digest). A failure blocks the run and distinguishes stale-image or wrong-target
execution from rows that disappeared or changed after child verification.
Do not run `bootstrap-target.ts --wipe` or
`scripts/oneoffs/wipe-bao-rates-and-sources.ts` after loading.

The observed production report's 727 recognized entries and 713 creates prove
that the hourly UUID allowlist was active. Do not change that allowlist unless a
production entry is specifically shown as unrecognized.

### Time zone pin (read before the first rehearsal — never changes afterwards)

S2 stores its core timestamps as `timestamp` (no zone). The wall clock in such
a column means "wall clock in the zone the app runs in" — the app applies `TZ`
at boot, `pg` serializes every JS Date in that zone, and every DB session is
aligned to it. A loader is just another writer of those columns, so **loader
and app must run in the same zone** or every migrated instant (payment
`datetime_created`, ledger dates, comm/note timestamps, last-login, cardcheck
signatures, `created_at` defaults) lands 7–8 hours from where the app reads it
— silently. The fund decision, matching S1's own Drupal zone:

> **The S2 system time zone is `America/Los_Angeles`.** It is pinned before
> the first rehearsal and is **never changed** — not through cutover, not on
> the running production site. (`scripts/s1-migration/lib/timezone-pin.ts` is
> the single source; `lib/timezone-contract.ts` is the full contract.)

What the pin covers, and how each piece is set:

| Where | How it is pinned | Checked by |
|---|---|---|
| Migration image / any migration shell | `ENV TZ=America/Los_Angeles` in the `migration` Dockerfile target; `export TZ=…` in a dev shell | the gate in every entrypoint (`ensureStagingSchema` → `assertMigrationTimeZone`) |
| The target's in-app override (`ENV_TZ` row) | Not set by the migration. If present it must equal the pin (the app boots into it when the deployment sets no `TZ`) | the gate (`storedOverride`) |
| DB session | The app's pool checkout hook issues `SET TIME ZONE` per session — nothing to configure | the gate (`dbSessionTimeZone`) |
| The **web app** deployment (bao-dev/stg/prd ECS) | `TZ=America/Los_Angeles` as an environment variable on the web service in **Flight Control** (the deployer of every bao-* environment — see "Where the web app's TZ is set" below), then a redeploy so a new task revision carries it — **must be in place before cutover**, and before any parity read that compares timestamps | boot log line `System time zone: America/Los_Angeles (from TZ in the environment)` / `TZ` row in the in-app environment screen showing source **environment** |

**Where the web app's TZ is set.** The bao-dev / bao-stg / bao-prd web
services are deployed by Flight Control from the matching GitHub branch
(deployments on `samknelson/sirius` are created by `flightcontrol-ops[bot]`);
this repository holds no deploy workflow for them and the repo's GitHub
Environments carry no variables, so there is **no** `APP_TZ`-style GitHub
variable to set — that mechanism belongs to a different customer's pipeline.
Set the variable in Flight Control's service configuration (project →
environment → web service → *Environment Variables*: `TZ` =
`America/Los_Angeles`, exactly this spelling — `US/Pacific` and friends are
rejected by the migration gate) and trigger a deploy; Flight Control writes
service env vars into the ECS task definition's `environment` block, and the
migration image's own baked-in `TZ` is unaffected. Nothing in the repo can
set it for you; the app only *reports* what it received (next paragraph).

**How the app reports it.** On every boot the app logs exactly one of:

- `System time zone: America/Los_Angeles (from TZ in the environment)` —
  **the accepted state**;
- `System time zone: <zone> (from the in-app ENV_TZ override — the
  deployment sets no TZ)` — an `ENV_TZ` row is standing in for the
  deployment. Tolerated by the gate only when it equals the pin, but it is
  not the cutover state: set the deployment's `TZ` and then delete the row;
- `System time zone: <zone> (TZ unset — using the container default)` —
  unpinned; every timestamp the app writes is in the container's zone (UTC on
  ECS). A no-go.

The in-app environment screen shows the same fact as the `TZ` row's source
column (`environment` vs override vs unset). Both are per-boot facts: a
variable added in Flight Control is invisible until the next deploy.

Dev workspace note: the Replit workspace pins the app the same way — a
workspace-level `TZ=America/Los_Angeles` environment variable (shared across
the dev and Replit-deploy environments) reaches the "Start application"
workflow and the shell, so the dev app boots with
`System time zone: America/Los_Angeles (from TZ in the environment)` and
matches what every dev rehearsal loader writes. If that line ever reads
"container default" in dev, the workspace variable was removed — restore it
before judging a "7-hour shift".

The gate never has an override flag. A run in the wrong zone fails **before
the first write** with `MigrationTimeZoneError` naming every violation
(runtime zone, unset/implicit zone, stored-override mismatch, session
mismatch, DST fingerprint mismatch). Fix the environment and re-run.

**Evidence.** Every loader envelope carries `runtime.timeZone` and the sync
aggregate report carries `timeZone` (runtime zone, where it came from, stored
override, session zone, DST offsets at fixed Jan/Jul probes, node/ICU/tzdata
versions — aggregates only, never data). `sync.ts` refuses a child envelope
without it or with a zone other than the pin. A mismatched historical run is
therefore diagnosable from `s1_staging.runs` alone.

**User time zones are not the system zone.** S2 also has per-user display
zones (a preference the app may honour some day). S1's `users.timezone` is
staged as source data and counted in the stage report
(`rawUserTables[users].userTimeZones` — empty/valid/invalid/distinct), but no
loader reads it and nothing in the ETL or fund-calendar math consults it
(`tests/s1-migration/timezone-pin-structure.test.ts` enforces both). Enabling
personal zones for S2 users is a separate product decision with no migration
impact.

**S1 field semantics are unchanged** (06 §5 rulings; see
`docs/s1-migration/03-transformations.md` "Time zone contract" for the
category → handling table). Date-only values stay `YYYY-MM-DD` strings end to
end; LA wall-clock values are read literally; UTC-stored values are parsed as
explicit UTC instants; epochs become instants or LA-calendar buckets.

The production run happens **inside the HIPAA boundary**. Loader/harness output is
aggregates-only by design and safe to share; never paste raw S1 rows anywhere.

### Database nomenclature (fixed terms — use these names everywhere)

| Name | What it is |
|---|---|
| **S1** | The source: Drupal 7 / MariaDB production copy (`S1_DATABASE_URL`). |
| **migration-rehearsal-2026-08-06** | The S2 rehearsal target (Neon, Oregon) that the 2026-08 rehearsal loaders point at via `EXTERNAL_DATABASE_URL`. Holds `s1_staging.*` (records, id_map) plus the loaded S2 schema. |
| **prod target** | The real S2 production database (bao-prd) written only at cutover. |

### Running in the prod boundary (migration image)

The deployed web image is lean (no `tsx`, no `scripts/`), so the migration runs
from its dedicated recipe (`docker/Dockerfile.bao-migration`, target `migration`):

```bash
docker build -f docker/Dockerfile.bao-migration --target migration -t sirius-migration:<git-sha> .
```

⚠ **The image pins the source at build time.** A loader fix landed on
`bao-dev` does nothing for ECS runs until the image is rebuilt from the new
SHA — and a run already in flight keeps its old image to the end. Before
attributing behavior to a fix, confirm the task's image SHA includes it
(2026-08-09 example: the t16 typed-elections fix required an image
≥ `a000e65b`; the long t20 hours run started on an image predating the
heartbeat-ETA and WARN-throttle commits, so neither shows in its logs).

The daily CloudShell launcher at
`attached_assets/s1-daily-rehearsal-cloudshell-19c10b22.sh` is stable and is
uploaded only once. On every invocation it fetches `origin/bao-dev`, re-executes
the launcher version from that branch, resolves the branch's current full SHA,
and builds/checks out that exact immutable commit. Do not edit `SHA` or
`SHORT_SHA` in the uploaded file; they are derived at runtime. Set
`SOURCE_BRANCH` only to intentionally follow another branch, or set
`SOURCE_SHA` to intentionally rerun an older commit that is still contained in
the selected branch. The current task/log identifiers are always written to
`$HOME/s1-daily-current.env`.

It contains the full source tree + all node_modules (incl. `tsx`) and starts
no server. Execute it as an **ECS one-off task** (`run-task`) in the same VPC
as the target DB — never through the web app or any HTTP path. One task per
runbook step, the step command passed as a container command override:

```jsonc
// aws ecs run-task --overrides (per step):
{ "containerOverrides": [{
    "name": "migration",
    "command": ["npx", "tsx", "scripts/s1-migration/bootstrap-target.ts"],
    "environment": []   // env comes from the task definition secrets below
}]}
```

Task definition requirements:
- **Env/secrets:** `EXTERNAL_DATABASE_URL` (S2 target) and `S1_DATABASE_URL`
  (S1 MariaDB) via Secrets Manager — the only two variables the scripts need.
  `TZ=America/Los_Angeles` is baked into the image; do **not** override it in
  `containerOverrides.environment` (the gate would refuse the run anyway).
- **Size:** ~1–2 GB memory, 1 vCPU. Loaders are keyset-paged and benched under
  a 512 MB heap cap; 2 GB gives headroom for the ~1M-node stage step.
- **No timeout / long-lived:** the long poles (hours, benefit-history) are
  potentially tens of hours — run as a one-off task (not Lambda, not a service
  with health checks), and disable any scheduler-imposed stop.
- Run steps **sequentially** (one task at a time) per the §3 load order;
  bootstrap/seed concurrency is refused by an advisory lock anyway.
- **Production network:** launch in both public task subnets of production VPC
  `vpc-08bed2ce763bc0b15`, with the approved migration security group and
  `assignPublicIp=ENABLED`. This matches every proven production migration run;
  the VPC has no NAT gateway. S1 is reached through production VPC peering and
  public-disabled Neon through PrivateLink/private DNS. The exact command and
  sanitized evidence contract are in
  `docs/s1-migration/FC-ENVIRONMENT-SETUP.md`.

Running the image with no command prints usage and exits — nothing touches a
database without an explicit runbook command.

## 2. Target bootstrap (ONE command — no manual preconfiguration)

```bash
export TZ=America/Los_Angeles                              # §1 time zone pin (already baked into the image)
npx tsx scripts/s1-migration/bootstrap-target.ts          # fresh/empty target
npx tsx scripts/s1-migration/bootstrap-target.ts --wipe   # populated target
```

The first thing bootstrap does — before the advisory lock, before a single
migration — is the §1 time zone gate; its log line
`[bootstrap-target] time zone: America/Los_Angeles (source=environment, session=America/Los_Angeles)`
is the first evidence of a correctly pinned target. An empty target has no
`ENV_TZ` row, so on bootstrap the pin can only come from the environment.

The bootstrap brings ANY target (empty, schema-only, or previously populated)
to the exact state the loaders expect:

1. **Schema** — empty-DB bootstrap (if empty) + core migrations + component
   migrations, the same sequence the app boots with.
2. **Wipe** — a populated target is refused unless `--wipe` is passed. `--wipe`
   truncates every table EXCEPT `variables` (migration/schema bookkeeping),
   `roles`, and `role_permissions`, **always preserving the admin users**
   (`--admin-email`, comma-separated; default `mmcdermott@cgtconsultinginc.com`
   + `john.young@activistcentral.net`) with their auth identities and role
   assignments, and drops `s1_staging` for a fresh stage (`--keep-staging` to
   skip).
3. **Admin** — creates each listed admin user + full-permission `admin` role if absent.
4. **Components** — enables the production-owned positive allowlist:
   `bulk`, `cardcheck`, `employer.company`, `ledger`,
   `ledger.payment.batch`, `sitespecific.bao`, `system.sftp.client`,
   `trust.benefits`, `trust.benefits.scan`, `trust.elections`,
   `trust.providers`, `trust.providers.edi`, and `worker.relations`. Debug,
   dummy gateway, facility, and staging-only components remain disabled.
5. **Seeds** (all idempotent) — policies (all 7: PA, UH, EC, COBRA + RES, TT,
   U; a legacy `R`/"Restaurant Plan" row renames IN PLACE to `UH`/"Unite Here
   Plan" per the 2026-08-11 ruling — reported `renamedFromR: 1`, row UUID
   preserved so id_map/policy history need no correction; a target holding
   BOTH R and UH aborts), employment statuses, the Employee/Employer
   Contributions accounts, the single global BAO Hourly configuration,
   genders, and call reasons. Every registered singleton cron config is
   materialized and every cron config is disabled.

For an already-populated rehearsal target where the legacy `R` row remains,
use the separate guarded one-off before running the loader:

```bash
npx tsx scripts/oneoffs/s1-rename-policy-r-to-uh.ts
npx tsx scripts/oneoffs/s1-rename-policy-r-to-uh.ts --apply
```

The first command is report-only. The second renames the existing row in one
transaction, preserving its UUID and all references. It refuses to change a
target containing both `R` and `UH`; that state requires manual reconciliation.

`trust_providers` / `trust_benefits` are **not** seeded here — they derive from
the staged S1 nodes (§4.0b), so no hand-maintained benefit list exists anywhere.

Remaining manual preconditions:
1. **S1 access** — read access to the frozen S1 MariaDB from the migration host.
2. **Traffic mode matches the command.** For the initial operator-paced
   bootstrap/manual loader sequence, app traffic remains stopped because those
   standalone commands do not take the app-write fence. For a wet `sync.ts`
   daily or final-freeze run, keep the app at desired count 1: the sync's
   exclusive fence preserves reads and defers writes/background work.

## 3. Load order (load-bearing — do not reorder)

```
bootstrap-target → stage → seed-trust-config → seed-policy-benefits
→ options → contacts/workers
→ users → beneficiaries → member-statuses → employers → policies → relationships
→ employee-ids → elections → benefit-history → payments → hours → ledger
→ log-notes → cardchecks → enrollment-packet-tags → parity gates
→ okta pre-provisioning (dry-run; real bulk run is a CUTOVER step)
```

Key ordering facts:
- **payments before ledger** — AR allocation rows reference payment nids.
- **hours before ledger** (permanent order, Task 414) — t20 maintains the
  id_map `payperiod` crosswalk (payperiod nid → `worker_hours.id`); t18
  resolves AR rows whose S1 `ledger_reference` targets a `sirius_payperiod`
  through it as `referenceType='hour'`. Ledger-before-hours leaves those rows
  degraded (`s1-unknown`) until the next t18 run's ref-heal pass. Data
  imported before this order existed is fixed ONCE via
  `repair-hour-links.ts` (§10.1) — never add the repair to a fleet.
- **relationships after contacts/workers** — running relationships first breaks
  worker-number sequence initialization (setval ordering).
- **policies after employers**, **elections after policies + benefit config**.
- Appeal elections are reconciled by T16 using the nine-title catalog in
  `docs/s1-migration/02-mapping.md`. The exemption row keeps its identity when
  the worker, benefit, or dates are corrected; a valid withdrawal is end-dated.
  An appeal election moved to a non-appeal policy in S1 is a lifted appeal. Its
  S2 exemption is removed (`appealExemptions.lifted`). Ruled by Mitchell
  2026-12-09.
  Empty or partial election or policy staging never sweeps migration-owned exemptions. Operators
  must resolve `appeal_*` reject classes before final-freeze **except**
  `appeal_end_not_after_start`: the user explicitly approved skipping those
  invalid date spans while keeping them counted/sampled in `rejects`.
  `appeal_benefit_unmapped` is NOT allowed: missing, ambiguous, or unmapped
  staged benefit identities require investigation, not a silent exemption gap.
  After a retry,
  confirm `appealExemptions.deletionSweepComplete=true`, zero
  `appeal_exemption_verify_failed`, and the create/update/unchanged/deleted
  counts against the prior report; reruns are safe and idempotent.
  The 2026-09-22 staged inventory showed 1,381 Delta-title appeals (7 EC,
  3 PA, 1 Restaurant, 1,370 UH), 8 HealthNet (6 EC, 2 UH), and 114 Kaiser
  (11 EC, 4 Restaurant, 99 UH). Their unique staged benefit nodes were
  `Delta` nid 2457515, `Health Net` nid 2457510, and `Kaiser` nid 2457502;
  all three had existing benefit ID-map targets. These are pre-date/worker-filter
  totals, **not** a claim that all 1,381 Delta rows were benefit rejects.
  The earlier T16 report had 1,372 `appeal_benefit_unmapped` and 14
  `appeal_end_not_after_start`. The exact `Delta` alias is now recognized;
  it still resolves through the mapped benefit NID, never a hard-coded target.
  On the production target, rerun `load-elections.ts --dry-run --allow-rejects
  end_not_after_start,worker_unmapped,benefit_unmapped,appeal_end_not_after_start`
  first; inspect `rejects`, `appealExemptions`, and the reject gate. If
  `appeal_benefit_unmapped` is zero and no new disallowed reason appears, run
  the same command without `--dry-run`, then repeat it to confirm
  `appealExemptions.created=0`, `updated=0`, and verify failures zero. Date
  rejects remain visible; a disallowed benefit reject still fails the gate.
- log-notes needs contacts AND workers (handler refs resolve to a real worker
  through either a mapped worker or mapped contact), and users must run before
  log-notes so imported notes can resolve their S1 creator accounts; dev also needs
  `dev/seed-log-note-fixtures.ts` after staging (restage sweeps the fakes).
  It provisions the six worker-applicable note types and BAO Medium, Issue,
  and Resolution tag types before reconciling notes. Unresolved handlers are
  preserved as aggregate orphan counts and do not create placeholder workers
  or block the run. Workbook exclusions are explicit: bulk, audit/system and
  election-wizard events, system email, draft/sent letters, Twilio/STOP noise,
  raw SMF, and the retired communications disposition. The permitted member
  email, appeal-denial letter, and `material/material` document rows remain in
  notes. enrollment-packet-tags needs
  contacts (contact-level grain, corrected 2026-08-11 — no worker/wmb
  dependency).
- **seed-trust-config + seed-policy-benefits after stage, before
  elections/benefit-history** — the first creates
  `trust_providers`/`trust_benefits` from staged S1 nodes; the second assigns
  every target-resolved staged benefit to EC and UH without source UUIDs.
  The policy seed is part of the automated fleet, immediately after trust
  catalog resolution, so a benefit first observed on a later daily stage is
  assigned on that same run.
- **users after contacts/workers** — the T27 uid→worker pre-link resolves
  through id_map `worker`; running users first leaves every account unlinked.
- **beneficiaries after contacts/workers** — designations resolve workers via
  id_map `worker`; nothing downstream depends on it. Dev needs
  `dev/seed-beneficiary-fakes.ts` after staging (synthetic worker JSON has no
  `beneficiaries`; restage sweeps the fakes).
- **cardchecks after contacts/workers** — records resolve the worker side of
  the `field_sirius_log_handler` ref via id_map `worker`; definitions load
  before records inside the loader (single command). The production bootstrap
  provisions the cardcheck schema, but definitions remain migration/manual
  configuration and are not invented by bootstrap. Dev needs
  `dev/seed-cardcheck-fakes.ts` after
  staging (synthetic staging has ZERO cardcheck rows; restage sweeps the
  fakes).

## 4. Command sequence

Run every command from the repo root with `EXTERNAL_DATABASE_URL` pointed at the
target. **General reject policy: run each loader with NO `--allow-rejects` first.**
If it exits 1, read the report's `rejects`/`rejectSamples`, triage, and only then
re-run with the specific classes you have justified (loaders are idempotent — a
re-run skips already-mapped rows). The dev column shows the flags the rehearsal
needed; **dev-only flags are forbidden in prod**.

### 4.0 Stage (AT FREEZE)

```bash
npx tsx scripts/s1-migration/stage.ts --mode final-freeze
# dev rehearsal used: stage.ts --all   (synthetic policies live in sirius_trust_policy;
#                                       prod's policy bundle sirius_json_definition is in-scope by default)
```
- Final-freeze performs a full payload extraction and exits 1 unless source
  count before = identities scanned = source count after = staged count.
- Expected shape: every line
  `sourceBefore=N sourceAfter=N scanned=N payloads=N staged=N OK`.
- **Liveness:** bundles that run longer than ~60s emit a timer-driven
  heartbeat once a minute — `  progress <bundle>: staged=N/M (P%) elapsed=Es
  rate=R rows/s` (aggregates only). The heartbeat fires even while a single
  slow batch is still in flight (it reports the last completed count), so a
  big bundle (sirius_payperiod, smf_worker_month) with no progress line for
  several minutes indicates a hung connection, not a slow healthy run.
  Heartbeats do not change the final `s1=N … OK` verification lines or
  exit-code gate.
- Also stages taxonomy terms and `raw sirius_ledger_ar`.
- Prod volume is ~1M+ nodes; use `--batch` sizing if memory pressure appears.
  Staging extracts for actively-rewritten tables must run at freeze (06 §4.17).

### 4.0b Trust config from staging (providers + benefits)

```bash
npx tsx scripts/s1-migration/seed-trust-config.ts
npx tsx scripts/s1-migration/seed-policy-benefits.ts
```

Creates `trust_providers` and `trust_benefits` from the staged
`sirius_trust_provider` / `sirius_trust_benefit` nodes — the §4.15
"carry over as-is" ruling. Because the set derives from S1 itself, the prod
run automatically carries EVERY live benefit (Carelon EAP and Carelon
Behavioral Health as two distinct benefits, VSP and VSP Enhanced both live,
Progyny, Hinge, Liberty, Kaiser E, feed-less Life and AD&D, and the
historical plans) — no hand-maintained name list to go stale. Idempotent
(id_map → sirius_id/provenance → unique-name adopt → create); exits 1 on any
staged node missing a title. Benefit↔provider links are intentionally not
created (S1 has no such relation). Expect `titleMissingNids: []` and, on a
wiped target, `created == staged` on both sides.

`seed-policy-benefits.ts` resolves EC/UH by Sirius ID and benefits through the
staged `benefit` id_map. It appends newly staged benefits and records the IDs
it owns in `data.s1MigrationPolicyBenefitIds`. Unrelated operator benefit IDs
and all other policy metadata are preserved. A later run fails closed if an
owned assignment was removed or its staged source vanished; it never silently
replaces the whole policy assignment. The command emits the standard fleet
envelope and supports `--dry-run`.


### Omada checks

Omada has two distinct source concepts. The provider **Omada Health** (provider
nid `18178388`) has already appeared in sync output. That does not prove the
benefit exists and must never be used as a benefit identity. The Omada benefit
is `sirius_trust_benefit` nid `18250093`; at the time this guidance was added,
that benefit node had not yet appeared in the observed production stage.

For every daily stage, verify:

1. If benefit nid `18250093` is present, `seed-trust-config` reports it resolved
   to exactly one live `trust_benefits` row and id_map `benefit/18250093`
   remains stable on the zero-churn rerun.
2. `seed-policy-benefits` succeeds and EC/UH both contain that target ID in
   `benefitIds` and `s1MigrationPolicyBenefitIds`, without losing operator IDs.
3. Any S1 elections and worker-benefit spans referencing nid `18250093` flow
   through the ordinary T16/T17 counters, and the selected month-parity reports
   include its target benefit with zero disagreement.

Before final freeze, stop if the fund expects Omada but nid `18250093` is still
absent, unresolved, or ambiguous, or if policy ownership verification fails.
The migration does not synthesize missing Omada elections/history.

Omada eligibility rules are configured manually after the catalog and policy
assignment are present. They are not seeded or reconciled by the migration.
The generic elections, benefit-history, and month-parity loaders require no
Omada-specific transform.

### 4.1 – 4.14 Loaders

**Liveness (heartbeats now cover the loaders, not just staging).** Every
long-running loader (contacts-workers, relationships, elections,
 benefit-history, payments, ledger, hours, log-notes, enrollment-packet-tags)
emits a once-a-minute heartbeat to stdout — the same timer-driven mechanism as
the staging heartbeat, aggregates only (counts/elapsed/rate; never names, nids
beyond counts, or row contents):

```
  progress <loader>: done=N/M (P%) elapsed=Es rate=R rows/s eta=1h23m  # row loop
  progress <loader>: phase=pre-scan done=N/M elapsed=Es rate=R rows/s (liveness)
```

- The `phase=` form fires during the otherwise-silent stretches (`pre-scan`,
  `flush`, `verify`) so a hung connection is distinguishable from a slow
  healthy phase.
- The heartbeat fires even while a single slow batch is in flight (it reports
  the last completed count). **For these loaders, no heartbeat line for
  several minutes = hung connection — investigate.** The tiny loaders
  (options, member-statuses, employers, policies, employee-ids, users) have no
  heartbeat and finish in seconds; silence there is normal.
- `S1_PROGRESS_INTERVAL_MS` overrides the 60s interval (dev/smoke only).
- Heartbeat lines are separate stdout lines; the final JSON report block and
  exit-code gates are unchanged.
- **`rate=`/`eta=` appear on every heartbeat form** — including liveness
  ticks — on images built from commits ≥ 2026-08-09. `eta` (format `1h23m`)
  is omitted when the total is unknown or nothing is done yet; an absent eta
  is honest, not broken.
- ⚠ **`rate=` is the cumulative average since loader start, not current
  speed.** Early fast pages inflate it and it declines for hours toward
  steady state on big loaders (t17 settled ≈41 spans/s on the real target) —
  a falling displayed rate is normal index-growth behavior, not degradation.
  Compute the instantaneous rate from the delta between two heartbeat lines
  before calling a run slow.

**Storage-op log suppression (migration runs only).** The same loaders
suppress the per-row `Storage operation: ...` logging entirely by default —
both the console line and the `winston_logs` DB insert — so each row write
costs one round-trip instead of several. Failures still surface via the
RejectLog/run report. A one-line notice on stderr at loader start confirms
suppression is active. `S1_LOADER_LOG_SAMPLE` tunes it (`0` = suppress
entirely — the default, `1` = full per-row logging, `N` = every Nth).
App-server logging behavior is unchanged — only loader processes throttle.

**Charge-executor WARN throttling (`--migration-mode`).** The charge
executor's per-row "suppressed by migration mode" WARN is throttled to one
line per trigger per 5 minutes, carrying a `suppressedSinceLastWarn` count
(images from commits ≥ 2026-08-09). On older images a multi-million-row
migration-mode load emits one WARN per row and floods the CloudWatch
stream — filter Live Tail to ERROR/FAIL to see real problems until the run
is on a rebuilt image.

⚠ **Consequence: `winston_logs` is no longer a reliable progress proxy** once
throttling is active. Measure progress from the heartbeat lines in the ECS
CloudWatch stream, or with plain table counts from the Neon SQL editor:

```sql
SELECT entity, count(*) FROM s1_staging.id_map GROUP BY entity ORDER BY 1;
SELECT count(*) FROM contacts;                -- contacts-workers
SELECT count(*) FROM workers;                 -- contacts-workers
SELECT count(*) FROM trust_wmb;               -- benefit-history month rows
SELECT count(*) FROM worker_hours;            -- hours
SELECT count(*) FROM worker_trust_elections;  -- elections
```

| # | Command (prod) | Dev rehearsal delta | Expected counter shape (prod) | Dev-observed (reference) |
|---|---|---|---|---|
| 1 | `npx tsx scripts/s1-migration/load-options.ts` | same | **Standard sync envelope (§10)** — top level is `summary` (created/updated/unchanged/…) + `rejectGate`/`verify`/`findings`; the legacy counters now sit under `detail`: `detail.unhandledVocabularies: {}`, `detail.workerMsUnresolvedIndustry: 0`, `detail.hourTypeVerify: "ok"`, `verify.failures: []`. Every worker-ms term resolves an industry (Q37). Re-runs fast-skip unchanged terms via consumed fingerprints (`detail.fastPathSkips`). Deletion policy: report-only — a term vanished from staging emits a blocking `deleted_in_s1` finding (§10). **Member-status hours thresholds (logic v2, Task 415):** the S1 payload carries the BAO threshold ONLY in the term NAME's `- NN hours` suffix (the 7 `sirius_member_status` terms stage just `field_sirius_id`/`field_sirius_industry`; `field_sirius_json` is empty). The loader decodes it and merges `data.sitespecific.bao.threshold` on create, adopt, and already-mapped rows (sibling JSON preserved; the logic-version bump reprocesses rows synced under v1). Expected restored values: 1667→100, 1666→60, 1628→80 (Event Center), 1672→60, 1688→40 (UNITE HERE), 1678→60 (Restaurant), 1673 (PA Worker)→none — reported under `detail.workerMsThresholdMissing`, S2-configured value (if any) left untouched; `detail.workerMsThresholdApplied` counts writes (7-term prod set: 6 on first v2 run, 0 on rerun). Verify eligibility behavior with `npx tsx scripts/oneoffs/verify-bao-threshold.ts`. | 70 terms; created 4 industries, 10 relation types, 7 member statuses, 8 payment types |
| 2 | `npx tsx scripts/s1-migration/load-contacts-workers.ts` | same | `contacts.created+matched ≈ staged`; **T1 ruling 2026-08-06:** `workers.sirius_id = field_sirius_id`, nid → "Legacy NID" worker_ids row (every loaded worker gets one; no "Sirius ID" rows). `field_sirius_id` is required and numeric: missing or non-numeric values are **FATAL pre-write blockers**, never sequence-assigned. Expect `ssn_collision_q36` (small) and `worker_contact_unresolved` (small) only after the ownership gate is clean. **S1 duplicate claims and unresolved ownership are FATAL** (no allow flag — see §5); an evidence-backed migration allocation conflict is repaired only through the separately approved ownership-repair command, never by this loader. `verifyFailures: 0` includes `sirius_id==field_sirius_id` and Legacy NID coverage checks. | 74 contacts, 50 workers, 184 worker ids; historical `sirius_id_assigned` rehearsal counters are obsolete and must not be used as an allowance |
| 2a | `npx tsx scripts/s1-migration/load-worker-merges.ts [--live]` | same | **S1 merge follow (Part C), immediately after contacts-workers.** Replays staged `sirius_worker`/`merge` logs and `data/manual-worker-merges.csv` (`kept_s1_nid,removed_s1_nid,merged_on,note`; header-only = no-op) oldest first through the S2 merge engine (source `s1-follow`). Report-only by default: `detail.wouldDo` lists every pending merge and nothing is written; the orchestrator adds `--live` only when the profile setting `workerMerges.live` is true (and `--dry-run` always wins). Status per merge in `s1_staging.worker_merge_replays` (done rows skip; rejected rows retry). `merge_kept_unmapped` / `merge_blocked` are allowed but visible — a blocked merge leaves both workers for staff. Workers removed by a staged S1 merge are owned by this step and never surface as `deleted_in_s1`. | 0 merges in synthetic staging |
| 2b | `npx tsx scripts/s1-migration/load-beneficiaries.ts` | requires `dev/seed-beneficiary-fakes.ts` first (synthetic worker JSON has no `beneficiaries`; re-run after any restage) + `--allow-rejects worker_unmapped,percent_sum_mismatch,pct_unusable,bad_json,unexpected_tier,list_exists_foreign,worker_map_broken` (seeded traps, 1 each); optional failure-path smoke `dev/smoke-beneficiary-clear-write-failure.ts` (exercises `write_failed` phase "clear" via a temporary trigger — dev only); sync smoke `dev/smoke-sync-beneficiaries.ts` | **After contacts/workers (2).** Loads `beneficiaries.primary[]` from worker `field_sirius_json` into the BAO beneficiaries store (replace-all via storage; authorship in id_map `bao-beneficiaries` — re-runs refresh loader-owned lists, NEVER clobber foreign ones). Values load VERBATIM (fund ruling: SSNs/phones that would fail the route schema are the legal record) — `softMismatches.ssnInvalid/phoneInvalid/percentOutOfRange` are report-only triage counts, not rejects. Staged-side reference (recomputed at run time, emitted as `stagedCounts` for fund comparison): ≈5,227 workers with key / ≈3,062 with ≥1 populated row / ≈5,087 populated rows. Run clean first; triage every fatal class (§5). `unexpected_tier` = ANNOTATION (primary still loads; a `contingent` tier is out of scope by ruling). Reconciliation is built in: `reconciliation.workersOk/rowsOk` true, `verifyFailures: 0`. **Sync-converted (§10):** re-runs fast-skip unchanged owned workers via versioned consumed fingerprints (no S2 reads); a staged worker that vanishes ENTIRELY → report-only `source_worker_missing` finding (S2 list + authorship mapping preserved; acknowledge per run via `--allow-findings source_worker_missing`; STOP-THE-LINE for the final freeze run); a missing S2 target stays the fatal `worker_map_broken` reject; LOGIC_VERSION bump or `--force-reconcile` reprocesses unchanged workers. | 14 seeded traps: 7 workers / 11 rows written (incl. legacy trailing-dot "50."/"50." → 50/50 and fractional 50.5/49.5 with precision retained), 1 owned stale list cleared (contingent-only staging); rejects 1 each of the 6 fatal trap classes (incl. worker_map_broken from a broken clear-path authorship row; pct_unusable worker carries 2 bad rows — blank + "50..") + unexpected_tier=2 (annotations — one on a loaded worker, one on the cleared worker); soft ssnInvalid=1, phoneInvalid=1, percentOutOfRange=2; re-run fast-skips all 7 owned workers (adopts only on LOGIC_VERSION bump or `--force-reconcile`), clears 0; clear-write-failure smoke all-PASS |
| 3 | `npx tsx scripts/s1-migration/load-member-statuses.ts` | same | `assignments == workersWithMs`, `rejects: {}` | 28/28 |
| 4 | `npx tsx scripts/s1-migration/load-employers.ts` | same | `rejects: {}`; prod expects ~557 shop contacts → ~920 links (T24) | 10 employers, 8 contacts, 16 links |
| 4b (optional, post-review) | `npx tsx scripts/s1-migration/cleanup-contact-type-options.ts` (report) → operator review → `--apply` | same | Task 344 cleanup after step 4's title-as-type correction: reports every `options_employer_contact_type` row with its `employer_contacts` ref count, split loader-stamped (`data.s1Loader`) vs staff-created. `--apply` deletes ONLY loader-stamped options with zero refs — each delete is one transaction taking FOR UPDATE on the option row and re-checking stamp + refs under the lock, so a concurrent adoption blocks and then fails FK instead of being silently NULLed (smoke: `dev/smoke-contact-type-cleanup.ts`); staff-created rows are never touched, only reported. Optional `--ids id1,id2` limits deletion to an operator-approved subset. Idempotent. | verified with seeded loader/staff orphan pair: report split correct; apply deleted the loader orphan, kept the staff orphan |
| 5 | `npx tsx scripts/s1-migration/load-policies.ts` | `--allow-rejects policy_unmatched_unreferenced` (non-policy `workers_v1` node) | Adopt-only. **Standard sync envelope (§10)** — legacy counters (incl. `mappedToInactive`) under `detail`; re-runs fast-skip unchanged nodes via consumed fingerprints; an S1 retitle re-resolves the nid and RETARGETS its mapping (`detail.remappedNids`). Deletion policy: report-only (`deleted_in_s1` findings block unless allowed, §10). Prod: 15 referenced policy nodes all resolve via the N27 alias table (UNITE HERE Plan family → `UH` since the 2026-08-11 R→UH rename). **Deleted-node orphan refs (23 per §P4) no longer reject** — they map to the Inactive policy (`sirius_id=U`) and surface as `detail.mappedToInactive`, a PER-NID map of election counts (expect nid 8868662 among them; an unexpected nid is a triage item, not an allowance). `policy_ref_not_staged` is retired; the loader aborts at startup if the Inactive policy is missing (run seed-migration-policies first). `policy_unmatched` (referenced, unmatched) is ALWAYS fatal. If the bundle carries non-policy JSON definitions, they reject as `policy_unmatched_unreferenced` — inspect titles, then allow. | 4 mappings, 1 unreferenced non-policy node |
| 5b | `npx tsx scripts/s1-migration/load-employer-policies.ts` | same, no allow flag needed (dev no-ops: synthetic shops lack ledger.policy JSON) | **After employers (4) + policies (5).** Backfills employer_policy_history + denorm_policy_id from the shop's `field_sirius_json` → `ledger.policy.ebh` (the S1 employer Policy tab); without it EVERY migrated election shows "Unknown policy" (elections derive policy from the employer at read time — no election rerun needed). Prod expects `shopsWithPolicy ≈ 248`. **`policy_unmapped` is no longer expected (2026-08-11 ruling):** the former 2 expected rejects — shops 2470203 (HORSESHOE CLUB) + 6283991 (BILTMORE LOS ANGELES), both DEAD accounts whose only "history" is one 1990-01-01 sentinel pointing at deleted policy nid 8868662 — now resolve through step 5's deleted-nid → Inactive id_map entries with no code change (confirmed via seeded-staged-fake smoke 2026-08-11), so those shops gain Inactive policy history dated 1990-01-01 (denorm_policy_id → Inactive), which accurately reflects "referenced a plan that no longer exists". Any `policy_unmapped`, `current_mismatch` or `current_without_history` now means S1 is self-inconsistent — triage before allowing. `verifyFailures: 0`. **Special employers (ruled 2026-08-09):** DISABILITY (12639701), DISABILITY-INDUSTRIAL (12639702), COBRA Employer (13226164) are real S1 shops that map like any employer. COBRA Employer elections carry policy "COBRA" (json definition 13226124); DISABILITY employers have NO policy by design (user corrected the one stray COBRA-policy election in S1) — their elections resolve to the policy default in S2, which is correct; do not treat as `policy_unmapped`. | 10 staged, 0 with policy (documented no-op; parse/write/idempotency covered via seeded staged fakes) |
| 5c | `npx tsx scripts/s1-migration/load-employer-rates.ts` | same (dev no-ops: synthetic shops lack charge_plugins JSON; covered via seeded staged fakes) | **After employers (4) + fund config (bao-hourly charge config must exist — the loader resolves its account and aborts unless exactly one is enabled).** Imports per-employer hourly rate history from shop `field_sirius_json` → `charge_plugins.settings.<uuid>.rates.history` into `sitespecific_bao_employer_rates`; without it post-cutover hours rows silently create NO hourly charges. Prod expects ≈698 rates / ≈136 shops (incl. future-dated rows to 2028 — real negotiated increases). No blanket `bad_rate` allowance (blanket allowance previously masked leading-dot HWP rates like `.14`): any confirmed unparseable S1 rate entry must be allow-listed explicitly by `(shopNid, uuid, date)` in `ALLOWED_BAD_RATE_ENTRIES` (`lib/employer-rate-sync.ts`). `rate_conflict=1` — shop 8865846 (CONRAD LOS ANGELES, H0305) has BOTH 5.75 and 6.50 entered for 2023-12-01 under the same instance; the S1 UI report shows the same duplicate pair. Conrad is an ACTIVE hourly employer (rates through 2025) — do NOT skip it via allow; have the fund delete the wrong 2023-12-01 row in S1, re-stage `grievance_shop` (the loader reads staged JSON, not live S1), and rerun. Allowing `rate_conflict` drops Conrad's ENTIRE rate history. `verifyFailures: 0` | 10 staged, 0 with rates (documented no-op; parse/precedence/write/idempotency covered via seeded staged fakes) |
| 6 | `npx tsx scripts/s1-migration/load-relationships.ts` | `--allow-rejects future_start_date` | `future_start_date` is allowed by the 2026-08-26 fund ruling (mmcdermott4); it remains visible in the report and is not written because S2 storage rejects future starts. No-start rows use start `2000-01-01` only; the source end (including NULL) is preserved. Never invent an end for an active, source-open relationship. `datesDefaulted` counts start fallbacks. Reconciliation may retarget worker endpoints in place when an alt contact gains its real worker; the migration-only storage path preserves the relation UUID while the normal staff/API update still forbids endpoint edits. Regression smoke: `scripts/oneoffs/s1-relationship-endpoint-retarget-smoke.ts`. | 24 relations, datesDefaulted=2 |
| 7 | `npx tsx scripts/s1-migration/load-employee-ids.ts` | `--allow-rejects duplicate_code` (2 synthetic) | Run clean first. `duplicate_code` may genuinely occur in prod — inspect, then allow with the observed count. On RE-run, one of a dup pair becomes `code_owned_by_other_worker` and one adopts. | 28 created, 10 types, duplicate_code=2 |
| 8 | `npx tsx scripts/s1-migration/load-elections.ts` | `--allow-rejects relation_unmapped` (synthetic dangling relation refs) | **Standard sync envelope (§10) — full reconcile.** Re-runs fast-skip unchanged nids via consumed fingerprints (`detail.fastPathSkips`); an election edited in S1 (dates/benefits/relationships/employer/active) is UPDATED in S2 (`summary.updated`, migration-owned fields overwritten verbatim, S1 wins; policy stays derived — never written); an election deleted in S1 is hard-DELETED via the sweep (`detail.sweep`, suppressed side effects); a mapped S2 row deleted out-of-band rejects as `mapped_row_missing` (triage; drop the mapping to let the next run recreate). Expect `resolved + fastPathSkips + rejects == staged` and `verifyFailures: 0`; rejected nids re-resolve every run (never fingerprint-advanced). Untyped elections remain the prod majority (typed = COVERAGE TIERS, load with NULL `enrollment_type` — finding 2026-08-09; fix ≥ `a000e65b`), except elections carrying the mapped `COBRA` policy (`sirius_id = 'COBRA'`), which resolve to `enrollment_type = 'cobra'` (`cobraFromPolicy`) so step 8c and COBRA payment/eligibility logic see them. **Freeze-era real-target run 2026-08-09:** staged 243,475 → resolved 242,532; 943 rejects, all allowed after triage. First converted run re-resolves everything once (fingerprint bootstrap), then dailies fast-skip. | 40 staged: 35 steady-state fast-skips, 5 `relation_unmapped` traps |
| 8c | `npx tsx scripts/s1-migration/load-cobra-cases.ts [--allow-mass-delete]` | none (`cobra_case_conflict` is a daily-allowed finding) | **After elections (8)** (`validateSyncConfig` enforces it). One `migrated` COBRA case per S1 COBRA election (`enrollment_type = 'cobra'`, `data.source = 's1-migration'`), linked via the election's `data.cobraCaseId`: covered = subscriber = election worker, relationship self, effective = election-made = election start (S1 has no election date — flagged `data.electionMadeYmdConvention`), max period = election end, no deadlines; status Enrolled while open / Closed once ended (S1 wins open↔closed only; the nightly COBRA status scan owns Pending/Delinquent). A native case that is open or overlaps the window, or an election already linked to a native case, raises `cobra_case_conflict` (S1 nid + election id) and creates nothing — staff decide. The same check refuses an S1 correction that would reopen, extend or move an existing migrated case into another case's window (`update_conflicts_with_case`; the case keeps its previous shape). Migrated cases whose election left the set are deleted, subject to two safety guards (enforced in both live and `--dry-run` runs): **(1) empty-input guard** — if zero S1 COBRA elections exist alongside existing migrated cases, no deletes are planned and the loader refuses with `cobra_empty_elections_refused` (not overridable by `--allow-mass-delete`); **(2) mass-delete guard** — if planned deletes exceed `max(10% of migrated cases, 25)`, the loader refuses with `cobra_mass_delete_refused` (reporting the planned delete count, migrated count, and limit) unless `--allow-mass-delete` is explicitly passed on the CLI (`detail.plannedDeletes` is always reported on normal/allowed runs). Phases reported on abort: `status options`, `read elections`, `read cases`, `apply plan`, `verify`, with structured loader error codes printed after the phase (raw DB errors stay withheld). Migrated cases are never billed by the native COBRA charge plugin; their payment status reads imported `s1-import` rows on the COBRA account (native premium wins a month; months shared with another case are a staff blocker). Verify = every non-conflicting election links to a matching case. | rerun: all `unchanged` |
| 9 | `npx tsx scripts/s1-migration/load-benefit-history.ts [--open-end-through <YYYY-MM>]` | `--open-end-through 2026-12` + `--allow-rejects start_missing,subscriber_worker_mismatch,relation_subscriber_mismatch` (3 synthetic traps) | **Standard sync envelope (§10) — month-set reconcile.** Desired months are computed set-based into the persistent scratch table `s1_staging.t17_desired_spans` (fingerprints live THERE, not id_map) and diffed against `trust_wmb` for migrated workers: missing months created, stale months deleted, `source_relation_id` divergence repaired, wb anchors auto-created/repointed/retired (`detail.anchors`) so T18 provenance never dangles. `--open-end-through` is now OPTIONAL: **omitted → current LA month** (`detail.openEndThroughSource: "default-current-la-month"`) — the daily dual-run default; pass it explicitly only for the ruled transition month at final cutover (**= the month the migration run happens in, RULED, amended 2026-08-09**) or dev's 2026-12 convention. A later horizon adds only the delta months for open spans; spans closed in S1 retract previously-projected months. Retired rejects: `employer_unresolved` (now assigned to the unique `UNKNOWN` employer), `open_end_through_required`, `open_span_after_through` (now counter `detail.openSpansStartingAfterHorizon`, loads with empty month set), `mapped_anchor_missing` (anchors self-heal). Months beyond the horizon are never deleted (`detail.staleBeyondHorizon` — nonzero during dual-run means something else writes migrated months; investigate). Expect `verifyFailures: 0` (missing/stale/relDiverged/danglingAnchors all 0 post-apply). **Freeze-era real-target run 2026-08-09:** 612,076 staged spans → 528,656 anchors, 6,435,517 month rows, ≈4.2 h wall; 83,420 rejects, every class §5-ruled. First converted run re-resolves everything once (scratch bootstrap — expect freeze-scale wall time), then dailies fast-skip unchanged spans (`detail.fastPathSkips`) and write proportionally to churn. | 102 spans → 99 in scratch, 3 trap rejects |
| 10 | `npx tsx scripts/s1-migration/load-payments.ts` | same | **Standard sync envelope (§10)** — `created+updated+unchanged == staged`, `accounts.failed: 0`; per-status split mirrors S1 (Cleared/Received/Canceled/Failed → cleared/draft/canceled/error). Re-runs fast-skip unchanged payments via fingerprints; a payment changed in S1 (status/amount/date/payer/type) UPDATES the mapped row (memo never touched); a payment deleted in S1 sweeps (hard-delete payment + mapping — the delete cascades that payment's referencing ledger rows, and the sweep FIRST drops those cascaded `ar-*` rows' `ledger-ar` mappings so the standard step-11 run recreates every still-staged AR row without `--force-reconcile`; keep the 10→11 order; `detail.sweep.cascadedArMappingsDropped` / `foreignS1ImportCascades` report the fallout). Crash-repair provenance adoption (`details.s1Nid`) intact. | 30 payments across 3 accounts |
| 11 | `npx tsx scripts/s1-migration/load-hours.ts --migration-mode` | same | **Before ledger (12) — permanent order (Task 414).** After verify, the loader upserts the id_map `payperiod` crosswalk (every contributing payperiod nid → its monthly `worker_hours.id`, OVERWRITE semantics so retargeted periods repoint) and, on fully-verified runs, retires mappings not restamped this run (`detail.payperiodCrosswalk`: mapped/retired). **`--migration-mode` is REQUIRED on prod** (suppresses charge plugins — replay = double-billing; the loader preflight aborts if runnable charge plugins exist without it). Hard gate: `verifyMismatchCount: 0`. **`unresolvedWorker`/`unresolvedEmployer` are NOT expected to be 0 on a real extract** (first full real-target run 2026-08-09: 3363 / 7 month-groups) — the report now carries `unresolved*DistinctNids` + ≤20 sample nids per side; triage via 07 §P7: `staged_but_unmapped > 0` = loader gap (MUST fix before cutover), `not_staged` = deleted in S1 (documented skip, confirm with the §P7e/P7f LEFT JOIN node queries). `missing_json` will exceed the ~1,853 sparse-field baseline on any no-freeze extract (observed 3,462) — surplus rows are payperiods whose JSON row landed after the extract read the node (live hours imports racing the extract); they recur in every live extract and their pickup belongs to the parallel-run full-sync design, not to T20 (profile with §P7d/P7g). `legacy_json_format` skips are known-format legacy rows. `multiStatusMonths` counts SAME-employer mixed hour types within one month only — a worker with different statuses at different employers is the supported norm (status is per-employer) and never hits this counter. **No `--allow-rejects` gate by design:** hours has no reject gate — problem rows are counted skips, never fatal; the skip-block + §P7 triage IS the gate. `--stub-missing` is FORBIDDEN on a real target (dev-only crutch). **Sync (§10):** monthly rows converge via the `s1_staging.hours_keys` sidecar — every written (worker, employer, month) key is stamped after its flush; keys NOT restamped by the current run mark stale day=1 rows (payperiods deleted or month-retargeted in S1) for deletion + key removal (`detail.staleHoursCleanup`; skipped on `--dry-run` or when the run's own verify failed). First sync run over a pre-sync target: add `--adopt-hours-keys` once to seed the sidecar from existing mapped-pair rows. **Bulk write path (task 356):** in `--migration-mode` month-groups flush through `bulkUpsertWorkerHoursMigration` — bounded 500-row multi-row upserts that keep existing row ids and staff-owned `home`/`job_title`, write only migration-owned `hours` + `employment_status_id`, and skip per-row audit/event round trips (aggregate evidence only); per-flush deduplicated bulk worker-scan invalidation + denorm stale marking replace the per-row listeners (`detail.downstream`). **Interrupted runs resume with the SAME command — never reset or wipe**; stale cleanup stays unreachable until a run completes with verify pass. `detail.phaseStats` splits staged-row scan vs month-group write vs verify with phase-local rates. | 300 staged → 298 written+verified, 2 legacy skips |
| 12 | `npx tsx scripts/s1-migration/load-ledger.ts` | `--allow-rejects non_cleared_status` (2 Pending) | **After payments (10) AND hours (11) — permanent order (Task 414).** AR rows whose S1 `ledger_reference` targets a `sirius_payperiod` resolve through t20's id_map `payperiod` crosswalk to `referenceType='hour'` → `worker_hours.id` (reported in `detail.referenceTypes.hour`); running before hours leaves them degraded as `s1-unknown` until the next run's ref-heal pass. Non-cleared S1 AR rows are intentionally not migrated → `non_cleared_status` is expected in prod too: verify the count equals the frozen S1 non-cleared count, then allow. `perAccount[*].ok: true` for every account (count+sum match is built in, recomputed post-sweep). **Standard sync envelope (§10)** — identity is id_map `ledger-ar` (`s1 ledger_id ↔ chargePluginKey 'ar-<id>'`); the FIRST converted run mass-adopts every pre-sync s1-import row into id_map (content-equal → mapping only; drifted → update). Changed AR rows (status/amount/memo/account/ts) update in place; rows deleted-or-no-longer-Cleared in S1 sweep (hard-delete via charge-plugin key + mapping). Non-`ar-*` s1-import keys are foreign (t16/t19 allocations) and are never swept. | 58/58 rows, all 3 accounts ok, sums exact |
| 12b | `npx tsx scripts/s1-migration/load-withholding-allocations.ts` | no ruled reject classes; every reject needs triage | **After employer-wizards, payments (10) AND ledger (12)** (operator ruling 2026-12-03; Event Center scoping ruling 2026-12-09; `validateSyncConfig` enforces order). Scoped to **Event Center employers only** (non-Event-Center parents such as Hospitality employer-hourly `allocate` blocks are skipped in `nonEventCenterSkipped` before parsing, and any previously imported unconsumed rows for them converge to empty via `monthsEmptied`; fails closed if the Event Center industry option is missing). Turns each Event Center `smf:ehrs` parent's `allocate.workers` into one `sitespecific_bao_withholding_allocations` row per worker on the parent's migrated main upload: employer/year/month from the wizard, worker via id_map `worker` after the S1 merge map, worker EA on the account the wizard's own withholding resolution picks, S1 amount, `data.s1 = {parentNid, workerNid}`. Zero/missing totals import nothing, but rows an earlier run wrote for that parent converge to empty (`monthsEmptied`; consumed/handed-off rows kept and counted in `staleRowsKept`); loader rows whose parent vanished from staging are kept and fail verification (`orphanedParents`). Consumption is inferred: exactly one migrated `s1LedgerAllocated = 'Yes'` payment of the employer whose migrated worker credits match every worker and amount sets `consumed_by_payment_id` (no ledger entries are created; header/worker total disagreement in S1 does not defeat an exact match, and coincidental same-total payments from other months with different resolved worker rosters do not defeat a unique exact match). **Period date floor**: because withholding is collected from that month's paychecks, non-`kind: "payment"` consumption matching skips any candidate payment whose LA wall-clock date (`COALESCE(date_received, date_cleared)`) is strictly before the first day of the month's period (`YYYY-MM-01`); payments with no date (`paidOn = null`) are never skipped and still fail closed. Explicit `kind: "payment"` rulings still apply even if the named payment predates the period (counted in `rulingPaymentBeforePeriod`). Ordinary S2 saves of a migrated payment keep that inferred consumption (the upload-source charge plugin never releases rows carrying `data.s1` for a migrated payment without an upload-source marker); no match (ignoring partial matches already consumed by another upload) leaves the month selectable; several exact matches or an unheld partial match with no unique exact match rejects `allocation_consumption_ambiguous` and writes nothing for the month. Rejects: `worker_unmapped` (whole month skipped), `wizard_missing`, `account_unresolved`, `allocation_consumption_ambiguous`, `allocation_invalid`. Idempotent on (wizard, worker); before handoff it updates/removes unconsumed rows, after handoff (`monthsHandedOff`) or once consumed (`monthsConsumedKept`, drift in `consumedKeptDiffers`) it never changes them. Counts (aggregates + S1 nids only): `parentsWithAllocate`, `nonEventCenterSkipped`, `zeroTotal`, `allocationPossiblyWiped` (zero total with a completed correction feed), `monthsWritten`, `consumedInferred`, `explicitRulingsApplied`, `unconsumed`, `paymentsSkippedBeforePeriod`, `monthsResolvedByDateFloor`, `rulingPaymentBeforePeriod`, `workersMerged`, `totalMismatch`, `rows{Created,Updated,Unchanged,Deleted}`, `orphanedParents`, `runTotal`. `--dry-run` creates no worker EAs (`eaMissingInDryRun`). | rerun: all months `unchanged`, zero row changes |
| 13 | `npx tsx scripts/s1-migration/load-log-notes.ts --migration-mode` | no expected reject allowance; allow only malformed timestamps or failed writes after triage | Workbook-approved `sirius_log` pairs become worker notes with complete S1 provenance and BAO tag sets. Six worker-applicable note types and Medium/Issue/Resolution tag types are provisioned idempotently with stable source identities; medium is optional, inbound/outbound controls the note type, and issue tags support multiple values. `material/material` becomes Document Detail; only the approved member eligibility email and appeal-denial letters use Email/Letter tags. Unresolved handlers are aggregate-only skips with no placeholder workers, and source edits, mapping repairs, out-of-scope moves, and source deletes reconcile through `id_map` entity `s1_log_note`. The loader is batch-oriented (page-level lookups, bulk chunked writes, set-based verification before fingerprints advance) and reports `detail.performance` (elapsed + rows/s + per-phase rates) and `detail.batching` for operator review. Progress heartbeats interleave `persist`/`verify` phases with the row scan. Completed `smf:notes`/`raw` ("Legacy Notes") rows are excluded at the staged-page query boundary on reruns and counted in `detail.immutableSkipped` — expect a rerun to show `created/updated/deleted = 0` with `unchanged + immutableSkipped` equal to the first run's total; a failed initial import keeps a NULL fingerprint and stays retryable. Deletion sweeping treats every staged immutable row as still-current (query exclusion is never mistaken for source deletion). Triage/fallback: `--force-reconcile` disables the immutable skip and re-reconciles everything (`immutableSkipped = 0` expected on such runs). |
| 13b | `npx tsx scripts/s1-migration/load-cardchecks.ts --migration-mode` | requires `dev/seed-cardcheck-fakes.ts` first (synthetic staging has ZERO cardcheck rows; re-run after any restage) + `--allow-rejects disclaimer_missing,handler_dangling,bad_json,handler_unresolved` (seeded traps; steady-state re-runs with unchanged definitions drop `disclaimer_missing` — see dev column); sync smoke `dev/smoke-sync-cardchecks.ts` | **After contacts-workers. ⚠ PREREQUISITE: `cardcheck` component enabled + schema provisioned + app restarted (NOT in the §2 bootstrap set; preflight aborts loudly otherwise).** Definitions upsert by `sirius_id` = definition nid (prod: 4 — two payroll deduction forms, two arbitration agreements), then records (~1,114 at last fund pull). Report emits the staged per-definition × per-status table — diff it against the fund baseline (Kaiser PDF 777 / Health Net PDF 318 / HN arb 12 / Kaiser arb 7; drift expected, S1 is live) — plus defect-class counts (`dualAcceptanceMismatch`, `signedWithoutEsig` — the 768-vs-770 family, `noWorkerHandler` — tolerated skip, never a reject, `unresolvedHandlerNids` dangling vs staged). Expect `handler_dangling` (deleted S1 nodes) in prod — triage nid samples, then allow observed counts; `duplicate_signed`/`create_failed`/`bad_json` need fund triage, never blind-allow. `verifyFailures: 0`; per-cell staged = loaded + rejected + skipped is asserted. **Sync-converted (§10):** mapped records RECONCILE — in-place S1 transitions (unsigned→signed→revoked→wiped-back) and payload edits converge on the next sync through storage updates (the old unconditional mapped-skip is gone; duplicate-signed validation retained); definitions carry composite fingerprints (definition row + resolved disclaimer/customfield nodes); staged-vanished records → report-only `pending_retention` findings (rows + mappings preserved, never deleted/revoked; `--allow-findings pending_retention` per run; STOP-THE-LINE for the final freeze run pending the retention ruling); definition removals → standard `deleted_in_s1`. | defs 2 created; 10 in scope: 6 created, 1 noWorkerHandler skip; rejects 1 each disclaimer_missing, handler_dangling, bad_json, handler_unresolved; defects dualAcceptanceMismatch=1, signedWithoutEsig=1, offlineKeysPresent=1; rerun: records fast-skip 6, defs fast-skip 2, created=0 — `disclaimer_missing` STOPS re-firing once its definition fast-skips, while the record-side seeded rejects (handler_dangling/bad_json/handler_unresolved) re-fire every run because rejected rows never map |
| 14 | `npx tsx scripts/s1-migration/load-enrollment-packet-tags.ts --migration-mode` | same (dev no-ops: synthetic data lacks the keep tag) | scans `sirius_contact` (grain corrected 2026-08-11); `inScope ≈ 14,801` on prod (dev `keepTagTids: []` no-op is a synthetic gap, NOT expected in prod); `duplicateContactNode` small; `rejects: {}`; comm dates are approximate (node `changed`, flagged `dateApproximate`) | 0 in scope (documented no-op) |
| 15 | `npx tsx scripts/s1-migration/load-users.ts` | `--allow-rejects missing_mail,invalid_mail,duplicate_user_email` (synthetic traps) | **After contacts/workers** (T27, active accounts only; uid 0/1 never migrate). Run clean first; triage every fatal class. Reconciliation report (`reconciliation` in output) lists `no_resolvable_worker` / `ambiguous_worker_email` annotations for staff review — annotations don't block accounts. Reruns first deactivate accounts blocked/deleted in S1 since the last run (`deactivatedBlocked`/`deactivatedDeleted`) and revoke their migration-owned worker link + role. When such an inactive, canonically mapped account still owns an email now assigned to an active S1 uid, T27 preserves the old UUID/history/mapping, retires only its `users.email` to a deterministic non-deliverable value, and loads the current owner in the same run (`staleEmailsReleased` / `reconciliation.staleEmailReleases`). A live/current or noncanonical owner still rejects `email_owned_by_other_s1_user`; never allow it without triage. Role name collisions with pre-existing S2 roles bind to zero-permission `<name> (s1-migrated)` review roles (`roles.collisionDetails`) — review before cutover. `verifyFailures: 0`; `workerLinked` should cover the expected member-account share. | see §4.15 |


### 4.15 Okta pre-provisioning (after load-users + parity)

*(Commands and procedure notes follow §9 below, kept together with the §4.16
canary and §4.17 cutover sections.)*

## 5. Allow-rejects policy table

**Final production allow-lists (verified 2026-08-27, closes the triage loop
before the production run).** The per-loader `--allow-rejects` arguments the
orchestrator passes come from `sync-config.ts` (`PROFILES.production.steps`)
— that table is the executable source of truth and was reconciled against
every ruling below (each class ruled "allow" for production is present; each
"run clean / triage first" class is deliberately absent so it fails loud):

| Loader | Production `--allow-rejects` |
|---|---|
| contacts-workers | `worker_id_value_collision,duplicate_email,address_incomplete,phone_invalid,contact_no_name,ssn_collision_q36,worker_contact_unresolved,worker_gender_unresolved` |
| worker-merges | `merge_kept_unmapped,merge_blocked` (Part C: retried every run, never stop the fleet) |
| employers | `duplicate_email,shopcontact_no_name,phone_invalid,shopcontact_employer_unresolved` |
| policies | `policy_unmatched_unreferenced` (after inspecting reported titles) |
| employer-rates | none — run clean (blanket `bad_rate` allowance removed; confirmed S1 rate typos must be allow-listed by `(shopNid, uuid, date)` in `ALLOWED_BAD_RATE_ENTRIES`; `rate_conflict` NEVER — allowing it drops the shop's whole rate history) |
| relationships | `future_start_date` |
| elections | `end_not_after_start,worker_unmapped,benefit_unmapped` |
| benefit-history | `start_missing,end_before_start,benefit_unmapped,benefit_ref_missing,subscriber_worker_mismatch,worker_unmapped,relation_unmapped` (`open_end_through_required` retired — removed) |
| payments | `amount_missing,account_unensured` |
| users | `no_resolvable_worker` |
| all other loaders | none — run clean; any reject is a per-run triage + explicit ruling (this table) before an allowance is added |

`employer_unresolved` (benefit-history) is retired. Fund ruling 2026-09-18
(mmcdermott4): import spans whose direct shop and election fallback both fail
by assigning them to S1 employer NID / S2 Sirius ID `15283150` (`UNKNOWN`).

Per-run conditional allowances (`non_cleared_status` on ledger after the AR
count check, observed-count allowances like beneficiaries `bad_json`, users
`missing_mail`) stay OUT of the standing config by design — the operator adds
them for a specific run only after the verification the row below requires.

| Reject class | Loader | Dev rehearsal | Production |
|---|---|---|---|
| `policy_unmatched_unreferenced` | policies | ALLOWED (1 — synthetic `workers_v1`) | Allow ONLY after inspecting reported titles (non-policy JSON definitions) |
| `policy_ref_not_staged` | policies | — | **RETIRED (2026-08-11 ruling).** Deleted-node orphan refs (23 per §P4) map to the Inactive policy (`sirius_id=U`) and report per-nid in `mappedToInactive` — review the nid list instead of allowing a reject. The loader aborts at startup if the Inactive policy is absent. |
| `policy_unmatched` (referenced) | policies | never | NEVER allowable — fix alias table / seed policies |
| `future_start_date` | relationships | not present | **RULED 2026-08-26 (mmcdermott4): allow.** Future-dated relationship starts are valid source data; the loader reports and skips them because S2 storage cannot persist a future start. |
| `wmb_create_failed` / `wmb_delete_failed` / `wmb_rel_repair_failed` | benefit-history | never | **NEVER allow:** these are unapplied S2 month writes and necessarily leave verify failures. Immediately run the read-only `scripts/oneoffs/s1-t17-wmb-create-failure-triage.ts` on the same target; future reports include a sanitized `code` per sample. Fix the missing dependency or loader defect, then rerun T17. |
| `policy_unmapped` | employer-policies | not present | No longer expected (2026-08-11): the 2 dead shops referencing deleted nid 8868662 resolve via the Inactive id_map entries. Any occurrence = S1 self-inconsistency — triage. |
| `duplicate_code` | employee-ids | ALLOWED (2 synthetic) | Run clean; if present, inspect + allow observed count. Re-run shape differs (adopt + `code_owned_by_other_worker`). |
| `start_missing` | benefit-history | ALLOWED (1 synthetic trap) | **RULED 2026-08-09 (rehearsal triage): allow.** 16 spans with no start anchor (mostly inactive end-only rows) — unloadable. |
| `subscriber_worker_mismatch` | benefit-history | ALLOWED (1 synthetic trap) | **RULED 2026-08-09: allow.** 69 spans / 4 distinct pairs; the `field_sirius_worker` side is deleted from S1 (subscriber side maps fine) — unresolvable either way. |
| `relation_subscriber_mismatch` | benefit-history | ALLOWED (1 synthetic trap) | Run clean; triage before allowing |
| `end_before_start` | benefit-history | not present | **RULED 2026-08-09: allow.** Zero/negative-length spans (dominant pattern end = start − 1 day, an S1 cancellation convention, plus raw dirt) — they encode no coverage months. Observed 2026-08-09: 2,553. |
| `benefit_ref_missing` | benefit-history | not present | **RULED 2026-08-09: allow.** Spans with NO benefit field row at all (vs `benefit_unmapped`: ref present but dangling) — same deleted-node family, nothing loadable. Observed: 41. New class surfaced only at the END gate of the first full t17 pass; all writes had persisted, so the rerun with it allowed was adopt-only. |
| `benefit_unmapped` | benefit-history, elections | not present | **RULED 2026-08-09: allow.** Entirely deleted benefit nid 2457521 (BPA-era bad data) — out of scope. Observed 2026-08-09: 6,863 (benefit-history). |
| `worker_unmapped` | benefit-history, elections | ALLOWED (synthetic) | Sampled nids all deleted from S1 (deleted/merged contacts). Allow with observed counts. Observed 2026-08-09: 452 (benefit-history). |
| `relation_unmapped` | benefit-history | not present | **RULED 2026-08-09: allow, documented.** Deleted relationship nodes (15,778 of 37,520 distinct refs). Of 73,891 dangling spans, 73,833 are inactive + end-dated (BPA era). 58 carry active=Yes (54 open-ended, half started 2023+) but a deleted relationship cannot grant benefits (fund rule: relationship must be active), so they are stale-open rows, not live coverage — the 58-nid list was delivered to the fund for S1 cleanup (end-date or verify intentional removal). Underlying S1 gap: deleting a relationship does not close its benefit spans. Final 2026-08-09 run count: 71,964. **Narrowed 2026-12-02:** a span whose subscriber and worker are the same contact is the subscriber's own coverage even when it carries a dead relationship ref (fund statement); it now loads as self coverage (`selfSpansIgnoringUnmappedRelation` in the report) instead of rejecting. Expect a small drop in this count. |
| `employer_unresolved` | benefit-history | **RETIRED 2026-09-18** | Shopless spans (heavily 2020–2021, BPA era). The typed-election fix reduced 35,103 to 1,462 (`employerFromElection` rescued 33,881). **Fund ruling 2026-09-18 (mmcdermott4): import the residue under S1 employer NID / S2 Sirius ID `15283150` (`UNKNOWN`).** The loader fails before processing unless exactly one employer has that Sirius ID and its trimmed name is `UNKNOWN`. |
| `non_cleared_status` | ledger | ALLOWED (2 Pending) | **Expected** — verify count == frozen S1 non-cleared AR count, then allow |
| `timestamp_missing` / `create_failed` / `update_failed` | log-notes | never blanket-allow | A source timestamp or note write failure means the row cannot be verified. Triage the aggregate report and rerun; unresolved handler/contact associations are intentionally not reject classes and do not block the migration. |
| `ssn_collision_q36`, `worker_contact_unresolved`, `worker_gender_unresolved`, … | contacts-workers | reported (annotations — non-fatal) | Same; RULED annotation family — the standardized reject gate (§10/§11) still requires the explicit allowance (sync-config lists them), then review counts in the report. |
| missing or non-numeric `field_sirius_id` | contacts-workers | historical rehearsal rows only | **FATAL, no allow flag exists.** The ordinary loader never invents a member's Sirius ID. Correct the authoritative S1 field, re-stage, and rerun the diagnostic before any loader write. |
| duplicate S1 claim / unresolved Sirius-ID ownership | contacts-workers | not present | **FATAL, no allow flag exists.** Never dedupe or merge people. A duplicate S1 claim requires fund source-data triage (including renumbering one duplicate only when the fund decides that is correct). An unresolved owner/mapping requires review; neither is an automatic repair. |
| proven migration-generated allocation conflict | ownership diagnostic / approved repair only | not applicable | This is **not evidence that S1 should be renumbered**. Keep the valid S1 number with its staged worker. The ordinary contacts/workers loader does not repair ownership. Pause writers, obtain the diagnostic plan and its exact approval hash, then run the explicit guarded repair command described in §5.1. It preserves the worker UUID and references, revalidates under lock, and refuses native or ambiguous rows. |
| `bad_json` / `bad_shape` | beneficiaries | `bad_json` ALLOWED (1 seeded trap) | Run clean; unparseable/misshapen `field_sirius_json` is unloadable — inspect nid samples, then allow observed counts |
| `worker_unmapped` | beneficiaries | ALLOWED (1 seeded trap: staged worker with no id_map row) | Expected family: deleted/merged S1 contacts (same as benefit-history) — sample nids, verify, allow observed count |
| `pct_unusable` / `percent_sum_mismatch` | beneficiaries | ALLOWED (1 seeded trap each) | Fund says current data always totals 100 — run clean; any occurrence is S1 dirt for fund triage (fix in S1 + restage, or allow with observed nids documented) |
| `unexpected_tier` | beneficiaries | ALLOWED (2 seeded traps: `contingent`) | ANNOTATION — the primary tier still loads, and a loader-owned list still clears when staged primary is empty (contingent-only staging never preserves a stale primary list). A sibling tier under `beneficiaries` (e.g. `contingent`) is out of scope by ruling; review the reported tier keys, then allow |
| `list_exists_foreign` | beneficiaries | ALLOWED (1 seeded trap: operator-entered list) | A non-empty list the loader does not own is NEVER overwritten. On a fresh target expect 0; any occurrence means staff entered designations post-cutover-start — triage, usually allow (keep staff version) |
| `worker_map_broken` / `write_failed` | beneficiaries | `worker_map_broken` ALLOWED (1 seeded trap: clear-path authorship row → deleted worker); `write_failed` exercised by the dev-only clear-write-failure smoke | NEVER allow blind — an id_map row pointing at a deleted S2 worker (write path or clear-sweep authorship row) or a storage failure is an infrastructure problem; repair, re-run. Both fire on the clear sweep too (`phase` in the sample: `clear`/`clear-read`) — a stale owned list is never silently skipped |
| `disclaimer_missing` / `disclaimer_text_unlocated` / `customfield_missing` / `definition_json_unparseable` / `definition_title_missing` / `definition_write_failed` | cardchecks (definitions pass) | `disclaimer_missing` ALLOWED (1 seeded trap: pointer nid never staged) | Definitions-pass classes. The definition still upserts (body/data best-effort) EXCEPT `definition_title_missing`/`definition_write_failed`, which skip it — its records then reject `definition_unresolved`. `disclaimer_text_unlocated` = disclaimer node staged but the shape-tolerant text reader found nothing (raw JSON is preserved in `data.s1.disclaimer.json`) — triage the shape, extend the reader, don't blind-allow |
| `status_unknown` / `definition_unresolved` / `ambiguous_definition` / `bad_json` / `duplicate_signed` / `create_failed` | cardchecks | `bad_json` ALLOWED (1 seeded trap) | Run clean; `duplicate_signed` = a second signed S1 record for the same worker+definition (storage DUPLICATE_SIGNED guard) — S1-side duplicate, fund triage; `create_failed` carries a sanitized error class only — infrastructure problem, repair and re-run, never allow blind |
| `handler_unresolved` / `handler_dangling` | cardchecks | ALLOWED (1 each, seeded staged fakes) | `handler_dangling` means the S1 target is absent from staging; `handler_unresolved` means it is staged but unmapped. Records with NO worker target are tolerated `noWorkerHandler` skips, not rejects. |
| `mapped_worker_lost` / `update_failed` | cardchecks | not present (update paths covered by `dev/smoke-sync-cardchecks.ts`) | NEVER allow blind. `mapped_worker_lost` = an already-MAPPED record's worker handler no longer resolves — an S1 edit pointed a signed authorization at a different/deleted person; S2 cannot follow, triage the S1 edit. `update_failed` = storage update failed or the mapped S2 row is gone (sample `code: "target_missing"` → repair id_map) — infrastructure problem, repair and re-run |
| `source_worker_missing` (beneficiaries) / `pending_retention` (cardcheck records) — **findings, not rejects** | beneficiaries, cardchecks | exercised by the sync smokes (staged row deleted, then restored) | Report-only deletion-sweep findings (§10): the S1 source vanished from staging but these are member designations / SIGNED AUTHORIZATIONS — the loader preserves rows + mappings and NEVER deletes, revokes, or fabricates lifecycle history. Blocking (exit 1) until acknowledged per run via `--allow-findings source_worker_missing` / `--allow-findings pending_retention`. **STOP-THE-LINE for the final freeze run: a fund/legal retention ruling is required; per-run acknowledgement is a dual-run measure only.** Cardcheck DEFINITIONS removed from S1 use the standard `deleted_in_s1` finding instead |
| `missing_mail` / `invalid_mail` | users | ALLOWED (synthetic traps: 3 staff w/o mail, 1 bad mail) | Run clean; prod staff accounts may genuinely lack mail — inspect, then allow observed counts (those accounts cannot use Okta and need manual handling) |
| `duplicate_user_email` | users | ALLOWED (1 synthetic dup pair) | Run clean; lowest uid wins — triage which account the person actually uses, then allow |
| `no_resolvable_worker` / `ambiguous_worker_email` | users | reported (annotations — non-fatal) | Same; the reconciliation report is the staff-review artifact; unlinked users self-verify via SSN+DOB |

### 5.1 Sirius ID ownership diagnostic and approved repair

**Production authority rule:** While S1 remains writable, it is the sole allocator
of Sirius IDs. S2 may copy an exact authoritative S1 worker ID but must not mint a
replacement for a relationship shell. Relationships use worker UUIDs; shells
must have `sirius_id = NULL`. A staged maximum is NOT the live S1 maximum, and
neither maximum reserves a range against future S1 writes. Never run the former
numeric `displace_generated` repair against a writable S1 source.

The production incident demonstrated this limitation: a reviewed repair freed
17 source numbers but allocated 17 replacements that live S1 already owned.
The clean post-repair staging report proved only staging consistency. It did
not prove live-source ownership or successful import of the freed claims.

Deploy the nullable-SID schema and allocation prevention before retiring old
shell numbers. Schema migration must not clear existing values automatically.
Keep native allocation authority external/S1; do not enable S2 allocation
until the final source write freeze and cutover are approved.

The admin control is **Configuration → System → Worker Sirius ID Authority**
(`/config/worker-sirius-id-authority`), backed by
`worker_sirius_id_authority`. Missing/invalid values default safely to
`external`; only explicit `s2` enables the policy-aware database default.
Shell inserts always pass NULL, even under `s2`. Native omitted-SID inserts
under `external` also receive NULL rather than inventing a source claim.

After deploying the corrected application AND migration task image, start with
this **read-only** inventory of all historical shell SID candidates:

```bash
npx tsx scripts/tools/s1-sirius-id-ownership.ts --retire-shells --all-shells
```

This selects every non-NULL worker carrying shell-like provenance; ordinary
authoritative/native workers are not shell candidates. Do not assume it
selects only the originally reported 17 rows. Review every candidate; if
repairing a smaller set, rerun the diagnostic with
`--retire-shells --shell-worker-ids <comma-separated-worker-UUIDs>` instead.
An exact UUID scope fails closed if any requested worker is missing or already
has a NULL SID; rerun the diagnostic rather than accepting a partial repair.
That exact scoped diagnostic produces its own new approval hash. All reported
retirements must have `toSiriusId: null`; no invented positive or negative
replacement numbers are acceptable. A shell requires matching persisted
contact provenance, canonical contact/shell mappings, no authoritative worker
mapping, and no staged worker entitlement for that source contact.

With writers paused and evidence reviewed, repeat the **exact diagnostic
arguments** and append `--apply --approve <new-reviewed-hash>`. The apply report
contains `applied.applied`, `applied.retiredShells`,
`applied.authoritativeRekeys`, `applied.planHash`, and
`applied.referenceRetention.verified`. Check the per-worker reference counts
and row-identity hashes, not just the process exit code. Rerun the same scoped
diagnostic afterward and require zero pending changes and blockers.

This is not a live-source parity report. Clearing shell numbers neither imports
missing S1 workers nor resolves contact rejects. Continue staging/import
reconciliation separately under normal source-authority rules; a dry-run
failure remains a failure even if its ownership subsection is clean.

The contacts/workers loader performs the **read-only** ownership preflight
before its first write. It does not repair an allocation conflict itself. The
dashboard presents the same plan, but is also read-only. In particular, do not
renumber a valid S1 member merely because an S2 migration-generated worker
currently holds that number.

The initial investigation scope is the reported Sirius IDs `1009069` through
`1009085` (whose reported staged-worker nids are `18441635` through
`18442766`). This repository has not used that statement to claim that any
real target has been inspected or repaired. Run the diagnostic against the
actual target to establish the evidence:

```bash
# Read-only. With no scope flags, the default is the union of reported
# Sirius IDs 1009069–1009085 and reported worker nids 18441635–18442766.
npx tsx scripts/tools/s1-sirius-id-ownership.ts

# Optional: a consciously narrower approved review scope.
npx tsx scripts/tools/s1-sirius-id-ownership.ts --ids 1009069,1009070
# --ids scopes only by Sirius ID; --nids scopes only by S1 worker nid.
# Supplying both intentionally takes their union. With neither flag, the
# reported IDs and reported nid range are both inspected.
```

The diagnostic reports the exact source mapping, any shell mapping and marker,
the staged entitlement when present, an intended action for each claim, and an
`approvalHash`. Interpret it as follows:

| Result category | Required action |
|---|---|
| `correct` / `new_claim_reserved` | No ownership write is needed. A new claim remains reserved so a relationship shell cannot take it. |
| `mapped_rekey` | Repairable only after review of the exact authoritative S1 worker mapping. An equal number alone is never identity evidence. |
| `retire_shell` | Explicitly selected, proven relationship shell has its numeric SID cleared to NULL. Its worker UUID, contact, and relationships are retained. No replacement number is allocated. |
| `blocked_shell_*` | Stop. Missing, ambiguous, or authoritative-worker provenance must not be bypassed. |
| `source_id_missing`, `source_id_non_numeric`, `source_id_out_of_range` | Stop. Correct the authoritative S1 field and re-stage. Source workers never receive a generated replacement ID. |
| `source_duplicate` | Stop. This is an S1 duplicate claim; never merge workers. The fund decides the source correction, which may include renumbering one actual duplicate. |
| `blocked_mapping_*`, `blocked_owner_*` | Stop for mapping/native-owner review. Do not move an unproven or staff-created S2 worker and do not infer identity from a shared number. |

For a reviewed plan containing only repairable rekeys, pause application writers
and all migration writers first. Copy the hash from an immediately preceding
diagnostic and use it exactly:

```bash
npx tsx scripts/tools/s1-sirius-id-ownership.ts \
  --apply --approve <approvalHash-from-the-immediately-preceding-diagnostic>
```

`--apply` is intentionally unavailable through HTTP and cannot run without
both flags. Use exactly the scope flags from the diagnostic. The updated repair
locks and rereads evidence, checks the reviewed hash, and performs SID changes
in one transaction. It must never allocate temporary or replacement numeric
IDs: any parking uses NULL. Old numeric-displacement approval hashes are invalid.
UUID/reference preservation must be verified by the apply report, not inferred
from a dry run that may skip verification.

After a successful apply (or after an interrupted/failed attempt), rerun the
same read-only diagnostic while writers remain paused. Do **not** reuse an old
approval hash: a completed repair produces a new, clean plan, and a stale
approval is deliberately rejected. Only when `hardBlockers: 0` and
`pendingRekeys: 0` may the ordinary contacts/workers loader run. Then resume
writers after its normal verification and explicit operator approval. A clean
ownership plan does not mean the contacts/workers load succeeded: newly freed
claims may remain unimported because of contact-resolution rejects. Do not
allow-list rejects merely to make this repair appear successful. Relationship
shells remain UUID-only even after S2 native allocation is enabled at cutover.

**Forbidden in production (synthetic-only, now unnecessary even in dev):**
`--stub-missing`, `--allow-unresolved-industry`, `--fallback-industry`,
`--fallback-payment-type`, `--allow-rejects owner_missing` (relationships),
`--allow-rejects worker_ref_missing` (elections/employee-ids).
## 6. Parity gate (the run is a FAIL without this)

Both harnesses must PASS. A load that completes but fails parity is a failed
migration with a triage list — do not proceed to cutover.

```bash
# Balance parity: per-account AR count+sum, payment count+sum, net — zero tolerance
npx tsx scripts/s1-migration/verify-balance-parity.ts
# (flags: --tolerance-cents N, --allow-mismatches c1,c2 — both stay at defaults unless the fund rules otherwise)

# Month parity: run for ≥3 months — the freeze month, one mid-history month, one open-span-era month
npx tsx scripts/s1-migration/verify-month-parity.ts \
  --month 2026-09 --max-disagreement-pct 0 --open-end-through 2026-09
```

Rules:
- `--open-end-through` MUST equal the value given to the benefit-history loader
  (= the transition month, §4 row 9; the 2026-08 rehearsal used **2026-08**).
- `--max-disagreement-pct` has no default on purpose; 0 is the target. Any
  non-zero threshold is an explicit fund decision.
- `--allow-unresolved` must mirror the loader's `--allow-rejects` EXACTLY —
  nothing more.
- PASS shape: `disagreementPct: 0`, `missingInS2: 0`, `extraInS2: 0`,
  `wrongBenefitPairs: 0`, `employerMismatchPairs: 0`; balance parity
  `driftCents: 0` on every account and in aggregate, `result: "PASS"`.

Rehearsal evidence: balance parity — 58/58 AR rows, 30/30 payments, drift 0¢ on
all 3 accounts and aggregate. Month parity 2025-06 — 82/82 matched, 0%
disagreement; 2026-06 (open-span era) — 24/24 matched, 0%.

Balance-parity triage procedure (mismatch classes → root causes →
allow-list → drift 0): `docs/s1-migration/08-ledger-payment-reconciliation.md`
— includes the validated debug-query kit (R/M series) and the expected
mismatch-class census derived from recorded t19 rejects.

Imported-note provenance audit (post row-13 sync: body parity for long/
multi-value notes, creator provenance, rerun/no-duplicate-mapping gates,
shape-variant census, and the seeded-option identity-adoption preflight the
loader otherwise ABORTs on): `docs/s1-migration/09-note-provenance-audit.md`
— validated verbatim N/M query kit, operator-run.

## 7. Failure & retry guidance

- **Loaders are idempotent.** Every loader resolves `s1_staging.id_map` first and
  skips/adopts already-mapped rows. The retry procedure is always: read the
  report → fix the cause (config, alias table, allowance) → re-run the same
  command. Never wipe the target to retry a single loader.
- **Reports and run history** land in `s1_staging.runs` — the audit trail of
  every attempt, with the same aggregates-only JSON that was printed.
- Re-run counter shapes shift by design: `created` → `matched`/`adopted`/
  `alreadyMapped`; employee-ids dup pairs become one adopt + one
  `code_owned_by_other_worker`.
- **stage.ts re-run** re-extracts and re-verifies counts; safe to repeat at
  any time. **The historical same-freeze-only restage constraint is RETIRED:
  the entire fleet is converted (§10)** — every loader's re-run after ANY
  restage is a true reconcile (t27 users and §4.0b trust-config reconcile by
  full scan each run rather than fingerprints, with the same effect). The
  standard way to restage + re-run everything is the one-command sync (§11).
- **Converted loaders reconcile, not just adopt (§10).** Their re-runs
  classify every mapped row (created / updated / unchanged / deleted-in-S1)
  from consumed fingerprints and skip unchanged rows without per-row storage
  reads. Any transform-logic change REQUIRES a `LOGIC_VERSION` bump in the
  loader, or corrected shapes silently fail to propagate to rows whose S1
  content didn't change.
- If a loader exits 1 with `FAIL: reject reason(s) not allowed`, that is the
  fail-loud policy working: triage each reason, then allow explicitly.
- **The allow-gate evaluates at END of run, after all writes.** A run that
  fails the gate has already persisted its rows and id_map entries — the
  corrected re-run is adopt-only and much faster (2026-08-09: t17's gated
  first pass wrote everything in ≈4.2 h; the rerun with the new class allowed
  adopted 528,656 anchors / 6,435,517 month rows, created 0).
- The verify pass inside each loader (`verifyFailures`) re-reads what was
  written; any non-zero value is a stop-the-line defect, never allowable.

## 8. Timings (dev rehearsal) and prod window estimation

Dev volume: ~1,050 staged nodes, 102 spans, 300 payperiods, 60 AR rows, over
WAN to a Neon target (per-write round-trips dominate at this scale — treat rates
as conservative).

| Step | Dev time | Dev rows | Rate (rows/s) |
|---|---|---|---|
| stage --all | 21.4 s | ~1,050 nodes + 70 terms + 60 AR | ~50 |
| options | 2.9 s | 70 terms | — |
| contacts-workers | 44.2 s | 74 contacts + 52 workers | ~2.8 |
| member-statuses | 8.4 s | 28 | ~3.3 |
| employers | 6.0 s | 10 + 8 contacts | — |
| policies | 3.0 s | 5 refs | — |
| relationships | 9.1 s | 24 | ~2.6 |
| employee-ids | 7.2 s | 30 | ~4.2 |
| elections | 10.6 s | 40 | ~3.8 |
| benefit-history | 35.9 s | 102 spans → 896 month rows | ~25 month-rows/s |
| payments | 8.8 s | 30 | ~3.4 |
| ledger | 11.7 s | 60 | ~5.1 |
| hours | 72.0 s | 298 payperiods | ~4.1 |
| log-notes | — | seeded approved and excluded `sirius_log` rows | ~1,000 staged rows/s insert-heavy at 20k-row bench scale (`scripts/oneoffs/s1-log-notes-bench.ts`, 512 MB heap cap; vs the ~22 rows/s per-row baseline observed at production scale); reruns exclude completed `smf:notes`/`raw` rows at the query boundary (`detail.immutableSkipped`) |
| enrollment-packet-tags | 2.8 s | 0 in scope | — |
| balance parity | 1.9 s | — | — |
| month parity (each) | 2.9 s | 102 spans scanned | — |

**Estimation method for the prod window:** prod rows ÷ the dev rate, then halve
the estimate's uncertainty by timing the FIRST loader (options) and the first
10K rows of contacts-workers on the day and re-extrapolating. At dev rates the
big four at prod volume (~557 employer contacts, ~243K elections, ~609K spans,
~1M+ payperiods, ~12K logs) are **tens of hours** — the in-boundary run
(low-latency DB link) should be much faster, but plan the freeze window from a
measured in-boundary rate, not this table, and treat hours (T20) and
benefit-history (T17) as the long poles.

**Real-target reference points (migration-rehearsal-2026-08-06, ECS in-VPC →
Neon, 2026-08-09):** benefit-history — 612,076 staged spans in ≈4.2 h
(cumulative rate declines to a ≈41 spans/s steady state as indexes grow —
normal). Hours — **completed 2026-08-11: 3,620,645 staged payperiods →
3,613,766 written+verified, 0 verify mismatches, ≈2 days wall clock
(2026-08-09 → 2026-08-11).** Most of that wall clock was an index gap, not
inherent cost: `upsertWorkerHours` seq-scanned `worker_hours` per row
(throughput decayed ~12 → ~8 rows/s) until `worker_hours_worker_id_idx` was
created live mid-run on 2026-08-10, after which throughput recovered.
**Prerequisite for any future hours run: that index must exist before the
load starts — migration 1121 now guarantees it on every bootstrapped
target** (IF NOT EXISTS no-op where it was created live), so a
bootstrap-target'd database is already covered.
**Superseded 2026-08-26 (task 356): migration-mode T20 now bulk-writes
month-groups** instead of the per-row audited storage path that sustained
~45 staged payperiods/s on the wet production-profile rehearsal (projecting
~22 h). Production-shaped bench (`scripts/oneoffs/s1-t20-write-bench.ts` —
dev Neon, 100K staged payperiods → 50K month-groups, 512 MB heap cap, exact
SUM(hours)/row-count/sidecar parity + zero ledger delta asserted): scan
~20K staged rows/s, write ~1,850–2,150 month-groups/s (insert-heavy AND
pure-conflict rerun), verify ~3,200–4,000 keys/s → the full 3.6M-row T20
phase projects to **≈27 min**. The bench gates ≥450 groups/s (10× the
observed 45/s) and a ≤2.5 h projection — rerun it after any T20 write-path
change. Idempotent adopt-only re-runs are far faster than first loads. Use these, not the dev table, as the
basis for the cutover-window plan until better in-boundary measurements
exist.

## 9. Rehearsal reset procedure (dev only, recoverable)

The rehearsal target is a **separate database** (`s2_rehearsal`) on the dev
Postgres host — shared dev state (`neondb`) is never touched. Reset = drop +
recreate, then:

```bash
# 0. (once per synthetic refresh) regenerate prod-shaped S1 synthetic data
S1_DATABASE_URL="$(printf %s "$S1_DATABASE_URL" | tr -d '[:space:]')" node scripts/s1-migration/generate.mjs

# 1. point everything at it (all subsequent commands)
export EXTERNAL_DATABASE_URL="<dev-host-url>/s2_rehearsal"

# 2. one command: schema + wipe (admin preserved) + components + seeds
#    (creates the DB's contents in place; if the DB itself doesn't exist yet,
#     CREATE DATABASE s2_rehearsal on the dev host first)
npx tsx scripts/s1-migration/bootstrap-target.ts --wipe

# 3. run §4 with the dev-column flags (stage → seed-trust-config → loaders),
#    then §6 with --open-end-through 2026-12
```

Wipe-and-retry guarantees are covered by automated failure-injection tests
(throwaway DB, created and dropped on the dev Postgres host — nothing shared
is touched):

```bash
npx tsx scripts/oneoffs/s1-wipe-retry-tests.ts
```

They prove: (1) a wipe aborted mid-transaction (thrown error or SIGKILL,
after truncate and pre-commit) leaves the target unchanged; (2) `--wipe
--keep-staging` clears `s1_staging.id_map`/`runs` so retrying
seed-trust-config + a loader recreates every row (no stale id_map skips, no
duplicates); (3) concurrent bootstrap/seed runs are refused by the advisory
lock (key 727001). Run them after any change to `bootstrap-target.ts` wipe
logic — also registered as the `s1-wipe-retry` validation step.

Dev-only notes:
- The `s1-smoke-dev-only` validation fingerprints the OLD staged shape on the
  shared dev DB; it stays green as long as the shared dev staging schema is not
  re-staged from the regenerated S1. Re-staging the shared dev DB requires
  updating the smoke guard fingerprint first.
- Dev uses `--open-end-through 2026-12` (synthetic open spans extend past any
  realistic transition month); production uses the transition month (§4 row 9).
  The parity harness must be given the same value the loader used, in each
  environment.


## 10. Dual-run sync semantics (ALL fleet loaders converted)

S1 stays live and authoritative for ~1 month after the initial production
load, with roughly daily S1→S2 syncs (full re-stage → re-run loaders). S2 is
shadow/read-only during the dual-run; **S1 wins migration-owned fields
unconditionally** (ruled conflict policy). Staging already mirrors S1 exactly
(upsert + watermark stale-delete); this section covers how converted loaders
turn a re-run into a true reconcile.

**Mechanism.**
- Staged rows (records, terms, raw ledger, raw user tables) carry
  `content_hash` — a canonical SHA-256 of source content only (scalars +
  key-sorted fields JSON; extraction metadata excluded), written at staging
  upsert time. Count-verify and watermark semantics are unchanged.
- `s1_staging.id_map` carries `consumed_fingerprint`, `logic_version`,
  `last_synced_at`, `s1_deleted_at` (upgraded in place by `ensureIdMap`).
- Each converted loader declares a required `LOGIC_VERSION`. The consumed
  fingerprint is derived from the staged hash(es) — composite inputs combine
  multiple labeled hashes — so a row reconciles when EITHER its S1 content
  changed OR the loader's transform logic changed (version bump).
- Fast path: mapped + fingerprint match + version match → `unchanged`,
  skipped without any per-row storage read. Fingerprints advance only AFTER
  the loader's verify pass, so failed writes stay retryable. Rows with NULL
  staged hashes never fast-skip (they classify as changed until the next
  real `stage.ts` run populates hashes — harmless adopt/patch).
- **`--force-reconcile`** ignores matching fingerprints for the run (envelope
  reports `forceReconcile: true`). Use for emergency repair — e.g. S2 rows
  edited or damaged out-of-band — and for validation; ordinary
  adoption/ownership safeguards still apply. S1 wins: forced runs overwrite
  migration-owned fields back to staged values.

**Deletion sweep.** After its writes+verify, a converted loader sweeps
non-stub id_map entries whose S1 source vanished from staging and applies its
declared per-entity policy: hard-delete (through storage), deactivate (stamps
`s1_deleted_at`), or report-only. Options and policies are both
**report-only** (options rows and policies may be FK-referenced by live S2
data — deletion needs an operator ruling); elections and benefit-history
month rows are **hard-delete** (suppressed storage writes; delete-policy
sweeps do NOT raise blocking findings — only report-only sweeps do).
Report-only findings are TYPED
(`deleted_in_s1`) and BLOCKING: the loader exits 1 until the finding is
resolved (restore in S1 + restage, or rule and remove the mapping) or
explicitly acknowledged per run via `--allow-findings deleted_in_s1`.
Mappings and provenance stay intact; findings re-emit on every run until
resolved. Already-deactivated entries count as `alreadyHandled`, not new
findings.

### 10.1 Money loaders (t19 payments / t18 ledger / t20 hours)

All three
reconcile with **hard-delete** sweep policies (S1 wins; every write under
charge-plugin + notification suppression — no sync run can bill):
- *t18 ledger* — identity is id_map entity `ledger-ar` (S1 `ledger_id` ↔
  `chargePluginKey 'ar-<id>'`, plugin `s1-import`). The first converted run
  mass-adopts every pre-sync s1-import row (content-equal rows get a mapping
  write only). Changed AR rows update through `ledger.entries.update`; rows
  deleted OR no-longer-Cleared in S1 hard-delete by charge-plugin key. Every
  run also opens with a degraded-reference heal pre-pass (`detail.refHeal`):
  rows carrying `referenceType='s1-unknown'` whose stashed nid NOW resolves
  in id_map get their fingerprint cleared and re-resolve through the normal
  update path — a payment deleted-then-restored in S1 (or any late-arriving
  mapping) converges on the ordinary next run, no `--force-reconcile`;
  still-dangling refs (S1-deleted nodes) are counted and never re-written. The
  per-account count + cents-exact verify recomputes AFTER the sweep. Non-`ar-*`
  s1-import keys belong to other loaders and are never swept. **Pay-period
  references (Task 414):** AR `ledger_reference` values targeting
  `sirius_payperiod` nodes resolve through t20's id_map `payperiod` crosswalk
  to `referenceType='hour'` → `worker_hours.id` — which is why **t20 runs
  before t18** in the fleet; the ref-heal pre-pass converges rows imported
  before the crosswalk existed on ordinary runs, and the one-time
  `repair-hour-links.ts` (below) backfills bulk pre-order data. Every run
  also re-checks ALREADY-LINKED hour rows against the current crosswalk
  (`detail.refHeal.hourDrift`): a payperiod retargeted in S1 repoints the
  link and a deleted payperiod degrades it back to `s1-unknown` — source
  fingerprints alone would fast-skip both forever.
- *t19 payments* — changed S1 payments update migration-owned fields on the
  mapped row (status/allocated/amount/type/payer EA/dates; memo is
  staff-owned and never touched); S1-deleted payments hard-delete the payment
  + mapping. `payments.delete` cascades that payment's referencing ledger
  rows, so the sweep FIRST drops the cascaded `ar-*` rows' `ledger-ar`
  mappings (drop-before-delete: mapping-gone-but-row-present converges via
  t18's adopt path; the reverse would fast-skip forever) — then **t18 runs
  after t19** (RUNBOOK order rows 10→11) and recreates still-staged AR rows
  through its ordinary new-row path, no `--force-reconcile` needed. Payment
  references in AR rows resolve via id_map `payment`, which is also why t19
  runs first. Cascaded s1-import rows with non-`ar-*` keys belong to other
  loaders and are only counted (`foreignS1ImportCascades`) for triage.
- *t20 hours* — aggregates (payperiods → monthly rows) can't fingerprint
  per-row; convergence uses the `s1_staging.hours_keys` sidecar: written
  (worker, employer, month) keys are stamped per flush; keys not restamped by
  the current run mark stale day=1 rows for delete + key removal
  (`detail.staleHoursCleanup`), gated off on `--dry-run` or a failed verify so
  a broken run never deletes. Only sidecar-listed keys are ever deletable
  (rows are reconstructible aggregates). `--adopt-hours-keys` seeds the
  sidecar from existing mapped-pair rows — needed ONCE on a pre-sync target.
  In `--migration-mode`, flushes write through the bulk storage op
  `bulkUpsertWorkerHoursMigration`: 500-row multi-`INSERT … ON CONFLICT`
  batches on (worker, employer, year, month, day) updating ONLY
  migration-owned `hours` + `employment_status_id` — row ids and staff-owned
  `home`/`job_title` survive conflicts — and it refuses to run unless BOTH
  charge-plugin and notification suppression are active (fail-closed guard
  inside the storage layer, not the loader). Per-row audit snapshots and
  hour-saved side effects are replaced by one aggregate evidence line per
  batch plus per-flush bulk worker-scan invalidation and denorm stale
  marking; each flush stamps exactly the keys it persisted and verify reads
  back in batches, so an interrupted run resumes with the same command and
  stale cleanup stays unreachable until a fully verified pass.
- *t20 crosswalk* — after verify, contributing payperiod nids upsert into
  id_map entity `payperiod` (nid → monthly `worker_hours.id`, many nids per
  row; OVERWRITE semantics repoint moved periods); fully-verified runs retire
  mappings not restamped this run (same gate as stale hours cleanup).
- Dev smoke: `npx tsx scripts/s1-migration/dev/smoke-money-sync.ts --phase
  payments|ledger|hours|repair|parity` proves update/sweep convergence per
  loader (incl. crosswalk populate/repoint/retire, hour-reference resolution,
  and the repair command's dry/wet/rerun behavior) plus a 0-drift
  `verify-balance-parity` run.

**One-time hour-link repair (Task 414 — NOT part of any load or sync).**
Targets already lifted with the OLD ledger-before-hours order carry
s1-import AR rows degraded to `referenceType='s1-unknown'` with the payperiod
nid stashed in `data.s1ReferenceNid`; the BAO hourly plugin cannot see them
as the historical billing base, so a post-migration staff save of migrated
hours double-bills. Repair sequence (idempotent, safe to rerun):

```
npx tsx scripts/s1-migration/repair-hour-links.ts          # dry run (default): report only
# review the aggregate REPORT counts: linked / alreadyLinked / unresolved /
# ambiguous / mismatch / missingHours — unsafe matches are refused, never guessed
npx tsx scripts/s1-migration/repair-hour-links.ts --wet    # apply links + duplicate reconcile
npx tsx scripts/s1-migration/repair-hour-links.ts --wet    # rerun: linked=0, adjustmentsCreated=0
```

- *Link section:* relinks degraded rows whose stashed nid resolves in the
  `payperiod` crosswalk AND whose staged pay-period worker/employer/period
  agree with the target hours row; anything unresolved/ambiguous/mismatched is
  counted and skipped. Rows keep `chargePlugin='s1-import'` +
  `data.s1ReferenceNid` (identifiable S1 facts).
- *Duplicate section:* for linked imported history coexisting with a
  post-migration native BAO full base, the WET run re-executes the BAO hourly
  reconcile per (hours row, config) under notification suppression, producing
  at most ONE auditable correcting adjustment (`data.repairSource`); dry run
  reports affected pairs only (the plugin is never invoked dry). Skip with
  `--skip-duplicates` to link only. Aggregate-only output — no worker
  names/nids/amounts printed.

**S1 statement month, "Defer to S2" and category (rulings R1–R4, 2026-12-04).**
S1 payments carry `field_sirius_statement_month`, `field_sirius_statement_defer`
and `field_sirius_payment_category` (the category lives only on payments and
AR rows of "Health Fund - Employee Contributions"). The read rules live in ONE
module, `lib/s1-payment-fields.ts`, shared by T19, T18 and balance parity:

- *Statement month*: valid only when the first 7 characters are `YYYY-MM`
  (year 1900–2200, month 01–12). Taken by substring — never parsed as an
  instant, never zone-shifted. A present-but-invalid month is finding
  `statement_month_invalid` (counted, not rejected).
- *Deferred*: flag `Yes` AND no valid month (the month wins over the flag).
- *Category read rule*: an AR row's own `ledger_json.category` stamp, else the
  referenced payment's category, else uncategorized. Unparseable
  `ledger_json` → no stamp + finding `ledger_json_unparsed`.
- *Account*: an AR row referencing a payment always sits on that payment's
  account (payment category wins); a disagreeing stamp is finding
  `category_conflict` (ledger_id only). Unknown category values stay on
  Employee Contributions (`category_unknown`).
- **R1**: only `statement_ymd` follows the payment's valid month. T19 never
  changes `date_received`/`date_cleared`/creation time; T18 never changes
  `ledger.date`. Both verify this.

**T19 logic version 6 — participant statement periods.** T19 keeps
`details.s1StatementMonth` / `s1StatementDefer` / `s1Category`. A valid month
also supplies one `proposedAllocation` for the resolved payment EA, the full
positive amount in exact cents and the first day of that month. No fallback
from a receipt or clearing date. A matching `s1AllocationSnapshot` identifies
what T19 can replace or remove. Edits, splits, legacy or upload allocations
are not adopted. Missing, mixed or conflicting participants on linked cleared
AR rows prevent automatic assignment. Review `statement_allocation_conflict`
against staged AR and S2 decisions, including zero amounts and manual clears;
daily sync reports these findings and final freeze requires resolution.

For a separately authorized rehearsal with writers stopped, use the updated
migration image and complete verified payment **and raw AR** staging. Run
`npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/load-payments.ts --dry-run`
from the repository root. Inspect `detail.statementAllocations` (added, changed,
removed, unchanged, absent, preserved; conflicts overlap those counts), reject
and sweep reports before proceeding. The next approved ordinary sync in fleet
order rechecks older mappings without `--force-reconcile`. New and updated rows
advance only after details and payment read-back match. On failure inspect
`detail.verifyFailureSamples`, resolve the cause and rerun normally. Compare
linked entry counts, amounts, dates and balances before and after; require a
second unchanged run with no payment writes. Check Statement, CSV and reopened
editor against the read-only S1 month. This is not a ledger rebuild: T18 owns
posting, not the payment editor. A web update alone does not run this backfill.

T18 writes `data.s1StatementMonthSource`
(`payment`|`ts`), `s1StatementDefer`, `s1Category` and folds the referenced
payment's month/defer/category into its fingerprint
(LOGIC_VERSION 6); a re-evaluated mapped row whose desired content already
matches is NOT rewritten (`detail.skippedEqual`). `--dry-run` reports
`statementMonthMoves` (worker / employer / other EAs) and
`categoryAccountMoves` per category before anything is written.

*Employer payer corrections* (ruling: Mitchell, 2026-12-09 — S1 is the
source of truth). When S1 moves a migrated payment or AR row from one
employer to another (typically off the PAYMENTS PENDING placeholder), T19 and
T18 rebind it to the new employer's `ledger_ea` automatically, with no
`repair-financial-links` approval. The account must be unchanged or the
change must be a qualifying category move. T19 also moves, in the same
transaction, any non-`s1-import` S2 entries the payment created on the old
EA; T18 moves the `ar-*` rows. Amounts, statuses, dates and provenance stay
the same. Each run reports `detail.employerPayerMoves` (`count`, `total`) and
one `employer_payer_corrected` finding per row (`fromEmployer`, `toEmployer`,
`amount`). That finding is a ruled audit trail: it is allowed per step in both
profiles and never blocks, even in final-freeze. Manual runs must pass it in
`--allow-findings`. A worker or contact on either side still rejects as
`historical_identity_repair_required`. The financial-link inventory counts
not-yet-moved employer-to-employer rows as
`<stream>_employer_payer_move_pending` (a mismatch the next loader run fixes,
never a repair rebind).

*Category accounts resolution* — by default (no env var required), preflight
derives all four target S2 accounts directly from S2's enabled charge plugins:
`cobra` (`resolveCobraAccountId`), `domestic_partnership` (`resolveDpAccountId`),
`ee_hours_purchase` (enabled `sitespecific-bao-echp` config), and
`ee_contribution` (enabled global `sitespecific-bao-ee-contribution` config),
and derives `s1AccountNid` as the one staged S1 account that maps to the
`ee_contribution` account.

An optional migration env var `S1_CATEGORY_ACCOUNTS` (registered, in-app
overridable) is supported for dev/synthetic rehearsals or when `s1AccountNid`
must be specified explicitly — JSON mapping every category to an S2 ledger
account **id or sirius_id** (never a name):

```
{"cobra":"<id|sirius_id>","domestic_partnership":"…","ee_hours_purchase":"…",
 "ee_contribution":"…","s1AccountNid":<optional S1 account nid>}
```

Preflight runs on EVERY T19/T18/parity run (dry runs included) before any
write and stops with a clear error when: a charge plugin resolves to no account
or to more than one, any target account is missing, inactive or not USD, an
explicit `S1_CATEGORY_ACCOUNTS` override is malformed or disagrees with any
charge plugin, or the S1 category account cannot be uniquely identified. There
is no fallback to Employee Contributions for categorized rows.

*Drift guard*: a category move is auto-approved (and counted) only when the
payer is unchanged, the S1 account is the category account, and the new S2
account is exactly the mapped target for the row's category. Every other
account/payer change still needs `--approve-financial-links`.

*Financial identity audit* (loader verify, parity, `--approve-financial-links`
evidence, `repair-financial-links`) expects category-account rows on their
category's account by the same rule (payment category wins for allocations).
A same-payer row still on another category account counts
`<stream>_category_move_pending` (a mismatch the next loader run fixes, never
a repair rebind); any other account is `fund_mismatch` and blocks. Standalone
repair runs the same category-account preflight and stops if it fails.

*Balance parity* attributes S1 category-account rows/payments to their
category's S2 account, reports `perCategory` (AR and payments, cents-exact),
and checks `categoryAccountTotal`: the four S2 accounts together equal the S1
account total, with nothing outside them.

*Watched-field staging*: the daily incremental stage re-reads the watched
fields (`sirius_payment`: the three above) for each identity-scan range and
refreshes a staged payload whenever a value differs, including a field being
added or removed — S1 edits to these fields do not change the node's scalar
watermark. Counts appear as `watchedFieldRefreshes` per bundle.

*One-time payload rebuild*: `npx tsx scripts/s1-migration/stage.ts --mode daily
--refresh-payloads sirius_payment` re-extracts every staged `sirius_payment`
payload once (use after first deploying this change, so already-staged
payments gain the new fields). Daily-only; the bundle must be in the run's
targets. Never use final-freeze for this.

The four findings are registered in `sync-config.ts` and allowed in both
daily profiles; final-freeze blocks on them.

**Standard result envelope.** Converted loaders emit (stdout JSON, plus a
file when `S1_RESULT_JSON_PATH` is set — for orchestration):

```
summary:  { created, updated, unchanged, deleted, deactivated, reportOnly, rejected }
rejectGate: { status: pass|fail, counts, allowed, disallowed }
verify:     { status: pass|fail, failures: [] }
findings / blockingFindings   (typed, aggregates-only)
detail:     the loader's full legacy domain report (nested, nothing dropped)
```

Exit code is 1 on reject-gate failure, verify failure, or unresolved blocking
findings. Reports stay aggregates-only (no names/PII), and say when
`--force-reconcile` was used.

**Rules of thumb.**
- Transform change → bump that loader's `LOGIC_VERSION` in the same commit.
- Unchanged counters on a post-restage re-run mean "confirmed in sync", not
  "skipped work": that IS the daily sync green path.
- `--force-reconcile` is the escape hatch when fingerprints can't be trusted
  (repair after out-of-band S2 changes); it never changes source data or
  mappings.
- The ENTIRE fleet now reconciles (t27 users and §4.0b trust-config by full
  scan each run rather than fingerprints — same effect): §7's same-freeze
  restage constraint is retired, and §11's one-command sync is the standard
  way to run the fleet.
- Dev smoke: `npx tsx scripts/s1-migration/dev/smoke-sync-foundation.ts
  --phase units|options|policies` proves unchanged-skip, S1-edit update,
  logic-version-only update, forced update, and vanished-source handling
  end to end (also wired into the `typecheck`/`typecheck-scripts`
  validations for static health).

### 10.2 Beneficiaries & cardchecks specifics

- `load-beneficiaries` (entity `bao-beneficiaries`): the consumed fingerprint
  encodes the DECODED staged state — absent key, empty primary list,
  malformed JSON and populated rows are all distinguishable — so absent/empty
  still drives the owned clear sweep and malformed still rejects; unchanged
  owned workers skip BEFORE any S2 read, and replace-all writes, foreign-list
  protection and exact-list verification are unchanged. Sweep policy: a
  staged worker that vanished ENTIRELY emits report-only
  `source_worker_missing` (S2 list + authorship mapping preserved) —
  blocking until `--allow-findings source_worker_missing`, STOP-THE-LINE for
  the final freeze run (fund ruling required). A deleted S2 target stays the
  fatal `worker_map_broken` reject, never a finding.
- `load-cardchecks` (entities `cardcheck`, `cardcheck-definition`): record
  fingerprints combine the staged content hash with resolved
  worker/definition IDENTITY (mapped ids — not definition content), so a
  definition body edit reconciles the definition WITHOUT stampeding its
  records; definition fingerprints are composite over the definition row +
  resolved disclaimer/customfield pointer nodes (unstaged pointer targets
  contribute a `missing:<nid>` sentinel, so definition-pass rejects like
  `disclaimer_missing` re-fire only when the definition actually
  reprocesses). Mapped records now UPDATE through storage on
  status/signed-date/payload/worker/definition/logic-version change —
  in-place S1 transitions (unsigned→signed→revoked→wiped-back) converge on
  the next sync and immediately affect eligibility reads; duplicate-signed
  validation is retained. Sweep policy: records removed from the staged
  in-scope set are report-only `pending_retention` findings with per-status
  aggregates (`detail.sweep.records.pendingRetentionByStatus`) — rows and
  mappings preserved, NEVER deleted, revoked, or given fabricated lifecycle
  history; STOP-THE-LINE for the final freeze run until the fund/legal
  retention ruling. Definitions use the standard `deleted_in_s1` finding.

- Beneficiaries & cardchecks sync smokes (both need the §4 seeded fakes in
  place):
  `dev/smoke-sync-beneficiaries.ts` — unchanged skip without S2 reads, drift
  immunity, force/version reconcile, owned clear, vanished-source
  `source_worker_missing` policy (block → acknowledge → restore);
  `dev/smoke-sync-cardchecks.ts` — unsigned→signed→revoked→wiped-back
  transitions with eligibility flips, payload-only edit, version-only
  refresh, definition-input edit precision (records do NOT reprocess),
  duplicate-signed conflict, deleted-source `pending_retention` behavior.

### 10.3 Elections + benefit-history specifics (t16/t17)

- t17's unit of reconciliation is the MONTH SET, not the row: desired months
  derive from ALL staged spans covering a (worker, employer, benefit,
  relation) tuple via the scratch table `s1_staging.t17_desired_spans`, then
  diff set-based against `trust_wmb`. Fingerprints + logic_version live on
  the scratch rows, NOT id_map; the id_map `wb` entry remains purely the T18
  provenance anchor and must always point at a live `trust_wmb` row — the
  anchor pass repoints/retires/creates accordingly every run. Dropping the
  scratch table is safe: the next run re-resolves all spans (freeze-scale
  wall time) and converges to the same state.
- Dependent span `worker_id` is refreshed from live
  `worker_relations.worker_2` before every month diff. This makes an in-place
  T15 shell→real endpoint retarget converge without `--force-reconcile`;
  `detail.relationWorkersRefreshed` reports the affected span count.
- Stale-month deletion is scoped to migrated workers, plus rows sourced by a
  migrated relationship, at months ≤ the horizon; everything else is
  untouchable. The relationship scope is required to sweep old shell-worker
  rows after an endpoint retarget.
  Corollary: **the S2 benefits scan must stay OFF for migrated workers during
  the dual-run** — rows it writes in covered months would be swept as stale
  on the next sync (see `detail.staleBeyondHorizon` for the beyond-horizon
  early-warning counter).
- **Horizon rule (§9 stands):** the parity harness must be given the SAME
  `--open-end-through` the loader last used, per environment.
- **After an id_map repair/remap** (worker/benefit/relation retarget, or an
  election remap), t17 scratch rows still carry resolutions computed from the
  OLD mappings and their fingerprints won't budge — run
  `load-benefit-history.ts --force-reconcile` once to rebuild. EXCEPTION
  (automatic): election-EMPLOYER drift needs no force — scratch rows flagged
  `employer_from_election` re-check their election's current employer every
  run (`detail.employerRefreshedFromElection`).
- Rejected spans keep their last-good scratch rows
  (`detail.rejectedWithStaleDesired`) — coverage never vanishes because one
  daily extract went bad; fix the reject, the next run reconciles.
- Dev smoke: `npx tsx scripts/s1-migration/dev/smoke-sync-elections-benefits.ts
  [--phase elections|benefits|parity]` proves S1-edit update,
  delete+recreate, extend/shorten/retarget/close-open convergence,
  rel-divergence repair, horizon advance/retract, anchor maintenance, and
  month parity (3 ruled months at `--max-disagreement-pct 0`) end to end.
  Prereq after a synthetic regen: re-run `load-relationships.ts` first
  (per-type id_map liveness — with zero live relation mappings every
  dependent span rejects `relation_unmapped`).

## 11. One-command daily sync (`sync.ts`) — full-fleet gates

### Post-import historical WMB lifecycle events

The common sync includes a separately timed event-only phase after successful
fleet/parity processing and before aggregate recording and lock/fence cleanup.
It reuses the historical one-off reconciler, processes every worker page, and
reports separate `wmbEvents` counts/status/candidate-traversal completeness in console output,
aggregate run history and scheduled completion/failure alerts.

The existing production switch is **enabled** in `sync-config.ts`; this policy
change does not alter it or prove which revision runs remotely. Never enable
application crons, replay scans, or change the schedule timing to run this
phase. See [the proof and recovery procedure](../../docs/wmb-historical-event-backfill.md).

The loader's actual pinned inclusive horizon, fresh completed staging evidence,
complete span traversal, importer-accepted rejection policy, and zero
verification failures are required for a live event phase. Missing/unsafe proof
fails an enabled phase and the overall sync. `--skip-stage` cannot supply fresh
stage proof. Dry runs skip events explicitly, since hypothetical loader writes
are not stored history. Reviewed allowed rejects no longer refuse the phase:
`policy: accepted-import-stored-coverage` describes coverage actually stored in
S2, not complete import of S1 histories. The loader's source completeness remains
false for rejected spans; the sanitized `wmbEvents.sourceHistory` keeps that
flag and aggregate staged/processed/rejected counts. `wmbEvents.complete` only
certifies successful candidate traversal. Disallowed rejects remain blocked by
the unchanged importer allowlist. The dev smoke accepts deliberate reviewed
rejects, but still refuses missing stage evidence.

Deploy this change by rebuilding the migration image, pinning its digest in a
new task-definition revision, testing that exact candidate with accepted rejects
and rerun/correction checks, then updating the existing Scheduler target to that
tested revision. Verify its task-definition ARN and image digest after the update.
Do not alter schedule timing, wrapper flags or global cron suppression. Local
fixtures are not remote import/deployment evidence; no remote success is claimed.

    npx tsx scripts/s1-migration/sync.ts --mode daily [--profile production] \
        [--dry-run] [--force-reconcile] [--skip-stage] [--skip-seeders] [--keep-going]

One run = migration advisory lock (727001; concurrent sync/bootstrap/seed
refused) → exclusive app-write fence → `stage.ts` (mode-aware evidence gate) → dev fake
re-seeds (dev profile only) → the WHOLE loader fleet in §3 order with the
§5-ruled allowances → per-loader verify/reject/finding gates → balance parity
(0¢) + month parity (rolling ruled months) → ONE aggregate report printed and
persisted to `s1_staging.runs` (`report->>'command' = 'sync'`; also written
to `S1_RESULT_JSON_PATH` when set). Exit 0 only when EVERY gate passes.

`--skip-seeders` is daily-only and omits both `seed-trust-config` and
`seed-policy-benefits`. Use it when S2 trust benefits/providers and EC/UH
benefit assignments are already deliberately configured and S1 must not create
or append configuration during that run. Existing staged benefit mappings must
already resolve; downstream loaders remain fail-closed if S1 introduces an
unmapped benefit. Final-freeze refuses this flag and always runs both seeders.

The no-argument production scheduler wrapper always supplies
`--skip-seeders`. EC and UH intentionally exclude four inactive historical
benefits, so an ordinary automated daily run must not let the seeders restore
those assignments or fail on their deliberate removal. Its report contract
requires `skipSeeders: true`; both seeder fleet records remain visible as
intentional skips, and the rest of the fleet and parity gates run normally.
This scheduled daily rule does not change the separately approved
final-freeze procedure, which runs both seeders.

**Config is checked in** (`sync-config.ts`), never ad-hoc shell flags: fleet
order (§3, including beneficiaries + cardchecks), per-loader `--allow-rejects`
(§5 rulings), per-loader LOGIC_VERSION expectations, open-end policy
(production: current LA month — the open-span month advances per sync; dev:
pinned), parity month selection (freeze month + one mid-history month + the
current open-span month), and the ruled report-only finding kinds per mode.
UNKNOWN reject/finding classes are never forwarded — loaders fail closed on
them (§5 fail-loud policy). Config changes are commits, reviewed like code.

**Time zone first.** Before the lock, before staging, the orchestrator runs
the §1 gate and logs `[sync] time zone: America/Los_Angeles (source=…,
session=…, offsets std/dst=-480/-420, tzdata=…)`; the same evidence is the
aggregate report's `timeZone` block. A wrong or unpinned zone is a FAIL with
nothing written. Children inherit the (applied) `TZ` and re-prove it in their
own envelopes.

**Result contract (no log scraping).** Every fleet step must write the §10
standard envelope. Before staging or acquiring the app write fence, a source-only
preflight checks every shipped loader's literal `LOGIC_VERSION` against the fleet
expectation and reports all mismatches together. This includes optional seeders;
it never executes loaders. Runtime envelope validation remains mandatory.

Every executed fleet step must write the §10
standard envelope to its `S1_RESULT_JSON_PATH` file. The orchestrator
validates presence, schema, loader name, dry-run/force echo,
`runtime.timeZone` (present AND equal to the pin — a loader that bypassed the
gate, or ran in another zone, fails the run), and
LOGIC_VERSION against `sync-config.ts` — a transform fix that bumps a
loader's version without updating sync-config FAILS the run (the §10 bump
rule, enforced), and a loader that exits 0 without a valid envelope fails the
run too. All counters aggregate from envelopes only.

Stage writes contract version 2 with mode, status, extraction windows, source
counts before/after, identities scanned, payloads rebuilt, staged counts,
stale removals, and accepted live-drift classification. The orchestrator
validates the contract independently; a missing/malformed result or a daily
node scan without two matching complete NID fingerprints plus a matching
post-scan count aborts before any loader. A moving node identity set retries
at most three times, then stops without stale cleanup. Terms/raw tables remain
full-scanned and strict: any live count drift stops the daily run.

**Gates** (any failure ⇒ exit 1; a later PASS never overrides an earlier
failure — balance/month parity cover money and coverage, NOT contacts,
beneficiaries, cardchecks, log notes, packet tags or other entity/config
state; loader-level exact verification is the convergence gate for those):

| gate | fails when |
|---|---|
| stage | daily: staged identities differ from the completed scan, scan falls outside source before/after counts, or evidence is missing; final-freeze: any non-exact source/scanned/staged count |
| fleet | any loader: non-zero exit, missing/malformed envelope, LOGIC_VERSION drift, disallowed reject class, `verifyFailures` ≠ 0, blocking findings |
| findings (mode) | final-freeze: ANY unresolved report-only finding, ruled or not (daily: ruled kinds surface in the report for triage) |
| balance parity | any account drifts ≥ 1¢ (`--tolerance-cents 0`) |
| month parity | any ruled month fails at `--max-disagreement-pct 0` (allow-unresolved mirrors t17's §5 allowances exactly) |

**Modes.**
- `--mode daily` — the dual-run daily. Ruled report-only deletion findings
  (`deleted_in_s1`, `source_worker_missing`, `pending_retention`) surface in
  the aggregate report for triage; retained rows stay untouched. Node staging
  scans every identity/change marker, rebuilds only changed/new/overlap
  payloads, and uses the complete identity scan for hard-delete reconciliation.
  Cleanup/loaders proceed only after a second key-only scan has the same
  ordered NID fingerprint and count, followed by a matching source count.
  Light bundles run in bounded two-wide waves. The three dominant bundles stay
  serial relative to one another and use two NID-range shards each; cleanup
  occurs only after every shard succeeds.
- `--mode final-freeze` — the cutover sync against frozen S1. EVERY
  unresolved report-only finding is stop-the-line (signed cardchecks pending
  a retention ruling, beneficiary lists whose source worker vanished,
  unresolved S1 deletes) — resolve in S1 + restage, or rule the mapping away;
  per-run acknowledgement does not unblock this mode.
  The S1 write freeze must remain in force for the whole stage-and-load window;
  exact counts cannot prove payload stability on an unfrozen source.

**Controls.**
- `--dry-run` — stage + dev seeds still run (staging is migration scratch);
  loaders run with `--dry-run` (no S2 writes, preview counters); parity and
  the runs row are skipped (they would judge/record the un-applied state).
- `--force-reconcile` — forwarded to every supporting loader; §10
  emergency-repair semantics; recorded PROMINENTLY (console banner +
  top-level `forceReconcile: true` + per-step echo in the report).
- `--skip-stage` — re-run gates/loaders against staging as-is (mid-fleet
  retry without the ~25-min restage). It is safe only when retrying the same
  source observation after a loader/fleet failure, no newer source changes
  need discovery, and the prior stage evidence passed. It is never a date/time
  checkpoint and never valid for a new daily or final-freeze observation.
- `--keep-going` — collect every loader's result instead of aborting at the
  first failed step (the run still fails; use for fleet-wide triage).

**Concurrency / retry.** Keep the app service at desired count **1** during a
wet daily or final-freeze sync. After refusing a second migration command via
the migration lock, the sync waits for already-running app mutations and then
holds a separate exclusive app-write fence through staging, loaders, parity,
and aggregate-run recording. `GET`/`HEAD`/`OPTIONS` remain online. New HTTP
mutations receive a retryable `503`; scheduler and WMB work defer without
claiming queue rows and resume on their next normal run after release. Console
and aggregate output show fence wait/acquisition; console output confirms
release. Session locks are also released by PostgreSQL if the migration
process exits because of a signal. `--dry-run` does not take the app fence and
leaves the service fully writable.

Before the first wet run of a newly deployed web image, run the migration-image
preflight for two minutes:

    npx tsx scripts/s1-migration/preflight-write-fence.ts --seconds 120

While its log says `READY`, a public `GET /health` must remain successful and a
`POST /api/__s1-write-fence-probe` must return the stable retryable 503 fence
response (not 404/401). The preflight writes no application rows, takes the
migration lock, and releases both locks before exit. Do not launch `sync.ts`
until the preflight task has stopped with exit 0.

One sync per target, ever remains enforced by the migration advisory lock.
Failed runs are safely re-runnable (§7): loaders are idempotent reconcilers and
fingerprints only advance after each loader's verify pass.

Daily sync accepts no operator-supplied "since" timestamp. Staging performs a
complete source identity/change-marker scan, rebuilds changed/new/overlap
payloads, and reconciles deletes from the complete identity set. Each loader
compares staged fingerprints with its last verified consumed fingerprint.
Only a successful loader verification advances that fingerprint. Therefore a
failed stage discovers nothing, a failed loader retains its previous
fingerprint and resumes on rerun, and later source edits are discovered by the
next complete staging scan rather than by operator bookkeeping.

**Rehearsal proof** (throwaway DB; never the shared dev DB):
`npx tsx scripts/s1-migration/dev/smoke-stage-optimization.ts` proves the
daily/freeze evidence matrix, same-second refresh protection, deterministic
two-shard aggregation, and all-shards-settle failure behavior without touching
a database.
`npx tsx scripts/s1-migration/dev/smoke-sync-fleet.ts` bootstraps a fresh
target, then proves end to end: lock refusal; a full stage→fleet→parity PASS
from the synthetic MariaDB; dry-run + force-reconcile forwarding (no runs
row); synthetic S1 adds/edits/deletes across people, config, beneficiaries,
cardchecks, elections, benefit months and money (including source deletions)
converging through one daily sync with all three finding kinds surfaced;
final-freeze BLOCKED by the retained deletions while fleet + parity gates
pass; and final-freeze PASS after the S1 side is restored.

## 12. Production phases and go/no-go procedure

0. **Pin the time zone (once, before anything else)** — §1 "Time zone pin":
   the migration image carries `TZ=America/Los_Angeles`; the web app of the
   target environment must receive the same `TZ` from its **Flight Control**
   service environment (not from an `ENV_TZ` row, and there is no GitHub
   variable that does this — §1 "Where the web app's TZ is set"). Tick every
   line of this checklist **per environment** and keep the evidence with the
   run notes:

   | # | Check | Evidence that ticks it |
   |---|---|---|
   | 0a | `TZ=America/Los_Angeles` is on the web service in Flight Control and a deploy has run since it was added | Flight Control service *Environment Variables* screen + the deploy that followed |
   | 0b | The running web app took its zone from the environment | boot log (CloudWatch, the service's log group) contains `System time zone: America/Los_Angeles (from TZ in the environment)`; or the in-app environment screen's `TZ` row reads `America/Los_Angeles` with source **environment** |
   | 0c | The target database has no conflicting `ENV_TZ` row | `select name, value from variables where name = 'ENV_TZ'` returns no row (or exactly `America/Los_Angeles`); the migration gate (`assertMigrationTimeZone`, run by every entrypoint) also refuses a mismatch — a passing bootstrap/loader envelope with `runtime.timeZone.storedOverride` null or equal to the pin is the same evidence |
   | 0d | The migration side is pinned | any envelope from this target with `runtime.timeZone.runtimeTimeZone = America/Los_Angeles` and `dbSessionTimeZone = America/Los_Angeles` (§1 "Evidence") |

   Status at the time this checklist was written (2026-09-04): the Replit dev
   workspace is pinned (0b evidence in the dev workflow log) and no reachable
   dev database carries an `ENV_TZ` row (0c). bao-dev / bao-stg / bao-prd
   still need 0a done in Flight Control by an operator with dashboard access,
   after which 0b is read from each service's boot log; their in-VPC
   databases get 0c from the first pinned bootstrap/loader envelope. From
   this point the zone is **frozen**: it stays `America/Los_Angeles` through
   every daily sync, the final freeze, cutover and for the life of the
   production site. Changing it later would reinterpret every already-stored
   wall clock — there is no migration for that, by design.
1. **Phase 1: snapshot restore + one frozen full load** — restore the approved
   frozen S1 snapshot on the production peering path; create the read-only
   source user; explicitly repoint `S1_DATABASE_URL` to that restore and
   `EXTERNAL_DATABASE_URL` to production Neon. Launch
   `preflight-private-connectivity.ts` from the exact production task
   definition/network and retain its sanitized PASS evidence. Stop app traffic,
   run §2 bootstrap and the §4 full command sequence exactly once, then §6
   validation against the frozen S1 source and the accepted rehearsal baseline.
   Keep the temporary restore until the Phase 1 evidence is accepted; retire it
   only under the infrastructure retention procedure. Okta pre-provisioning
   (§4.15) is deferred to Phase 3.
2. **Phase 2: live daily sync + triage (~1 month)** — explicitly repoint
   `S1_DATABASE_URL` from the temporary restore to the approved live read-only
   S1 endpoint, leave `EXTERNAL_DATABASE_URL` on production Neon, and repeat
   the private-connectivity preflight before the first run. Once per day,
   operator-invoked from
   inside the production boundary (§1):
   `npx tsx scripts/s1-migration/sync.ts --mode daily`. This exact ordinary
   run must pass once manually before the disabled EventBridge schedules
   described in `docs/s1-migration/FC-ENVIRONMENT-SETUP.md` are enabled.
   Thereafter the scheduler uses the no-argument
    `run-scheduled-daily.ts` wrapper at 00:01 Pacific each Monday through
    Friday; it cannot forward
   `--skip-stage`, `--force-reconcile`, per-run allowances, or dry-run flags.
   Its fixed internal command includes `--skip-seeders --keep-going`: a failed
   loader does not stop attempts at the remaining fleet loaders. This is
   **continuation, not acceptance of failed records**. Every failed loader and
   reason remains in the detailed aggregate report and console failure summary;
   any loader failure means overall `FAIL`, nonzero exit, and a failure alert.
   Alerts remain aggregate-only, not a copy of detailed loader errors.
   Startup, advisory-lock, write-fence, and staging failures still prevent fleet
   execution. Downstream phase prerequisites and cleanup remain unchanged;
   in particular, failed imports do not authorize historical WMB event work.
   The wrapper still accepts **no caller arguments**, including `--keep-going`.
   Manual sync and final-freeze defaults are unchanged.

   **Rollout required:** build the updated `migration` image from an approved
   immutable commit, register a migration task-definition revision pinned to
   that image digest, and update the scheduler target to that revision through
   the separately authorized rollout. A local code change or web-app deploy
   does not update the scheduled migration image; in-flight runs retain their
   old behavior. Confirm the task revision/image and `keepGoing=true` in the
   next authorized run's report. This change does not authorize deployment,
   schedule enablement, production mutation, or a rerun.
   Read the aggregate
   report (console or `s1_staging.runs`). Triage rules:
   - New reject class → triage (§5), obtain the fund ruling, then add it to
     `sync-config.ts` (a reviewed commit) — never a one-off shell flag.
   - Report-only findings → rule each one: restore the row in S1 (next sync
     converges) or record the explicit ruling. Final-freeze requires ZERO
     unresolved findings, so rulings cannot be deferred indefinitely.
   - Transform fix shipped → bump that loader's `LOGIC_VERSION` and
     `sync-config.ts` in the SAME commit; the next daily reconciles the
     corrected shape everywhere. The orchestrator fails on version drift, so
     a forgotten bump cannot pass silently.
   - Out-of-band S2 damage suspected → one `--force-reconcile` run (recorded
     in the report), then investigate how S2 got touched during shadow.
   There is no operator timestamp: the complete identity scans and
   verification-gated consumed fingerprints described in §11 determine what
   changed. Use `--skip-stage` only for a same-observation fleet retry under
   the §11 safety rule.
3. **Phase 3: final freeze and manual cutover** — the fund stops writing to S1;
   confirm quiesce (§4.0
   freeze checklist / final crawl).
4. Run `npx tsx scripts/s1-migration/sync.ts --mode
   final-freeze`. Must be FULLY green: every loader's verify/reject gate,
   zero unresolved report-only findings, balance parity at 0¢, all ruled
   months at 0% disagreement. This is the final data movement of the
   migration.
5. **Okta provisioning → canary → cutover** — §4.15 → §4.16 → §4.17
   (manual, unchanged by the sync command).

### Production go/no-go evidence (sanitized)

Record PASS/FAIL, timestamp, task ARN/revision, and image digest. Never record
URLs, credentials, hostnames, IP addresses, database names, or source rows.

- [ ] Exact production task definition, both public task subnets, and dedicated
  migration security group in `vpc-08bed2ce763bc0b15`; public IP enabled.
- [ ] Private-connectivity preflight exit 0: both DNS checks report
  `allPrivate=true`, and both read-only database probes are reachable.
- [ ] Image digest matches the approved frozen commit.
- [ ] Migration and web runtime/session timezone evidence is
  `America/Los_Angeles`; no conflicting target override.
- [ ] Secret targets were independently confirmed: correct S1 lifecycle
  endpoint (Phase 1 restore or Phase 2/3 live source) and production S2 target;
  expected target schema/migration revision is present.
- [ ] Traffic mode/write fencing matches the phase; write-fence preflight has
  passed before the first wet sync.
- [ ] Phase 1 source snapshot/freeze evidence is recorded; Phase 3 live S1
  freeze remains active through final staging, fleet, and parity.
- [ ] Every reject allowance is the reviewed production profile; every
  unexpected reject and report-only finding has a recorded disposition.
- [ ] Source counts, S2 loader verification, rehearsal-baseline comparison,
  balance parity (0¢), and ruled month parity (0%) pass.
- [ ] Final-freeze aggregate is fully green with zero unresolved findings.
- [ ] Okta dry-run/canary, activation-wave approval, staff handling, DNS,
  monitoring, rollback ownership, and manual cutover prerequisites are ready.

### 4.15 (continued) Okta pre-provisioning commands

```bash
# ALWAYS first: dry-run — reports would-create/reuse/ambiguous, touches nothing
npx tsx scripts/s1-migration/provision-okta-users.ts

# CUTOVER ONLY: full real run (creates Okta accounts + sends activation emails)
OKTA_API_TOKEN=... npx tsx scripts/s1-migration/provision-okta-users.ts --execute
```

- Dry-run is the default; `--execute` is required to touch Okta. Without
  `OKTA_API_TOKEN`, dry-run uses a stubbed client (existence checks report
  "not found" — a warning says so). With a token set, dry-run performs REAL
  lookups; a stale/invalid token fails loudly as `okta_lookup_failed` on
  every user (observed dev 2026-08-06: 401 Invalid token) — either fix the
  token or unset it (`env -u OKTA_API_TOKEN …`) for a DB-state-only report.
- Idempotent + resume-safe: users with an existing okta `auth_identities` row
  are skipped, so a partially-failed run is re-run with the same command.
- `ambiguousOkta` (>1 Okta account with the login) and `failures` exit 1 —
  triage each before re-running.
- Expected dry-run shape (rehearsal): `wouldCreate == active migrated users`,
  `ambiguousOkta: []`, every would-create row with a worker link flagged.

### 4.16 Canary end-to-end procedure (repeatable)

The single REAL Okta test account proves loader → provisioning → live
sign-in → pre-linked worker, end to end. Everything else stays synthetic.

1. **Designate** the canary email = the real Okta test account's login.
   Regenerate synthetic S1 with `S1_CANARY_EMAIL=<email>` — worker index 1's
   contact and its member user account both carry that email.
2. **Run the pipeline** (§4.0–§4.15): stage → loaders (incl. load-users) →
   provisioning dry-run. Confirm in the load-users report that the canary is
   in `workerLinked`, and in the S2 DB that
   `users.data.migratedWorkerId` points at the synthetic worker.
3. **Provision the canary only**:
   `provision-okta-users.ts --execute --only <canary-email>` with a real
   `OKTA_API_TOKEN`. Confirm one Okta account (member group assigned) and one
   `auth_identities` row (externalId = Okta user id, metadata.workerId set).
4. **Sign in for real** through the new Okta app with the canary account
   (activation email → set password). Verify the session lands on the
   pre-created S2 user (NOT a new account), the worker profile is the
   attached synthetic worker, roles include `worker` + migrated S1 roles, and
   worker-facing data (statuses/benefits) renders.
5. **Reset (to re-run):** delete the canary's `auth_identities` row and the
   Okta test account (or deactivate+delete in Okta admin), reset
   `users.account_status` to `pending`; re-run from step 3. A full data reset
   is §9.

### 4.17 CUTOVER (manual, runbook-only)

- **Time zone evidence check (go/no-go item):** the final-freeze aggregate
  report's `timeZone.runtimeTimeZone`, `timeZone.dbSessionTimeZone` and every
  fleet envelope's `runtime.timeZone.runtimeTimeZone` read
  `America/Los_Angeles`; the production web app boots with
  `TZ=America/Los_Angeles` from its Flight Control service environment (boot
  log `System time zone: America/Los_Angeles (from TZ in the environment)`;
  its environment screen shows `TZ` from the environment, not an `ENV_TZ`
  override, not released/unset) — i.e. §12 step 0 re-ticked against the
  production service. Any other value is a no-go: fix the deployment, never
  the data.
- The **activation-email wave** = §4.15 full `--execute` run at cutover, after
  the final prod load + parity PASS. It is deliberately NOT part of any
  rehearsal or automated sequence.
- Staff accounts with no mail (missing_mail rejects) need manual Okta
  handling — list them from the final reconciliation report.

# Canary only (rehearsal / pre-cutover check) — the ONLY real run before cutover
OKTA_API_TOKEN=... npx tsx scripts/s1-migration/provision-okta-users.ts \
  --execute --only "$S1_CANARY_EMAIL"

---

## Repairing skipped WMB scan invalidations (`reinvalidate-scans.ts`)

Because S1 loaders do not track a shared cross-loader set of touched worker IDs
in their aggregate run envelopes, any historical sync run that skipped scan
invalidations (for example, runs before `lib/script-bootstrap.ts` closed alter
registration) is repaired with the one-off script `reinvalidate-scans.ts`:

```bash
# Preview how many workers were touched since the affected sync window
TZ=America/Los_Angeles npx tsx \
  components/sitespecific.bao.s1migration/scripts/s1-migration/reinvalidate-scans.ts \
  --since 2026-12-10T00:00:00Z --dry-run

# Reset current and future WMB scan queue rows for those workers
TZ=America/Los_Angeles npx tsx \
  components/sitespecific.bao.s1migration/scripts/s1-migration/reinvalidate-scans.ts \
  --since 2026-12-10T00:00:00Z
```

- `--since` accepts any ISO-8601 timestamp and queries `entity_metadata` (worker
  `created_date`, `modified_date`, and `subrecord_modified_date` plus
  `worker_hours`, `worker_msh`, and `worker_wsh` metadata) and
  `s1_staging.id_map` (`last_synced_at` / `created_at` for `worker` and
  `shell-worker`) to find every worker touched at or after that instant.
- Calls `invalidateWorkerScansBulk` to mark current/future `trust_wmb_scan_queue`
  rows `pending` and mark affected completed `trust_wmb_scan_status` months
  `stale`, while preserving former coverage recipients for coverage-span
  invalidation.
- Output is aggregate counts only (`workersFound`, `scanQueueRowsReset`); no
  worker IDs or PII are printed. Going forward, every storage-touching S1 script
  imports `lib/script-bootstrap.ts` first so `workerEvidenceChangedHook` runs
  normally during every sync.

