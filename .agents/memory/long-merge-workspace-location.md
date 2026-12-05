---
name: Long merge copies must live in the workspace
description: where to keep an isolated clone/worktree for multi-session merges so a sandbox restart doesn't erase it
---
Keep isolated merge or rehearsal copies (clones, worktrees) under the workspace,
inside the existing `scratch/`, and commit progress inside them often. Do not
introduce another root directory. The owner's newer tracked-working-files policy
is in `working-review-documents.md`; do not stage a nested repository's internals
or mistake a Git link for retention of its unique working files.

**Why:** on 2026-12-03 a sandbox restart wiped `/tmp`, destroying a long-running feature-to-main
merge copy that held several sessions of conflict resolution and fixes. Only
notes in `scratch/` survived.

**How to apply:** any work expected to span more than one session or to be
reported before landing — create it inside the workspace, never `/tmp`.

Before retiring a clone, inspect its ignored outputs separately even when its
source is clean and already merged. Preserve unique user evidence as tracked
scratch files before deleting the copy.

**Why:** a clean merge rehearsal still held ignored verification captures that
would otherwise have been discarded with its regenerable dependencies.

After a rebase changes retention rules, reconcile physical working copies with
main's recorded moves before staging everything. A previously ignored clean
ancestor copy must not become newly tracked application source.

**Why:** stale copies can be staged again even though main already retained their
evidence elsewhere. This can also register nested artifacts automatically and
make deployment-file checks treat archived recipes as active recipes.

**How to apply:** verify canonical copies by checksum and source copies against
their ancestor, preserve unique evidence, and use narrow technical exceptions
for disposable copies rather than restoring blanket scratch ignores.
