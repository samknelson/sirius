# bao-stg → main merge: redo notes

Written 2026-12-03 after the isolated merge copy under `/tmp` was lost to a
sandbox restart. Inputs are still available: `main` = `73b411d5a`,
`origin/bao-stg` = `c375b930b`. Decisions live in `bao-stg-merge-plan.md`.

**Do the redo inside the workspace** (a Git worktree under `scratch/`, which
is ignored), never under `/tmp`. Commit progress inside the worktree's own
branch frequently so a restart never costs more than the last step.

## Settled decisions (all owner-approved)

- Keep main's migration numbering; renumber BAO's (table in the plan doc).
  1228 = bridge, 1229 = postal `bodyHtml`; next core migration 1230.
  Never re-run BAO-only migrations (1200/1203 not idempotent, 1222 deletes).
- Worker Sirius ID: BAO model on all sites (nullable unique string; DB numbers
  only where `worker_sirius_id_authority='s2'`).
- BAO code merged in place, extracted later; non-product files excluded;
  main's package.json + BAO's new libraries, npm lockfile only, no `db:push`;
  main's memory notes plus BAO's durable ones.
- Postal letters: BAO's `bodyHtml` is the single body.
- Misplaced BAO files moved into their components; remaining BAO-in-core
  violations on shrink-only exception lists, each with a reason.
- EDI declares dependency on `worker.relations` (and also needed `trust.benefits`).
- `bao_monthly_hours` stays on the GBHET legal engine. **2026-12-03 owner chose
  A:** add a switch on the GBHET engine that BAO's wizard turns off, skipping the
  three Legal-only steps (benefit-column mapping requirement in validate and
  process, Legal-estimate approval/forecast before process, Legal population
  and completion totals after process). GBHET keeps them.
- Run merge with directory-move guessing off; keep main's renamed paths
  (`component-cache`, `server/lib/json-schema-validator`, `flood/events`).
- Where main hardened/moved/retired something: keep main, port BAO's change on
  top, adapt or trim BAO tests to main's code.

## Code changes made during the first pass (redo them)

- wizardHeaders slot; EDI `trust_provider_edi:Header`.
- Baselines: component-imports baseline (12 entries); storage-encapsulation additions.
- Restored migration stamps.
- Ledger charge executor: per-transaction writes use
  `storage.ledger.entries.bulkCreate` (stable-key upsert), because BAO's
  paymentSimpleAllocation re-emits existing keys.
- `server/utils/response-redaction.ts`: re-add BAO's `clientsecret`,
  `passwordhash`, `refreshtoken` (merge had dropped them).
