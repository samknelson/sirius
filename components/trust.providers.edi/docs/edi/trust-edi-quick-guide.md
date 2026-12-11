# Trust EDI Quick Guide

Use this guide for **Trust Provider EDI File** membership runs. You need
administrator access and Providers EDI enabled. Local 11 hours files do not use
these termination controls; their **Coverage sources** step says **Not applicable**.
For more detail, open the wizard's built-in Help.

## 1. Confirm the carrier and save Parameters

Check **Provider/carrier** before continuing. Configuration owns the benefit
scope, carrier, file settings and destination; termination choices belong to
this run's **Parameters**, not the carrier configuration.

| Parameters control | Meaning | New-run default |
| --- | --- | --- |
| **Explicit subscriber terminations** | Include evidenced ended subscribers. | On |
| **Explicit dependent terminations** | Include evidenced ended dependents, independently of the subscriber switch. | Off |
| **Termination lookback months** | Whole number **1–12**: completed calendar months before the reporting month. | 1 |

Either, both or neither switch may be on. Neither switch removes active
membership. For a role whose switch is off, ended people are omitted:
**termination by omission**. Both off means omission for both roles.
An enabled switch still requires ending evidence, last-covered coverage and
family evidence; a missing monthly record alone never proves an ending.
Corrections or later reinstatement can suppress an old ending.

**Month-boundary example:** For a November 2026 report (even with a reporting
date of November 15), lookback **1** includes qualifying October 31 coverage
ends, whose termination event is in November. Lookback **2** includes September
30 and October 31 ends—not November ends or a rolling 60-day period.
A January 2027 report with lookback 1 includes December 31, 2026 ends.
Wider windows can repeat a termination on successive reports; this is not
delivery tracking or acknowledgement-based catch-up.

Select **Save** after editing Parameters, then check coverage and **Generate**
again. Unsaved edits do not affect generation. Saving Parameters or Configuration
clears the coverage check, acknowledgement, prior output and delivery readiness.
You do not need to reselect Configuration to change termination settings;
reselection preserves those choices but requires saving Parameters again.
Wait for active checking or generation to finish before changing settings.

**Older runs:** Read the actual saved values in Parameters. Runs without
run-owned choices use their saved configuration snapshot; missing switches mean
both off. Opening an older run does not apply new-run defaults or change its
file. Saving makes the displayed choices run-owned; Retry uses saved choices.

## 2. Check Coverage sources

Opening **Coverage sources** starts a background check or reconnects to one
already running. Wait for it to finish; you may leave and return to the run.
Checking does not generate or deliver a file.

Read the displayed rule:

- **Temporary rule: conflicting coverage is left out of the file and listed here.**
  Conflicting records are excluded automatically. As a run-only fallback when
  omitting a person from a replacement file could cause a carrier to end their
  coverage, an administrator can select a competing coverage record on a
  choosable conflict (report-month, termination, ended-family, or supplemental)
  and save it for this run only.
- **Conflicting coverage stops the run. Nothing is left out of the file.**
  Conflicts require correction, including earlier conflicts within uninterrupted
  coverage. Manual source choices are refused while this rule is in force. Ask
  an administrator to review the named records, not to change the rule as a
  workaround.

A conflict means different subscriber/dependent sources or COBRA classifications
for the same person, benefit and month. Equivalent same-family, same-class
duplicates are not conflicts.

