# Communication helper preservation review

Audience: maintainers restoring or later reviewing apparently unused code.
Snapshot: 2026-12-05, isolated task workspace on `main`.
Status: caller review and focused verification complete.

## Scope and evidence

The original audit is unchanged:
`docs/audits/storage/2026-12-05T16-41-55-113Z-6f67b75aa4/`
(`REPORT.md`, `inventory.json`, `candidate-name-probes.json`), interpreted with
`docs/audits/storage/VERIFICATION.md`. Its 26 communication candidates each have
only a factory-local alias, no recorded consumers, and no recorded uncertainty.
Those observations were starting points, not removal approvals.

Current-source review searched each exact identifier across maintained source,
then traced all eight factories and contracts through the `server/storage/index.ts`
reexport. Only `createCommStorage` is assembled into `DatabaseStorage`; the
medium/consent stores are local factory objects, not dynamically exposed singleton
namespaces. Their callers use explicit properties, not a generic method dispatcher.
Routes expose HTTP actions, not arbitrary storage method names. No external
storage RPC/export mechanism was found. Consumers outside this checkout cannot
be proven absent; all implementations remain restorable in place.

## Individual dispositions

All rows below mean **commented out**, including the matching contract, using
the exact `apparently-unused-20261205` standard marker. “Definition only” means
the current exact-name search found only its declaration and implementation,
and factory-consumer review found no alias/computed/external dispatch.

| Factory | Candidate | Individual evidence |
| --- | --- | --- |
| createCommSmsStorage | getCommSms | Definition only; send/callback paths use creation and ID-based updates. |
| createCommSmsStorage | getCommSmsByComm | Definition only; communication detail reads use createCommStorage. |
| createCommSmsStorage | updateCommSmsByTwilioSid | Definition only; callbacks update by stored detail ID, not SID lookup. |
| createCommSmsStorage | deleteCommSms | Definition only; no detail-delete dispatch. |
| createCommSmsOptinStorage | getSmsOptin | Definition only; consent reads use phone number or public token. |
| createCommSmsOptinStorage | deleteSmsOptin | Definition only; consent routes update rather than delete. |
| createCommEmailStorage | getCommEmail | Definition only; aggregate detail reader remains active. |
| createCommEmailStorage | getCommEmailByComm | Definition only; aggregate detail reader remains active. |
| createCommEmailStorage | getCommEmailBySendGridId | Definition only; callbacks use stored detail ID. |
| createCommEmailStorage | deleteCommEmail | Definition only; no detail-delete dispatch. |
| createCommEmailOptinStorage | getEmailOptinByPublicToken | Definition only; active email consent resolves by normalized email. |
| createCommEmailOptinStorage | getEmailOptin | Definition only; no ID-based consent reader. |
| createCommEmailOptinStorage | getAllEmailOptins | Definition only; no list consumer in consent routes or senders. |
| createCommEmailOptinStorage | updateEmailOptin | Definition only; active route uses updateEmailOptinByEmail. |
| createCommEmailOptinStorage | updateEmailOptinByPublicToken | Definition only; no email token route. |
| createCommEmailOptinStorage | getOrCreatePublicToken | Same-named actual consumer is SMS, not this factory; see below. |
| createCommEmailOptinStorage | deleteEmailOptin | Definition only; consent is updated, not deleted. |
| createCommPostalStorage | deleteCommPostal | Definition only; active lifecycle uses updates and data merge. |
| createCommPostalOptinStorage | getPostalOptinByPublicToken | Definition only; postal consent resolves canonical address. |
| createCommPostalOptinStorage | getPostalOptin | Extra matches are a test-local mock wired to getPostalOptinByCanonicalAddress, not this method. |
| createCommPostalOptinStorage | updatePostalOptin | Definition only; active route updates by canonical address. |
| createCommPostalOptinStorage | updatePostalOptinByPublicToken | Definition only; no postal token route. |
| createCommPostalOptinStorage | getOrCreatePublicToken | Same-named actual consumer is SMS, not this factory; see below. |
| createCommPostalOptinStorage | deletePostalOptin | Definition only; consent is updated, not deleted. |
| createCommInappStorage | getCommInappByComm | Definition only; alert routes use getCommInapp and per-user queries. |
| createCommInappStorage | deleteCommInapp | Definition only; alert lifecycle updates rather than deletes. |

