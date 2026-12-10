# Bulk Messaging extraction

Started: 2026-12-05 13:17 UTC. Workspace: assigned fork, branch `main`.

## Ownership inventory and seams

- Owner: `bulk`, six existing tables, schema manifest v1, three existing
  component migrations (versions 1–3). No exclusive global migration found:
  global 1109 also changes comm and notifier; 1219 also changes templates.
- Move message routes, recipient enrollment, all four delivery adapters, postal
  export/completion, message and participant storage/logging, participant tokens,
  cron delivery, browser pages/layout/actions and exclusive tests/tools.
- Keep generic token entity lookup storage in core (currently misleadingly named
  bulk tokens): shared token producers, compose and notifier use it. Rename that
  API without changing its semantics. Generic token kind must not require
  `bulk.edit`; individual contexts and record preview retain authorization.
- Keep user provisioning and mass-update notification suppression in core.
- Lists and report hosts keep selection and report authority, expose existing
  browser slots. Bulk owns their enqueue controls. Employer Compliance prepares
  its snapshot; a scoped typed alter hook delegates transactional enqueue only.
- Generic compliance tokens remain core; optional saved-report lookup and the
  participant-to-employer segment belong to Bulk Messaging.
- Exact historical table ownership must recognize all six retained tables even
  if an upgrade first omits Bulk with no optional ownership state.
- Built-in bulk help and bulk additions to shared entries move to owner startup;
  database help is not modified.

## Verification plan and cost

Inventory precedes expensive checks. Run discovery and focused boundary checks
after coherent edits; run focused enrollment/template, delivery/offline-mail and
compliance tests with fake senders. Inspect affected selection before choosing
any broad run. Completion owns final lint/typecheck/migration gates.

Use one isolated absent-source tree/build and isolated database fixtures for
fresh omission and retained enabled/disabled ownership, including no prior
optional evidence. Verify complete startup, retained routes and browser/help.
Never change shared saved switches or send live messages. Record measured
durations and limitations below, and provide the next extraction's handoff.

## Results

### Ownership and seams

- `components/bulk/` is a discovered optional owner, not `coreRegistered`.
  It owns the unchanged component/permission/policy IDs, all six schemas,
  three component migrations, six logged storage namespaces, routes, recipient
  enrollment, four delivery orchestrators, scheduled delivery, offline mailing
  completion, participant token producers/context, metadata, entity files,
  tabs/menu/routes/slots, tests, tools, help and feature-specific memory.
- `tokenEntities` is the renamed **generic** entity-lookup storage API, formerly
  misleadingly called `bulkTokens`. Shared producers, compose and notifier
  continue using it without optional imports.
- Shared token kind availability now requires authentication, not `bulk.edit`.
  Context/surface and real-record authorization remain independent. Bulk's
  context and participant offers explicitly identify their owner.
- Retained lists expose typed `contact-list.message-action` browser props.
  Selection and report filtering remain in their original hosts. Employer
  Compliance exposes its own typed message-action slot, prepares/authorizes its
  snapshot and recipient attribution in core, then delegates through the scoped
  `employer-compliance.enqueue` alter hook. The optional owner registers the
  HTTP queue route and owns the locking/enqueue transaction. Business refusals
  cross the hook as typed values because the hook framework deliberately
  redacts thrown callback errors.
- Existing snapshots retain their figures and run date when adding recipients.
  Context incompatibility and employers outside the saved report refuse.
  Explicit template application still updates authored fields for all recipients.
- Generic compliance tokens remain core. Frozen-report lookup and the
  participant-to-employer segment are optional contributions.
- Historical ownership names all six tables exactly. The narrow historical
  `bulk_participants` process-family exclusion remains in core as retained
  vocabulary, not executable authority, so omitted process rows never become
  generic editable records.
- User provisioning, mass-update suppression, shared delivery/history,
  Template Studio and report computation remain core. The shared communication
  tag dropdown now uses the shared media vocabulary, not a bulk-owned enum.
  Provisioning's selection fallback checks the existing slot's actual installed
  availability, not a retained bulk switch, so omission cannot hide it.
- Stable built-in help IDs and bulk-specific shared-guide additions live with
  the owner. Original audit family F16 moved to owner documentation/tests;
  local database help was not changed. Generic guide statements covering all
  communication senders remain in core.
- A mixed postal/Studio browser fixture moved with the bulk editor it imports.
  Generic communication and Studio tests remain core. Its auth double was
  updated to the existing complete authenticated-user envelope.
- Declaration-derived reverse-dependency closure is exactly `["bulk"]`;
  no additional source directory needs removal. Historical JSON audits are
  historical evidence, not executable ownership declarations.

### Measured checks

Times are wall-clock seconds, not summed CPU time. Checks ran sequentially
when memory-heavy. The inventory/start checkpoint was recorded before edits.

