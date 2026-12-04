---
name: Working review documents
description: Owner chose one tracked scratch directory after repeated isolated-report losses.
---

**Rule:** The owner explicitly replaced the no-reports-in-Git policy on 2026-12-04: use the existing `scratch/` as the ONE home for temporary, non-public and development working material, retain working contents in Git so isolated tasks transfer the actual files, and ask explicitly before creating any new root directory for scratch/temporary work. This supersedes older advice to keep reports Git-ignored.

**Existing docs stay:** The owner explicitly corrected the consolidation scope:
"We shouldn't have moved /docs. Move it back. Then continue." Do not relocate
the existing docs tree as part of working-file cleanup; new working reports
still belong in scratch.

**Security-review exception:** The owner explicitly designated
`docs/audits/security/` for the deep software security assessment, overriding the
earlier scratch location for this review. Retain complete report generations and
sanitized evidence there as ordinary committed Git files; never delete them on
task closure or classify them as disposable generated output.

**Why:** The owner needs to reuse the security report repeatedly after the
isolated agent closes and explicitly repeated that previous losses are
unacceptable.

**How to apply:** Prove committed-file transfer before expensive scanning,
checkpoint findings during the review, verify the complete final archive in a
fresh checkout, and automatically read/check it in main after integration. Keep
the archive out of publishing/public file access, not out of Git.

**Why:** This failure recurred: an isolated dependency audit published Library metadata, but its ignored report and evidence inventory were absent from the main workspace. The later review could not read the report. The owner explicitly repeated that long reports must be written into `scratch/` and kept there. Saving to isolated scratch did not satisfy that requirement. Stronger instructions alone then failed to prevent the same delivery failure for a security assessment: retention needs an actual content-transfer mechanism, not just a directory convention.

**How to apply:** Track the actual working deliverables, not just attachment metadata, and verify main-workspace read-back after task application. Keep scratch excluded from publishing and Docker; Git retention does not imply deployment inclusion. Maintained product documentation remains source, not scratch. Inventory dependencies, nested repositories, caches, credentials and large files before migrating existing material; never use bulk staging to commit secrets or dependency installations.

**Docker policy:** The owner specifically requires both a scratch-local Docker ignore marker and exclusion in EVERY effective Docker ignore variant. Preserve that local protective marker as an intentional exception when centralizing deployment recipes; it is not another maintained build variant.

**Long-review delivery:** Prove report tracking and committed-content read-back before expensive isolated review work, checkpoint findings as work proceeds, and verify the full final report plus evidence in a fresh Git extraction. A task-ready report is not yet verified delivery to main.
