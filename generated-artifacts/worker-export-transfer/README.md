# Worker CSV export additions

## Request for the receiving Replit Agent

Adapt the enclosed change to this codebase's existing worker-list CSV export.
Read this project's instructions first. Inspect its existing export, card-check
storage, component gates, and help framework before editing. This is a similar
codebase, not necessarily an identical checkout: do not replace entire files.
Do not change the schema or run migrations. Do not push or deploy automatically.

### Required behavior

1. Export the worker's current **Work Status** alongside membership information.
   This is the worker-wide status, not an employer-relative employment status.
   Leave it blank when the worker has no current work status.
2. When the **cardcheck** component is enabled, add **Card Check Signature Date**
   immediately after **Member Status**.
3. Use the latest non-null signature date across that worker's card checks with
   status **signed**. Exclude pending and revoked records. Leave missing dates
   blank. Format the stored calendar date as **YYYY-MM-DD**, without a timezone
   conversion that could change the day.
4. Omit the signature-date column entirely when card checks are disabled, and
   do not query the optional component's tables in that case.
5. Retain the export's applied filters, permissions, SSN protections, sorting,
   CSV escaping, batching, streaming, and existing columns. Fetch signature
   dates for each current export batch, not one query per worker and not all
   card checks in the database.
6. Update the existing worker-directory help to describe both columns and the
   latest-signed-date rule. Do not change admin-authored help entries.

## Contents and provenance

- `worker-export.patch`: exact eight-file change, relative to its parent.
- `reference/`: complete resulting versions of those eight files, for reference
  only. **Do not copy these over different local versions.**
- This README: requirements, application guidance, and verification.

Source commit: `fc25e3edd` (full SHA recorded in `SOURCE_COMMIT.txt`).
The patch contains no unrelated deployment, workflow, or other feature changes.
No database records, credentials, environment files, or exported worker data
are included.

## Applying to a matching checkout

Make a checkpoint or ensure the working tree is clean first. From the receiving
repository root, run `git apply --check /path/to/worker-export.patch`.

If the check passes, the receiving agent can apply it using that project's
permitted editing tools. If it fails, adapt the small changes manually.
Do not force the patch, overwrite full files, or discard unrelated changes.
The source commit need not exist in the receiving repository to use the patch.

## Implementation map

| Source file | Change |
| --- | --- |
| `server/storage/cardchecks.ts` | Add a batched `getLatestSignedDatesByWorkerIds` read, grouping by worker, filtering status `signed`, formatting the maximum stored signature date in SQL. Empty worker input returns no rows. |
| `server/modules/workers/export.ts` | Add the card-check storage dependency, conditional header and batched enrichment, and Work Status from `worker.work_status_name`. Construct the date lookup map once per batch. |
| `server/routes.ts` | Inject the existing `storage.cardchecks` instance into the export route. |
| `server/help/system/worker-records.ts` | Describe export columns in existing directory help. |
| `tests/workers/worker-export.test.ts` | Extend existing CSV coverage for current work status, enabled/disabled date column, populated date and missing date across batches. |
| Three other worker export test harnesses | Supply the added storage dependency without changing their subject behavior. |

Adapt component IDs, field names, storage wrappers, and dependency injection to
the receiving codebase. Preserve any stronger authorization already present.
The source uses `isCacheInitialized()` and `isComponentEnabledSync("cardcheck")`;
do not assume an uninitialized component cache means card checks are available.

## Verification

Commands run successfully in the source workspace:

```sh
npm run check
npx vitest run \
  tests/workers/worker-export.test.ts \
  tests/workers/worker-export-role-filter-validation.test.ts \
  tests/workers/worker-ssn-list.test.ts
git diff --check
```

Result: typechecking passed and all 21 focused tests passed.
The changed database-scale harness was typechecked, not executed.
Help path matching and HTML sanitization were checked.
The application restarted and its health endpoint reported ready.
The signed-in CSV download and help dialog were not browser-verified.

In the receiving workspace, run its equivalent checks and verify an authorized
download with card checks on and off. Check a worker with multiple signed dates,
no signed date, pending/revoked checks, and no work status. Confirm the latest
date is exported without changing day and the export still follows applied
filters. Follow that project's help verification and server restart rules.

## Scope

This package copies the change for reuse; it does not undo it in the original
workspace. Removing it there requires a separate request. No staging or
production push is included or authorized by this package.
