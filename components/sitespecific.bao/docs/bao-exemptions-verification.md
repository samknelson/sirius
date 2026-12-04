# BAO Exemptions verification

## Delivered access and workflow

- Uses the existing wizard registry, launcher, dispatcher, run admission and
  report storage. Staff launch from **Workers → BAO Exemptions → New Upload**,
  through the existing default menu plugin. No individual worker is selected.
- The individual worker exemption page has no bulk-upload launcher. Its
  single-worker **New Exemption**, correction controls and source links remain.
- Both `sitespecific.bao` and
  `trust.benefits.eligibility.exemptions` are required. Inputs, confirmation,
  execution and downloads use the same server gates.
- The upload requires the existing Wizard Entity Files filesystem/directory
  configuration. No filesystem or credentials are seeded by this feature.
- The new narrow browser route is `/wizards/bao-exemptions/<wizard-id>`.
  Existing `/wizards/<wizard-id>` links redirect there for this type.

## Verification performed

Focused regression checks cover CSV/Excel zero preservation, explicit and
available identifier choices, real dates, ambiguous/unknown identifiers,
duplicate workers, stale confirmation, changed worker identity, independent
benefit/check combinations, partial failures, and retained successful results
on retries. Shared grant tests protect bounded/open-ended coverage reuse and
the existing appeal caller's open-ended contract.

The focused command passed 56 checks across these suites:

```
npm test -- components/sitespecific.bao/tests/wizards/bao-exemptions.test.ts \
  tests/trust/exemption-grant.test.ts \
  tests/wizards/attachments-behavior.test.ts \
  tests/help/workflow-help-routes.test.ts
```

A one-time disposable PostgreSQL cluster, with the real schema and storage
implementations, verified:

- Exact Sirius and SSN matching; no prefix search or invented leading digits.
- Eight concurrent equivalent grants produced exactly one exemption.
- Bounded and open-ended reuse preserved the original source; reads excluded
  private JSON data.
- Competing process starts admitted one owner; stale writes, nonowner work,
  post-admission input edits and deletion were refused.
- Report writes rolled back with failed transactions, and terminal retries
  were admitted without unlocking configuration.
- Staff authority and both component gates, including component refusal for
  administrators.
- Narrow help matching, sibling-route exclusions and sanitized HTML structure.

A one-time browser fixture exercised the shipped UI components through
CSV selection, upload, mapping, configuration, validation, explicit valid-subset
confirmation, processing, and results. It used separate check sets for two
benefits and displayed the worker exemption source label/link. Desktop results
and mobile Help rendering were inspected. HTTP responses in that browser were
fictional fixture responses, not a signed-in application session.

After moving the entry point into the Workers menu, 32 focused checks passed
across `cobra-menu`, `bao-exemptions`, `exemption-grant`, and
`workflow-help-routes`. The navigation check asserts the staff/both-component
menu gates and matching help paths. A one-time browser fixture clicked the
shipped Workers menu item, opened the independent landing page, and used the
existing **New Upload** launcher. Opening the page created no draft; clicking
the launcher sent one creation request with no worker context. Desktop and
mobile layouts were inspected. This check also used fictional HTTP responses;
the live application still required sign-in in the verification browser.

## Limits and unrelated findings

The live application preview renders sign-in. A real authorized staff session,
real configured upload filesystem and full HTTP-to-database-to-worker-page
round trip were **not** verified. No real worker grants or local help records
were created for verification.

Existing EDI and enrollment built-in help also matches the broad `/wizards/%`
pattern. The BAO help uses `/workers/bao-exemptions` and `/wizards/bao-exemptions/%`.
Narrowing those unrelated entries is separate follow-up work.

The architecture lint initially failed on an existing plain-node isolated
migration rehearsal reading only the executable search path. Its narrow,
documented exception follows the linter's existing plain-node exception
mechanism; application environment-variable rules were not relaxed.
