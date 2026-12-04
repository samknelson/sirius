---
name: Recovery source isolation
description: Preserving unfinished work and identifying a safe release base during a production incident.
---

Preserve the complete working tree, including new files and deletions, before changing source for emergency recovery. Treat the latest Git commit as potentially unfinished, not automatically a release candidate. Keep recovery candidates separate from the active workspace.

**Why:** Automatic checkpoints can commit portions of an unfinished refactor. Saving only uncommitted changes or selecting the latest commit does not isolate that refactor. A commit near a publishing timestamp is only a candidate, not proof of the deployed source.

**How to apply:** Verify the saved reference and tree before claiming preservation; identify the actual released source where possible and check database compatibility before recommending a recovery publish. A local safety reference preserves source in this project, not an independent disaster-recovery backup. Retained recovery worktrees belong in ignored `scratch/`.

An alternate Git index avoids altering the normal staging area, but it does not bypass Replit's Git-write guard. Guard rejection means the snapshot has not succeeded; verify the final reference rather than relying on the attempted command.