- `server/plugins/wizards/engine/feed.ts` `readMappedRows`: read via
  `getWizardAttachment`/`downloadWizardAttachment` scoped to the wizard
  (BAO's attachment boundary), drop `fileSystemService` import.

## Test adaptations made (all verified passing)

- EDI moved-test paths; coverage-spans-postgres.
- checkout-method-persistence, online-checkout: `optionsMetadata` via
  importOriginal; migration-runner mock gains `registerMigrationExtension`,
  `registerComponentMigration`; `runOutsideTransaction` via `als.exit`.
- worker-payable-routes: `runOutsideTransaction`.
- Stripe mocks gain `static createFetchHttpClient` (payment-gateway-providers,
  checkout-method-persistence, payment-settlement, payment-wc-boundary, online-checkout).
- payment-allocation-executor: non-strict expects 1.
- online-payment-edit-guard: `withLocked` mock.
- GBHET legal-upload-processing: entityFiles mock; file id `input:${mock.csv}`;
  `mergeData` mock; `bulkCreate` not `create`.
- legal-payment-reconciliation: fixture upserts by key; payment type `direction: "credit"`.
- legal-run-persistence: `writeStepProgress` mock.
- immutable-identity-postgres: event-bus mock spreads original; migration-runner
  extras; `runOutsideTransaction`; `upload_wizard_id` column in fixture DDL.
- payment-attachment-server: asserts `table: ledgerPayments,`.
- payment-save-consistency: asserts `storage.ledger.payments.withLocked(id, async () =>`.
- payment-type-options-postgres: `upload_wizard_id varchar` in ledger_payments
  DDL; drop the "no option keys in core file" loop and `@shared/schema` from the
  regex (keep `cleared payments|Ledger effect`, declare `core` inside the test);
  remove the "retains parent validation for other lists" case (worker-rating is
  now a component; core tests may not import components).
- payment-list-refresh: only the EA page (account page now waits for filters).
- entity-files-guard: `createWizardAttachmentRecord({` asserted in
  `server/services/entity-files/upload.ts`.
- bao-ee-contributions: register a priority-1000 alter on
  `trustRelationshipsHook` answering from the mocked pair lookup
  (startYmd "2000-01-01"), then close alterHooks if not closed.
- feed-address-validation: use `buildStatusMappingValidateStep` from
  `server/plugins/wizards/plugins/feed-steps` instead of the GBHET step.
- bao-case-routes: mock `getEffectiveUser` (masquerade id → user);
  `registerEntityNoteContexts()` in beforeAll.
- bao-case-management: `registerEntityNoteContexts()` in beforeAll.

- (redo, session 2) bao-cobra-relationship-triggers: event-bus mock `registerComponentEvent`.
- template-assets / template-assets-postgres: env-registry importOriginal, PUBLIC_URL only;
  masquerade `getEffectiveUser`; registry gives letter_template `table`.
- google-routes: mock `createVendorHttp` → fake.fetch.
- lob-provider / lob-letter-payload: context `http.fetch`.
- lob-status-callback: verification mocked; `rawCallbackBody`/headers; comm `letterId`.
- address-parsing-lines: mock `wcRequest`.
- election-create-pages: useAuth `hasComponent("worker.relations")`.
- worker-sirius-id-authority: bootstrap path `server/services/boot/empty-db-bootstrap.ts`.
- privacy/displays: dropped moved relations page entry.
- help workflow-coverage + configuration navigation-layout-coverage: route discovery also
  reads `components/*/client/src/contributions.tsx`; help + audit docs drop
  `/config/workers/ban` and `/config/edls/t631-fetch` (no page on main);
  `/config/trust/providers/user-settings` listed as standalone config route;
  `/config/s1-migration` documented redirect; layout check reads AuthenticatedLayout.
- manual-interaction-retirement: dropped App.tsx relations route assertion (component-owned).
- worker-election-relationships: moved into components/worker.relations/tests/options.
- wmb-event-phase: dropped Dockerfile assertion (BAO migration image not ported).
- session-storage: `lockSessionAccounts` no-op mock; session-adapter / session-lifecycle:
  `users.getUser` active account (+ dbUser on fixtures); masquerade-menu-refresh:
  `isActive` + `timezone` in auth fixtures.
- masquerade start: restored BAO's 400 "deactivated user" (merge had made it unreachable).
- Deleted gbhet.legal bao-validation-parity / bao-validation-scale (test lost SSN prefetch
  + SSN warnings).
- Pre-existing failures on bao-stg itself: s1 loader-log-sampling (1), timezone-pin-structure (4).
- Product: worker.relations tab parent → identity (ports BAO "Move Relations under Identity").

## Final state reached before loss

- tsc 0 errors; lint 19/19 (after the payment-type-options trim);
  check-migrations passed; tests/cron 63/63.
- Targeted run: 2542 passed, 56 failed; remaining failures were DB-schema-only
  BAO tests, the Lob-secret case, 2 Freeman removability (fail on main too),
  Chromium timeout, and the 3 files fixed by decision A.

## To report to the owner at the end

Lost BAO behaviour: flood kill switch, legacy flood page, cron reconcile write,
`LOB_WEBHOOK_SECRET`, employer-list fallback, EDLS display-ID labels,
special-characters menu, SSN prefetch, SSA-warning rows, GBHET SSN warnings,
charge batching, `skipHomeEmployerEvent`.
Main changes BAO DBs receive: flood reset, duplicate worker-ID cleanup,
cardcheck notifier, case-insensitive user email.
Other: other sites stop auto-numbering worker IDs; payment charge failures
throw; charge entries upsert by stable key; unscoped report wizard without
`requiredPolicy` becomes admin-only; GBHET legal and BAO rate-source uploads
need a manual run-through; EDI also depends on `trust.benefits`; restored
migration stamps; new header slot; trimmed cron test; adapted BAO tests;
DB-dependent BAO tests can't run in dev.
Open questions: BAO DBs all at `migrations_version` ≥ 1151? keep
`in-app-help-authoring` skill and drop BAO's merge-resolver duplicate? BAO
rate-source attachment filesystem choice? EDI → trust.benefits OK? executor-wide
upsert OK for all sites?
