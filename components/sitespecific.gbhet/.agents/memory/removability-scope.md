---
name: GBHET removability scope
description: Approved source-removal boundary and preservation of the GBHET umbrella.
---
GBHET extraction means full source removability, not just relocation or disabled-component behavior. Preserve the umbrella alongside Legal, Pension, and Shifts as four component directories. They may require installation or removal together.

**Why:** The owner explicitly requires an application that functions with the GBHET directories entirely absent, with no GBHET-specific references left in retained code, and approved preserving the umbrella rather than reducing the set to exactly three components.

**How to apply:** Keep site-specific implementation and declarations inside their owning directories, use generic host extension mechanisms, and verify complete startup after physical source removal. Preserve existing identifiers and stored data; source removal is not authorization to drop data.

Databases older than core migration 1013 must complete the existing upgrade with this component family installed before source removal. Fresh databases, current databases, and the colliding migration-1115 lineage remain supported without the family.

**Why:** The owner approved this prerequisite because legacy account assignments require component-owned migration knowledge before the old charge table is replaced.

**How to apply:** Do not promise removal-first upgrades for pre-1013 databases or discard their unconverted configurations.
