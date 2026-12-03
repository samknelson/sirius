#!/usr/bin/env bash
# Push the workspace's main branch to a deployment branch on GitHub.
# Usage: scripts/dev/push-branch.sh <bao-dev|bao-stg|bao-prd>
# Also refreshes the bao-replit-main mirror branch.
# If a task agent pushed an equivalent pre-merge commit directly to either
# remote branch, safely reconciles that history before pushing.
# Requires GITHUB_TOKEN (a GitHub PAT with repo push access) as a Replit Secret.
set -euo pipefail

TARGET="${1:?usage: push-branch.sh <bao-dev|bao-stg|bao-prd>}"
case "$TARGET" in
  bao-dev|bao-stg|bao-prd) ;;
  *) echo "ERROR: target must be bao-dev, bao-stg, or bao-prd (got '$TARGET')"; exit 1 ;;
esac

if [ -z "${GITHUB_TOKEN:-}" ]; then
  echo "ERROR: GITHUB_TOKEN secret is not set (needs a GitHub PAT with push access to samknelson/sirius)"
  exit 1
fi

REMOTE="https://x-access-token:${GITHUB_TOKEN}@github.com/samknelson/sirius.git"

MIRROR="bao-replit-main"
# Both targets reconcile main and update the same mirror. Serialize the whole
# operation across workflows/worktrees, not just the final push.
GIT_COMMON_DIR=$(git rev-parse --git-common-dir)
exec 9>"$GIT_COMMON_DIR/bao-deployment-push.lock"
if ! flock -n 9; then
  echo "ERROR: another BAO deployment push is running. Wait for it to finish, then retry."
  exit 1
fi
# Also isolate cleanup from an older workflow process without the shared lock.
TRACKING_NAMESPACE="refs/remotes/push-workflow/run-$$"
WORKFLOW_GIT_NAME="Sirius Deployment Workflow"
WORKFLOW_GIT_EMAIL="deployment-workflow@users.noreply.github.com"
TEMP_FILES=()

cleanup() {
  local path branch
  for path in "${TEMP_FILES[@]}"; do
    rm -f "$path"
  done
  for branch in "$TARGET" "$MIRROR"; do
    git update-ref -d "$TRACKING_NAMESPACE/$branch" >/dev/null 2>&1 || true
  done
}
trap cleanup EXIT

fetch_branch() {
  local branch="$1"
  git fetch --no-tags "$REMOTE" \
    "+refs/heads/$branch:$TRACKING_NAMESPACE/$branch"
}

