# Extraction contracts

BAO and its S1 migration child own their implementations. The host exposes
domain-neutral contracts through existing alter hooks, plugin contracts and
component contributions. No new plugin kind or registry was introduced.

## Host alter hooks

| Hook | Boundary |
| --- | --- |
| `entity-notes.read-result` | Enrich an already-authorized batch; cannot grant access. |
| `entity-notes.delete-refusal` | Add a refusal inside the note-row-locked deletion transaction. |
| `ledger-payment.validate-save` | Validate contributed details against the effective account and amount before create/edit commits. |
| `ledger-payment.before-delete` | Await transactional cleanup; failure rolls back payment deletion. |
| `ledger-payment.simple-allocation-allowed` | Veto ordinary allocation; never override a prior veto. |
| `enrollment.worker-refusal` | Add an enrollment refusal without granting access. |
| `system-help.entries` | Supply built-in guidance to the shared list, ID and path readers with the existing sanitization. |
| `trust-exemption.source-read` | Interpret owner-specific provenance; an unavailable owner never becomes manual provenance. |
| `wmb.auto-rescan.sources` | Supply component-owned source scans to the existing rescan runner. |
| `coverage.source-classification` | Supply serializable employer-ID criteria to both pure coverage derivation and SQL comparisons. |

## Callbacks on existing contracts

- Options contributions extend `validate` with create/update context, the
  current row, submitted values and effective values. `validateResolvedImport`
  checks the resolved import graph. The proposed separate `commitUpdate`
  callback was not added. Instead `OptionsTableMetadata.beforeWrite` receives
  the operation, row ID, submitted values and transaction client. Shared
  storage awaits it in the persistence transaction; BAO's case-status owner
  performs its locking and historical validation there.
- Dashboard plugins provide `initialRoleIds` and per-action `actionContexts`;
  ordinary dashboard access checks remain authoritative.
- Wizard plugins provide `mutationPolicy`. Its `predicate` is included in the
  mutating SQL, `refusal` can only deny, `validateInput` protects owned input
  namespaces, and `preserveDataOnNavigate` prevents navigation from replacing
  runner-owned data.
- Wizard `getRecordIdentityError` validates an existing record's identity
  before ordinary authorization. Step `getRunBlocker` and `prepareRun` perform
  admission checks; `startData` is applied atomically with admission rather
  than in a preliminary write.
- Component startup provides `registerEarlyRoutes` for literal routes which
  must precede generic parameter routes. Each handler retains its own gates.
- File and attachment access reuses the existing entity-file context and
  adapter callbacks and the wizard mutation policy, rather than adding a
  separate mutation registry.

## Events and browser contributions

Committed communication-status callbacks emit `comm.status.callback.applied`;
BAO consumes that event without owning the core communication-status write.
BAO's other domain events and listeners stay in this component.

Routes, navigation, tabs, lazy plugin views and typed slots use the existing
component contribution system. Slots cover note decorations/actions, payment
allocation fields and origin, enrollment actions, wizard record views,
exemption provenance, and employer-wizard labels.

## Availability and ownership

BAO-only refusals disappear when this component is disabled or absent. Shared
authorization and ordinary integrity checks still apply. No durable
BAO-protection marker was introduced.

BAO monthly processing extends the existing generic feed framework directly.
Coincidentally shared client policies are local implementations: BAO and GBHET
do not import or depend on one another. Universal parsing and storage mechanics
remain with their generic owners.

See [removal guidance](removal.md) for the retained-schema upgrade order and
coverage-fact rebuild requirement.
