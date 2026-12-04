---
name: Migrated S1 employer uploads
description: Operator policy for employer uploads migrated from S1 and why first-loader records must keep working.
---

Migrated S1 employer uploads are ordinary runnable uploads (fund ruling 2026-12-03), not frozen history. Their provenance is loader-owned and must survive every app write, whatever shape the replacement takes.

- Not deletable while S1 is the source (the next sync recreates them). Process waits for the cutover setting because S2 processing before cutover would fight the daily S1 sync; every other step runs now.
- Withholding (operator ruling): unsupported going forward, kept on old uploads — migrated ones and native ones that existed before the change. Corrections never carry it. Nothing stored is removed.
- Records written by the first loader carry an older marker with the reporting period inside it and no launch arguments. Until loader v2 converts them in place, they must be treated as provenance AND their period must be resolved from the marker everywhere the period is read.

**Why:** provenance is what keeps delete refused and Process gated, so losing it to any app write silently unlocks both; first-loader records lack launch arguments, so without the fallback they cannot reach Preview.

**How to apply:** any new reader of an upload's reporting period or provenance goes through the shared resolver; don't remove the legacy marker fallback before the v2 conversion has run in every environment.

## Loader handoff rule (logic v2 / files v3)

Loaders own a migrated upload only until S2 has started on it: any step progress, a status other than draft/completed, or an upload pointer that is not one of the feed's own S1 files. After that, the loader refreshes provenance only and reports `s2_owned_source_changed`; the file loader attaches but never moves the pointer.

**Why:** the daily S1 sync would otherwise overwrite staff work in progress; ownership-split verification/fingerprints keep reruns quiet instead of flagging S2 edits as drift.

**How to apply:** any new loader-written field must be classified as before-handoff or always-owned in both the write and the verification/fingerprint sets. Pointer writes must stay in the attachment's transaction and `wizard-attachments:<id>` lock.

Post-handoff drift findings must compare S1 against a baseline that refreshes never touch (`handoffSourceStatus`), not against the previous refresh. Otherwise a finding is reported once and then clears itself without anyone reconciling it. Pointer writes must also store the Upload step's Map metadata (column count and preview rows), because the Map UI reads only stored data and never parses the file.

## Migrated withheld amounts (operator ruling 2026-12-03)

S1 withheld amounts on main uploads ARE migrated as withholding allocations. S1 never records which payment consumed them, so consumption is inferred only from exactly one migrated S1-allocated payment whose migrated worker credits match every worker and amount; anything else (several, partial) rejects the month whole rather than guessing.

**Why:** a wrong consumed marker either double-counts credits (ledger already migrated them) or hides selectable money from staff.

**How to apply:** never create ledger entries when marking migrated allocations consumed; never change a consumed upload; follow the same handoff rule as the other upload loaders.
