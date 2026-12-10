---
name: Pre-authentication body admission
description: Protocol compatibility and edge assumptions when limiting early request parsing.
---

Keep protocol error presentation as part of the authentication contract when
changing middleware ahead of sessions. Local resource refusals may terminate
input, but a mounted SAML callback's ordinary decoder error must still reach
its handoff-failure presentation using a new, body-free error.

**Why:** Replacing the early parsers with local JSON error responses preserved
assertion validation but silently removed SAML's established sign-in error
redirect. Parser errors themselves can contain the submitted assertion.

**How to apply:** Exercise the existing protocol/session handoff fixtures with
the actual admission middleware, not separate unrestricted test parsers.
Preserve exact signed bytes and distinguish application-side limits from edge
decompression, buffering, pre-authorization time and cross-replica admission.
