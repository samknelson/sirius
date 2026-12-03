---
name: BAO removal and data protection
description: Owner-approved boundary for protections when BAO is disabled or removed.
---

Disabling BAO or removing its source does not require preserving BAO-only
data-protection rules. If protection exists only through BAO logic, that
protection may disappear with BAO. Do not add generic persisted protection/ownership
metadata or a legacy-record adoption migration just to retain those rules
after disablement or removal.

**Why:** The owner says a BAO-enabled database is unlikely to lose BAO source,
and explicitly does not require BAO-only protections to survive if it does.
The owner also explicitly confirmed the same rule for installed-but-disabled BAO.

**How to apply:** Keep core's independent safety rules intact; this exception
does not authorize dropping retained data or weakening BAO's installed,
enabled behavior. BAO-specific protection hooks should participate only
while BAO is enabled.
