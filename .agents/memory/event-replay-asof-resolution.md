---
name: Event-driven case creation must resolve people as-of the event date
description: Listeners that fan out per covered person must use as-of lookups, not "current active" state.
---

Rule: when an event listener creates records for people affected by a past-dated event, resolve the affected set **as-of the event's effective date**, never via the "current active" lookup.

**Why:** rescans, backfills, and delayed processing replay historical events; a current-state lookup can notify or create records for today's related people while missing the people affected at the time.

**How to apply:** any `eventBus.on` handler whose payload carries a month/year or effective date and which enumerates related people (elections, relations, memberships) should thread that date into an as-of storage method. Also: qualification guards should require a positive trigger (at least one qualifying reason), not just "no disqualifying reason".
