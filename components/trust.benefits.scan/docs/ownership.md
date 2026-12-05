# Trust Benefit Scan ownership

`trust.benefits.scan` requires **Trust Benefits** and **Trust Elections**.
The dotted name does not add any other prerequisite. Enable both declared
prerequisites before Scan; disable or remove installed dependents first.
The installed reverse dependency closure currently includes BAO and its
temporary S1 migration component. EDI does not require Scan.

## Owned surfaces and data

- `trust_wmb_scan_status` and `trust_wmb_scan_queue`, their validation/types,
  indexes, scope/queue storage, reset and receiver-capture queries.
  These are process evidence, not record-history or storage-audit entities.
- Scan execution, population/schedule resolution, immediate and batch queue
  execution, flood caps, and automatic evidence-triggered rescans.
- The `process-wmb-batch` and `scheduled-benefit-scan` cron plugins, the
  `wmb-scan-status` dashboard plugin, `trust-wmb-scan` notifier, and aggregate
  `trust.wmb.scan.completed` event. Stored IDs, schedules, result envelopes and
  event wire names are unchanged. Cron locking remains framework-owned.
- Existing worker scan, queue and detail browser/API URLs; the worker Scan tab,
  Trust menu entry, dashboard renderer and current-benefits scan-state section.
- Built-in `system:benefits-scan` help for `/workers/%/benefits/scan`.
  Scan extends the existing shared `system:background-work-monitoring` help to
  `/admin/wmb-scan-queue` and `/admin/wmb-scan/%`; core retains `/admin/ebs`.
  Locally authored help is not changed.

Benefits owns coverage, eligibility, maintained benefit endings and the
per-worker decision-result event contract consumed by its termination producer.
Scan produces the original per-worker result event, but does not own or clear
Benefits' saved lifecycle evidence.

## Boundaries

Worker evidence writers use the retained host's transactional
`worker.evidence-changed` hook. Scan invalidates its own queue on the same
connection at the existing callback boundary; after-commit rescan subscriptions
continue to use the original trigger sources and scan-write suppression.

Benefits' `trust-benefits.coverage-decision-evidence` and
`trust-benefits.termination-replay-evidence` hooks accept Scan's bounded
decision projections and original per-person snapshots. This avoids
Benefits-to-Scan and EDI-to-Scan source dependencies. Disabled or absent Scan
cannot confirm decisions. Termination replay explicitly refuses unavailable
evidence rather than replacing saved history with an empty set; the termination
denorm producer is paused unless Benefits and Scan are both enabled.

Subscriber discovery asks the worker host's `worker.relationship-owners.query`
hook for a SQL population. Relationships owns the join and Scan supplies only
the bounded relation-ID subquery. This keeps population filtering in SQL and
does not make either component a prerequisite of the other. If retained
dependent coverage needs an unavailable relationship authority, discovery
refuses explicitly instead of guessing subscriber identities or returning an
incomplete population.

## Schema adoption and retained history

The manifest adopts the existing final table shapes. No forward DDL migration
is required. Historical migrations 1149, 1198 and 1205 move with Scan through
`coreMigrations`, retaining their original global scope, versions and names.
The old scope migration now tolerates absent optional tables; index installers
already have existence checks.

Normal discovery records ownership. Core also retains an exact, data-only
historical table-ownership entry because these formerly core tables can predate
both `component_ownership` and component schema-state metadata. This is not a
feature registrar: it only recognizes physically retained tables during drift
checking, including a first upgrade that omits Scan source. It creates/drops
nothing and does not rewrite enabled flags or migration history.

## Verification tools

Existing Scan unit, PostgreSQL and result-dialog fixtures move with their owner.
Queue mutation and person-snapshot cases formerly sharing EDI's fixture now
share Scan's existing isolated PostgreSQL fixture; EDI tests consume independent
decision fixtures through Benefits' contract. No permanent source-removal or
relocation suite was added.

`scripts/legacy-oneoffs/` preserves historical development investigations at
their original checking scope. They are not startup registrations or supported
operator commands: several predate current cron execution authority and denorm
write contracts, and the GBHET horizon snapshot predates its retired registrar.
Do not run these snapshots against a live database or infer a new site-specific
component prerequisite from them. Supported operations remain the registered
Scan/queue screens, cron configurations and existing application execution
boundaries.

## Source-removal verification

The checked removal closure was `trust.benefits.scan`, `sitespecific.bao`
and `sitespecific.bao.s1migration`. Removing Scan alone while BAO was still
installed was refused by discovery with the missing prerequisite and required
dependent named explicitly. EDI and worker relationships remained installed.

The valid closure passed discovery, application and script typechecks, all
architecture checks, production compilation and full route startup against
both a fresh database and a retained database. The retained case deliberately
had neither a Scan ownership entry nor Scan schema state. Its queue row,
maintained ending evidence and saved enabled switch survived unchanged; the
fresh database did not acquire Scan tables.

Authenticated worker, contact and Ledger reads continued to work. A real
signed-in browser rendered Current Benefits without requesting the removed
Scan-state endpoint, and the help listing omitted Scan guidance. Restoring
source restored the Scan page, test-scan action, current scan state and built-in
help. The help dialog's headings, numbered steps and narrow-screen scrolling
were checked without changing local help rows or application authentication.
