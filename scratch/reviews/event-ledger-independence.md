# Event participation / Ledger boundary

## Delivered boundary

- Events publishes `PARTICIPANT_SAVED` once through its existing helper after
  each of its six save paths (administrator create/edit/delete, scan check-in,
  self-registration create/edit). No Ledger imports or executor calls remain
  in `server/modules/events.ts`.
- Ledger's charge-kind startup registers only the participation consumer.
  Registration is idempotent. It does **not** activate the previously dormant
  hours/payment/cron listeners; those save paths retain their existing owners.
- The executor checks Ledger availability before reading charge configurations.
  Participant triggers additionally require Events. Retained configurations are
  left intact but are inert when the integration is unavailable.
- BTU Steward Attendance declares Events, Ledger and Shop Stewards alongside
  BTU Customization. Existing registry projection, manifest filtering, config
  metadata and write-edge plugin gates consume those requirements.
- Events and Ledger declare reciprocal `optionalReferences`, not prerequisites.
  Neither component's saved switch, tables or historical audit snapshots changed.
- Storage calls, policy middleware, audit wrappers, response shapes and
  non-billing event delivery remain in their existing paths.

## Bounded checks

`npx vitest run tests/ledger/event-participation-charging.test.ts tests/ledger/charge-plugin-availability.test.ts components/sitespecific.gbhet.legal/tests/wizard-feeds/legal-payment-events.test.ts tests/ledger/payment-help.test.ts`

Passed: 63 checks. New participation coverage uses in-memory route handlers,
the real event bus, real Ledger listener and real executor; persistence and
component availability are stubs. It opens no server/socket and changes no DB
records. It covers:

| Configuration | Result |
| --- | --- |
| Events only, retained enabled charge config | Create/update/delete succeed, observer receives one event, no config read/plugin execution/ledger write |
| Ledger only | Participant trigger returns before config reads; Events route refuses; ordinary Ledger trigger still executes |
| Both enabled | Create/update/delete each publish once and reconcile once, with one transaction write; delete carries null status |
| Repeated participation-listener registration | Still one consumer invocation per save |
| Unauthorized caller | Refused before participation write, event or charge |
| Actual attendance plugin metadata | Shared configuration gate refuses each missing requirement |

`npm run check` passed (both server and client).

`npx tsx scripts/dev/lint.ts component-imports html-utils` passed.

`npx tsx scripts/oneoffs/verify-event-ledger-boundary.ts` passed:
entry-point compilation refuses imports from the opposite owner; all six save
paths share one publication helper; startup activates the participation
consumer only; updated help preserves its semantic HTML through the real
sanitizer and matches intended paths and near misses.

**Source-removal limit:** Events and Ledger remain centrally registered core
components, not removable discovered directories. The bounded check proves the
entry-point import boundary with shared host dependencies externalized; it does
not claim a full app boot with either core source tree physically deleted.
No component relocation or unrelated dependency rewrite was attempted.

The application was restarted and reached full readiness. The proxied
`/events` request returned HTTP 200. An unsigned-in browser rendered the sign-in
page; authenticated Events pages and help dialogs were **not visually verified**.

An additional run of
`components/sitespecific.gbhet.legal/tests/wizard-feeds/legal-upload-processing.test.ts`
reported 18 failures / 4 passes. Failures occur in the unchanged attachment
read path (`storage.entityFiles.getByFileId` is missing from that suite's
storage fixture), before the tested charge execution. That separate fixture
issue was not changed as part of this boundary task.

## Help

- `system:event-management`: existing Events and event-type paths; explains
  independent participation and that saving is not proof of a financial posting.
- `system:charge-plugin-configuration`: `/admin/plugin-configs/charge`;
  explains Events/Ledger and attendance-plugin prerequisites.

No new help patterns were introduced, and database-authored help was untouched.
