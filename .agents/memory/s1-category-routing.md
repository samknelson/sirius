---
name: S1 category account routing
description: How S1 categorized payments/ledger rows map to S2 accounts in T18/T19, why the preflight fails closed, and the approved rule for counting imported COBRA/DP history (incl. migrated COBRA cases).
---
S1 keeps COBRA, DP, EE hours purchase and EE contributions on ONE account; S2 splits them so each benefit's own rules see their history. Rules:
- A ledger row that references a payment follows the PAYMENT's category for its account (stamp-first value is still recorded in data); a disagreeing stamp is a `category_conflict` finding, not a reject.
- Category→account targets derive by default from S2's enabled COBRA/DP/ECHP/EE Contributions charge plugins (`S1_CATEGORY_ACCOUNTS` is an optional override for rehearsals/explicit `s1AccountNid` and must still agree with all four plugins); any missing/ambiguous/inactive/non-USD/disagreeing account stops every run, dry runs included. Never fall back to Employee Contributions for a categorized row.
- Statement month is a calendar label: substring, never a Date (no TZ shift). Month wins over the defer flag. ledger.date / payment dates never move (R1).

**Why:** with everything on Employee Contributions, October payments looked unpaid and COBRA/DP/ECHP history counted against members under the EE Contributions rule while staying invisible to its own rules (operator rulings R1–R4, Dec 2026).

**How to apply:** the financial identity audit must use the same routing as the loaders or every routed row reads as a fund mismatch.

## Imported history counts toward status (user ruling, Dec 2026)
Imported S1 rows on the COBRA/DP accounts count toward COBRA case and DP month status by statement month. A native charge wins its month, so S1's copy never counts twice; imported payments always count. When ownership of an imported month is ambiguous (two COBRA cases, or no single DP election+partner), never guess: COBRA blocks for staff, DP shows unattributed history.

S1 has no COBRA cases, so each S1 COBRA election gets a `migrated` case. S1 billed those months, so native COBRA billing must not bill them too. A migrated case must never be created or reshaped into another case's window; that is a staff conflict.

**Why:** the operator wanted imported history to show as paid/unpaid months without double counting native billing.

**How to apply:** amounts shown as owed must exclude ignored S1 duplicates, or members are asked to pay a month already settled natively.

## DP months S1 already billed (user ruling, Dec 2026)
Native DP billing skips any month where the subscriber's DP account carries a positive migrated S1 charge net for that statement month (no cutover month). The S1 charge is worker-level, so it suppresses every DP partner of that subscriber for the month. Existing native+S1 duplicates are never auto-reversed; they are listed for staff review on the DP workers report.

**Why:** the user chose "skip months S1 billed" over a fixed cutover month so the rule keeps working while the S1 sync still runs.

**How to apply:** if native billing runs before S1's charge for a month is imported, both exist — that is a staff-review duplicate, not something billing should silently undo.
## S1 COBRA election identification
S1's `field_sirius_trust_election_type` holds coverage tiers (Single, Single +1, Family, Waived), never `cobra`. Real S1 COBRA elections carry the mapped `COBRA` policy (`policies.sirius_id = 'COBRA'`), which `load-elections` translates to `enrollment_type = 'cobra'` so `load-cobra-cases` and S2 COBRA payment/eligibility rules see them.

## DP payment routing cutoff (user ruling, Dec 2026)
S1 only started stamping `ledger_json.category = 'domestic_partnership'` on DP charges in 2026-11, while pre-2026-11 DP payments already carried `field_sirius_payment_category = 'domestic_partnership'`. Pre-2026-11 `domestic_partnership` payments (and their referencing AR allocations) stay on Employee Contributions based on effective month (`field_sirius_statement_month` when valid, else the `America/Los_Angeles` month of `field_sirius_datetime_created`); only 2026-11+ DP payments route to the DP account. Raw `s1Category` is still preserved on the row.

**Why:** routing pre-2026-11 DP payments onto the DP account without their uncategorized pre-2026-11 DP charges created large negative DP credit balances (falsely marking 2026-11+ DP months paid via FIFO) and matching un-offset debits on Employee Contributions.

**How to apply:** T19, T18, balance parity, and financial-link inventory must all apply the same cutoff using the payment's effective month so payments and their AR allocations never split across accounts.
