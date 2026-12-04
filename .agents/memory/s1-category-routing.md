---
name: S1 category account routing
description: How S1 categorized payments/ledger rows map to S2 accounts in T18/T19, why the preflight fails closed, and what remains intentionally unattributed.
---
S1 keeps COBRA, DP, EE hours purchase and EE contributions on ONE account; S2 splits them so each benefit's own rules see their history. Rules:
- A ledger row that references a payment follows the PAYMENT's category for its account (stamp-first value is still recorded in data); a disagreeing stamp is a `category_conflict` finding, not a reject.
- The category→account mapping (`S1_CATEGORY_ACCOUNTS`) must agree with the account S2's own COBRA/DP/ECHP plugins bill to; any missing/ambiguous/disagreeing mapping stops every run, dry runs included. Never fall back to Employee Contributions for a categorized row.
- Statement month is a calendar label: substring, never a Date (no TZ shift). Month wins over the defer flag. ledger.date / payment dates never move (R1).

**Why:** with everything on Employee Contributions, October payments looked unpaid and COBRA/DP/ECHP history counted against members under the EE Contributions rule while staying invisible to its own rules (operator rulings R1–R4, Dec 2026).

**How to apply:** imported rows use charge_plugin `s1-import` and remain migration-owned, so the native COBRA lifecycle and DP per-month state do NOT treat them as their own charges/allocations — they only affect account balances. Native attribution is a separate business decision, explicitly out of scope. The financial identity audit must use the same routing as the loaders or every routed row reads as a fund mismatch.
