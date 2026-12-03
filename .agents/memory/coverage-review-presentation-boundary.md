---
name: Coverage review presentation boundary
description: Approval scope for simplifying historical notices on Coverage sources.
---
The user approved collapsing historical EDI conflicts, not removing their evidence or weakening the conflict rule.

**Why:** These earlier competing records do not change membership or start dates under the exclusion rule, but the strict rule must still refuse them.

**How to apply:** Keep presentation-only simplification separate from policy changes. Preserve full saved evidence and downloads; do not interpret the informational section as approval to discard historical conflicts.

**Case link policy (user-corrected after an over-broad link expansion):** in EDI Coverage sources entries — and retained manual-decision details — only the heading person name, coverage record IDs, and the named other person of a dependent source are links. Benefit, employer, relationship, person-ID and subscriber-worker-ID values stay plain text; no redundant own-coverage identity line.
**Why:** the user found every-entity linking noisy; the shared renderer serves all carriers, so differences between carrier runs came from which lists held data, not carrier code.
**How to apply:** do not re-expand links per carrier; the Conflicting Coverage report keeps its own separate name link.
