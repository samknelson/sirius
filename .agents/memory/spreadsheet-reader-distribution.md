---
name: Spreadsheet reader distribution
description: Why spreadsheet readers use the official vendor distribution instead of legacy npm releases
---
Use the official, version-pinned SheetJS CE distribution when updating this
reader; verify the vendor's current advisory coverage and retain attribution.
Do not substitute a legacy npm version merely to remove the external tarball.

**Why:** The npm `xlsx` release line stopped before the vendor's prototype
pollution and ReDoS fixes. A blind registry upgrade cannot deliver those fixes.
The vendor's official CE distribution preserves XLS compatibility and existing
identifier/date semantics without requiring two different parsing libraries.

**How to apply:** Recheck official releases, license, advisories and integrity
when changing the distribution. Keep the security gate's exception exact rather
than approving the whole CDN. Parser isolation remains necessary even with
known advisory fixes; a patched library is not a resource budget.
