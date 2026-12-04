---
name: Long merge copies must live in the workspace
description: where to keep an isolated clone/worktree for multi-session merges so a sandbox restart doesn't erase it
---
Keep isolated merge or rehearsal copies (clones, worktrees) under the workspace,
e.g. a Git worktree in ignored `scratch/`, and commit progress inside it often.

**Why:** on 2026-12-03 a sandbox restart wiped `/tmp`, destroying a long-running feature-to-main
merge copy that held several sessions of conflict resolution and fixes. Only
notes in `scratch/` survived.

**How to apply:** any work expected to span more than one session or to be
reported before landing — create it inside the workspace, never `/tmp`.
