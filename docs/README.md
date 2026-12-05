# Repository documentation

Start here for repository guidance; [replit.md](../replit.md) contains mandatory
authoring and validation rules. Product help lives in the existing in-app
`/config/helps` framework, not here.

| Home | Audience and purpose | Lifecycle / maintenance |
| --- | --- | --- |
| [Architecture](architecture/README.md) | Developers: shared contracts and rationale | Maintained; update with framework/ownership changes |
| [Development](development/README.md) | Contributors: workflow and existing check tools | Maintained; update with command/runner changes |
| [Operations](operations/README.md) | Authorized operators: deployment, recovery, imports | Maintained procedures; verify target, authorization and prerequisites before acting |
| [Security](security/README.md) | Developers/operators: enforced privacy, identity and delivery contracts | Maintained; update with boundary/configuration changes; not a security clearance |
| [Payments](payments/README.md) | Finance engineers/operators: payment policy, gateways and authority | Maintained; update with checkout, provider or permission changes |
| [Audits](audits/README.md) | Reviewers: dated assessments, evidence and open acceptance findings | Historical; preserve snapshot/limits, append dated corrections, never silently mark findings closed |
| [Worker communications distribution templates](sharing/worker-comms-compliance/README.md) | Receiving developers/agents | Maintained packaging inputs; both README and INTEGRATION are read by the sharing script |

## Component-owned references

Independently removable feature guidance travels with its source. Central links
may become unavailable in builds deliberately omitting that owner; this is not
permission to recreate a core-owned copy.

- [Carrier EDI specifications](../components/trust.providers.edi/docs/edi/README.md),
  including layouts, [termination policy](../components/trust.providers.edi/docs/edi/termination-policy.md)
  and [QA versus provider delivery](../components/trust.providers.edi/docs/edi/carrier-layout-qa.md).
  EDI is an **implemented optional feature, disabled by default**. Source inspection
  proves neither production enablement, actual transfers nor delivery cadence.
  These documents are not runtime carrier configuration. EDI requires SFTP,
  Relationships, Benefits and Providers, not Scan.
- [Benefits coverage spans](../components/trust.benefits/docs/coverage-spans-verification.md).
- [Scan ownership and operator tools](../components/trust.benefits.scan/docs/ownership.md),
  [approval-sensitive dependent repair](../components/trust.benefits.scan/docs/wmb-dependent-scan-repair.md)
  and [queue performance evidence](../components/trust.benefits.scan/docs/audits/performance/wmb-queue/wmb-queue-performance.md).
- [SFTP ownership/removal](../components/system.sftp.client/docs/ownership-scope.md),
  [S1 migration guidance](../components/sitespecific.bao.s1migration/docs/README.md)
  and [worker removal verification](../components/worker.aat/docs/worker-component-removal-verification.md).
- [Grievance verification limits](../components/grievance/docs/verification-limits.md).

## Placement and retention rules

- Keep current shared guidance in the audience directories above. Each maintained
  page names its audience and the change requiring an update; directory READMEs
  supply lifecycle defaults, not an automatic freshness guarantee.
- Keep deliberately curated audits in `docs/audits/<topic>/` with their essential
  SQL, JSON, HTML and reproduction helpers. They are retained source evidence.
  New unfinished/internal working reports belong in the existing tracked
  `scratch/` directory, not a second working/archive root.
- A filename containing a task number is not proof of completion. Retire completed
  handoffs only after retaining unique rules and preserving unresolved acceptance.
  [Cleanup accounting](cleanup-summary.md) records this reorganization's decisions.
- **Tool inputs need manual maintenance.** Provenance KEEP/RETIRE rows feed the
  provenance checker; help audits feed workflow tests; test-cost inventory annotates
  affected-test resource reports; sharing templates feed the package generator.
  SQL and audit scripts are executable **opt-in investigation inputs**, never
  instructions to run them during cleanup or ordinary builds.
- Do not store secrets, private-record dumps or credential-bearing links in docs.
  Tracking evidence does not make it suitable for public serving or distribution.
  This reorganization enables nothing and sends no data.
