# BAO workflow help ownership and coverage

This is the BAO portion of the authenticated help inventory. Original family
numbers and `system:` IDs are preserved. Partial families complement generic
help; they do not transfer generic policy, payment, provider or file guidance
into BAO. All paths below are fictional record examples.

**B0** means the real signed-in listing and interactive Help dialogs have not
been verified in the application. Source/API contracts are separate evidence.
Local, administrator-authored help remains untouched.

BAO also augments `system:edi-wizard-terminations` with its two COBRA source
IDs. The shared guide keeps its ID and `/wizards/%` path and explicitly applies
only to EDI wizards. Disabling BAO removes the augmentation, not the shared guide.
The existing help API checks verify both states and unchanged sanitization.

The first ID is the focus entry checked against the positive and negative path.
Every ID has the literal `system:` prefix. Owned declarations are exercised by
`tests/help/benefits-workflow-help.test.ts`; existing summary, COBRA and
Open Enrollment help suites additionally cover their own surfaces.

| Family | Status | Representative positive path | Focus and complementary entry IDs | Negative near-miss for focus ID | Owned evidence | Matcher | Browser |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F01 | Source complete | /workers/example/benefits/summary | worker-benefits-summary | /workers/example/benefits/current | Benefits Summary page and its owned guidance | Pass | B0 |
| F02 | Source complete | /workers/example/elections/current | bao-open-enrollment | /workers/example/benefits/current | Owned Open Enrollment launch action and prerequisites | Pass | B0 |
| F03 | Source complete | /bao/dc/cases/example | disability-credit-staff, disability-credit-worker | /workers/example/sitespecific/bao/disability-credit | DC case pages, readiness, workflow and grant services | Pass | B0 |
| F04 | Source complete | /bao/cases/example | bao-cases-appeals | /bao/dc/cases/example | Case pages, appeal outcomes and member-letter consumers | Pass | B0 |
| F05 | Source complete | /cobra/cases/example/edit | bao-cobra-case-setup, bao-cobra-lifecycle | /workers/example/sitespecific/bao/cobra | COBRA case setup and lifecycle guidance | Pass | B0 |
| F06 | Source complete | /workers/example/sitespecific/bao/dp | domestic-partner-worker, domestic-partner-report | /bao/dp/workers | Worker DP page, report and billing consumers | Pass | B0 |
| F07 | Source complete | /workers/example/sitespecific/bao/beneficiaries | bao-beneficiaries | /workers/example/relations | Beneficiary page, validation and worker-own write policy | Pass | B0 |
| F10 | Source complete | /workers/example/ledger/sitespecific/bao/echp | event-center-hours-purchase | /workers/example/ledger/pay | ECHP quote and purchase handlers | Pass | B0 |
| F19 | Source complete | /config/trust/open-enrollment-windows | open-enrollment-windows | /config/default-policy | Window editor and enrollment admission/date rules | Pass | B0 |
| F20 | Source complete | /config/sitespecific/bao/premium-files | bao-premium-files, bao-member-thresholds, bao-employer-rates, bao-cobra-rates, bao-dp-rates, bao-provider-premium-rates, bao-distance-cache, bao-cobra-triggers, bao-immediate-eligibility | /config/sitespecific/bao/premium-rates | Dated rates, thresholds, premium files, distance cache and immediate eligibility | Pass | B0 |
| F26 | Source complete | /workers/example/cases | bao-entity-cases | /workers/example/notes | Related case tabs on workers, employers and providers | Pass | B0 |
| F33 | Source complete | /trust/provider/example/premium-files | bao-premium-files | /trust/provider/example | Provider premium-file tab and its payment-entry effects | Pass | B0 |
| F41 | Source complete | /reports/report_bao_dc_net_grants | dc-net-grant-report, dc-upload-review-report | /reports/contact-export | Owned DC grant and employer-upload review reports | Pass | B0 |

## Consequential distinctions retained from the original audit

- A ready DC case, an approved case and hours actually granted/queued are
  different outcomes. Evidence changes can return a case to draft. Worker and
  staff/approver views have different controls. Help must not imply that a
  worker can approve, inspect staff chronology or release queued hours.
- Benefit Appeals have explicit member-letter, trustee-review, outcome and
  exemption prerequisites. Generic status editing is not the appeal procedure;
  a recorded outcome must not be described as sending a letter or reversing
  charges unless that effect is actually implemented.
- COBRA case state, enrollment state, paid amounts and coverage are different
  facts. Case dates, qualifying events, covered people, conflicts and billing
  prerequisites remain in the COBRA guidance.
- Worker DP billing uses Paid, Partially paid and Unpaid. Historical audit
  wording about five report labels is not authority to invent worker statuses.
  Missing rates or calculation inputs do not erase retained posted charges.
- Confirming ECHP records hours; it does not collect a payment on that page.
  Premium-file generation, by contrast, posts offsetting payment entries and
  is not merely an export.
- Open Enrollment requires the configured active window, fixes January 1 of
  the plan year and has BAO-specific admission checks. Those rules do not
  describe the generic enrollment foundation.
- Monthly-hours help follows BAO's own Upload → Map Columns → Validate →
  Verify New Workers → Preview → Process → Review flow and its optional
  withholding/payment choices. It must not prescribe that sequence or
  worker-creation policy to GBHET or other clients.
- Existing lifecycle and Benefits Summary IDs remain stable. BAO declarations
  disappear from the offered system-help registry when BAO is disabled or
  physically absent. Administrator-authored database entries are not removed.

Operational migration monitoring belongs to `sitespecific.bao.s1migration`,
not to core or to this component's ordinary benefits guidance.
