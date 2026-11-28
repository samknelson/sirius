---
name: Working review documents
description: Owner's retention and Git-exclusion requirements for cleanup review reports.
---

The owner treats the cross-site cleanup review as a personal working document for deciding code changes, not finished-product documentation. Keep its contents out of Git, including tracked backups or encoded copies. Use a visible, ignored working directory rather than relying on hidden directories.

**Why:** A completed isolated task delivered attachment metadata without a readable report in the main workspace; the owner could not retrieve the original. Renaming the ignored directory does not solve cross-workspace delivery.

**How to apply:** Deliver the complete report in the task's final response as well as its ignored working file and attachment. Explicitly distinguish the execution workspace from the main workspace; never claim ignored files were merged without verifying them there.
