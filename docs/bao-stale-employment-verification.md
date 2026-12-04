# BAO stale employment termination

## Operational contract

- Plugin: `bao-stale-employment-termination`; BAO-gated singleton.
- Seeded disabled, daily at 05:00 site time, with no status selection.
- An administrator must choose an existing option explicitly carrying
  `Employed=false`. Save validation is asynchronous; test and live execution
  independently revalidate the option. Every live insertion locks and
  revalidates the target option again.
- January 2024's last report first qualifies on **February 1, 2025**.
  Catch-up preserves that effective date. All hours reports count, even zero
  hours. Future reports participate in latest-record ordering.
- Later historical reports do not trigger any special cleanup of a generated
  termination. Genuine later work follows existing chronological rules.

## Mutation and concurrency boundary

Selection returns at most 200 worker/employer pairs per page, with a keyset
cursor. It derives the latest row before filtering on employment or age.
No per-history-row lookup is performed.

Monthly uploads and corrections hold the same employer-level advisory lease
as this job for their entire replacement/charge-flush operation, across every
work month. A busy employer is a conflict and is retried on a later run.
The existing employer/month posting lease remains in place.

Each termination additionally takes a PostgreSQL `SHARE ROW EXCLUSIVE` lock
on `worker_hours` for its single-record transaction. This deliberately
conservative lock conflicts with ordinary PostgreSQL DML, including manual
edits and writers that do not take the advisory lease. Acquisition has a
five-second timeout. It protects the latest-history recheck and target-identity
collision refusal without requiring every existing hours writer to adopt a
new convention. It briefly serializes unrelated hours writes too.

The service supplies the application's wrapped `createWorkerHours` to the
storage-owned recheck. Successful inserts therefore use the existing audit
configuration and metadata hooks, direct charge executor, and scan
invalidation callback. Creates now publish `HOURS_SAVED` only after commit;
rolled-back creates cannot publish an employment mutation. The job's strict
charge option refuses a failed charge execution instead of retaining a
termination with a failed direct charge result.

The home flag and job title are copied from the latest source record.
Termination does not mean home-employer reassignment.

## Verification

Run the cheap boundary tests:

```sh
npx vitest run tests/cron/stale-employment-calendar.test.ts
```

Run the explicitly opted-in PostgreSQL verification:

```sh
BAO_STALE_EMPLOYMENT_PG=1 npx vitest run \
  tests/cron/stale-employment-calendar.test.ts \
  tests/cron/bao-stale-employment-postgres.test.ts
```

The second command starts and removes a private local PostgreSQL cluster.
It never reads the application database URL. Its integration cases are skipped
by default so routine tests do not start a database.

Verified on 2026-12-04: **13 passing checks**, covering exact month boundaries
and rollover, overdue catch-up, multiple employers, latest-day ordering,
unknown/non-employed/missing statuses, zero-hour reports, future reports,
keyset exclusion, read-only test execution, rechecks after new reports,
occupied target identities, invalid/reclassified configuration, rollback and
retry, overlapping runs, busy posting leases, and a concurrent real hours
transaction.

The disposable fixture exercises real hours storage and the real ambient
transaction/after-commit implementation. Charge execution is stubbed for
failure injection. A separate case invokes the actual BAO Hourly and ECHP
plugins against a fresh zero-hour record and unrelated financial evidence:
neither returns transactions nor removes unrelated entries. Another case
uses the real coverage auto-rescan listener and its buffer to verify that the
historical effective month reaches the worker-scan queue boundary. Queue
execution itself is stubbed; no real benefits scan or bulk live run is invoked.
The normal audit wrapper's existing create configuration was inspected, not
replaced by a new cron-specific logging path.

## Help and browser verification

Built-in help ID: `system:bao-stale-employment-termination`.

Paths:

- `/admin/plugin-configs/cron`
- `/cron-jobs/bao-stale-employment-termination/view`
- `/cron-jobs/bao-stale-employment-termination/run`
- `/cron-jobs/bao-stale-employment-termination/history`

All four intended matches, five sibling/nested/trailing-slash near misses,
and the important headings, example, and warnings after `rich-document`
sanitization passed source-level checks.

The application restarted cleanly, registered the plugin, and seeded its one
disabled configuration. The browser capture of the Run page reached the
sign-in screen, not an authorized administrator session. The signed-in picker,
run controls, history display, and Help dialog were **not visually verified**.
Authentication was not bypassed and no live run was triggered.
