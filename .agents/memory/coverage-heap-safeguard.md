---
name: Coverage heap safeguard
description: How the EDI coverage budget decides a heap refusal, and why Generate must not hold two evidence reads at once.
---
Heap refusal = memory still in use AFTER a full collection > 75% of the process's own V8 `heap_size_limit`; a high sync reading is only noted and confirmed at the next `yield`. Never return to a fixed byte constant or raw `heapUsed`.

**Why:** a fixed 384 MiB `heapUsed` check (copied from the test harness ceiling) refused Carelon Generate on uncollected fingerprint garbage while every real dimension was fine. With no explicit heap setting the default ceiling is >1 GiB, so the unchanged 768 MiB RSS limit is the binding one there.

**How to apply:**
- Any new budget-charging loop must call `budget.yield()` somewhere, or a high heap reading is never confirmed/refused (test stubs of the budget need `yield` too).
- Generate releases first-pass evidence/scratch before final validation; anything a later step needs from the first read must be copied into the small summary, not read from `ediCtx.coverageEvidence` (cleared).
- Fingerprint bytes must stay identical to `JSON.stringify(canonical(x))`; change only with an explicit version that forces re-review.
- Measure with the opt-in `tests/edi/generate-heap-postgres.test.ts` under `--max-old-space-size=384`; row saving dominates runtime above ~30k subscribers in the isolated cluster.
