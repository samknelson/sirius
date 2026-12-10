# bao-stg → main merge plan (working document)

Prepared 2026-12-02. Not part of the product; kept in `scratch/` (ignored by Git).

## Where things stand

- Fetched `origin/bao-stg` at `c375b930b` (2026-12-02). Main workspace untouched
  (still on `main`, which is 1 local commit ahead of `origin/main`).
- Common ancestor: `07bb5462f` (2026-10-10).
- bao-stg has 1,275 commits not on main (1,169 excluding merges); main has 381
  not on bao-stg.
- bao-stg changes about 2,184 files (+336k lines, much of it docs, lockfiles
  and generated material). Main changed about 2,097 files since the split.
- A trial merge was run in a throwaway clone under `/tmp`, never in the
  workspace.

## Conflict inventory

| Trial | Conflicted files |
| --- | --- |
| Git default (guesses directory moves) | 282 |
| Directory-move guessing off | 183 |

The ~100 extra conflicts in the default run are Git misfiling BAO files into
components main created since (for example BAO case tests guessed into
`components/sitespecific.t631.client`, EDI files into
`components/trust.providers.edi`). The real merge should run with
directory-move guessing off and relocate deliberately.

183 real conflicts:

- 147 both-edited files. Largest: `package-lock.json` (56 hunks),
  `workers-table.tsx` (13), `ledger/payments.ts` (11), `MEMORY.md` (11),
  `storage/workers.ts` (10), `modules/wizards.ts` (10),
  `ledger-payment-types.tsx` (10), `App.tsx` (9), `event-bus.ts` (8),
  `wizards/engine/feed.ts` (8).
- Sensitive files among them: `shared/schema.ts`, `shared/components.ts`,
  `shared/permissions.ts`, access-policy loader/routes, `server/auth/*`
  (index, Clerk, Replit providers), `server/storage/database.ts`,
  `vite.config.ts`, `server/vite.ts`, `scripts/migrate/index.ts`,
  `package.json`.
- 14 edited on one side, deleted or moved on the other: main moved or retired
  `component-cache.ts`, `cron/scheduler.ts`, `flood/events.ts`,
  `worker-ban-notifications.ts`, `cardcheck-revocation-notifications.ts`,
  the GBHET legal wizard and `flood-events-config.tsx`; BAO edited them.
  BAO's edits must be ported into main's new locations.
- 7 added on both sides: Worker Comms Compliance. Near-identical (2–7 line
  differences), so these are easy.
- Migration file collisions (see below).

Also not conflicts, but needing attention: BAO added files inside directories
main has since moved into components (51 `tests/sitespecific`, 15+9
`server/plugins/trust/provider-edi`, 12 `tests/edi`, 4 EDI wizard client
files, 3 quicksearch tests, 1 cron, 2 component migrations).

## Main issues

### 1. Migration numbering (largest risk)

- BAO renumbered 69 of main's core migrations (main `1047–1120` became BAO
  `1107–1218`). It deleted main's `1056–1060` and replaced them with
  `1127_reapply_merged_1056_1060`.
- BAO added about 50 of its own up to `1227`.
- Main's new `1121–1136` reuse numbers BAO already used for different work.
  Some are probably the same change written twice (worker-hours index,
  case-insensitive contact email, retiring the old ban crons).
- Consequence: a BAO database is stamped around 1227 and would silently skip
  main's 1121–1136. A main-lineage database (Freeman, T631, etc.) at 1136 would
  re-run BAO's renumbered copies of migrations it already has.
- Recommended: keep main's numbering, move BAO-only migrations above 1136, and
  add a one-time bridge that recognizes a BAO-numbered database and replays
  only what it is missing, without deleting data. Rehearse against a copy of
  the BAO schema and the main dev schema.

### 2. Where BAO code lives

BAO put much site-specific code in core folders (`server/storage/sitespecific/bao`,
`shared/schema/sitespecific/bao`, wizards, client pages, `scripts/s1-migration`).
Main's rule is one component per directory.

