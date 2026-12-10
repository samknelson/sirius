# Working-file consolidation

## Result

The existing `scratch/` is now the one home for working reports, uploads,
screenshots, evidence, diagnostics and ad-hoc scripts. Its retained contents are
tracked in Git. No new root directory was created.

**Existing `docs/` was not moved.** All 88 existing documentation paths remain.
Only the slow-test instructions were corrected for the new output location.
Component-owned maintained documentation also remains in place.

## What moved and what was removed

- `reports/` → `scratch/reports/`
- `screenshots/` → `scratch/verification/screenshots/`
- `generated-artifacts/` → `scratch/verification/generated-artifacts/`
- `attached_assets/` → `scratch/uploads/`
- Two legacy root temporary files → `scratch/legacy-root/`
- Four ignored enrollment verification screenshots were rescued from the
  obsolete merge copy before its removal.

The obsolete `scratch/bao-merge/repo` copy was clean, and its source revision
was already an ancestor of main. It was removed, including dependencies,
compiler cache and its nested Git database. No replacement clone or full
archive was created. The existing separate recovery worktree was NOT deleted.

Approximate allocated scratch disk usage fell from **1.5 GB to 63 MB** before
disposable verification work. The machine-readable manifest also records exact
logical byte counts; allocated and logical sizes differ.

## Actual retention, not attachment metadata

The migration inventory covers **461 files**: 108 already in scratch,
349 moved, and four rescued screenshots. Of these, **172 files are ordinary
tracked Git files**; **289 are explicit local-only exceptions**, mostly compiled
verification chunks. These counts do not include newly written policy,
verification helpers or this report.

The retained component-dependency review includes its complete Markdown/HTML
report, edge inventory, maps and supporting files at:

`scratch/reviews/component-dependency-review-2026-12-04/`

**The original earlier deep-security HTML assessment remains unrecovered.**
Its old Library metadata is not the original file. The recovery status is kept;
this consolidation does not claim to recreate the missing assessment.

## Local-only exceptions — not protected by Git

These three user/source-data inputs were preserved on disk but not bulk-added:

1. `scratch/bao-merge/backup-resolved.tgz` — approximately 6.1 MB recovery
   archive with credential-like URL matches. Requires inspection/redaction.
2. `scratch/uploads/mpdf_1792932453684.tgz` — approximately 12.8 MB third-party
   library archive, not a report. Large vendor material remains out of Git.
3. `scratch/bao-stg-extras/s1-rehearsal-reject-triage.xlsx` — record-level
   rejection workbook requiring privacy review.

The compiled Contract Chat server bundle and compiled native smoke bundle remain
local-only; the small smoke source is retained. The clean registered recovery
worktree remains intact and excluded, with its revision already in main history.
Caches, Git internals, dependencies and credential/private-evidence tripwires
are narrowly excluded. The full manifest identifies each covered file's actual
tracking status, original/final path, bytes and checksums.

**These exceptions are not claimed as retained reports. Do not delete them or
commit them without resolving the stated safety concerns.**

## Protection and future behavior

- Scratch working files are tracked by default, including report archives not
  covered by a specific safety exception.
- Replit publish exclusion is preserved.
- Every maintained Docker ignore file explicitly excludes `/scratch/`, including
  the PDF allowlist. A tracked `scratch/.dockerignore` contains `*`.
- Nested Docker ignore files are not inherited by parent build contexts.
- Vite explicitly denies scratch file access; production static serving remains
  limited to application build/public assets.
- The existing architecture lint has a `working-files` rule for approved roots,
  Git retention, publish exclusion, the local marker and every Docker variant.
- Browser verification writers, benchmark/import tools and slow-test output now
  target scratch instead of recreating root output directories or losing report
  output in OS temporary directories.
- Completed Replit upload intake can be moved with
  `npx tsx scripts/tools/retain-uploads.ts`; it refuses links, unstable inputs
  and collisions, and writes hashes without committing unreviewed content.
- `replit.md` requires explicit approval before another root temporary-work
  directory is created and committed-content verification for isolated reports.

## Evidence

- `migration.json` — inventory, hashes, tracking statuses and exceptions.
- `docker-context-verification.json` — eight real no-network BuildKit COPY/export
  checks, using each maintained ignore variant and the scratch-local marker.
  Every context excluded the synthetic scratch sentinel.
- `retention-verification.json` — fresh independent Git-checkout checksums for
  every tracked migrated file and full reads of the real report and evidence.
- `guard-verification.json` — disposable failure-case checks for the retention
  guard and safe upload intake.

The source task also ran focused architecture checks, script typechecking,
changed-JavaScript syntax checks, application startup and preview verification.
The configured completion gates remain lint, typecheck and migrations; no new
workflow, gate or permanent browser-test suite was added. No business data or
production environment was changed. No in-app help update is needed because no
user-facing application action or screen behavior changed.
