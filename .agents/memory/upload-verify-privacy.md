---
name: Upload verify-step privacy and ownership
description: Why the monthly hours Verify Workers step keeps employer-safe data in the wizard and treats its decisions as server-owned state.
---
- The employer who owns an upload can read the whole wizard data blob and can PATCH it through the generic wizard update. So anything the Verify step stores there must be safe for that employer to read raw, and anything that decides which worker a row posts to (or unblocks a stopped row) must be stripped from client creates and updates and written only by the step's own handlers.
  **Why:** spec rule — employer users never see another worker's identity; a forged decision would post hours to an arbitrary worker or unblock a stopped upload.
  **How to apply:** add viewer-specific identity at read time, never store it; any new decision field joins the server-owned list.
- The wizard stores only opaque worker ids and numbers, never another worker's identity or full SSN digits; identities are added per viewer at read time.
- Employer choices are a server-enforced subset of staff choices.
- An explicit "create new worker" decision must never fall back to the SSN's existing holder (Preview or Process, either feed mode). **Why:** that silently overwrites another person's name/DOB and posts hours to them.
- Impact figures shown for a row must follow its current decision, including decisions made on the review list.
- Decisions must apply in every feed mode (create and update) before the mode branch, and Preview must group rows by the worker they resolve to, not by SSN.
- Clearing persisted step output needs an explicit `null`: wizard progress writes are JSON-merged, so an `undefined` key silently keeps the old value.
- Staff vs employer is decided by the `staff` permission; employer ownership checks also admit staff.
- Upload mode unset = warnings only; choosing the production mode is the fund's call.
- Choosing the worker (employer pick, staff Verify decision, or review-list resolution of a stopped row) never answers "Which SSN is right?". Any posted decision that saves the row's SSN as Reported SSN (unconfirmed) opens that question at Process, even after the stopped-row item was resolved.
  **Why:** spec section 4 (A and B without a document); the walkthrough found staff decisions silently closing it, leaving reported SSNs unconfirmed forever.