reconcile_equivalent_remote_history() {
  local branch="$1"
  local remote_ref="$TRACKING_NAMESPACE/$branch"
  local base patch_file index_file old_main main_tree remote_tree matching_main_commit reconciled_main cherry_output candidate
  local -a changed_paths=()

  if git merge-base --is-ancestor "$remote_ref" main; then
    return
  fi

  if ! base=$(git merge-base main "$remote_ref"); then
    echo "ERROR: origin/$branch has no common ancestor with main."
    echo "Refusing to overwrite unrelated remote history."
    exit 1
  fi

  # Task-agent merges can preserve the task's complete tree under a rewritten
  # commit SHA. Later tasks may then edit the same lines, which makes a reverse
  # patch check fail even though the exact remote snapshot is already a commit
  # in main's history. An exact full-tree match is stronger evidence: it proves
  # the complete remote tip was incorporated before main moved forward.
  remote_tree=$(git rev-parse "$remote_ref^{tree}")
  matching_main_commit=$(
    git log --format='%H %T' main |
      awk -v tree="$remote_tree" '$2 == tree && !found { print $1; found = 1 }'
  )
  if [ -n "$matching_main_commit" ]; then
    old_main=$(git rev-parse main)
    main_tree=$(git rev-parse 'main^{tree}')
    reconciled_main=$(
      printf 'Reconcile %s before deployment push\n\nRemote tip tree exactly matches main commit %s; keep the current main tree unchanged.\n' \
        "origin/$branch" "$matching_main_commit" |
        GIT_AUTHOR_NAME="$WORKFLOW_GIT_NAME" \
        GIT_AUTHOR_EMAIL="$WORKFLOW_GIT_EMAIL" \
        GIT_COMMITTER_NAME="$WORKFLOW_GIT_NAME" \
        GIT_COMMITTER_EMAIL="$WORKFLOW_GIT_EMAIL" \
        git commit-tree "$main_tree" -p "$old_main" -p "$remote_ref"
    )
    git update-ref refs/heads/main "$reconciled_main" "$old_main"
    echo "Reconciled origin/$branch: its complete tree matches main commit $matching_main_commit."
    return
  fi

  # The remote tip may match an earlier main snapshot on every path it changed,
  # while unrelated files in that snapshot differ and later main commits edit
  # those same paths again. Compare the remote's complete changed-path snapshot
  # with actual ancestors of main (not just its current tree). --no-renames
  # includes both sides of a rename, and -z preserves unusual path names.
  mapfile -d '' -t changed_paths < <(
    git diff --no-renames --name-only -z "$base" "$remote_ref"
  )
  if [ "${#changed_paths[@]}" -gt 0 ]; then
    while IFS= read -r candidate; do
      if git diff --quiet "$remote_ref" "$candidate" -- "${changed_paths[@]}"; then
        old_main=$(git rev-parse main)
        main_tree=$(git rev-parse 'main^{tree}')
        reconciled_main=$(
          printf 'Reconcile %s before deployment push\n\nRemote tip matches main ancestor %s on every changed path; keep the current main tree unchanged.\n' \
            "origin/$branch" "$candidate" |
            GIT_AUTHOR_NAME="$WORKFLOW_GIT_NAME" \
            GIT_AUTHOR_EMAIL="$WORKFLOW_GIT_EMAIL" \
            GIT_COMMITTER_NAME="$WORKFLOW_GIT_NAME" \
            GIT_COMMITTER_EMAIL="$WORKFLOW_GIT_EMAIL" \
            git commit-tree "$main_tree" -p "$old_main" -p "$remote_ref"
        )
        git update-ref refs/heads/main "$reconciled_main" "$old_main"
        echo "Reconciled origin/$branch: its changed paths match main ancestor $candidate."
        return
      fi
    done < <(git rev-list --ancestry-path "$base..main")
  fi

  # A production hotfix is commonly committed once on main and once on the
  # deployment branch, producing different commit ids with the same patch.
  # Test those commits individually before testing the branch's combined
  # reverse patch. The combined patch is too strict after main has made later
  # edits to one of the same files (for example, appending another memory
  # entry), even though every remote commit was already incorporated.
  #
  # `git cherry` intentionally ignores merge commits, so only accept this
  # proof when the remote-only history contains no merges. A branch carrying
  # a merge still falls through to the full-tree/reverse-patch safety checks.
  if ! git rev-list --merges "main..$remote_ref" | grep -q .; then
    cherry_output=$(git cherry main "$remote_ref")
    if [ -n "$cherry_output" ] && ! grep -q '^+' <<<"$cherry_output"; then
      old_main=$(git rev-parse main)
      main_tree=$(git rev-parse 'main^{tree}')
      reconciled_main=$(
        printf 'Reconcile %s before deployment push\n\nEvery remote-only commit is patch-equivalent to work already on main; keep the current main tree unchanged.\n' \
          "origin/$branch" |
          GIT_AUTHOR_NAME="$WORKFLOW_GIT_NAME" \
          GIT_AUTHOR_EMAIL="$WORKFLOW_GIT_EMAIL" \
          GIT_COMMITTER_NAME="$WORKFLOW_GIT_NAME" \
          GIT_COMMITTER_EMAIL="$WORKFLOW_GIT_EMAIL" \
          git commit-tree "$main_tree" -p "$old_main" -p "$remote_ref"
      )
      git update-ref refs/heads/main "$reconciled_main" "$old_main"
      echo "Reconciled origin/$branch: every remote-only commit is patch-equivalent to work already on main."
      return
    fi
  fi

  patch_file=$(mktemp)
  index_file=$(mktemp)
  TEMP_FILES+=("$patch_file" "$index_file")
  rm -f "$index_file"

  # Compare only committed main, not the user's working tree or index. Reverse
  # application proves the remote branch's net changes are already in main.
  git diff --binary --full-index "$base" "$remote_ref" > "$patch_file"
  GIT_INDEX_FILE="$index_file" git read-tree main
  if [ -s "$patch_file" ] && \
     ! GIT_INDEX_FILE="$index_file" git apply --cached --check --reverse "$patch_file"; then
    echo "ERROR: origin/$branch contains remote-only changes that are not already in main."
    echo "Refusing to force-push or discard them. Manual review is required."
    echo
    echo "Remote-only commits:"
    git log --oneline "main..$remote_ref"
    echo
    echo "Remote branch changes since the common ancestor:"
    git diff --stat "$base" "$remote_ref"
    exit 1
  fi

  old_main=$(git rev-parse main)
  main_tree=$(git rev-parse 'main^{tree}')
  reconciled_main=$(
    printf 'Reconcile %s before deployment push\n\nRemote-only changes were verified as already present in main; keep the main tree unchanged.\n' \
      "origin/$branch" |
      GIT_AUTHOR_NAME="$WORKFLOW_GIT_NAME" \
      GIT_AUTHOR_EMAIL="$WORKFLOW_GIT_EMAIL" \
      GIT_COMMITTER_NAME="$WORKFLOW_GIT_NAME" \
      GIT_COMMITTER_EMAIL="$WORKFLOW_GIT_EMAIL" \
      git commit-tree "$main_tree" -p "$old_main" -p "$remote_ref"
  )
  git update-ref refs/heads/main "$reconciled_main" "$old_main"
  echo "Reconciled equivalent origin/$branch history without changing the main tree."
}

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "NOTE: working tree has uncommitted changes; they are NOT included (only committed work on main is pushed)."
fi

echo "Fetching origin/$TARGET and origin/$MIRROR..."
fetch_branch "$TARGET"
fetch_branch "$MIRROR"

reconcile_equivalent_remote_history "$TARGET"
reconcile_equivalent_remote_history "$MIRROR"

HEAD_SHA=$(git rev-parse main)
echo "Pushing main ($HEAD_SHA) -> origin/$TARGET and origin/$MIRROR"

# GitHub supports atomic pushes. This prevents the target from updating while
# the mirror fails (or vice versa), which otherwise leaves them out of sync.
GIT_TERMINAL_PROMPT=0 git push --atomic "$REMOTE" \
  "$HEAD_SHA:refs/heads/$TARGET" \
  "$HEAD_SHA:refs/heads/$MIRROR"

echo "Done. $TARGET and $MIRROR are now at $HEAD_SHA."
flock -u 9
echo "This window will stay open so you can read the output; close/stop it when done."
# Keep output visible; workflow consoles close fast otherwise.
sleep 5
