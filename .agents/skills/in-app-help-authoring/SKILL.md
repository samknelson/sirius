---
name: in-app-help-authoring
description: Author and verify explicitly requested in-app help in the existing /config/helps framework. Automatic help authoring for feature changes is paused.
---

# In-App Help Authoring

## When to use

Automatic help authoring is paused by the owner. Do not generate help merely
because a feature, screen, action, label, permission, prerequisite, or status
meaning changed. Do not add mandatory help work to ordinary task plans.

Use this skill only when the user explicitly requests creating, editing, or
removing help content. Verify the requested content change, keep its scope
narrow, and do not backfill unrelated screens. Existing help and the help
framework remain enabled; this pause does not authorize deleting other entries.

## Inspect the existing owner first

Every authenticated page shows **zero or one** global help summary and **one**
Help dialog. Never add a second page-level entry merely because a feature
changed.

Before writing any help:
1. Find the existing owner for the affected path, audience, and context
   (search `server/help/system/` or use **Resolution Preview** on
   `/config/helps`).
2. Decide which outcome applies:
   - **Existing help is still sufficient** — record a specific rationale in
     completion notes (for example, a visual adjustment, bug fix, or internal
     refactor that leaves existing guidance accurate).
   - **Update the existing owner** (default) — edit the relevant sentence,
     step, or warning in the existing page/audience/context entry.
   - **Add a new owner** — only when there is no existing owner for that page,
     or when a genuinely distinct audience experience (such as Worker vs Admin
     on a shared page) or distinct persisted wizard type requires its own guide.
     State why a new owner is needed.
3. Do not backfill unrelated screens as part of a feature task.

## Read the behavior before writing

Inspect the delivered page, controls, route, server validation, access policy,
and any component/configuration prerequisites. Cover relevant create, edit,
delete, empty, pending, success, and failure states, not just the happy path.
Use actual UI labels and verified outcomes. Do not describe planned features,
infer permissions from a visible button, or promise immediate processing when
work is queued. Help is guidance, not an authorization mechanism.

## Framework, audiences, and context ownership

- `client/src/components/HelpDisplay.tsx` calls
  `GET /api/helps/lookup?path=<path>` with an actor/masquerade-aware cache key
  and renders **at most one** inline summary banner and **one** Help dialog.
  Dialog state resets automatically on navigation, actor/masquerade changes, or
  guide changes.
- `server/help/resolver.ts` resolves one winning built-in guide using:
  1. **Authorized context** — on wizard routes (`/wizards/:id`,
     `/wizards/bao-exemptions/:id`), the server checks wizard record access via
     `enforceWizardRecordAccess` and reads the persisted `wizard.type`. Entries
     declaring `wizardTypes: [...]` match **only** those authorized wizard
     types. `system:shared-wizard-runner` (`wizardFallback: true`) is used only
     as an explicit fallback when no type-specific guide applies. Never bind
     type-specific behavior to a generic `/wizards/%` entry without
     `wizardTypes`.
  2. **Pattern specificity** — exact literal paths beat segment-bounded
     patterns (`matchMode: "segment"`, the default for built-ins where `%`
     matches one non-empty path segment `[^/]+` and never crosses `/`), which
     beat legacy cross-segment `like` patterns.
  3. **Verified effective-user audience** — derived server-side from the
     effective user's verified permissions (respecting masquerading), never
     from a caller-selected role or URL prefix. Precedence is:
     `admin` → `staff` → `employer` → `worker` → `general`.
     Once the effective audience is selected, only entries targeting that exact
     audience or explicitly `"general"` are eligible — resolution never falls
     back across unrelated audiences (for example, an Admin never sees
     Worker-only instructions, and a Worker never sees Admin-only
     instructions). Non-admin reads of `GET /api/helps` and `GET /api/helps/:id`
     enforce the same audience eligibility.
  4. **Ambiguous ownership** — if two or more built-in entries tie at the same
     highest priority tuple, the resolver flags `ambiguous: true` instead of
     silently picking the first or alphabetical match. Resolve ties by
     consolidating content or narrowing path/audience/wizard scope.
- **Built-in entries** live under `server/help/system/`, import
  `type { SystemHelpEntry } from "./index"`, and register in
  `server/help/system/index.ts` with a unique, stable `system:<name>` ID. Keep
  the ID when revising wording or paths. For shared formatting or branding
  notes reused across several pages, export a reusable HTML string snippet and
  embed it inside each canonical page owner rather than registering a colliding
  standalone banner.
