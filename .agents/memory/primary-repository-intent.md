---
name: Primary repository intent
description: Intended primary repository and separation from the Freeman deployment remote.
---

The user explicitly identifies `samknelson/sirius` as the intended primary repository for `origin`. This supersedes the earlier instruction to use `samknelson/grievance`.

**Why:** During a repository investigation, the user corrected the origin destination to Sirius. Do not restore the older grievance-repository destination based on historical instructions.

**How to apply:** Verify the current and intended destinations before changing Git configuration. The existing branch policy still applies: main goes only to origin; selected deployment branches go to the secondary remote.

**Never push to the `freeman` remote:** You may commit to Freeman branches locally when requested, but never push to the `freeman` repository (`Freeman-DevOps-Organization/fm-application-fls`). The owner always pushes to `freeman` manually.
