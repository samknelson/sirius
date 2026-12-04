---
name: Database error inspection policy
description: Explicit inspection rather than error mutation; business decisions stay with callers.
---
Inspect database diagnostics explicitly through a shared interface; do not mutate
errors or add compatibility properties to keep old direct-property checks working.
Constraint-specific messages, refusal status codes and retry decisions belong to
the business caller, not the inspection helper.

**Why:** The owner explicitly chose caller migration over a compatibility layer
after Drizzle's query wrappers hid SQLSTATE and constraints under nested causes.
Direct checks silently stopped matching across unrelated business flows.

**How to apply:** Future driver/ORM changes should adjust the shared inspection
contract and verify actual wrapped failures, without changing business decisions.
Do not automatically add message cleaning or log redaction to an ORM upgrade:
the owner explicitly excluded that work from this upgrade.
