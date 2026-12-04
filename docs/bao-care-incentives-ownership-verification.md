# Care Incentive ownership verification

## Scope

The shared ownership helper now requires the server caller's expected wizard
type. Both Care Incentives and Exemptions supply their own fixed plugin ID.
The transaction, `SELECT ... FOR UPDATE`, step/run identity check, and
`in_progress` requirement are unchanged. No data migration or wizard reset is
required for a failed Validate attempt.

No live imports were retried, live credits posted, or historical records
repaired. Financial fixtures ran only in the disposable PostgreSQL cluster
created by `vitest.wizard-isolated.config.ts`; it does not read the application's
database URL. The suite skips its database-writing cases without that setup.

## Checks performed

Command:

```sh
npx vitest run --config vitest.wizard-isolated.config.ts \
  tests/wizards/bao-care-incentives-db.test.ts \
  tests/wizards/generic-run-recovery.test.ts \
  tests/wizards/bao-exemptions.test.ts \
  tests/ledger/bao-care-incentives.test.ts \
  tests/help/workflow-help-routes.test.ts
```

Result: 5 files, 38 tests passed.

The new isolated cases use the actual ownership helper, transaction context,
wizard/report storage, charge plugin, charge executor, ledger storage, and
worker-note storage. Only attachment bytes, setup lookup, actor lookup and
request admission are fixtures. They verify:

- Both supported wizard types can execute owned work.
- Missing wizards, wrong types, wrong steps, stale run IDs, and non-running
  progress refuse before the callback executes.
- Callback failure rolls back report writes.
- A competing terminal write waits on the wizard row lock through the callback;
  the terminal result then refuses further protected work.
- A stored failed Validate attempt with the original ownership error retries
  through the dispatcher, preserves failure history, saves its review, and
  navigates to Review Matches using the existing upload.
- Confirmation followed by Process records eligible, duplicate and skipped
  outcomes. Note-write and result-write failures roll back the associated
  credit/note unit and save failed outcomes. An ordinary retry of those failed
  units posts exactly two credits and two notes for two distinct appointments.
- The locked duplicate-credit branch saves the existing entry ID without adding
  another credit or note.
- Repeating an already posted confirmation is refused without adding credits
  or notes.

Existing Exemptions, generic retry admission/heartbeat, and charge-plugin checks
also pass. `git diff --check` passed.

## Help and application check

Updated built-in `system:bao-care-incentives`, retaining its existing paths
`/wizards/%` and `/ledger/accounts/%/participants`. The added guidance explains
Retry run for failed validation without re-uploading, while refusing retries
of still-running work regardless of heartbeat age.

Checked the actual registry entry, retained recovery wording after
`rich-document` sanitization, positive matches for wizard details and account
participants, and negative matches for wizard lists, account roots, worker
details and help configuration.

The application was restarted and the public sign-in page rendered. No
authorized isolated browser session was available, so the signed-in wizard,
help listing and Help dialog were **not visually verified**. The retry,
confirmation and navigation checks above are dispatcher/API checks with
synthetic admission, not a claim of authenticated browser verification.

The broader `tests/help/workflow-coverage.test.ts` run reported 58 passing cases
and one existing, unrelated failure: `system:shared-wizard-runner` has a heading
outside that test's standard section names. That entry and its test were not
changed.

## Separate existing limitations

- Posting any eligible appointment changes subsequent resolution from applicable
  to duplicate-prior, which can invalidate the confirmed snapshot and prevent
  an ordinary Process retry after partial success. This is not the type-check
  rejection fixed here; no snapshot or deduplication rules were relaxed.
- Care Incentives is not included in the storage deletion restriction used by
  Exemptions and monthly uploads, so retaining financial import evidence needs
  separate consideration.
