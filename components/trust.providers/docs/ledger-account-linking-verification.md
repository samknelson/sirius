# Optional Ledger account linking

Verified 2026-12-05.

## Behavior

- Providers remains independent of Ledger; no component prerequisite was added.
- Setting an account uses the existing `requireComponent("ledger")` middleware
  after authentication, Providers availability, and the existing staff check.
  Disabled or unregistered Ledger returns the normal HTTP 403
  `component_disabled` response before reading Ledger or writing the provider.
- Clearing (`accountId: null`) deliberately requires no Ledger access. The
  existing storage operation removes only `data.ledgerAccountId`, preserving
  other provider extension data. It neither deletes accounts nor changes past
  postings. The existing permission, validation, and missing-provider responses
  remain in effect.
- The edit page does not request accounts without Ledger. It offers an explicit
  clear/undo choice for an existing link and preserves that link otherwise.
  Name-only saves use the ordinary provider update route, without resending
  extension data or validating an unchanged account.
- Account-loading failures disable the account selector and show an error,
  without blocking name-only saves. A server-side availability change still
  refuses a newly linked account even if the browser has stale component state.

## Bounded isolated checks

A temporary Vitest harness ran against the actual provider route registration,
the actual `requireComponent` middleware, and server-rendered edit-page
components. Only infrastructure was replaced: component cache/definitions,
storage, identity/permission middleware, client context, and request hooks.
The harness made HTTP PATCH requests to a disposable in-process Express server.
No shared saved component settings or business records were changed by these
checks. The temporary test was removed after verification rather than adding a
permanent test suite.

Command: `npx vitest run tests/help/provider-link-isolated.tmp.test.tsx`

Result: **15 checks passed**.

Checked:

1. Enabled Ledger: availability guard before account lookup, successful link,
   trimmed name, and nonexistent-account rejection without a provider write.
2. Disabled Ledger with a retained provider link: HTTP 403 for a non-null
   account, no account reads or provider writes on refusal, successful clear,
   and independent name-only update.
3. Unavailable Ledger: missing component definition and a throwing Ledger
   storage getter; refused links and successful clears/name edits never touched
   the Ledger storage property.
4. Authentication, staff permission, and Providers guards for both setting and
   clearing; invalid payloads, blank names, and missing providers.
5. UI account-query enablement for all three Ledger states; retained links on
   name-only saves; explicit clearing for all three states; unlinked providers;
   account-loading error messaging and continued name saving.
6. Explicitly selected new accounts use the guarded route; an unsaved new
   selection is not sent after Ledger becomes unavailable.
7. Built-in help retains `system:provider-records`, matches
   `/trust/provider/example`, `/trust/provider/example/edit`,
   `/trust/provider/example/contacts`, and a trailing slash. It does not match
   `/trust/providers`, `/trust/provider-other/example`, worker edits, or
   `/config/helps`. Its headings and account guidance survive the existing
   `rich-document` HTML sanitizer. Existing patterns and startup contribution
   registration are unchanged; no database help was modified.

## Runtime and limitations

Restarted **Start application** after the server/help changes. Logs confirmed
full application initialization. A screenshot of `/` rendered the normal
sign-in screen. The signed-in edit page, `/config/helps` listing, and Help dialog
were **not browser-verified**; the UI claims above refer to isolated rendering,
mutation checks, and source inspection, not an authenticated browser session.

The provider Ledger-name contribution was inspected and left unchanged: it
constructs a query over provider-owned tables for Ledger callers, not a Ledger
lookup or a provider write. The component definition was inspected and left
without a Ledger-wide dependency.
