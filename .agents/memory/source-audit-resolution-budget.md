---
name: Source audit resolution budget
description: Why source-only architecture scans must bound their parsed dependency closure
---

Keep cross-file resolution targeted and measure peak memory as well as elapsed
time before broadening a source-only check that runs in architecture lint.

**Why:** During the route-consumer audit, resolving every call/property eagerly
pulled unrelated storage and component barrels into the parser's retained AST
closure. Not executing application modules prevents side effects, but does not
make broad static resolution cheap.

**How to apply:** Resolve known registration and request/navigation mechanisms
first, lazily load constants/helpers, and bucket matching candidates before
comparing paths. If adding vocabulary filters or depth limits, retain excluded
sources and unresolved evidence explicitly; performance limits must not become
false claims that there are no routes or consumers.
