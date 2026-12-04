---
name: Wizard framework decisions
description: Index of wizard integration lessons and the product boundary for bulk entry points.
---

BAO Exemptions is a population-wide upload and starts under the Workers menu,
not on an individual worker profile. Use the existing menu plugin system.

**Why:** The user explicitly corrected the worker-profile launcher: uploading
many workers should not begin by choosing a single worker.

**How to apply:** Keep the bulk launch independent of worker context. Individual
worker exemption pages remain places to review and correct that worker's grants.

Related framework decisions:

- [Plugin migration](wizard-plugin-migration.md): enumerating surfaces merge both registries.
- [Read-only database flag](wizard-plugin-readonly-db-flag.md): the flag belongs on the plugin wrapper.
- [Create versus run steps](wizard-create-run-step-preset.md): do not preset run progress.
- [Advancing steps](wizard-advance-via-navigate.md): use navigation rather than a currentStep patch.
