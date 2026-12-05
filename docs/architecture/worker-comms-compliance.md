# Worker communications compliance

**Audience:** report, worker-population and bulk-message developers.
**Update when:** saved definitions, population extensions, evidence semantics or
draft handoff locking changes. Maintained host contract; benefit-specific
period/selection behavior remains with `trust.benefits`.

## Population and evidence

The optional `worker.comms_compliance` feature is disabled by default; packaging
or source presence does not enable it. Definitions use
`worker_comms_compliance_definition:` variables.

Reports, contact selection and dashboard counts share population/evidence
semantics. One communication must satisfy all evidence conditions; separate
communications cannot each satisfy a different condition. Sent-date bounds do
not change monthly benefit membership. Only explicit core criteria and enabled
owner-contributed fields reach the worker interpreter. Preserve opaque stored
extension fields when the editor is unavailable; do not silently ignore a saved
prerequisite and broaden the selected audience.

Historical benefit selections and period presentation belong to Benefits.
See [retained communication compatibility](optional-components.md#retained-communication-definition-compatibility)
and [Benefits guidance](../../components/trust.benefits/docs/coverage-spans-verification.md).

## Draft handoff safety

References/prerequisites are validated both when reading the report and when
handing off. Existing-draft handoffs lock the draft before validation/writes;
new handoffs validate before creation. Contact/channel pairs are deduplicated
inside one transaction and conflicts return 409, not partial insertion.
Queued, sent or permanently started drafts refuse recipient additions.
The delivery-start marker uses the same lock and survives settings edits and
recipient deletion. **Handoff never sends.** Preserve the captured report when
choosing a new or existing draft, with an optional template.

## Remaining verification boundary

The 2026-10-16 integration used real code with isolated database/browser fixtures;
it did not establish a real signed-in end-to-end run. An authorized development
no-send smoke still needs to check actual staff permissions, saved definitions,
normal enable/disable behavior, menu/dashboard visibility, monthly windows/counts
and both draft destinations. Do not enable the feature or start delivery merely
to close documentation. Remove synthetic definitions/drafts through normal UI
operations after any separately authorized rehearsal.

The historical archive reconciliation narrative is retired. The
[distribution templates](../sharing/worker-comms-compliance/README.md) remain
maintained package inputs, not a replacement for this host contract.
