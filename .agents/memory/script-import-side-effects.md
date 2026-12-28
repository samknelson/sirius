---
name: Script-reachable auth imports
description: Storage code used by migration scripts must not load the auth module; moving such imports can also break Express request types
---

Anything storage calls (directly or lazily) must be importable after alter registration has closed, as it is in the standalone migration scripts. Put shared state in a leaf module; never load the whole auth module from there.

**Why:** a lazy auth import made every S1 account deactivation roll back, only in scripts, and the loader hid the error.

**How to apply:** test storage changes in a script-bootstrap process, not only in the app. When removing or redirecting an import of the auth index, run a typecheck with the TypeScript cache cleared: req.user / req.session typings depend on compile order, so a type-only import of passport / express-session may be needed.
