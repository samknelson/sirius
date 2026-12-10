---
name: Vitest import-time mock lifecycle
description: Import-time assertions, automatic cleanup, and shared-fixture mock hoisting in Vitest 5.
---
Observe import-time side effects after the runner's per-test cleanup, rather than relying on mock call history from static imports.

**Why:** Vitest 5.1.1 defaults `clearMocks` to true. A correctly registered plugin can therefore appear never to have registered when its module was imported during test collection. This is call-history cleanup, not broken application registration.

**How to apply:** For tests asserting registration, reset the module cache and dynamically import the subject in per-test setup, after mock initialization. Keep asserting the actual registrar call and exported plugin identity; do not manually invoke registration, replay saved calls, or disable cleanup globally.

Shared fixture modules must register mocks before the application subject is
imported. Expose hoisted controls through a getter after module initialization,
or a separate export statement, rather than directly exporting the declaration.

**Why:** Vitest's hoisting transform rejects a directly exported hoisted
declaration during collection. Loading the subject before the fixture can also
bind its real dependencies before the mocks exist.

**How to apply:** Import the fixture before the subject in consuming tests, keep
the mock declarations in that fixture, and expose their shared controls through
a getter or separate named export. Do not re-register the generic test cases
when an optional owner's test only needs the shared blocked transport.

Advanced Vitest execution needs reporter initialization before running explicit
specifications obtained from a planning-only instance.

**Why:** In Vitest 5.1.1, creating an instance and globbing specifications does
not initialize the default reporters. Calling the explicit execution API
immediately afterward fails with an undefined reporter state, even though the
plan itself is valid.

**How to apply:** Keep planning free of test collection/fixtures; initialize the
instance with `standalone()` before `runTestSpecifications()`. Verify an actual
execution, not just a dry run, when modifying this integration.
