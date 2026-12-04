---
name: Working review documents
description: Why long-report delivery requires a verified main-workspace scratch copy.
---

The owner relies on long reports as working inputs for later decisions. Their retention requirements are in `replit.md` under **Retained working documents**, including the required main-workspace copy.

**Why:** This failure recurred: an isolated dependency audit published Library metadata, but its ignored report and evidence inventory were absent from the main workspace. The later review could not read the report. The owner explicitly repeated that long reports must be written into `scratch/` and kept there. Saving to isolated scratch did not satisfy that requirement. Stronger instructions alone then failed to prevent the same delivery failure for a security assessment: retention needs an actual content-transfer mechanism, not just a directory convention.

**How to apply:** Treat report transfer and read-back in the main workspace as a delivery requirement, not an optional follow-up after an isolated task finishes. Follow the retention rules in `replit.md`; do not mistake a Library entry or merge of attachment metadata for transfer of the file contents.
