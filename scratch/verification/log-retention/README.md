# System Log retention verification

Verified in the task workspace on 2026-12-06. All destructive checks used a
private PostgreSQL process on port 5544 and a dedicated fixture schema. No
live application logs were deleted for verification.

## Results

- 64 focused cases passed across System Logs, shared retention reporting, cron-history timestamps, existing
  authenticated help handlers and the modified Debug registration harness.
- Four one-time PostgreSQL checks passed: exact/null/empty matching, Keep always,
  absent timestamps, non-UTC/DST cutoff equality, test-mode nonmutation,
  500-row live batches, actual and partial-failure deletion counts, stale-policy refusal, malformed
  persisted policy refusal, disabled/invalid-schedule migration, duplicate
  active rules, idempotency, existing-variable preservation, transactional
  failure and retained cron history.
- Browser verification passed with the actual Logs/Retention and help
  components plus isolated authenticated API fixtures. Confirmed default Logs
  browsing without a count fetch, details, tab navigation, saved zero-entry
  categories, null/empty categories, unsaved edits across count refresh,
  failed/successful save, reload, desktop/mobile, built-in help listing, Help
  dialog and narrowly matched paths.
- The running application restarted successfully, applied migrations 1232 and
  1233 from its previous version 1231, passed its boot drift check and registered
  `log-entries`. There was no legacy Log Cleanup scheduler registration.
- An unauthenticated app-preview capture correctly showed sign-in, not the
  protected page. Signed-in workspace UI was not verified with a real session;
  signed-in rendering was verified in the isolated fixture browser.
- `npx tsc -p tsconfig.scripts.json --noEmit` and `git diff --check` passed.
- Unauthenticated requests to the running policy/count APIs were refused.

The initial broader cron run also exposed a pre-existing stale mock in
`tests/cron/scheduler-ownership.test.ts`: it does not supply the app-write-fence
pool factory. Scheduler code and that unrelated test were not changed. The
modified Debug suite's incomplete logger double was corrected and passed.
An unrelated pre-existing uploaded conversation was moved out of root intake
into ignored `scratch/.cache/private-upload-intake/` to satisfy the repository's
single-working-root rule without adding private conversation content to Git.

## Query cost

`query-plans.txt` retains actual EXPLAIN ANALYZE/BUFFERS results for 100,000
synthetic entries. Existing single-column indexes fetched/sorted 10,000 entries
to return 501 (about 9 ms and 745 buffer hits); the new exact-pair/time/id index
returned 501 through an index-only scan (about 0.5 ms and 43 buffer hits/reads).
Candidate queries run separately per exact rule, stopping at the shared batch
limit rather than sorting every eligible row across an OR.

## Evidence and reruns

- `retention-desktop.jpg`, `retention-mobile.jpg`, `help-dialog.jpg`: fictional
  data only.
- `fixture.test.ts`, `vitest.config.ts`: one-time private database checks.
  Start a disposable PostgreSQL instance explicitly on port 5544 before
  invoking `npx vitest run --config scratch/verification/log-retention/vitest.config.ts`.
  The fixture refuses a different database/port and drops its own schema.
- `browser-entry.tsx`, `browser.html`: isolated composition of production UI.
- `scripts/oneoffs/verify-log-retention-browser.mts`: browser driver. Run with
  `node --import tsx scripts/oneoffs/verify-log-retention-browser.mts`.

These integration/browser fixtures are retained verification evidence, not
new permanent UI tests or default-suite costs. The cheap permanent protection
is in the existing `tests/logs` subject.