- **Database help** (`server/storage/helps.ts`, `shared/schema.ts`) is for
  local organization procedures. Do not seed, rewrite, delete, or migrate local
  rows to ship product documentation. Local entries retain PostgreSQL `LIKE`
  matching semantics (`%` may cross `/`). When a built-in guide owns a page,
  compatible local entries remain intact and appear in the **Organization
  Procedures** section inside the same Help dialog — never as a second banner.
  Report any discovered contradiction rather than silently replacing local rows.
- `/config/helps` (`client/src/pages/config/helps.tsx`) is admin-only for
  mutations and includes a read-only **Resolution Preview** tool
  (`GET /api/helps/preview`) that shows the selected guide, competing matches,
  selection reason, and local supplements for any concrete path, audience, and
  optional wizard type without accessing real wizard records.

- **Component-owned guidance** lives in its owning component and registers via
  `systemHelpEntriesHook` through the component's startup contribution. Only
  retained core guidance belongs under `server/help/system/` and its index's
  `entries` array.

## Select narrow page patterns

Use real browser paths, not API URLs, full origins, or route placeholders such
as `:id`. Prefer exact paths; use `%` for single dynamic ID segments (built-ins
default to `matchMode: "segment"`, so `/employers/%` matches `/employers/123`
without leaking onto `/employers/123/logs`). Do not use broad catchalls like
`%`, `/config/%`, or `/admin/%`.

## Writing standard

- **Summary:** one short plain-text sentence stating the page's purpose
  (usually 15–30 words). No HTML, Markdown, headings, or step lists.
- **Details:** optional, task-focused, simple semantic HTML (`<h3>`, `<p>`,
  `<ol><li>`, `<ul><li>`, `<strong>` for exact UI labels, relative `<a>` links
  only when useful). Escape literal `&`, `<`, and `>`. No classes, inline
  styles, scripts, images, or embedded controls.
- Use only the headings that genuinely help the user (for example, `Purpose`,
  `Before you start`, `How to use this page`, `Results and status meanings`,
  `Limitations and common problems`). Omit sections rather than inserting
  filler or repeating the summary.
- **No release-note or debugging-history accumulation:** revise existing
  guidance in place so it describes current behavior cleanly. Never append
  "after the fix for X" or historical bug narratives onto a page guide.
- Write in plain language using "you" and active verbs. Put consequential-action
  warnings (deletion, charges, notifications, sensitive exports, irreversible
  locks) before the action. Never claim recovery or reversal unless it exists.
- Never include credentials, secrets, real personal data, or sensitive records.

### Realistic example (illustrative only)

```ts
import type { SystemHelpEntry } from "./index";

export const helpTextListingHelp: SystemHelpEntry = {
  id: "system:help-text-listing",
  paths: ["/config/helps"],
  audiences: ["admin"],
  summary: "Review built-in and local page help, preview which guide resolves for a path and audience, and maintain organization-specific procedures.",
  details: `
    <h3>Purpose</h3>
    <p>Manage local organization procedures and inspect which single page guide resolves for any concrete path, effective audience, and optional wizard type.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Use <strong>Resolution Preview</strong> to check a concrete path, audience, and optional wizard type without accessing real wizard records.</li>
      <li>Use <strong>Filter by path…</strong> and <strong>Filter by content…</strong> to narrow the inventory table below.</li>
      <li>Before adding local help, verify whether a built-in guide already owns the page; compatible local procedures appear under <strong>Organization Procedures</strong> inside the same Help dialog.</li>
    </ol>
  `,
};
```

## Verification and completion checklist

1. Compare every claim with the shipped UI, server behavior, permissions,
   prerequisites, and relevant states. Recheck exact labels and warnings.
2. Confirm stable ID, zero ambiguous ties across routes/audiences/contexts, and
   narrow matching against intended paths plus near misses (sibling tabs,
   parent/child paths, trailing slashes, and unrelated areas).
3. Confirm HTML survives `sanitizeHtml(details, "rich-document")` from
   `@shared/utils/html` unchanged.
4. After server help changes, restart **Start application** and reload so the
   five-minute client query cache does not hide updates.
5. Verify **single-render**, **wrong-audience**, and **wrong-wizard-type**
   behavior:
   - Intended page renders at most one help banner and one Help dialog.
   - Wrong audiences (e.g. Worker on an Admin-only page, or Admin on a
     Worker-only guide) receive their own appropriate guide or none.
   - Wizard guides appear only for their authorized persisted `wizard.type` and
     never leak onto other wizard types or unauthorized wizard IDs.
   - Compatible local procedures remain intact and render inside the same
     dialog's **Organization Procedures** section.
6. Check desktop and narrow/mobile widths when dialog content is long, and
   inspect **Resolution Preview** on `/config/helps`.
7. Record the help IDs/paths changed (or the specific no-update rationale) and
   clearly distinguish source/API checks from authenticated browser checks in
   completion notes.
