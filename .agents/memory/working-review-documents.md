---
name: Working review documents
description: Owner chose one tracked scratch directory after repeated isolated-report losses.
---

**Rule:** The owner explicitly replaced the no-reports-in-Git policy on 2026-12-04: use the existing `scratch/` as the ONE home for temporary, non-public and development working material, retain working contents in Git so isolated tasks transfer the actual files, and ask explicitly before creating any new root directory for scratch/temporary work. This supersedes older advice to keep reports Git-ignored.

**Documentation retention:** The owner explicitly rejected a wholesale move of
`docs/` into scratch: "We shouldn't have moved /docs. Move it back. Then continue."
The later documentation cleanup deliberately allows purpose-based organization
inside docs and curated dated assessments in `docs/audits/`, distinct from
unfinished/internal working reports in scratch. Retain audit evidence bundles;
do not reclassify all audits as disposable working output.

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

**Large scanner results:** Save each normalized scanner result directly to its
retained archive before retaining or logging combined results in the execution
notebook. Avoid accumulating raw security-scan payloads in top-level variables.

**Why:** A combined scan of this repository exceeded the notebook's 32 MiB
memory limit and reset its variables. Committed starter files survived, but the
unsaved payload had to be regenerated. An incomplete retry is a coverage gap,
never evidence of a clean scan.

**How to apply:** Use local callback variables, immediately write the minimal
complete evidence needed, and checkpoint it. Do not rely on notebook state as
the only copy during long reviews.

**Empty upload intake:** A fresh task workspace can contain an empty platform upload directory even without any chat attachments.
**Why:** The working-files gate reports new uploads on directory presence alone; Git status cannot show an empty directory.
**How to apply:** Check for hidden entries too. Run the project's normal upload retention command even for an empty intake; in that case there is nothing to stage.