Recommended: merge first in place, then extract `sitespecific.bao` into its own
component directory as a separate project. Doing both at once compounds risk.

### 3. Non-product files

| Item | Recommendation |
| --- | --- |
| `screenshots/` (17), `reports/` (3, including a 16k-line patch), `n22-missing-files-report.md` | Copy to `scratch/`; do not commit |
| `sedIg4Rtt` (stray copy of an old Replit config) | Drop |
| `pnpm-lock.yaml` (project uses npm) | Drop |
| `artifacts/mockup-sandbox` (92 files) | Drop unless BAO uses it |
| `docs/s1-migration` (26 files: S1 schema dump, column profiles, runbooks) | Keep; column metadata, not personal data |
| `docs/tasks`, evidence JSON | Review individually |

### 4. Package setup

BAO's `package.json` predates main's upgrades: no Node 24 pin, Clerk v5 instead
of v6, older esbuild, no component-discovery pre-steps. Its build runs
`npm run db:push`, which main forbids.

Recommended: take main's package file, add BAO's genuinely new dependencies
(`better-sqlite3`, `@aws-sdk/client-sns`, `exceljs`, `mysql2`, `css-tree`),
regenerate the npm lockfile and remove `db:push` from the build. BAO deploys
then rely on the startup migration runner, like everyone else.

### 5. Agent memory

BAO added about 175 memory notes and deleted 15 of main's. Recommended: keep
main's notes and index, then fold in BAO's durable notes. BAO-specific notes
move into the BAO component later.

### 6. Main's checks

After resolving conflicts, BAO code must pass main's gates (architecture lint:
database-error inspection, component imports, storage encapsulation, etc.;
typecheck; migration check). Expect a substantial fix-up pass.

## Proposed sequence

1. Settle the decisions above.
2. Resolve in an isolated clone, in batches: mechanical/near-identical →
   ports into moved files → shared framework/auth/schema → feature files →
   package and lockfile.
3. Migration bridge and two-lineage rehearsal.
4. Bring BAO code up to main's gates; typecheck, lint, migration check, build,
   affected tests, and the app boots against the dev database.
5. Land as one merge commit on `main` (requires an explicit Git write in the
   workspace, with permission).
6. Follow-up project: extract BAO into a component directory.

## Decision log

- 2026-12-02 — Owner agreed: keep main's migration numbering; renumber BAO's.
  No BAO schema export is available.

## Migration renumbering design (proposed)

Runner rule: a migration runs only if its version > stored `migrations_version`.
Main-lineage DBs are at 1136; BAO DBs are at up to 1227 (1227 added 2026-11-21).