| What you see | Do this next |
| --- | --- |
| Successful check: **Excluded from this file** | Review every group, its reason and coverage record IDs. Counts are coverage record groups, not necessarily unique people. Reasons can mean membership omitted, a termination not reported, a family member not counted in an ended family's tier, or supplemental coverage not used while the member stays. Use **Download exclusion list** (or **Download coverage report (CSV)** when choices are saved) for the complete list. To fix the conflict permanently, have its source records corrected and select **Check coverage again**. When a run-only fallback is needed under the temporary exclusion rule, select a competing record and optionally add a note on each choosable conflict you want to resolve (selections remain as you page, search, or filter, and can be cleared with **Discard selections**), then select **Use N selected sources for this run** to apply all selections together in one coverage re-check: only the chosen records are included, competing candidates are left out, and choosing a subscriber's own coverage automatically restores dependents cascaded out only because of that subscriber conflict (resolving a subscriber to a dependent record keeps their dependents excluded). If any exclusions remain, review the exact list, tick the confirmation and select **Acknowledge exclusion list** before Generate. When all conflicts are resolved by choices and no exclusions remain, you can continue to Generate without acknowledging an empty list. |
| **Administrator-chosen coverage sources — this run only** | Review every saved choice, including who chose it, when, and any note. Use **Change choice** to pick another candidate or update the note, or **Clear choice** to return the conflict to **Excluded from this file**. Choices apply only to this run, never carry over to another run, and never change underlying coverage, relationship, employer, election, eligibility, or maintained span records. |
| Successful check: **Warnings (not excluded)** | Review the notices; warnings do not remove anyone. No acknowledgement is required when nothing is excluded. |
| **Historical conflicts — no effect on this file** | Expand for earlier competing records within uninterrupted coverage, not a generation job. Under the exclusion rule, matching-class evidence preserves the start date and the member stays. These notices need no acknowledgement; the stricter rule can still refuse them. |
| **Saved failed coverage check** | This is a historical failure, not live maintenance counts or a successful exclusion list. Nothing was excluded or acknowledged by that check. Resolve the named problem, then select **Check coverage again**. |
| **Stale coverage maintenance detected** (warning) | Stale or processing records in **Worker benefit coverage spans** (or **Trust WMB Terminate Events** when endings are enabled) warn rather than block. The check and **Generate** proceed using the last computed coverage spans while background maintenance catches up, and the warning carries onto **Generate**, **Results**, and **Deliver** without requiring exclusion acknowledgement on its own. If you need updated spans before sending, wait for scheduled maintenance to finish and select **Check coverage again**. |
| Missing initial coverage maintenance, disabled/ambiguous maintenance, or never-computed included span | These still block the check and generation rather than estimating dates. Ask an administrator to inspect **Worker benefit coverage spans** (and **Trust WMB Terminate Events** when endings are included) in denormalization settings and use **Refresh counts**. Backfill queues missing initial records; recompute processes stale records whose spans have not been computed yet. Let queued maintenance finish, then check again. Empty spans do not prove no coverage. |
| Failed maintenance records or **Coverage ending evidence needs correction** | Administrator review is needed. Completed maintenance does not prove consistent evidence. For `termination-coverage-missing`, compare the original scan's previous-month evidence with authoritative coverage history; for `unsupported-termination`, inspect the current scan results supporting the ending. Review historical inferred endings against source history. Preserve evidence in any approved repair, then check again. Do not add coverage, delete events, run eligibility scans or repeatedly recompute merely to pass. |
| Missing family relationship or subscriber coverage | This stops the check; it is not an exclusion to acknowledge. Ask an administrator to correct the named family/coverage evidence for the relevant month. The file cannot invent a subscriber. |
| Evidence, settings, rule or exclusion list changed | Run a fresh check; review any cleared stale choices and acknowledge any remaining exclusions again, then regenerate before delivery. Changing Configuration, Parameters, or underlying coverage invalidates stale choices and prior acknowledgements. Generation rereads evidence and stops if any saved choice became stale, if the acknowledged list changed, or if evidence changed during generation; old/partial output is not downloadable. |
| Current status unavailable | Select **Refresh status** to reconnect. Unavailable means neither success nor failure. A missing/stale heartbeat may mean interrupted work: do not start another check; ask an administrator to investigate. |
| Resource-limit or database-read failure | Give the administrator the wizard run, phase, diagnostic reference and any reported dimension, measured amount and limit. Matching diagnostics are in the application server console, not the in-app log viewer. **Final evidence validation** means Generate refused during its final recheck. No partial review or file is accepted. Follow the diagnosis before retrying; do not repeatedly retry an unchanged oversized run. |

## 3. Review before delivery

**A member omitted from a replacement membership file may have their coverage
ended by the carrier.** Acknowledgement records acceptance of the exact exclusion
list; administrator-chosen sources are a run-only fallback and do not repair or
authorize source coverage. Exclusions and chosen sources apply only to this
wizard run/file and never carry over to another run. Checks, source choices,
acknowledgements and generated files never change coverage, relationships,
employers, elections, billing, eligibility, or maintained coverage spans.

Select **Next** to reach Generate. Then review **Results**, including
**Termination role**, **Last covered date** and **Termination evidence**.
Download the **Provider file** and **Carrier-layout CSV** for review; the CSV is
for checking, not transmission as the carrier file. In **Deliver**, recheck
termination counts, inferred-history warnings, any stale-maintenance warning,
exclusion counts, any administrator-chosen sources, the recorded rule and
acknowledgement, and use **Download coverage report (CSV)** when you need both
exclusions and chosen sources in one file. Dependents held back
because their subscriber has no row for that benefit are listed there; no
subscriber row is invented.

Handle downloads, including the exclusion list, as sensitive personal data.
Generation support does not establish carrier acceptance of termination fields;
confirm acceptance before sending. Only **Deliver** sends the carrier file.