| Check | Seconds | Result |
| --- | ---: | --- |
| Initial discovery | 3.554 | 51 optional owners |
| Discovery with new owner | 1.428 | 52 optional owners |
| Initial focused 7-file behavior batch | 16.981 | exposed old fixtures and one hook refusal transport issue |
| Import boundary, final installed ownership | 10.364 | passed |
| Component scripts type check | 31.630 | passed after correcting an obsolete tool field spec |
| Affected-selection dry run | 18.434 | conservative full fallback, 573/573 files |
| Focused enqueue/delivery/offline/snapshot batch | 33.460 | 112 assertions passed; retained-host duplicate import then fixed |
| Baseline comparison of three original suites | 6.67 test-run duration | same old HTML/postal fixture failures reproduced |
| Absent-source server + client type programs | 130.676 | passed after removing the shared enum dependency |
| Absent-source import boundary | 10.548 | passed |
| Absent-source production build | 39.153 | passed |
| Installed production frontend build | 36.88 build duration | passed; server bundling also passed |
| Full editor browser fixture, corrected auth double | 91.360 | passed, no live backend/provider |
| Scheduled delivery fake-send smoke | 5.265 | due/future selection, four media, dry-run, offline postal exclusion passed |
| Final host/owner queue-route delegation | 3.906 | 8 assertions passed |
| Final scheduled + installed-slot/selection smoke | 1.990 | 2 assertions passed |
| Single full test run | 761.796 | 477 files passed, 75 failed, 22 skipped; details below |
| Original-source shared-fixture comparison | 18.447 | two unclosed-help-hook failures and stale policy mock reproduced; original compliance token tests passed |
| Final focused batch against prepared installed fixture | 34.406 | 21 files, 176 assertions passed |
| Final absent-source server + client type programs | 108.664 | passed |
| Final absent-source import boundary | 10.991 | passed |
| Final absent-source production build | 39.141 | passed |
| Final installed production build | 37.806 | passed |
| Final production startup + authenticated browsers | 32.044 | installed, legacy retained/absent, disabled all ready; data hashes unchanged |

Phase checkpoints (UTC): inventory/start 13:17, plan recorded before edits
13:17:56, first coherent ownership checks 13:30:33, first absent production
artifact 13:44:26, full editor browser complete 13:50:09, single full suite
13:53–14:06, final source/build/browser proofs complete 14:15:29. About 59
minutes elapsed before the registered completion gates. The full run was the
largest single check; 46% of tracked time was module evaluation. Final builds
were justified by the last generic selection fallback and queue-route ownership
changes; unchanged snapshot/retention permutations reused their earlier evidence.

The affected-selection JSON was 9 MB because full-fallback reasons repeat per
file. It is disposable output under ignored scratch; the compact decision is
retained in `affected-summary.json`. No package or deployment exclusions changed.

### Remaining literal dispositions

`final-feature-literals.txt` records the exact feature-identity scan; the broader
`remaining-literals.txt` also includes ordinary batch-operation wording.

| Remaining location | Disposition |
| --- | --- |
| `shared/legacy-component-ownership.ts` | exact six-table historical ownership; required for first-omission upgrades |
| `server/storage/system/entity-metadata-policy.ts` and its test | historical process-family refusal, not a feature registration |
| `server/modules/worker-comms-compliance.ts`, its shared response and UI | retained host owns report/selection authority; optional handoff is gated and unavailable without the owner |
| generic delivery/token comments and source labels/test IDs | descriptive vocabulary, no imports, authority, offers or jobs |
| `scripts/migrate/generated-components.ts` and generated modules | ordinary discovery output; regenerated to omit the owner in removal proof |
| mixed core migration `1219_real_owner_public_images.ts` | compatibility/data correction shared with template and worker image areas |
| worker/contact user provisioning | genuinely generic batch action; optional selection deduplication now reads slot availability |
| `scripts/share/package-worker-comms-compliance.py` | historical worker-report export tool; file references rebased to the owner |
| mixed template-assets, worker-directory, privacy and compliance browser fixtures | fixture context strings/legacy saved switches, not source dependencies or application registrations |
| historical component/test-cost audit JSON/CSV | immutable historical evidence, not current executable dependency declarations |

### Isolated production startup and retention

One initialized Git source copy omitted the declaration-derived closure and
regenerated discovery. Its production artifact was reused across the compatible
database fixtures. No shared saved component switches were changed.

- **Fresh omission:** full production readiness, `driftCheck: passed`.
- **Installed/enabled:** full readiness; bulk API and token context 200;
  authenticated bulk list, Workers and entity-file settings opened in Chromium.
- **Installed/disabled:** full readiness; bulk API 403, token context 404,
  built-in bulk help withdrawn, no scheduled bulk job.
- **Absent with recorded ownership:** saved-enabled and saved-disabled fixtures
  both reached full readiness; bulk and token APIs 404.
