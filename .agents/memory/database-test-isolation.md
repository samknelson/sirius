---
name: Database test isolation
description: Use a dedicated schema for integration-test tables so interrupted tests cannot block application startup.
---

Real-database integration tests must put scratch tables in their own schema, not the application's public schema, and remove that schema afterward.

**Why:** A forcibly interrupted test can miss cleanup. The startup drift gate correctly refuses unknown public tables, so abandoned fixtures can prevent the application from starting.

**How to apply:** Give each test process a distinct schema and scope every fixture query to it. Never disable the drift gate to accommodate fixtures. Remember that pg Pool.connect supports both promise and callback callers when instrumenting it; a promise-only replacement can hang pool.query.

Subprocess integration tests need an explicit private database target too.
Parent-process module mocks do not carry into an operational CLI.

**Why:** Inheriting the workspace environment can send a child process to the
real database even while its parent test uses a mocked private pool.

**How to apply:** Validate the private fixture identity before setup or cleanup,
pass only the necessary clean child environment, and use a temporary working
directory so local environment files cannot restore workspace credentials.

A clean production-format smoke process also needs self-contained startup
configuration rather than the workspace's login-provider defaults.

**Why:** Removing inherited credentials can expose an unrelated provider's
default and fail startup after the schema checks have already passed.

**How to apply:** Explicitly choose local authentication and opt in to empty-DB
bootstrap only for the newly created private cluster. Authenticated requests
must still supply the configured same-origin provenance; never weaken the
application's authentication or request guards for a smoke check.
