---
name: Upload verify-step privacy and ownership
description: Why the monthly hours Verify Workers step keeps employer-safe data in the wizard and treats its decisions as server-owned state.
---
- The employer who owns an upload can read the whole wizard data blob and can PATCH it through the generic wizard update. So anything the Verify step stores there must be safe for that employer to read raw, and anything that decides which worker a row posts to (or lifts a hold) must be stripped from client creates and updates and written only by the step's own handlers.
  **Why:** spec rule — employer users never see another worker's identity; a forged decision would post hours to an arbitrary worker or bypass a fund-review hold.
  **How to apply:** add viewer-specific identity at read time, never store it; any new decision field joins the server-owned list.
- Rows held for fund review keep their candidate workers only on the review item, not in the upload.
- Decisions must apply in every feed mode (create and update) before the mode branch, and Preview must group rows by the worker they resolve to, not by SSN.
- Clearing persisted step output needs an explicit `null`: wizard progress writes are JSON-merged, so an `undefined` key silently keeps the old value.
- Staff vs employer is decided by the `staff` permission; employer ownership checks also admit staff.
- Blocking and holding stay behind an off-by-default switch until match calibration is signed off.
