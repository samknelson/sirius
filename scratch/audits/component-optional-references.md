# Optional component references — working review

This retained working record accompanies the registry change. The final reviewed
snapshot will be added to `docs/audits/components/`, without replacing prior audits.

## Contract

`dependsOnComponents` remains the mandatory prerequisite list.
`optionalReferences` describes guarded integrations only and does not change
enable/disable checks, migration ordering, source presence or import/table lint.
Raw optional structural observations remain visible in audit evidence.

## Confirmed optional integrations

| Consumer | Uses if available | Evidence |
| --- | --- | --- |
| debug | dispatch | Eligible-worker SQL diagnostic route requires both Debug and Dispatch. |
| dispatch.ban | dispatch.facility | Facility-ban eligibility producer returns no condition when Dispatch Facility is disabled. |
| grievance | bargainingunits | Forms gate the unit picker, its query and detail display with `hasComponent`. |
| sitespecific.t631 | contract.chat, dispatch, employer.company, facility, grievance | Each menu entry declares an explicit component gate (plus policy/permission as applicable). |
| trust.elections | trust.benefits | First-time enrollment eligibility endpoint explicitly requires Benefits; ordinary Elections remains independent. |
| bulk | ledger | Employer-compliance preparation route requires Ledger and Bulk; the compliance token plugin declares both requirements. |
| worker.comms_compliance | bargainingunits, trust.benefits | Options are conditional, and saved population restrictions fail closed if their owning component is unavailable. |

## Not automatically declared

Event-to-Ledger is the owner's intended optional integration, but the audit
identified direct charge-executor calls, not proof of a complete Ledger-off
boundary. Keep the unresolved coupling visible rather than claiming that
metadata fixes execution or source-removal safety. Apply the same caution to
Benefits charging, Worker Skills eligibility, and parent/child Dispatch or Ledger
ownership ambiguities.

Card Check and the two Ledger availability fixes are being changed by other
active tasks. Do not change their files or assume unmerged fixes are present.
The final snapshot will identify the actual revision reviewed.

ID-only tool fixtures (including synthetic `event` token roots) and the historical
GBHET Legal script are not functional prerequisites and should not gain
declarations merely to make the audit quieter. Both permanently ignored migration
components retain raw evidence and remain excluded from cleanup.