Supporting `CommEmailWithComm` has no other source consumer and is preserved as
marked line comments too. No import became exclusively unused; no import cleanup
was performed. No original explanatory comments were removed.

## Retained active and out-of-scope methods

None of the original 26 candidates gained an active or uncertain caller in the
current checkout. These neighboring methods were individually distinguished:

- SMS `getOrCreatePublicToken`: **active, unchanged**. In
  `server/modules/phone-numbers.ts:511`, `smsOptinStorage` is constructed with
  `createCommSmsOptinStorage`. Email/postal implementations do not share that
  object or contract. SMS token read/update methods remain unchanged.
- `getPostalOptinByCanonicalAddress`: **active, unchanged**. The sender uses it;
  `tests/comm/postal-sender-status.test.ts` merely calls its mock `getPostalOptin`.
  The mock never consumes the ID-based storage implementation.
- `getCommSmsByTwilioSid`: **unchanged, outside the 26-candidate scope**. Its
  internal caller is now preserved in comments. Do not recursively retire it
  without separate individual review. `CommSmsWithComm` stays active with it.
- Email `normalizeEmail`, consent create/by-identity read/update methods and
  all SMS validators: **active, unchanged**; senders and consent routes use them.
- Postal ID/by-comm/Lob lookups, update/data-merge methods: **active, unchanged**;
  callback and mailing-confirmation behavior depends on them.
- In-app ID/per-user/unread readers, create/update methods and aggregate
  communication detail/tag methods: **active, unchanged**.

Factory review included senders for all four media, callback handler, phone-number
and communication routes, Freeman worker sync, T631 legacy phone-sync tool,
worker AAT notification plugins/tools, session-history sign-in notifier,
GBHET Legal payer wizard, EDLS notifier tool, BAO postal test, and factory mocks
in existing communication/bulk/component tests. Mocks were distinguished from
actual factory consumers rather than treated as production calls.

## Verification and completion notes

Passed:

- Preservation comparison against the pre-edit Git source: removing only the
  53 exact markers and their comment prefixes reconstructs the entire original
  file, ignoring trailing whitespace only. This proves the complete bodies,
  contracts, explanatory comments, imports and all active code were retained.
  Counts: 26 bodies + 26 declarations + one supporting type; 45 active method
  implementations parse without errors.
- `npm test -- tests/comm/signed-callbacks.test.ts
  tests/comm/twilio-callback.test.ts tests/comm/lob-status-callback.test.ts
  tests/comm/postal-sender-status.test.ts tests/comm/email-sender-capability.test.ts
  tests/comm/email-optin-settings.test.tsx
  components/bulk/tests/comm/message-defaults-send.test.ts
  tests/contacts/email-identity.test.ts`: **8 files, 108 tests passed**.
  These exercise signed callbacks, callback account selection, postal lifecycle,
  email/postal send and consent behavior, email consent controls and identity.
  Mocked sender tests are not claimed as live provider delivery.
- `npx tsx scripts/dev/lint.ts storage-consumers`: passed, read-only, no source
  parse/nonconvergence errors; 4,340 files, 1,655 implementations, 7 remaining
  no-caller candidates, 108.568 seconds, 2,692 MiB peak RSS. Coverage still names
  203 uncertain sites, 28 opaque local imports and two unmapped definitions;
  this is not whole-program or external-consumer proof.
- Original `docs/audits/storage/` compared unchanged against the pre-edit commit.
- Restarted `Start application`; initialization reached the sign-in page.
  Screenshot shows the expected sign-in form, not an authenticated flow.
  Local screenshot transport reported Vite HMR websocket connection refusal;
  no HMR changes were made or inferred necessary from this local-only capture.
  No live message was sent and no authenticated browser flow was exercised.

The existing `lint`, `typecheck` and `migrations` gates run through task completion;
their authoritative outcome is recorded by that completion check, not inferred
from the focused tests above. No new tests, runtime stubs, schema/data changes,
caller rewrites, automatic purge policy or recursive retirement.

Retention: this full report was committed and its bytes compared against a fresh
Git archive extraction in this isolated `main` workspace. This is not a claim
that another workspace has already merged or read back these files.

No help update: this only comments out individually reviewed unused internal
helpers; it changes no user-facing feature, action, label, permission,
prerequisite or status meaning. Existing in-app guidance remains accurate.
