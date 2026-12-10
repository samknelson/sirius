# Online Payments: Worker & Employer Checkout — Build Plan

## Goal

Let an authorized **worker** or **employer user** pay a balance on one of their
ledger entity accounts (EAs) online. The payer enters a card or bank account
at checkout, and can **optionally** save it for next time. They can also pay
with a method they saved earlier. Saving a method first must **not** be
required.

The server must guarantee that a user can only pay into an EA they are
authorized for. The money must also go to the gateway that EA's ledger account
is configured for.

## Read these first (existing code this builds on)

| Area | File |
|---|---|
| Gateway plugin contract | `server/plugins/ledger/payment-gateway/types.ts` |
| Stripe / dummy gateways | `server/plugins/ledger/payment-gateway/plugins/stripe.ts`, `dummy.ts` |
| Gateway resolution + secrets | `server/modules/ledger/payment-gateway-context.ts` |
| Saved payment methods (employer-only today) | `server/modules/ledger/payment-methods.ts`, `client/src/pages/employers/payment-methods.tsx` |
| Add-method UI (SetupIntent) | `client/src/plugins/payment-gateway/stripe/StripeAddPaymentMethod.tsx` |
| Staff-recorded payments + allocation | `server/modules/ledger/payments.ts`, `client/src/pages/ea-payment-create.tsx`, `client/src/components/ledger/PaymentForm.tsx` |
| Ledger tables | `shared/schema.ts`: `ledger_accounts`, `ledger_ea`, `ledger_payments`, `ledger_paymentmethods`, `ledger_gateway_customers`, `ledger` |
| Access policies | `shared/access-policies/{worker,employer}/{mine,ledger}.ts`, `shared/access-policies/ledger/ea/*.ts` |
| Permissions / components | `shared/components.ts` (`ledger`, `ledger.stripe`, `ledger.dummy_gateway`) |
| Masquerade session | `server/modules/masquerade.ts` (`session.originalUserId`) |
| Invoices / statements UI | `client/src/pages/ea-invoice-view.tsx`, `ea-invoices.tsx`, `ea-summary.tsx` |

Follow `replit.md`. Every change must pass the three gates: `lint`,
`typecheck` and `migrations`. Put tests in `tests/ledger/`.

## How things work today (baseline)

- `POST /api/ledger/payments` is **staff-only**: staff record a payment
  they have already received. There is no online charging anywhere.
- Saved payment methods exist, but only for `employer` (`ENTITY_CONFIG` in
  `payment-methods.ts`). They are collected with a SetupIntent and never
  charged.
- `employer.mine` grants access to **any** contact linked to the employer
  that has the `employer` permission. Nothing separates a billing contact
  from anyone else.
- The gateway is linked to a ledger account through
  `ledger_accounts.gateway_config_id` (nullable).
- `server/app-init.ts` registers `express.json()` globally, so a webhook
  route needs the raw request body preserved (see Phase 3).

---

## Decisions (defaults — confirm or change before building)

1. **Login required.** v1 has no guest or anonymous payment links. Pay
   links in emails deep-link to the pay page and go through login first.
2. **Partial payments.** Each ledger account has a setting for this.
   Default: the amount is pre-filled with the open balance and can be edited
   down to a minimum of $1.00. It can never exceed the open balance (no
   overpayment in v1).
3. **Who can pay:**
   - Worker: the worker themselves, using the existing `worker.mine` policy
     plus a new `worker.ledger.pay` permission.
   - Employer: only contacts that hold a new `employer.ledger.pay`
     permission. Managing saved methods needs `employer.ledger.methods`.
     An employer contact without these can still view the balance (existing
     `employer.ledger`) but sees no Pay button.
   - Staff: taking a payment on someone's behalf is **out of scope** for v1.
     Staff keep the existing manual payment recording.
4. **Masquerading users cannot create payments or save methods.** Return
   403 when `session.originalUserId` is set.
5. **Saved methods belong to the entity, not the user.** An employer's saved
   ACH account can be used by any of its contacts that have pay permission.
   Show who added it and when.
6. **The "Save for future payments" checkbox is unchecked by default** for
   both workers and employers.
