---
name: S2 environment data flow
description: Which database the S1 sync / sirius-migration ECS task writes, and how bao-stg data gets refreshed.
---

The nightly S1 sync and the `sirius-migration` ECS run-task write the **S2 production** database. bao-stg's database is NOT synced; it is periodically reset from S2 production (user, 2026-11-30: "we have not done that in a long time").

**Why:** I nearly had the operator run a "staging" repair through the migration ECS task, which would have written production. `s1_staging.runs` rows on the stage DB are copied production history from the last reset, not evidence of a stopped staging sync.

**How to apply:** never prescribe the migration ECS task for a staging-only repair. Migration-owned data on stage (e.g. historical inferred WMB endings) is frozen at the last reset; fixing it there needs a reset or a stage-targeted run path, each separately authorized.
