# Charge trigger ownership

A charge trigger is an executor input, not an instruction to subscribe to the
corresponding domain event. Each workflow has one billing owner:

| Trigger | Billing owner | Domain-event role |
| --- | --- | --- |
| `HOURS_SAVED` | `server/storage/worker-hours.ts` awaits execution for create, update, delete and upsert, returning ledger notifications. | `hours.saved` notifies other consumers; it must not execute charge plugins again. |
| `PAYMENT_SAVED` | `triggerPaymentChargePlugins` in `server/modules/ledger/payments.ts` awaits reconciliation, including allocation and stale-entry cleanup. | `payment.saved` is a committed notification for downstream observers/rescans, not payment reconciliation. The retained `chargesHandled` marker is descriptive, not a concurrency guard. |
| `CRON` | The `ledger-charge-cron` plugin awaits execution inside the cron framework. BAO's dedicated billing jobs and election workflow invoke their selected charge plugins directly. | There is no generic charge consumer of the `cron` domain event. Registering one would bypass job ownership and could overlap with direct execution. |
| `PARTICIPANT_SAVED` | `registerParticipantChargeListener`, installed by charge-kind registration, is the sole billing owner. | Participation saves publish the event; they do not execute billing inline. |

`registerChargePluginListeners` was retired rather than retained as a dormant
startup option. Do not restore a broad subscriber or treat an unmarked payment
event as permission to bill. An event-only payment workflow must explicitly use
the reconciliation helper rather than rely on an inactive listener.

Sequential idempotency checks do not prevent two concurrent executions from
both observing a missing ledger entry and creating side effects. Adding an
event consumer alongside an awaited owner is unsafe even if sequential replay
appears harmless.

Component-specific triggers (such as worker-month benefits and dues imports)
keep their existing component/workflow owners; this listener does not subscribe
to them.