7. **Payment types come from the gateway config** (`data.paymentTypes`), as
   they do today. Each ledger account can narrow them further, for example
   ACH only for employer contribution accounts.

---

## Phase 1: Schema and gateway contract

### 1.1 New table `ledger_checkout_sessions`
This table records **one online payment attempt**. A `ledger_payments` row is
created **only** when the provider confirms the payment succeeded.

| column | type | notes |
|---|---|---|
| id | varchar uuid pk | also sent to the provider as metadata and used as the idempotency key |
| ea_id | fk → ledger_ea, `ON DELETE RESTRICT` | |
| account_id | fk → ledger_accounts, `RESTRICT` | copied from the EA when the session is created |
| gateway_config_id | fk → plugin_configs_payment_gateway, `RESTRICT` | copied from the account; **never** taken from the client |
| amount | numeric(12,2) not null | |
| currency_code | text not null | copied from the account |
| status | text | `created` → `processing` → `succeeded` \| `failed` \| `canceled` \| `expired` |
| provider_ref | text **unique** | e.g. Stripe `pi_…` |
| payment_method_id | fk → ledger_paymentmethods, nullable | set when paying with a saved method |
| save_method | boolean default false | |
| consent | jsonb | `{ textVersion, acceptedAt, ip, userAgent }` when saving, or for any ACH payment |
| statement_selection | jsonb | which statements or invoices the payer chose (same shape `StatementPicker` produces) |
| ledger_payment_id | fk → ledger_payments, nullable, unique | set when the payment is posted |
| created_by_user_id | fk → users | |
| failure_code / failure_message | text | |
| created_at / updated_at | timestamps | |

Add indexes on `(ea_id, status)` and `(created_by_user_id, created_at)`.

### 1.2 New table `ledger_gateway_events`
This is the webhook inbox.

`id`, `gateway_config_id` (fk, RESTRICT), `provider_event_id`, `type`,
`payload jsonb`, `received_at`, `processed_at`, `error`. Add a unique
constraint on `(gateway_config_id, provider_event_id)` so each event is
processed once.

### 1.3 Changes to existing tables
- `ledger_payments`: add a nullable `checkout_session_id` fk (unique). Online
  payments then trace back to the provider, and staff-recorded payments are
  unaffected.
- `ledger_paymentmethods`: add `provider_method_ref text` with a unique
  constraint on `(gateway_config_id, provider_method_ref)`, plus
  `created_by_user_id`, `created_at` and `consent jsonb`. Backfill
  `provider_method_ref` from wherever it is stored today (check
  `payment_method` / `data`).
- `ledger_accounts.data`: add an `onlinePayments` block (validate it with
  zod in `shared/`):
  `{ enabled: boolean, payerTypes: ('worker'|'employer')[], allowPartial: boolean, minAmount: number, paymentTypes?: string[] }`.
- New `options_ledger_payment_type` seed rows: "Online – Card" and
  "Online – Bank (ACH)". Map each provider method type to one of these
  (put the mapping on the gateway config or in a small lookup).
- **Related fix:** change `ledger.ea_id` from `ON DELETE CASCADE` to
  `RESTRICT`. Deleting an EA must never erase ledger history.

### 1.4 Additions to the gateway plugin contract (`types.ts`)
Keep the existing rule: plugin methods make provider API calls only and
never touch storage.

```ts
createPaymentSession(ctx, args: {
  sessionId: string;            // our id; used as idempotency key + metadata
  amountMinor: number;          // cents
  currency: string;
  customerRef?: string;         // required when saving or using a saved method
  savedMethodRef?: string;      // pay with a stored method
  saveMethod: boolean;          // Stripe: setup_future_usage = 'off_session'
  paymentTypes: string[];
  description: string;
  metadata: Record<string, string>;
}): Promise<{ providerRef: string; clientSecret: string; publicConfig: Record<string, unknown>; status: NormalizedPaymentStatus }>;

retrievePayment(ctx, providerRef): Promise<NormalizedPayment>;

verifyWebhook(ctx, rawBody: Buffer, headers: Record<string, string>): NormalizedGatewayEvent; // throws on bad signature

payComponentId?: string;        // client component, like addComponentId
```

