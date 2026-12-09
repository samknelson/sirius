---
name: Employer payer corrections
description: Why S1 employer→employer payer changes on migrated payments/AR rows are auto-approved while worker/contact changes are not.
---
Employer → different employer payer changes on migration-owned payments and AR rows are rebound automatically by the daily sync (account unchanged, or a qualifying category move). Any worker or contact on either side still rejects as `historical_identity_repair_required` and goes through the reviewed repair-financial-links path.

**Why:** Ruling (Mitchell, 2026-12-09): "S1 is the source of truth." Staff routinely record payments against the PAYMENTS PENDING placeholder employer and set the real payer later; the fund refused a manual approval step for this everyday work. Worker identity changes remain a privacy/identity risk, so they keep the review gate.

**How to apply:** The `employer_payer_corrected` finding is an audit trail and must never block (allowed per step in both profiles, exempt from final-freeze). Do not add `historical_identity_repair_required` to default allow-rejects. Manual CloudShell runs must include the finding in `--allow-findings`.
