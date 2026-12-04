---
name: Optional container browser
description: Owner's scope boundary for Chromium in Docker PDF support
---

Keep browser installation opt-in through a derived image, not in the ordinary
universal, root or site-specific production recipes.

**Why:** The owner explicitly requested PDF-capable Docker support without
adding Chromium's footprint to every production image. Normal invoice and
client-side PDF generation do not justify installing a server browser.

**How to apply:** Preserve that boundary when changing Docker recipes or
browser-backed PDF features. Consult `docs/docker-pdf.md` for supported
platforms, verification and operator configuration.