`NormalizedGatewayEvent` has these fields:
- `{ eventId, type, providerRef?, methodRef?, amountMinor?, currency?, failureCode?, failureMessage?, methodSummary? }`
- `type` is one of `payment.processing | payment.succeeded | payment.failed | payment.canceled`.

Implement these in **both** `stripe.ts` and `dummy.ts`. The dummy gateway
must be able to simulate succeeded, failed and processing payments so every
flow can be tested without Stripe.

Add a `webhookSecretName` config field to the Stripe plugin. It works like
`secretName`: the config stores the secret's **name**, and the value is
resolved from the environment registry.

---

## Phase 2: Authorization and the checkout API

### 2.1 New policy `ledger.ea.pay` (`shared/access-policies/ledger/ea/pay.ts`)
Model it on `ledger/ea/edit.ts`, but:
- Do **not** add a blanket `staff` grant. Staff payments are out of scope
  for v1.
- For `worker` EAs, require both the `worker.mine` policy and the
  `worker.ledger.pay` permission.
- For `employer` EAs, require both the `employer.mine` policy and the
  `employer.ledger.pay` permission.
- Deny every other entity type.
- Register the new permissions under the `ledger` component in
  `shared/components.ts`.

### 2.2 Server-side checks (in a single `server/services/ledger/checkout.ts`)
The client sends only `{ eaId, amount, paymentMethodId?, saveMethod, statementSelection?, consentTextVersion? }`.
The server works out everything else. Reject the request with a clear
4xx if any check fails:

1. The user is authenticated and **not masquerading**.
2. The EA exists, and `ledger.ea.pay` is granted for it.
3. The account is active, and `onlinePayments.enabled` is true.
4. The EA's entity type is listed in `onlinePayments.payerTypes`.
5. The account has a `gateway_config_id`, and `resolveGateway()` succeeds.
   That means the config exists, is enabled and has its secret set, and the
   plugin's `requiredComponent` is enabled.
6. The amount has at most 2 decimals, is at least `minAmount`, and is no
   more than the **open balance computed on the server**. If
   `allowPartial` is false, the amount must equal the balance or the
   selected statement total.
7. If `paymentMethodId` is given, the method belongs to **this entity**
   (use the existing `loadOwnedMethod`), is active, and belongs to **the
   same `gateway_config_id` as the account**.
8. If `saveMethod` is set or an ACH type is allowed, `consentTextVersion` is
   present and matches the current version.
9. Rate limit: at most 5 sessions per user per EA per 10 minutes. If the
   same user already has an unexpired session for this EA in `created`
   status with the same amount, reuse it instead of creating another.

Then:
- Create the session row.
- Call `ensureCustomer` (move it out of `payment-methods.ts` into a shared
  service), but **only** when saving a method or paying with a saved one.
- Call `plugin.createPaymentSession` and store the returned `provider_ref`.

Never accept any of these from the client: `accountId`,
`gatewayConfigId`, `entityId`, `customerRef` or `providerRef`.

### 2.3 Routes (new `server/modules/ledger/checkout.ts`)
Every route is behind `requireComponent("ledger")`.

- `GET  /api/ledger/pay/eas`: EAs the current user may pay, with the open
  balance, account name, currency, allowed payment types and whether
  partial payment is allowed. Use this to decide whether to show Pay
  buttons.
- `GET  /api/ledger/pay/ea/:eaId`: the pay page payload. It includes the
  statements and invoices, saved methods filtered to the account's gateway,
  and the current consent text and version.
- `POST /api/ledger/pay/ea/:eaId/sessions`: create a session and return
  `{ sessionId, clientSecret, publicConfig, payComponentId }`.
- `GET  /api/ledger/pay/sessions/:sessionId`: session status, readable only
  by its creator or by staff. The receipt and processing screens poll this.
- `POST /api/ledger/pay/sessions/:sessionId/cancel`: cancels the session
  while it is still in `created` status.

---

## Phase 3: Webhook, posting and allocation

### 3.1 Webhook route
Route: `POST /api/ledger/gateway-webhooks/:gatewayConfigId`.
- Register it **before** the global `express.json()` in
  `server/app-init.ts`, or add a `verify` hook that keeps `req.rawBody`.
  The signature check needs the exact raw bytes.
