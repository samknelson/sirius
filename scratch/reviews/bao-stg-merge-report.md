# bao-stg → main merge report (2026-12-03)

Merge commit `63eca4caa` in `scratch/bao-merge/repo` (branch `m`):
parents main `73b411d5a` + bao-stg `c375b930b`. 2,084 files changed.
Nothing has been written to the workspace `main` yet. Since then, `main` has
gained one memory-note commit (`9d26c351a`); landing will include it.

## Checks
- Typecheck: pass. Lint: 19/19 rules pass. Migration check: pass.
- Freeman passport export mapper test: pass.
- All tests that broke after the merge now pass, except the groups below.
  - Need BAO's database tables, which dev doesn't have, so they can't run here:
    bao-dc-routes (2), bao-disability-credit, bao-dc-grant,
    bao-threshold-eligibility, bao-case-management (2), wmb-historical-backfill,
    wmb-terminate-events, worker-benefit-role-history, trust-benefit-color-api,
    cobra-lifecycle, s1-options-threshold-loader.
  - Also fail on bao-stg itself: s1 loader-log-sampling (1),
    timezone-pin-structure (4).

## BAO behaviour that did not survive (main's version kept)
Flood kill switch and the legacy flood page; cron reconcile write;
`LOB_WEBHOOK_SECRET` (main checks Lob callbacks against the letter id saved on
the message and the vendor config's secret name instead); employer-list
fallback; EDLS display-ID labels; special-characters menu; SSN prefetch and
GBHET SSN warnings during validation (BAO's two validation speed/parity tests
were removed with them); SSA-warning rows; charge batching.

## Changes BAO databases will receive from main
Flood reset; duplicate worker-ID cleanup; cardcheck notifier; case-insensitive
user email.

## Other changes to know about
- Other sites stop auto-numbering worker IDs (BAO's Sirius ID model on all sites).
- Payment charge failures now throw. Charge entries upsert by a stable key
  (executor-wide, so it affects every site).
- A report wizard with no `requiredPolicy` becomes admin-only.
- GBHET legal uploads and BAO rate-source uploads need a manual run-through.
- EDI depends on `trust.benefits` as well as `worker.relations`.
- Restored migration stamps; new wizard header slot; trimmed one cron test.
- BAO monthly hours: lazy imports, so the webclient vendor check loads cleanly.
- Worker Relations tab now sits under Identity (ports BAO's own move).
- Masquerade start again says "Cannot masquerade as a deactivated user"
  (the merge had hidden it behind main's "not found").
- Help text and route audits drop `/config/workers/ban` and
  `/config/edls/t631-fetch`; main retired both pages on purpose.
- BAO tests adapted to main's code; full list in `bao-stg-merge-redo-notes.md`.

## Open questions
1. Are all BAO databases at `migrations_version` ≥ 1151?
2. Keep the in-app-help-authoring skill and drop BAO's merge-resolver duplicate?
3. Is the private filesystem OK for BAO rate-source attachments?
4. Is EDI → trust.benefits OK?
5. Is the executor-wide charge upsert OK for all sites?
6. Port BAO's Dockerfile setup (S1 migration image, `ENV TZ`)?
7. Is BAO's `rolling: true` session cookie compatible with main's idle-session rules?
8. What happens to BAO's non-lint `scripts/dev` files?

## After landing (2026-12-03)
- Landed on `main` as `777ccc992` (the only conflict was the memory index; both sides kept).
- The dev app's first boot stopped in the database upgrade: four BAO migrations
  (1139, 1140, 1194, 1200) were written before BAO got main's renames of the
  cron run-history table and the payment-gateway settings table. Fixed in
  `f486f81d2` so they use whichever name the database has. The dev database
  then upgraded from 1136 to 1229, passed the schema check, and the app serves.
- Production is still at 1136 and will take the same path on the next publish.
