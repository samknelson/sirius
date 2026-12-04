---
name: Migration system-zone pin
description: The Fund's fixed timezone authority for imported historical timestamps.
---

Every writing migration process must use `America/Los_Angeles`, aligned with the
target application's effective timezone. There is no override to bypass this
contract, and aliases such as `US/Pacific` are intentionally rejected.

**Why:** The Fund froze this zone from rehearsal through production. Naive target
timestamps represent wall clock in that zone; a UTC loader silently shifts
imported instants by seven or eight hours. Changing authority later would
reinterpret stored history without a data migration.

**How to apply:** Verify process and target timezone authority before writes.
Preserve date-only values as dates, distinguish UTC source instants from naive
target read-backs, and use the pinned zone for fund-period boundaries. Imported
user timezone fields are historical data, never the loader's clock authority.
