---
name: Alternate tax identity policy
description: Owner-confirmed identity review boundaries and reference-data lifecycle.
---

Shared placeholders require review through the existing import correction
surface, not automatic matching, automatic creation or an override queue.
An unmatched identifier does not establish that someone is new.

**Why:** The owner explicitly required review for identifiers shared by unrelated
people. Structural SSN validation is not issuance or ownership verification.

**How to apply:** Preserve this boundary in future import paths. Never add
name-only matching or automatic reconciliation between an unrelated new SSN and
an alternate-only record. Corrected SSNs belong on the worker staff identified;
retaining that worker's alternate ID is intentional. Historical bulk conversion
and the configurable ratings lookup are outside this matching policy.

System-defined alternate-tax-ID reference data belongs to the normal database
upgrade lifecycle, not an unconditional startup provisioner or a request-time
self-heal.

**Why:** The owner rejected a feature-specific startup/maintenance exception:
configuration needed by alternate-ID operations must not become a recurring
prerequisite for unrelated application features.

**How to apply:** Provision through migrations. At feature use, missing or
invalid configuration should produce a clear, read-only refusal; do not
silently recreate it or restore the special boot call.

Saved Social Security numbers are search-only, not a disclosure entitlement.
Any full-number viewing or export workflow needs an explicit product decision
before implementation; neither staff/admin status nor SSN search access is
implicit permission to disclose a saved number.

**Why:** The owner required correction of ordinary worker/CSV disclosure while
preserving internal identity reconciliation and worker self-service editing.

**How to apply:** Keep internal identity access distinct from public responses.
Do not solve a response leak by removing identity data from every storage read
or by widening the search permission into a full-number viewing permission.
