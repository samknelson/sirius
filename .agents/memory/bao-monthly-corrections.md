---
name: BAO monthly hours corrections
description: Business rules for monthly-hours corrections (2026-12-03 ruling) and which month-level surfaces they may affect.
---
- A correction row is the worker's corrected monthly TOTAL; posting replaces only the listed workers' hours for that employer/month and bills only the difference.
- A correction requires the month's monthly upload to be completed by processing; any number of corrections per month.
- Corrections never collect withholding and never touch allocations, including the original's.
- Month status (compliance grid, reports) comes only from the monthly upload; corrections are counted, never used for status.
- Every posting to one employer/month (monthly or correction) must run one at a time, through the charge flush — otherwise two runs bill against the same old total and overcharge.
- Upload status is server-owned: only processing or an administrator may change it, because status decides correction eligibility and admin-only reruns.
**Why:** S1 behaviour adopted by ruling; S1's zero-the-parent-withholding quirk was deliberately not copied.
**How to apply:** for a new month-level guard or report, decide explicitly whether corrections belong; default is monthly-only for status and both types for posting locks and safety refusals.
