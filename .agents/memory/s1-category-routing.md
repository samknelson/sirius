---
name: S1 category routing rationale
description: Why S1 payment categories are split onto separate S2 accounts and what remains intentionally unattributed.
---
S1 keeps COBRA, DP, EE hours purchase and EE contribution money on one account; S2 splits them so each benefit's own rules see their history.

**Why:** with everything on Employee Contributions, October payments looked unpaid and COBRA/DP/ECHP history counted against members under the EE Contributions rule while staying invisible to its own rules (operator rulings R1–R4, Dec 2026). Statement month is a calendar label and never moves payment or ledger dates (R1).

**How to apply:** imported rows remain migration-owned, so native COBRA lifecycle and DP month status do not treat them as their own charges/allocations — they only change account balances. Native attribution is a separate business decision, explicitly out of scope; the financial identity audit must use the same routing as the loaders or every routed row reads as a fund mismatch.