- Call `resolveGateway`, then `plugin.verifyWebhook`. Return 400 when the
  signature is bad.
- Insert into `ledger_gateway_events`. If the unique constraint rejects the
  row, the event is a duplicate: return 200 and do nothing.
- Return 200 quickly. Process the event in the same request inside a DB
  transaction, or through the existing cron/queue infrastructure if there is
  one. Record `processed_at` or `error` on the event row.

### 3.2 Event handling (`server/services/ledger/checkout-events.ts`)
Look up the session by `provider_ref`. Ignore events for sessions that
don't exist, but log them.

- `payment.processing` (ACH in flight): set status to `processing`.
- `payment.succeeded`:
  1. **Check that the amount and currency match the session.** On a
     mismatch, set the session to error, raise an alert, and do **not**
     post.
  2. In a single transaction, lock the session row and return early if
     `ledger_payment_id` is already set. Then:
     - create the `ledger_payments` row (status `cleared`, the mapped
       payment type, `date_received`/`date_cleared` = now,
       `checkout_session_id`, and a memo such as "Online payment by
       <user>");
     - run the **same allocation path** that staff-created payments use.
       Refactor the logic behind `POST /api/ledger/payments` into a service
       function that both paths call, honoring `statement_selection`;
     - set the session to `succeeded` with its `ledger_payment_id`.
  3. If `save_method` was set, upsert `ledger_paymentmethods` using
     `(gateway_config_id, provider_method_ref)` with `created_by_user_id`
     and `consent`. It becomes the default only if the entity has no other
     active method.
- `payment.failed` / `payment.canceled`: update the session status and
  store the failure code and message.

After a webhook has been silent for about 10 minutes, a cron reconciles
sessions that are still `created` or `processing`: call
`plugin.retrievePayment` and feed the result through the same handler. Expire
`created` sessions older than 24 hours.

Out of scope for v1 (log them only): refunds, disputes, and ACH returns that
arrive after a payment succeeded. Write these to `ledger_gateway_events` so
nothing is lost.

---

## Phase 4: Shared pay UI

Build a generic page, `client/src/pages/ledger/pay.tsx`
(`/pay/:eaId`), with no provider knowledge. Provider-specific payment-entry
components go through the client payment-gateway component registry,
following the `addComponentId` pattern.

**Layout:**
1. **What you're paying:** account name and open balance. Statement or
   invoice selection, reusing `StatementPicker`. The amount field follows
   `allowPartial` and `minAmount`.
2. **How you're paying:**
   - Saved methods as radio cards ("Visa ••4242, exp 04/28" or
     "Chase checking ••6789, added by J. Smith"), with the default
     preselected.
   - A "Use a new card or bank account" option that mounts the provider
     component. For Stripe, that is a new `StripePayComponent` using the
     `PaymentElement` in payment mode with the session's `clientSecret`.
   - For a new method, a **"Save for future payments"** checkbox, unchecked
     by default. Hide it if the user lacks methods permission (employers)
     or if the method type can't be saved (`setupEligible === false`).
   - When saving, or for any ACH payment, show the authorization text from
     the payload with its version, plus a required "I authorize" checkbox.
3. **Review:** amount, method, the account being paid, and for ACH, "Bank
   payments take about 4 business days to clear."
4. **Submit:**
   - Create the session and confirm it with the provider component.
   - Disable the button while the request is in flight so the payer can't
     submit twice.
   - The provider redirect/return URL is `/pay/receipt/:sessionId`.

**Receipt page:** `/pay/receipt/:sessionId` polls the session status:
- **Succeeded:** show a confirmation number (session id), the amount, the
  method, and a link to the payment record.
- **Processing:** "We've received your bank payment. It usually clears in
  about 4 business days." The EA shows it as pending, read from open
  sessions in `processing` status.
- **Failed:** show the provider message and a "Try another method" button
  that goes back to the pay page with the form state kept.

The pay page must work at 375px wide.

---

## Phase 5: Worker workflow

**Entry points:**
- A "Pay" button on the worker's ledger or EA views.
- The worker dashboard dues widget
  (`server/plugins/dashboard/plugins/btu-dues-status.ts`): add a "Pay now"
  action when a balance is due.
- A worker with more than one payable EA (for example dues and legal
  benefit) picks the account first.

**Saved methods:**
- Extend `ENTITY_CONFIG` in `payment-methods.ts` with a `worker` entry. The
  descriptor is the worker's name plus `worker_id` / `sirius_id` metadata.
- Its policy is `worker.ledger`.
- Add a "Payment methods" tab for workers, mirroring the employer page.
  Workers can remove a method or set a default.

**Method types:** Card, wallets and ACH. The ACH authorization text must be
the consumer version (recurring debits need written authorization, and the
worker can revoke it). Keep the text in an options or config table with
versioning, not hardcoded.

## Phase 6: Employer workflow

**Entry points:**
- A "Pay" button on the employer EA summary.
- A **"Pay this invoice"** button on `ea-invoice-view.tsx` that opens the
  pay page with that invoice selected and its amount filled in.

**Visibility:**
- Contacts without `employer.ledger.pay` see the balance and a note: "Online
  payment is managed by your organization's billing contact."
- Contacts without `employer.ledger.methods` can pay with saved methods but
  cannot save new ones or remove existing ones.
- Update the existing employer payment-methods page to enforce
  `employer.ledger.methods` for add, remove and set-default. Keep
  `employer.ledger` for viewing.

**Method types:** ACH is preferred. Show it first, labeled "Bank transfer
(recommended)", and use the business ACH authorization text. The account's
`onlinePayments.paymentTypes` can switch off cards for contribution
accounts.

**Saved methods and receipts:**
- Shared saved methods show "Added by <name> on <date>".
- The receipt goes to the paying user and to any employer contacts whose
  contact type is flagged as billing (optional; see Phase 7).

**Admin:** add a screen, or a section on the employer contacts tab, where
staff grant `employer.ledger.pay` and `employer.ledger.methods` to specific
employer contacts. Look at whether `employer_contacts.contact_type_id` (a
"Billing" contact type) should grant these automatically, and **ask before
adding that coupling**.

## Phase 7: Notifications and admin (can follow v1)

- Emailed receipt through the existing comm module on
  `payment.succeeded`, and a failure notice on `payment.failed` for ACH.
- Staff view of online payment sessions (filter by status, account and
  entity), with a link from each ledger payment to its session and provider
  dashboard.
- Add unmatched or failed sessions and unprocessed webhook events to the
  existing `report-ledger-integrity` wizard.

---

## Tests (required, in `tests/ledger/`)

**Authorization.** Each case must return the expected 403 or 400, and must
not create a session:
- A worker paying another worker's EA.
- A worker paying an employer EA.
- An employer contact from employer A paying employer B's EA.
- An employer contact without `employer.ledger.pay`.
- A masquerading user.
- Staff (not allowed in v1).
- A `paymentMethodId` owned by another entity.
- A `paymentMethodId` on a different gateway config than the account.
- An account with online payments disabled or with no gateway.
- A disabled gateway config.
- An amount above the balance, below the minimum, with 3 decimals, or
  partial when partial payment is off.
- A client that sends extra `gatewayConfigId` / `accountId` / `entityId`
  fields: they are ignored, and the server-derived values are used.

**Webhook:**
- A bad signature returns 400.
- The same event twice posts only one payment.
- An amount mismatch posts nothing.
- A succeeded event for an unknown `provider_ref` is logged and not posted.
- Success with `save_method` creates exactly one saved method, even when
  the event is replayed.

**Flow (dummy gateway):**
- A card payment posts and allocates.
- An ACH payment goes created → processing → succeeded.
- A failed payment leaves the ledger untouched.
- The reconciliation cron resolves a session whose webhook was missed.

**Allocation parity:** an online payment and a staff-recorded payment with
the same statement selection produce identical allocations.

## Out of scope for v1

Autopay and scheduled payments, refunds and disputes UI, handling ACH
returns after success, guest or emailed-token payment, staff taking payments
on someone's behalf, convenience fees and surcharging, multi-currency, and
payouts to workers.

## Delivery order

Ship Phases 1 → 2 → 3 with the dummy gateway and the tests before any UI.
Then build Phase 4 alongside Phase 5 (worker). Phase 6 (employer) comes
next, then Phase 7. Each phase should be its own PR with its own
migrations.
