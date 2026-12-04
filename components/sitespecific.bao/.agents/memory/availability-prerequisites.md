---
name: BAO availability prerequisites
description: Owner decision on Facilities, Elections and Benefit Scan availability, including retained disabled data
---

BAO requires Facilities, Trust Elections and Trust Benefit Scan to be installed
and enabled. None is an optional retained-data exception, even when the
provider's existing tables could still be read.

**Why:** The owner explicitly chose “Required and enabled” for Facilities and Elections
after reviewing the deliberate disabled-Facilities alias, optional geographic
criterion, and election-backed coverage/billing consumers. The owner also chose
requiring Benefit Scan because BAO enqueues rescans and consumes scan history,
rather than supporting a scan-disabled or historical-only mode.

**How to apply:** Use the shared component dependency contract across BAO,
including facility options, geographic validation/evaluation and COBRA
lifecycle evaluation and benefit rescans/history. Require these providers before
upgrading saved BAO-enabled installations; disable BAO and other enabled
dependents before disabling a provider, without an automatic cascade.
Do not reintroduce an alias that exposes disabled facility
data. Distinguish absent source (invalid build), fresh disabled providers with
no tables, and disabled providers with retained data; the latter two are both
unavailable prerequisites. Do not auto-enable settings or delete retained data.
