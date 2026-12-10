---
name: Post-merge migration collision base
description: Which branch the post-merge migration-number check must compare against on main.
---

**Rule:** On `main`, the post-merge migration collision check compares against `origin/main`, not `origin/bao-dev`/`origin/bao-prd`.

**Why:** The check came over from bao-stg, where the deployment branches were the targets. After bao-stg was merged into main, main's own long-deployed migrations (1047–1152) are absent from those branches, so comparing against them failed every post-merge run (2026-12-04). Bringing a deployment database's counter in line with main's lineage is part of updating that deployment branch.

**How to apply:** Don't restore the deployment-branch comparison in `scripts/dev/check-migrations-merge.sh`. Post-merge takes ~160 s, so the timeout is 300 s.
