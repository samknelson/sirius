---
name: Detached shell processes are reaped
description: One-shot shell daemons can be reaped; use a managed background shell or service workflow for long verification services.
---

**Rule:** Do not rely on a daemon launched by a one-shot shell (`nohup`, `setsid`, `&`, or `pg_ctl start`) surviving that shell. Run long verification services in the foreground of a managed background shell, or use an actual service workflow. Stop that managed process when verification finishes. Foreground one-shot commands remain appropriate for bounded checks.

**Why:** A backgrounded `smoke-money-sync --phase hours` was killed mid-block after its launcher timed out — AFTER the block deleted a staged payperiod record but BEFORE the finally-restore ran, corrupting shared dev staging.
An isolated PostgreSQL fixture also reported successful daemon startup but was
unreachable in the next shell; its managed foreground process remained available.

**How to apply:**
- Never background a smoke/bench that mutates shared dev state; run it foreground (if it fits) or as a temp workflow.
- If such a smoke dies mid-block anyway: the lost staged record is findable as an ORPHAN — a `worker_hours` day=1 row + `s1_staging.hours_keys` key whose (worker, employer, month) has no staged payperiod group (join back through id_map). Reconstruct from a sibling record of the same worker+employer (loader consumes only worker/shop nids, date_start month, and json totals hours/by_type; title/changed/extra fields are cosmetic), using any unused nid below the bench ranges (90M+).
- Bench/smoke fixture nid ranges: trackc-bench owns 90M+, t20-write-bench owns 96M+.
