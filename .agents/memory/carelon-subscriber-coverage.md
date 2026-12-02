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

**Related S1 source fact (user, 2026-12-02):** a benefit record whose
subscriber and worker are the same contact is the subscriber's own coverage,
even if it carries a relationship reference that no longer exists in S1. The
T17 loader treats an unmapped reference on such a record as own coverage; a
dangling reference with a different worker stays rejected. A subscriber that
looks missing from staging can be this loader rule, not missing source data.
