---
name: Isolated source verification
description: Architecture lint in a temporary source copy needs its own usable Git context.
---
A throwaway source copy used for architecture validation needs an independent,
initialized Git snapshot, including a valid HEAD.

**Why:** Project checks enumerate files through Git and inspect branch state.
A copy nested below an ignored artifacts directory can inherit the outer
repository and produce an empty scan; an unborn local branch still cannot
satisfy checks that inspect HEAD. Neither failure demonstrates an application
defect or a passing removal check.

**How to apply:** Establish the isolated copy's Git context before validation,
keep its generated output excluded from the real repository, and use separate
databases and synthetic credentials for full-startup removal checks.

When stripping inherited environment variables for isolated checks, retain
`XDG_CONFIG_HOME` along with `PATH` and `HOME`.

**Why:** The environment's Nix `npx` wrapper requires `XDG_CONFIG_HOME`; omitting
it makes every child architecture check fail before application code executes.

**How to apply:** Supply only the minimal tool environment and synthetic runtime
configuration. A missing tool environment is not evidence of a source-removal
failure.

For synthetic-schema fixtures, the installed drizzle-kit API needs its
CommonJS entry point under Node 24; do not assume its ESM wrapper works.
Its CLI's config evaluator also cannot safely evaluate the application's
discovery imports that use `import.meta.dirname`.

**Why:** The API ESM wrapper performs unsupported dynamic `require("fs")`,
while CLI config evaluation can erase `import.meta` through CJS conversion.
These are harness/dependency interoperability failures, not removal defects.

**How to apply:** Inspect the installed API declarations and load that API
with `createRequire(import.meta.url)` in the disposable fixture harness.
Import the application's schema normally through the ESM/TypeScript loader;
keep this workaround out of application startup and production code.

Disposable local PostgreSQL fixtures need an explicit writable socket directory
and a connection URL with `sslmode=disable`.

**Why:** This container lacks PostgreSQL's default `/run/postgresql` socket
directory, and production-mode connections otherwise request TLS that the
synthetic local server does not provide.

**How to apply:** Pass the fixture directory as PostgreSQL's socket directory
and explicitly disable TLS only on its loopback-only synthetic connection.

## Restricting an isolated Vitest run

Replace the inherited `test.include` array explicitly when deriving a focused
configuration. Do not merge it through Vite/Vitest `mergeConfig`.

**Why:** Config merging concatenates include arrays; a task-only verification
can accidentally start the default repository-wide suite.

**How to apply:** Spread the base configuration and test options, then assign
the narrow include list last. Check the reported files before treating a run
as isolated.

## Source-only TypeScript consumer analysis

Load standard ES declarations even when intentionally excluding application
dependencies, and compare generic members by their shared declarations as
well as their instantiated symbols.

**Why:** Without ES utility types, `ReturnType`-composed component contracts
silently become opaque. Generic instantiations can have distinct member symbols
despite sharing one declared contract. Either issue can manufacture false
unused-method findings while parsing appears successful.

**How to apply:** Keep cheap probes for singleton construction, ReturnType-based
component contracts and generic dispatch alongside ordinary alias checks.
Missing binding coverage is uncertainty, never evidence that removal is safe.
