# Stripe operations and worker verification

**Audience:** authorized payment operators and integration developers.
**Update when:** gateway configuration, signed-event support, recovery/consent
semantics or fixture safety changes. Maintained rules extracted from the
[dated rollout investigations](../audits/stripe-payments/stripe-worker-payments.md).
Those observations do not establish production setup or current delivery.

## Match the intended gateway and event contract

Worker payments use the configured gateway row, not a global Stripe key.
The row names its credential and webhook secret, matching publishable key and
supported `card`/`us_bank_account` types. Never copy test configuration into live
mode. Use the actual target environment's verified HTTPS origin and gateway ID:

`POST /api/ledger/payment-gateways/:gatewayConfigId/webhook`

The application verifies signed **snapshot PaymentIntent** payloads over raw
request bytes. Thin account/account-person notifications are not substitutes.
Payment events are `payment_intent.processing`, `payment_intent.succeeded`,
`payment_intent.payment_failed` and `payment_intent.canceled`. Preserve unrelated
destinations. A legacy endpoint-list response, a stored secret, HEAD 200/HTML or
zero pending deliveries alone proves neither event subscription nor signature
acceptance, processing or ledger posting.

## Investigate without charging again

Read-only correlation must match the full provider intent, gateway/account,
customer, amount/currency and existing local ledger link. A financial payment
type's display name is not proof of the provider instrument. Do not bulk
reclassify history based on a screenshot.

An authorized receipt status check can reconcile that same payment and retry
separately consented saving; it is **not read-only**. Broad recovery may recreate
or cancel unrelated attempts, so do not invoke it merely to inspect one record.
Missing provider outcome evidence means keep reservations and investigate,
not release debt or create a replacement charge. Old processing ACH alone is
not a reason to cancel it.

Recovery's normal five-minute schedule, ten-minute attempt eligibility and
one-minute inbox eligibility are not a promised posting time. Verify actual
enablement, schedule and live/test mode in the intended deployment. Require the
same linked payment cleared once with original dates/allocation, no duplicate
entries, and independent persisted save consent/provider ownership.

## Non-production verification prerequisites

Use only a deliberately isolated development/test database and test gateway.
The existing fixture commands require `ALLOW_WORKER_PAYMENT_FIXTURE=1`;
the password belongs in development secrets, never arguments/files/history.
The worker role must already have worker ledger/pay/methods authority without
elevated permissions; Ledger, approved authorization wording and a legitimately
payable account must already be configured. Never invent debt/legal text or
grant roles just to make a rehearsal green.

See the [retained fixture instructions](../audits/stripe-payments/stripe-worker-payments.md#non-production-worker-sign-in-fixture)
for provisioning, identity collision refusal, session checks, deactivation and
test-only SetupIntent boundaries. Those opt-in commands can write local fixtures
and create provider test objects; they are not documentation checks.

An authorized test-mode rehearsal still needs card and delayed ACH, duplicate and
out-of-order signed events, same-payment posting/allocation, separate save consent
and the real signed-in receipt. Never use live keys/real bank details, weaken
signatures or equate fixture success with deployed acceptance.
