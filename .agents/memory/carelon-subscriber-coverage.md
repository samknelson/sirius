---
name: Carelon subscriber coverage requirement
description: Confirmed business rule distinguishing Carelon reporting from dependent-only billing support.
---

Carelon requires subscriber coverage for dependent coverage. Dependent-only
coverage is not valid for this carrier.

**Why:** The operator explicitly confirmed this on 2026-12-02 when asked
whether a subscriber could waive their own coverage while keeping family
members covered. Support for dependent-only coverage elsewhere in the
application does not authorize it in a Carelon file.

**How to apply:** Investigate why dependent records exist without the
subscriber's coverage. Do not relax the carrier check, invent subscriber
coverage, or delete dependent coverage merely to pass readiness. Establish
the authoritative correction and obtain authorization for operational writes.

**Related source rule (user):** a benefit record whose subscriber and worker
are the same contact is the subscriber's own coverage, even when its
relationship reference no longer exists. A subscriber that looks missing
can be a loader rule, not missing source data.
