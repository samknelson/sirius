---
name: Payment reconciliation ownership
description: Why a payment save must not reconcile both inline and through its saved event
---

A payment save has one billing owner. When a route awaits reconciliation to
return notifications, its saved event is observational for billing, not another
instruction to execute. Event-only saves still need their normal consumer.

**Why:** invoking the same plugins inline and from a fire-and-forget event can
race on the same missing allocation entry. Sequential idempotency checks do not
prove concurrent safety. A lock around the saving route does not serialize an
independent event consumer.

**How to apply:** keep receipt edits and awaited reconciliation serialized
together; publish observational events after commit, outside the old ambient
transaction. Preserve event-only consumers without adding a second execution
for saves already handled inline.

Apply the same ownership rule to hours and scheduled billing: a supported
trigger does not imply that a generic domain-event subscriber should exist.
Do not keep a broad dormant registrar as a compatibility path for tests.

**Why:** tests that enable consumers absent from real startup can falsely
promise event-only billing support and leave a dangerous future startup option.

**How to apply:** verify the actual production owner, make tests register only
that owner, and prove overlapping notifications cannot start a second execution
while the first is pending. Do not infer safety from sequential replay.
