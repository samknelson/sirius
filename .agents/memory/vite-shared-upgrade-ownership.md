---
name: Shared Vite upgrade ownership
description: Non-obvious ws listener interference and proxy-specific HMR verification.
---

When sharing an HTTP server with Vite, a ws server's `path` option is not a passive routing filter: the automatic upgrade listener returns HTTP 400 for a different path before another listener can accept it.

**Why:** This caused development HMR failures independently of the Node runtime upgrade. An invalid localhost fallback was a secondary symptom, not proof of a Node regression.

**How to apply:** The application notification socket deliberately claims only `/ws` in every environment; origin refusal must not touch another listener's paths. Preserve configured HMR options when supplying middleware-mode server options. Verify the actual proxied browser receives a 101 and a rendered hot update, not merely that the HTTP page loads.

The notification socket requires the canonical PUBLIC_URL Origin even from
non-browser clients; missing Origin is not a machine-client exemption.

**Why:** Session cookies authorize this socket, so exemptions based on missing
browser headers would bypass the cross-origin boundary. Non-browser clients
can supply Origin but must still authenticate independently with their session.

**How to apply:** Keep machine integrations on independently authenticated web
services, or require explicit canonical Origin plus a session on `/ws`.

A localhost screenshot does not exercise the Replit proxy's TLS/port behavior.

**Why:** With Replit's configured wss/443 HMR endpoint, direct HTTP localhost capture can show connection refusal even though the proxied HTTPS browser connects and hot-updates correctly.

**How to apply:** Use a browser visiting the development domain for HMR checks; use the screenshot only for visual rendering. Revert temporary client edits and observe their reversal without a document reload.

Vite's development logger must never terminate the application just because it receives an error.

**Why:** After the Vite 8 upgrade, browser console errors were forwarded to the server logger. A pre-existing exit-on-error logger turned QuickSearch's missing accessible dialog title into a full preview shutdown.

**How to apply:** Keep errors visible in logs and overlays without exiting from logging callbacks. Verify browser-console error forwarding does not stop the server when upgrading the development toolchain.

Lazy-import failures can name a healthy page when its optimized dependencies are unavailable.

**Why:** A running development server returned the dashboard module successfully while React dependency URLs returned 504; its on-disk dependency cache was absent.

**How to apply:** Inspect failed dependency requests through the proxy before changing the named page. Do not remove Vite's dependency cache while the server is running.

Independent Vite verification servers must use a separate cache directory and
disable dependency discovery when they only exercise middleware.

**Why:** A standalone filesystem-denial probe reused the application's default
optimization cache and caused the live preview to return 504 Outdated Optimize
Dep responses. Sharing a source root does not isolate Vite's disk state.

**How to apply:** Put a probe cache under the approved scratch cache directory;
never rebuild or replace the running app's dependency cache from another server.

Public development modules must not renew authenticated application sessions.

**Why:** Browsers send the same session cookie with hundreds of Vite module requests. Treating every module as account activity serialized database session writes and flooded session-save events; the history listener itself was not recursive.

**How to apply:** Keep public GET/HEAD module serving before session/Passport work but after inbound maintenance guards. Limit this to development's reserved asset namespaces; never infer public access from a filename extension or bypass authentication for API routes, documents, or write methods.
