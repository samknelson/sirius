---
name: Test cost measurement
description: Boundaries for interpreting runner, reporter and fixture timings in test-cost audits.
---

Measure elapsed wall time outside the runner and preserve it separately from per-module collection, tests/hooks and case totals. Do not use parent-received hook events as fixture stopwatch measurements.

**Why:** Synchronous fixture commands can block a worker while its reporter events arrive in batches. Parent receipt intervals can show near-zero cleanup even when actual cleanup took substantial time. A test-body JSON span can also omit expensive fixture lifecycle and collection.

**How to apply:** Use worker diagnostics for module phases and independent, disposable fixture lifecycle probes for startup/cleanup. Label missing collection diagnostics on import failure as unavailable, not zero-cost success. Preserve cold/warm definitions and failures rather than repairing suites merely to make an audit green.

Summarizing retained evidence is a successful read operation even when the saved
test run failed; always display the saved execution status separately. Launching
tests must still return the runner's original failing status.

**Why:** A reporting command must not hide a failed execution, but re-reading
failure evidence must not be mistaken for a second failed test invocation.

**How to apply:** Keep evidence-read errors distinct from recorded test outcomes,
and never fall back from unreadable evidence to executing tests.

An empty experimental diagnostic is not proof that the installed runner cannot
measure it; verify its enablement/default retention with a bounded known chain.
Keep elapsed inclusive import time distinct from self time and never reconcile
either into CPU or additive collection/wall time.

**Why:** The original audit saw empty dependency rankings with default zero
retention. A positive cap exposed useful sequential-chain timings, but opaque
externalized imports included their hidden children and async waits counted.

**How to apply:** Inspect the installed implementation when revisiting runner
diagnostics; validate a known isolated chain without application credentials.
Retain settings alongside evidence and disclose truncation, caches, snapshot
scope and externalized dependency boundaries.
