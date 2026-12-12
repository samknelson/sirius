---
name: Mask Mode screen-only approval boundary
description: The approved screen-only scope supersedes the historical strict training-view contract.
---

The user explicitly approved **screen-only masking** in the normal Sirius
application, superseding the earlier strict de-identification policy and
refusal-based training view. Only the original active administrator may
toggle the preference for their login. Normal effective-actor authorization
must remain unchanged.

**Why:** The user chose lightweight deterministic first-character-plus-asterisks
presentation and explicitly accepted real data in responses, browser memory,
caches and storage. The older strict-view guarantees are historical, not
current product requirements.

**How to apply:** Keep masking at semantic structured personal displays,
separate from canonical state. Do not restore API/socket refusals, generated
identities, aliases, sample-view substitution or forced sign-outs as masking.
Downloads, copied underlying values, public links and external sites are
outside the protection claim. Do not claim HIPAA certification, Safe Harbor
or Expert Determination.

Notes, documents/files, photographs, message bodies, templates and their
previews remain untouched even when personal information appears in them.
Disabling the component ends screen masking, not login sessions, and requires
a visible warning before the action.

**Why:** These exclusions and the change from forced session revocation were
part of the user's explicit replacement scope, not compromises to reinstate
strict protection later.

**How to apply:** Leave excluded content and original exports/clipboard
behavior alone. Preserve legacy-session recovery, normal authorized actions
and the user's explicit display-only limitations in guidance.

Structured worker identity supplied by component case views and worker labels
on ledger rows are included; case narratives remain excluded.
Do not treat polymorphic organization labels as personal names.

**Why:** The user explicitly expanded the earlier case exclusion to include
structured worker identity, not the case's unstructured content.

**How to apply:** Classify the displayed identity by its person/entity type,
not by whether the containing page is a case or ledger screen. Preserve
organization names and identifier fallbacks.

State sync is event-driven, never polled: checks run at start, on identity
change (sign-in/out, masquerade), on cross-tab BroadcastChannel or server
socket invalidation (component enable/disable), and when a long-hidden tab
returns. A failed check keeps the last confirmed state and retries quietly.

**Why:** 5-second polling with no retry turned every slow response, restart or
laptop wake into a red "not confirmed" alarm, even on the sign-in page.

**How to apply:** Never show content unmasked because a check failed (last
confirmed ON stays ON; never-confirmed signed-in + component on = masked).
Warn only when masking could be wrong on screen or a toggle went unconfirmed;
never for signed-out visitors.
