---
name: Worker list sensitive filters
description: How to keep sensitive worker lookup inputs out of browser and server observability surfaces.
---

**Rule:** A sensitive worker-list filter must travel in a request body only. Never put its raw value, encoded value, or reversible representation in a URL or client query-cache key. Use an opaque per-page generation to invalidate the cache when an applied sensitive value changes; keep ordinary filters shared between the list, all-matching selection, and export.

**Why:** URL-based list filters appear in browser history and access logs; query-cache keys are also inspectable and may persist between page visits. The normal list search intentionally permits partial matches for names and IDs, which is not safe for SSNs.

**How to apply:** When adding another sensitive filter, give all three result paths an authorized body-based form; reject attempts to pass that filter to legacy GET routes. Validate before reading data, and keep response rows and search-specific exports free of the matched secret.

**Rule:** Worker-export sensitive opt-in covers system historical/reported SSNs and tax IDs as well as the current SSN. An applied SSN search suppresses all of them, even with explicit export consent. Export selection stays staff-owned; the additional SSN permission remains specific to searching.

**Why:** The destination's system ID types were absent from the source handoff. Treating “all configured identifiers” as ordinary Identity would defeat the approved opt-in boundary.

**How to apply:** Preserve this distinction when adapting future identifier/export handoffs; do not infer export consent from list visibility or add a new permission model.