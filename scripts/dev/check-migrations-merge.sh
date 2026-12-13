#!/usr/bin/env bash
# Merge-flow guard for the core-migration version-counter collision
# (the 1117/1120 silent-skip incident).
#
# Runs scripts/check-migrations.ts against origin/main, the trunk that task
# merges land on, so a newly added core migration must be numbered above the
# max version already there.
#
# The deployment branches (bao-dev, bao-prd) are deliberately NOT checked
# here. Since bao-stg was merged into main, main carries its own long-deployed
# migration lineage that those branches lack until main is merged into them,
# so comparing against them reports every one of those migrations as a
# collision. Reconciling a deployment database's counter with main's lineage
# is part of updating that deployment branch, not of a task merge.
#
# Used by scripts/post-merge.sh; also safe to run manually before any merge:
#
#   bash scripts/dev/check-migrations-merge.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

# Best-effort refresh of remote refs; offline is fine (stale refs still guard).
git fetch origin --quiet 2>/dev/null || true

# Select the trunk this workspace actually merges into. On the BAO fork,
# origin/bao-replit-main mirrors local main while origin/main tracks upstream
# Sirius (which can advance its own migration counter before the next upstream
# merge). Pick whichever ref is closer to HEAD so BAO merges guard against
# BAO's deployed counter without false-failing on unmerged upstream migrations,
# and upstream workspaces keep checking origin/main.
ref=origin/main
if git rev-parse --verify --quiet origin/bao-replit-main >/dev/null; then
  if ! git rev-parse --verify --quiet "$ref" >/dev/null; then
    ref=origin/bao-replit-main
  else
    bao_dist=$(git rev-list --count origin/bao-replit-main..HEAD 2>/dev/null || echo 999999)
    main_dist=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 999999)
    if [ "$bao_dist" -lt "$main_dist" ]; then
      ref=origin/bao-replit-main
    fi
  fi
fi

if ! git rev-parse --verify --quiet "$ref" >/dev/null; then
  echo "[check-migrations-merge] skipping $ref (not present)"
  exit 0
fi

echo "[check-migrations-merge] checking against --base=$ref"
# Task completion already enforces schema-change/migration pairing. --skip
# bypasses only the pairing rule; checkCoreVersionCollisions still runs.
if ! npx tsx scripts/check-migrations.ts --base="$ref" --skip; then
  echo "[check-migrations-merge] FAILED against $ref"
  exit 1
fi
