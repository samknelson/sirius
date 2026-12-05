# Retained security assessments

These are permanent, Git-tracked audit records, not temporary build output.
Never remove them when closing an agent, integrating a task, or cleaning generated
files. Preserve previous assessments; add a new dated directory for another review.
Attachments and chat summaries are supplementary copies, not the archive.

| Assessment | Reviewed revision | Status |
| --- | --- | --- |
| [2026-12-05 software review](2026-12-05-1fee327877ec/REPORT.md) | `1fee327877ec22238945f018540f6d4ac02eb7b6` | Completed with limitations; remediation not performed |

`retention-index.json` lists the retained assessments. Each assessment has a
checksum manifest. Run `node scripts/dev/check-security-audits.mjs --committed`
to verify both working-tree contents and actual committed Git blobs. Post-merge
setup runs that command automatically before dependency installation.

Keep this archive out of Docker contexts, publishing, and public file access,
**not out of Git**. Evidence must be sanitized before committing.
