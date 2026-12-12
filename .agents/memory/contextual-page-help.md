---
name: Contextual audience-aware page help
description: Single-guide resolution rules, audience precedence, wizard typing, and local DB preservation for in-app help
---

Page help resolves at most one built-in guide per authenticated page using `(wizardTier, patternScore, audienceTier)` and flags ties as `ambiguous: true` instead of picking alphabetically.

**Why:** Additive path-only matching stacked unrelated banners (e.g. EDI, enrollment, care incentives, exemptions, and shared-runner help all on `/wizards/:id`) and exposed admin/staff instructions to workers.

**How to apply:**
- Derive effective audience server-side from verified effective-user permissions (respecting masquerade) in strict order: `admin → staff → employer → worker → general`. Once selected, allow only exact audience or `general` — never fall back across unrelated audiences. Enforce the same filter on non-admin `GET /api/helps` and `GET /api/helps/:id`.
- Built-in entries default to segment-bounded matching (`matchMode: "segment"`, `%` = `[^/]+`); local DB rows retain PostgreSQL `LIKE` semantics, are never auto-mutated, and render in the **Organization Procedures** section of the same Help dialog.
- Scope wizard-specific guides with `wizardTypes` (checked against authorized persisted `wizard.type`); `system:shared-wizard-runner` is `wizardFallback: true`. Never bind type-specific help to `/wizards/%` without `wizardTypes`.
- Authoring rule: inspect and update the existing page/audience/context owner first; embed shared snippets inside canonical owners rather than adding a colliding standalone entry.
