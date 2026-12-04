# Duplicate workers v2 — charge notes for the Tuesday walkthrough

Question: when Verify Workers attaches an upload row to a different worker than
an exact match would have (Scenarios A–D), does the employer's bill change?

The Verify step's impact panel answers per row. "Same as if this row had
matched exactly." is shown only when no worker-dependent charge applies; an
ECHP row says its amount depends on which worker the hours go to. The dollars
on the panel and the summary bar come from the Preview step's billing
calculation, not a separate rate table.

## Charge plugins and upload hours

| Charge plugin | Runs on upload hours? | Does the worker change the amount? |
|---|---|---|
| BAO hourly (`sitespecific-bao-hourly`) | Yes (hours saved) | **No.** Rate comes from the employer's policy and the row's employment status, so the amount is the same whichever worker receives the hours. |
| ECHP (`sitespecific-bao-echp`) | Yes (hours saved, ECHP status rows) | **Yes.** Needs the worker's active trust election as of the month (the policy comes from the election's employer) and reproduces the purchase price from the worker's buildup threshold. A different worker can mean a different amount, or no charge if that worker has no election. |
| Care incentive (`sitespecific-bao-care-incentive`) | No — runs when a care incentive is saved | Not triggered by upload hours. |
| ER report to EE allocation (`sitespecific-bao-er-report-to-ee-allocation`) | No — runs when a payment is saved | Not triggered by upload hours. |
| Premium (`sitespecific-bao-premium`) and EE contribution (`sitespecific-bao-ee-contribution`) | Not directly — run on benefit eligibility (monthly benefit) changes and cron | Can follow indirectly: hours that move a worker into or out of eligibility for the benefit month change that worker's benefits, which can then create or remove these charges for the worker. |
| COBRA, Domestic Partner | No — cron | Not triggered by upload hours. |

## What to compare between modes

- **Post and flag:** hours and BAO hourly charges post immediately under the
  provisional decision. If the fund later moves the hours to another worker,
  BAO hourly stays the same; ECHP and benefit-driven charges can change.
- **Stop and resolve:** nothing for the upload posts until stopped rows are
  resolved, so no charges need correcting later, at the cost of the employer
  waiting.
