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

ref=origin/main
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
