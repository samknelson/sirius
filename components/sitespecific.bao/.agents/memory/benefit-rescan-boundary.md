---
name: Benefit rescan ownership
description: Why owned rescan sources extend the common drainer rather than start a separate processing group.
---

Keep automatic benefit rescans on the existing common drainer and rate-capped
per-worker path. Contribute owned source identities through the existing alter
framework; do not create a separate source registry or component-local drainer.

**Why:** The owner approved this boundary to preserve queued source identities,
manual-run filtering, shared processing order and immediate-scan limits during
extraction.

**How to apply:** Own the business event listener and its source identifiers
locally. Core keeps only universal queue mechanics; disabled components no
longer contribute their automatic source groups.
