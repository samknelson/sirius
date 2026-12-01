---
name: Sheet unlock reason ownership
description: Owner's advisory workflow boundary for recording reasons when leaving Scheduled.
---

Unlock reasons are an advisory workflow: validate the required reason before
changing status, then attach it as an entity note after the change succeeds.
Keep this orchestration at the route level, not in sheet storage, and do not
require a transaction spanning both writes.

**Why:** The owner explicitly does not want this treated as a data-integrity
invariant or as a reason to make sheet storage responsible for notes.

**How to apply:** Preserve a completed status change if the subsequent note
write fails and tell the person that the note was not saved. The workflow is
optional, controlled by a configured note type for unlocking sheets.