- **Absent without prior optional ownership evidence:** saved-enabled and
  saved-disabled fixtures both reached full readiness; bulk and token APIs 404.
  The saved-enabled legacy fixture also opened retained host pages in Chromium
  without Bulk Messaging navigation or browser exceptions.
- Every retained scenario compared a hash of all six bulk tables' fixture
  records, saved switch, template, communication history and local help before
  and after startup. All hashes matched. Ordinary auth, help and cron-list APIs
  remained available. See `private-startup-results.json`.
- After the final boundary/help changes, the refreshed installed and absent
  production artifacts repeated enabled, legacy-no-evidence/saved-enabled and
  disabled checks. Authenticated Workers, Employer Contacts and entity-file
  settings opened normally; the enabled owner also opened its bulk list.
  All three hashes still matched. See `final-startup-results.json`.
- Removal was confined to the isolated copy. The task source retained its owner,
  rediscovered all 52 optional components, rebuilt successfully and restarted
  to `ready` with `driftCheck: passed`; no source restoration was left pending.
- Startup checks took 4.3–5.2 seconds without browser work; installed/browser
  check 16.4 seconds, absent/browser check 9.2 seconds.
- Only private local database fixtures and generated fixture credentials were
  used for authenticated smoke tests. No queued fixture was eligible for real
  delivery. Scheduled smoke used fake senders; the editor harness denied any
  unexpected network request.

### Limitations and final gates

The unchanged baseline reproduced 11 failures in three older suites. Three
postal fixture assumptions were corrected to the current canonical field,
single-source validation and shape contract. Eight legacy HTML conversion
assertions remain baseline failures; shared HTML behavior was not redesigned
as part of this extraction.

The one full suite selected by the affected dry run completed with **477 test
files passed, 75 failed, 22 skipped; 5,459 assertions passed, 185 failed, 271
skipped, and three unhandled test errors**. It is **not a green full suite**.
`full-suite-summary.txt` lists every failed file and its first reported cause.
The private fresh-core database lacked seeded records/tables assumed by several
optional-owner integration suites. Other failures include stale mocks, moved
paths and existing HTML expectations. This run does not establish that every
unrelated failure is pre-existing.

The extraction-related failures were addressed and rechecked without repeating
the full suite:

- Split the worker-report help assertion between core's no-send/report guidance
  and the optional bulk handoff addition.
- Initialize the new compliance snapshot hook in the ordinary explicit-argument
  token test with optional owners disabled. Its 13 assertions now pass.
- Run the offline mailing database integration on the prepared installed-owner
  fixture instead of the fresh omission database (which intentionally has no
  public bulk tables). Its transaction/rollback benchmark passed.
- Recheck the relevant behavior, help, host UI, enqueue and snapshot cases as one
  21-file batch: **176 assertions passed**. The eight unchanged legacy HTML
  conversion assertions remain documented baseline failures.

Full and focused checks used private databases and clean child environments
without live vendor credentials. No new permanent extraction/removal/browser
suite was introduced: disposable proof scripts, source copies and database
fixtures remain ignored scratch; measured results and this report are retained.
The maintained owner tests/browser harness are relocated existing coverage
(plus normal owner-help coverage). Moved operator imports and run instructions
were rebased; the final registered type programs cover their maintained paths.
Final registered lint/type/migration gates belong to the completion mechanism,
not a duplicate manual full run.

The restarted workspace workflow served its normal sign-in screen; its
signed-in UI was not tested with shared accounts. Signed-in verification used
the private production fixture and real browser described above. The direct
localhost screenshot's HMR websocket warning is not a production UI result.

### Reusable handoff

For the next Card Check and Contract extractions:

1. Resolve imports at their **original** destinations before moving anything;
   rebase test mocks too. Similar component-local paths can silently bind a
   different module instead of failing resolution.
2. Inventory generic lookups, enums and shared dropdown consumers before
   classifying a file by its old name. Schema re-exports can hide dependencies.
3. Prefer existing contributions, browser slots and scoped alter hooks. Declare
   host hooks before registration closes; return typed business refusals through
   a hook that deliberately redacts thrown errors.
4. Keep selection/report authority in the retained host. Snapshot immutability
   and draft locking are independent of UI relocation.
5. Move help additions, tests, operator tools and local memory with the owner.
   Retain exact historical table identities and process-family refusals.
6. Initialize an isolated Git snapshot before removal lint. Run one absent
   build against fresh, retained-enabled/disabled and legacy-no-evidence fixtures;
   reuse compatible artifacts and distinguish server-only from browser changes.
7. Keep private PostgreSQL itself tracked as a long-running process, use explicit
   local TLS settings and clean child environments, and preserve authentication
   and same-origin guards in browser checks.

The already-planned Card Check and Contract tasks cover the next extractions;
no duplicate follow-up tasks were proposed.
