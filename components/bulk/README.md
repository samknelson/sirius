# Bulk Messaging

This optional owner retains the `bulk` ID, `staff.bulk` permission, `bulk.edit`
policy, `/bulk` URLs, `bulk-message` token context, six `bulk_*` tables and three
component migration versions. Disabling/removing source does not delete saved
switches, messages, channel settings, participants, templates or communication
history. Never use a destructive schema push to test removal.

## Boundaries

Core owns communication delivery primitives and history, Template Studio,
generic token entity lookups, notification suppression, and report/selection
authority. This directory owns bulk authoring, recipient enrollment and
delivery orchestration (including scheduled sends and offline CSV completion).

Worker/contact lists and Worker Comms Compliance offer a typed browser slot,
not a direct import. Employer Compliance prepares and authorizes the report
snapshot before its scoped `employer-compliance.enqueue` hook delegates to the
bulk transaction. That transaction locks the draft, refuses delivery-started
targets, preserves an existing report's figures/run date, applies explicitly
selected templates, and enrolls attributed recipients together.

Generic compliance tokens stay in core. Bulk supplies frozen report lookup and
the participant-to-employer segment. The shared token kind requires only
authentication; each surface and real-record preview retains its own policy.

Help and feature-specific decisions live here; read `.agents/memory/MEMORY.md`.
The historical participant-table exclusion in core is retained vocabulary,
not a registration or permission: old process rows must not become editable
records when their source is omitted.

## Operations

**Development tables must exist when publishing to a bulk-enabled target.**
The managed Publish schema diff can otherwise delete production-only tables.
After a development database reset in such a project, use
`npx tsx components/bulk/scripts/oneoffs/create-bulk-tables-dev.ts` as documented
by that tool, before publication. Do not run it against production.

Postal mailing-list download defaults to outstanding recipients and completes
offline communication history transactionally. Re-download all is explicit.
It does not call a postal provider. Ordinary channel delivery and scheduled
jobs may contact live vendors; verification must use fake senders/private data.

The browser fixture is `npm run test:browser:postal-templates`; it is a mixed
authoring harness owned here because it imports the bulk editor. Generic
communication and Template Studio unit tests remain in core.
