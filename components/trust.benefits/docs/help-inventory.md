# Benefit guidance

Built-ins are contributed through the existing system-help hook and retain their IDs:

| ID | Intended pages |
| --- | --- |
| `system:benefits-recorded-coverage` | Worker current and historical coverage |
| `system:benefits-eligibility-test` | Worker eligibility evaluation |
| `system:enrollment-next` | Enrollment wizard guidance on `/wizards/%` |
| `system:election-only-one-report` | Only-One Election Violations report; requires Elections as well as Benefits |

Benefit color guides also belong here. Benefits augments the existing directory,
communication-compliance, eligibility-configuration and election guides only while
installed and enabled. Election guides retain their Elections-owned IDs and paths.
No local administrator-authored help is migrated or overwritten.

Benefits supplies the original `system:benefit-policy-configuration` paths,
summary and details when enabled, and adds benefit-description paths to
`system:rich-editor-formatting`. The retained host keeps a policy-only fallback
under the historical shared ID when Benefits is unavailable.

The original shared audit's F01 benefit coverage and F18/F41 benefit portions now
belong here. Scan and Exemptions own the other parts of F01 independently.
