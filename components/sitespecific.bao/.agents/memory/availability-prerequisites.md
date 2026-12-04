---
name: BAO availability prerequisites
description: Owner decision on Facilities and Elections availability, including retained disabled data
---

BAO requires both Facilities and Trust Elections to be installed and enabled.
Neither integration is an optional retained-data exception, even when the
provider's existing tables could still be read.

**Why:** The owner explicitly chose “Required and enabled” for both providers
after reviewing the deliberate disabled-Facilities alias, optional geographic
criterion, and election-backed coverage/billing consumers.

**How to apply:** Use the shared component dependency contract across BAO,
including facility options, geographic validation/evaluation and COBRA
lifecycle evaluation. Do not reintroduce an alias that exposes disabled facility
data. Distinguish absent source (invalid build), fresh disabled providers with
no tables, and disabled providers with retained data; the latter two are both
unavailable prerequisites. Do not auto-enable settings or delete retained data.
