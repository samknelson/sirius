---
name: S1 merge follow ownership
description: How S2 replays S1 worker merges and why merged-away workers never become deleted_in_s1 findings.
---
The worker-merges sync step owns every worker named as the removed side of a staged S1 merge log or manual CSV row; the contacts-workers deletion sweep excludes them (even before replay, and even when the replay is rejected).

**Why:** the sweep runs before the merge step in the same sync, so without the exclusion the replay run itself would still emit deleted_in_s1; a blocked/unmapped merge stays visible as the step's reject instead.

**How to apply:**
- Chains resolve only because the engine repoints id_map rows of the removed worker onto the survivor; never rewrite or delete those mappings elsewhere.
- Report-only (no writes, not even the replay table) until the profile setting workerMerges.live is turned on in a reviewed commit; --dry-run always wins.
- Hazard not handled: a merged-away worker still present in staging would be reconciled by contacts-workers onto the survivor via the repointed mapping (fingerprint fast path usually skips it).
- The Sirius ID ownership preflight treats a retained worker mapping as a proven merge alias only when its replay is done AND S1 no longer stages that worker; otherwise the survivor has two mappings and contacts-workers stops (fail closed).
- Any new FK to workers/contacts (e.g. the duplicate-match tables) needs a merge catalog rule, or the engine blocks every merge — and replay reports it only as an allowed merge_blocked.
