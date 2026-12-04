---
name: Deployment environment authority
description: Deployment families obtain container variables from different authorities.
---

Identify the actual release provider before changing deployment variables.
Provider-managed services and CI-managed services do not share an environment
configuration path merely because they build the same application image.

**Why:** A runbook copied from another deployment family can direct an operator
to a variable source that the actual release process never reads.

**How to apply:** Inspect the current provider or deployment branch. The separate
Freeman CI pipeline uses GitHub Environment `APP_*` variables and secrets with
replace semantics; its advertised `deploy/env.<env>.json` source was not
implemented. Do not assume a repository declaration changes a deployed service.
Keep site-specific values out of the shared Docker runtime defaults and verify
the effective source in the application's boot report.
