#!/bin/bash
# Post-merge setup: install npm dependencies.
#
# Schema changes are NOT applied here. Per replit.md "All schema changes MUST
# ship with a migration", any schema drift is handled by the per-component
# migration framework that runs at server startup (see scripts/migrate/).
# Running `drizzle-kit push` here is forbidden and will be rejected by
# scripts/db-push.ts unless ALLOW_DB_PUSH=1 is set (which must never be set
# in automation).
#
# Idempotent and non-interactive. Stdin is closed by the runner.
set -euo pipefail

# Fail before installation if an integrated security assessment lost real files.
# This reads committed main blobs, not asset metadata or the worker's filesystem.
node scripts/dev/check-security-audits.mjs --committed

# Retained working documents are tracked and transferred by Git.
# Directory creation is safe to repeat and must never clear existing contents.
mkdir -p scratch/reviews

# Serialize dependency replacement across setup invocations.
mkdir -p .cache
exec 9>.cache/post-merge-install.lock
flock -w 120 9
mkdir -p scratch/.cache
install_log=$(mktemp scratch/.cache/post-merge-install.XXXXXX)
trap 'rm -f "$install_log"' EXIT

echo "[post-merge] Checking runtime and installing locked npm dependencies"
expected_node="$(tr -d '[:space:]' < .node-version)"
expected_major="${expected_node%%.*}"
actual_node="$(node --version)"
case "$actual_node" in
  "v${expected_major}."*)
    if [ "$actual_node" != "v${expected_node}" ]; then
      echo "[post-merge] Note: running Node ${actual_node} (major matches .node-version ${expected_node})"
    fi
    ;;
  *)
    echo "[post-merge] Wrong Node major runtime: got ${actual_node}, expected v${expected_major}.x; reload the Replit Nix environment" >&2
    exit 1
    ;;
esac
if npm ci --no-audit --no-fund >"$install_log" 2>&1; then
  cat "$install_log"
else
  status=$?
  cat "$install_log" >&2
  # A concurrent process can finish writing a generated file while npm removes
  # the old tree. Retry cleanup once, but never hide other installation errors.
  if grep -q 'ENOTEMPTY' "$install_log"; then
    echo "[post-merge] Retrying locked install after directory cleanup raced"
    npm ci --no-audit --no-fund
  else
    exit "$status"
  fi
fi

# Core-migration version-counter collision guard (the 1117/1120 incident).
# Checks every newly added scripts/migrate/core file against origin/main, so a
# merge cannot introduce a migration numbered at or below main's max — which a
# deployed database's shared migrations_version counter would silently skip,
# stranding prod at the drift gate.
echo "[post-merge] Checking core migration version collisions"
bash scripts/dev/check-migrations-merge.sh

echo "[post-merge] Done"
