---
name: Web-service capture opt-in
description: Owner's deployment and activation constraints for temporary full web-service diagnostics.
---

Full web-service capture needs a separate Debug-owned oneoff configuration that
starts disabled. Enabling Debug alone must never turn capture on.

**Why:** The owner has sites that already enable Debug for other tools and
explicitly rejected logging all traffic on those sites automatically.

**How to apply:** Keep capture opt-in independent from other Debug tools.
Disabling its configuration must stop capture of subsequent exchanges without
requiring Debug itself to be disabled. Captured payloads are private diagnostics,
not entity history or shared events; failures must not change API behavior.