| BAO migrations | Merged treatment | Main DBs (1136) | BAO DBs (≤1227) |
| --- | --- | --- | --- |
| Renamed copies of main 1047–1120 (BAO 1107–1150, 1152–1185, 1209–1218) | Drop; keep main's originals (main's bodies are the hardened ones) | already ran | already ran |
| `1127_reapply_merged_1056_1060`, BAO baselines (1001/1100/1101 — 1100/1101 collide with bookmark core migrations) | Drop | not needed | already ran |
| BAO-only 1116–1134 (19, collide with main's numbers) | Move into freed slots 1137–1150, 1152–1156, same order | run once | skipped (already ran) |
| BAO-only 1151, 1186–1208, 1219–1227 | Keep numbers | run once | unchanged |
| BAO 1125 contacts case-insensitive email | Drop from merged registry | not run | already ran |
| Main 1121–1136 (incl. component-owned 1131, 1133) | Keep | already ran | replayed by bridge |
| New 1228 bridge | Replay main's 1121–1136 only on BAO lineage (marker: `semaphores` + `processes` + `users.session_version` absent; refuse mixed); drop BAO's `contacts_email_lower_unique` | no-op | replays |
| EDI component: BAO inserted `001_add_sftp_client_fk` and shifted 001→002, 002→003 | Keep main's 001/002; move SFTP FK to 003 | runs 003 | skips 003 (ran as 001) |

Assumes every BAO database is stamped ≥ 1156 (bridge will verify BAO-only
markers and refuse otherwise). Future migrations start at 1229.

Re-run safety: the design never re-runs BAO-only migrations. That matters
because several are not re-runnable (`1200` and `1203` use bare ADD COLUMN /
ADD CONSTRAINT; `1222` deletes/drops).

## Genuine cross-branch conflicts found

Schema compared table-by-table (base vs main vs BAO, 209/215/246 tables).

1. **Worker Sirius IDs (BAO 1192/1208) — needs decision.** Makes `workers.sirius_id`
   nullable varchar and only allocates a number when variable
   `worker_sirius_id_authority = 's2'`. Run on Freeman/T631/GBHET/etc., new
   workers would silently get no Sirius ID. Proposed: invert the default
   (missing variable = allocate as today; BAO sets an explicit "S1 owns IDs"
   value during its migration).
2. **Contacts email uniqueness.** Main 1124 (trimmed, blank→null, case-insensitive)
   vs BAO 1125 (`lower(email)` only). Keep main's; drop BAO's index on BAO DBs.
3. **Duplicates, harmless:** worker_hours index (same name both sides);
   retired ban cron configs (main's list is a superset of BAO's).
4. **Main changes BAO databases will receive (by design, flag to owner):**
   one-time flood history reset (1122); auto-removal of duplicate worker ID
   rows (1126, already approved policy); enabled Cardcheck revocation
   notifier config (1130, replaces the hard-coded service BAO still edits);
   case-insensitive user email uniqueness (1125 — refuses loudly on duplicates).
5. **BAO changes other sites will receive:** `employer.ledger.pay/methods` →
   `.own` permissions (main has neither key — no effect); payment-type
   direction column marking "Adjustment - Charge"/"COBRA Charge" as charges;
   auth_identities timestamp repair (schema identical both sides);
   `ledger_payment_batches.attachment_file_id` dropped (main code doesn't use it).
- 2026-12-02 — Owner chose BAO's worker Sirius ID model for all sites: `workers.sirius_id`
  is an application-defined, nullable, unique varchar. Sequential numbering
  for every worker "was always a mistake". The database assigns a number only
  where a site sets `worker_sirius_id_authority = 's2'`. Existing IDs are kept
  as text. Main code that treats the ID as a number (~93 references) is
  converted during the merge, and typecheck will flag each one.
- 2026-12-02 — Owner accepted all four remaining defaults: merge BAO code in place
  (extract to a component later); leave out non-product files (screenshots and
  reports copied to scratch); main's package setup plus BAO's new libraries,
  npm lockfile only, no `db:push` in build; keep main's agent notes and add
  BAO's durable ones (ignore BAO's deletions).
- 2026-12-02 — Owner chose: move misplaced BAO files into their components now and
  put remaining BAO-in-core layout violations on shrink-only exception lists
  (cleared during the BAO extraction); EDI formally depends on worker
  relationships; BAO monthly hours keeps using the GBHET legal engine for now
  (owner wants more detail on the feature before moving anything to core).
- 2026-12-03 — Owner chose decision A for BAO monthly hours: a switch on the GBHET
  legal engine (`legalWorkflow`) that BAO's wizard turns off, skipping the three
  Legal-only steps; GBHET keeps them.
- 2026-12-03 — Bulk add-recipients: main's rule plus BAO's lock.
- 2026-12-03 — Cron jobs run by default when CRON_EXECUTION is unset (replaces
  BAO's strict rule).
- 2026-12-03 — Owner chose to put the BAO monthly hours wizard (engine type,
  plugin, client steps, preview/verify screens, its tests and smoke one-offs)
  inside the GBHET Legal component. Two BAO one-offs that read BAO tables stay
  in core on the component-imports exception list until the BAO extraction.
- 2026-12-03 — Merged copy green: typecheck, 19/19 architecture rules,
  check-migrations (incl. process-provenance rehearsal). Two BAO test files had
  pointed at bao-stg's own numbering of main's migrations; restored main's.
