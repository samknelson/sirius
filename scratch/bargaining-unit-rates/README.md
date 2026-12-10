# Bargaining-unit account-rate safety verification

## Scope and inventory

- `GET /api/bargaining-units/:id/rates`: read named/legacy-normalized rates.
- `POST /api/bargaining-units/:id/rates/:accountId`: add a named rate after
  validating the original Ledger account ID.
- `PUT /api/bargaining-units/:id/rates/:accountId/:rateIndex`: edit one rate.
- `DELETE /api/bargaining-units/:id/rates/:accountId/:rateIndex`: remove one rate.
- `DELETE /api/bargaining-units/:id/rates/:accountId`: remove an account's rates.

All five retain authentication and administrator authorization, then use the
existing Ledger component guard and account-table existence check before any
unit/rate/account storage calls. Disabled or absent Ledger returns the normal
403 `component_disabled` response; enabled Ledger without its account table
returns 503 `component_schema_unavailable`. Retained account tables cannot
override the component flag. Availability checks never enable/repair anything.

General list/detail/create/update responses omit `data.accountRates`. General
create/update inputs cannot set it; rates must use the dedicated endpoints.
Ordinary PUT/PATCH preserves stored account rates even when replacing `data`
with another object or null. Existing unit deletion remains an explicit,
administrator-only action. Permissions, stored rate values, account IDs and
component prerequisites have not been changed.

The edit page mounts rate/account queries and controls only when the
authenticated component offer includes Ledger. A failed rate or account query
shows an error and removes rate controls instead of displaying an empty list.
Its rates query key now matches the mutation invalidations.

Other internal consumers of retained `data.accountRates` were inventoried:
BTU organizing and its dashboard estimate dues from stored numbers without
querying Ledger; the BTU dues-allocation wizard consumes account-specific
rates in its existing financial workflow. These are not rate-management
actions and were not changed. Card Check and component extraction are out of
scope.

## Isolated checks

Run explicitly (not collected by the default permanent test configuration):

```sh
npx vitest run --config scratch/bargaining-unit-rates/verification.config.ts
```

Result: **2 files, 12 checks passed**, approximately 2 seconds.

- Route checks use the real route registration, validation and existing
  component middleware with isolated storage/component-state stubs.
- Disabled-with-retained-data, absent-with-retained-data, and missing-account-
  schema cases cover all five verbs/actions and assert no dependent storage
  method runs.
- Enabled behavior preserves exact account IDs, rate names and values, and
  still validates an added account. Authentication/admin refusals remain.
- General unit reads, create, PUT, PATCH and explicit delete work without
  Ledger. Retained rates survive null/object data replacements; raw-data
  rate-write bypasses are rejected.
- Component-status read failure refuses access without querying rates.
- Render-only checks cover disabled/enabled offers and separate rate/account
  lookup failures. No login bypass or shared data changes are used.
- The built-in help ID `system:bargaining-unit-account-rates` matches
  `/bargaining-units/%/edit`, not list/view/delete/trailing-slash/unrelated
  paths. Unique IDs and the real `rich-document` sanitizer were checked.
  The existing `system:union-records` entry and local database help are untouched.

The first isolated configuration accidentally merged the default include
patterns and began a broader run. It was stopped, and the configuration now
replaces those patterns explicitly. The reported result above is only the
subsequent restricted run.

## Running app and limitations

The application was restarted and reached full initialization. An unauthenticated
preview screenshot of `/bargaining-units` correctly rendered sign-in. The
authenticated editor, `/config/helps` listing and interactive Help dialog were
not verified in a signed-in browser; render/source/sanitizer checks are not a
claim that those dialogs were opened.

No permanent UI/removal suite, schema migration, settings rewrite, dependency
addition, automatic component enablement, or live rate mutation was added.
The three configured completion validations run through task completion.
