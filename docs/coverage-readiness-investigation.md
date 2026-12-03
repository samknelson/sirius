# Coverage readiness investigation

## Open incident: staging evidence on 2026-11-21

### Operator-supplied database snapshot at 16:54 UTC

This later evidence supersedes the initial access-blocked observations below,
but **does not establish recovery**. The operator supplied the read-only
snapshot at **2026-11-21 16:54:36.925999+00** and schema preflight at
**16:55:07.430331+00**. Database timezone was `GMT`;
`coverage_readiness_work` existed with all seven expected diagnostic columns.
This confirms the attribution schema, not the entire application schema or
the revision of each serving API process.

The saved-check result identifies EDI configuration
`9748ccb0-e88b-4c8c-9027-672f478b8c0f`, check started
**16:46:20.264 UTC** and failed **16:46:23.042 UTC**. That matches the reported
08:46:23 finish in UTC−08:00 and occurred after the deployment controller's
16:41:44 success. A second saved record with the same start time remained
`in_progress`; the aggregate query does not expose wizard IDs or execution
ownership, so it cannot establish whether this is duplicate work, an abandoned
record or a distinct saved wizard. Do not reset it on that evidence.

| Producer/configuration | Whole-worker readiness at 16:54:36 UTC |
| --- | --- |
| Spans `0406b4a3-d991-452f-9b50-d475edc7caaf` (enabled) | 119,941 population, 119,914 OK, 27 stale, zero missing or failed; admin and EDI counts agreed |
| Termination `b0672afc-76ed-42d9-900e-c7c6fc7ac595` (enabled) | 119,941 OK, zero missing, stale or failed; admin and EDI counts agreed |

All 27 stale span rows were **unclaimed**, with stale timestamps from
**16:50:53.585 through 16:54:35.672**. The newest successful span computation
was **16:51:01.095**. Thus this snapshot shows recently queued work while
computation has also advanced; it does not show old abandoned span claims.
It cannot prove that the original 113 workers drained, since the same worker
can be invalidated again and individual identities were intentionally omitted.

The cumulative attribution baseline is:

| Configuration | Operation | Calls | Affected invalidations | Last operation timestamp |
| --- | --- | ---: | ---: | --- |
| Termination | `wmb_scan_completion_handoff` | 287 | 341 | 16:54:36.743 |
| Spans | `role_history_source_change` | 63 | 191 | 16:54:35.677 |
| Spans | `scan_worker_requeue` | 3 | 4 | 16:46:36.834 |
| Spans | `termination_evidence_change` | 10 | 11 | 16:52:09.706 |

Affected counts are invalidation operations, not distinct people or the current
stale count; the counter's installation/reset baseline was not supplied.
In source, `role_history_source_change` is the shared WMB/relationship/cascade
source-write boundary. `termination_evidence_change` is recorded only when
termination event replacement inserts, deletes or changes JSONB evidence.
The counters therefore distinguish actual recorded source-boundary work from
blanket scan-completion span invalidation, but do not attribute all 27 rows
to a particular scan or prove every source change was necessary.

There was concurrent scan activity: **54,239 pending monthly-batch jobs**,
**14 processing**, **1,475 monthly-batch successes in the preceding hour**,
and **9 monthly-batch failures** in that hour. The oldest processing pick was
**2026-11-20 01:18:19.633**, the newest **2026-11-21 16:54:36.828**.
COBRA-triggered results also included 9 successes and 11 failures in the
preceding hour. Scan failures are a separate queue result, not the zero
denorm-error count. The very old processing pick warrants checking execution
ownership; it does not prove the entire queue is blocked while other jobs
continue completing.

The source's span drain is bounded to 5,000 rows per plugin per sweep and is
subscribed to the shared ten-minute tick, alongside the separately configured
`denorm_stale` cron and admin action. New source writes can therefore leave
recent unclaimed spans between drain runs. This is a demonstrated mechanism
consistent with this snapshot, **not yet proof of the live tick's execution or
eventual convergence**. A second contemporaneous snapshot plus effective cron
settings/history is needed to distinguish sustained source production from a
missed/blocked drain. No additional application correction or staging mutation
is justified from this one snapshot alone.

**Next evidence:** repeat the same snapshot after a scheduled drain boundary,
capture the effective denorm/scan cron switches and schedules and their recent
run results, and confirm API runtime/boot identity. Attribute the counter
deltas before authorizing any maintenance, and retain a fresh successful
coverage check plus a subsequent producer/drain observation as the recovery
criterion. No carrier generation or delivery is authorized.

### Second operator snapshot at 17:10 UTC

At **2026-11-21 17:10:32.663204+00**, spans had **75 stale**, zero missing
or failed, with admin and whole-worker EDI counts still agreeing. Termination
remained **119,941 OK**, zero missing, stale or failed. Both configurations
remained enabled with the same IDs.

Across the **15 minutes 55.737205 seconds** between snapshots:

| Operation | Additional calls | Additional affected invalidations |
| --- | ---: | ---: |
| Upstream scan completion handoff | 381 | 469 |
| Span role-history source change | 88 | 235 |
| Span scan-worker requeue | 1 | 1 |
| Span termination-evidence change | 5 | 5 |

Pending monthly jobs fell **54,239 → 53,858** (381 fewer); processing remained
14. These concurrent figures support ongoing scan production rather than a
globally stopped scan queue, without proving each source invalidation came
from those exact jobs. The success/failure counts are rolling one-hour
windows, so their difference is not an interval completion count.

Newest OK span computation advanced **16:51:01.095 → 17:00:47.909**.
The oldest currently stale span timestamp advanced
**16:50:53.585 → 17:00:47.176**, and newest stale was **17:10:25.972**;
all 75 were unclaimed. The data demonstrates computation progress and fresh
invalidations; it does not show one unchanged set of rows stuck since the
failed check. Since an invalidation replaces `stale_at`, this is not proof
that every prior stale worker was successfully recomputed.

The operator also supplied saved cron configurations at **17:11:18 UTC**:
`denorm_backfill` enabled at `0 * * * *`, `denorm_stale` enabled at
`30 * * * *`, and `process-wmb-batch` enabled at `*/4 * * * *`.
The queued scan population covered **October and November 2026**:
26,904 and 26,938 pending respectively, with 7 processing for each.
The November processing group still included the November 20 01:18:19 pick.
No ownership/reset is inferred or authorized.

The supplied **Denorm Stale Recompute** live run reported **396 recomputed,
zero errors**, including **369 spans and 27 role-history rows**. Its UI
showed a 00:30 start, an 08:31 completion and 59.94-second duration; those
rendered times cannot be treated as one consistent timezone or correlated
to this interval without raw timestamps. In any case it is not the missing
ten-minute emitter history.

**Remaining narrow diagnostic gap:** the actual ten-minute drain is driven
by **Cron Tick Emitter**, plugin ID `cron-tick-emitter`. The earlier settings
query filtered it out. Obtain its enabled switch, saved schedule and live
history covering 17:00 and 17:10 UTC, including `emitted`, `since` and any
subscriber `failures`. A nominally successful emitter run may include
subscriber failures in its summary. The 17:10 snapshot was only 32 seconds
after the boundary; it cannot alone establish a missed or blocked drain.

These two snapshots explain recurring recent work through observed source
operations and bounded processing, but do not yet prove a specific
application defect, all-source convergence, or successful staging recovery.
No code, scheduling or maintenance correction was performed. The next step
is emitter evidence, not another blind rebuild or repeated zero-count chase.

### Emitter configuration and operator history at 17:28 UTC

At **2026-11-21 17:28:36.573606+00**, the operator confirmed
`cron-tick-emitter` configuration
`e4527c27-773a-4d65-b932-bb072dde61f9` was **enabled**, scheduled
`*/10 * * * *`. Supplied live scheduler runs were successful, lasting
**47.84 seconds** and **82.63 seconds**, and neither supplied summary
included subscriber failures. Both emitted `10m`, `1h`, `2h`, `4h`, `8h`.
Thus a disabled emitter is not supported by the evidence.

The displayed first start/completion were **01:00:00 / 09:00:47**, with
`since: 2026-11-21T08:50:00.194Z`; the second displayed
**01:20:00 / 09:21:22**, with
`since: 2026-11-21T09:10:00.140Z`. These must not be silently relabeled
17:00/17:20 UTC. Source inspection identifies a concrete timestamp
inconsistency: run creation leaves `started_at` to the database's naive
`now()` default, completion writes a mapped JS Date, and emitter dueness
uses the mapped defaulted start as an instant. In a non-UTC application DB
session this can shift the prior-run instant and re-emit coarse periods.
The external SQL client's `GMT` session does not establish the API pool's
session timezone.

This anomaly does **not** account for the observed span source invalidations:
the denorm subscriber listens only to `10m`, not the repeated coarse ticks,
and the other current tick subscriber is the usage-alert notifier, not a WMB
scan producer. Do not broaden this incident into a general timestamp rewrite
or present a timer fix as the correction for the reported coverage failure.
Full running API/DB-session identity remains unverified.

The actionable coverage finding is **ongoing source invalidations alongside
bounded, progressing span recomputation**, not missing initial population or
termination backlog. A narrowly scoped recovery attempt may be proposed:
reconfirm upstream readiness, run one bounded stale recompute for the span
plugin, refresh counts and immediately perform one fresh coverage check
without generation/delivery. This is a real maintenance write and requires
operator authorization first. Continuous scans may invalidate results during
that attempt; if it fails, retain the failure and stop rather than loop
rebuilds or bypass the readiness barrier. No recovery action has yet been
authorized or performed, and no fresh successful coverage check was supplied.

### Authorized recovery scope

The operator explicitly approved **one bounded staging recovery attempt**:
refresh upstream/span readiness, run the existing span-only **Run recompute
now** action once if upstream is current and neither producer has missing or
failed records, then admit one fresh coverage check if both producers are
fully ready. If a check is already active, reconnect rather than start another.
Opening Coverage sources may itself admit the check; that consumes the one
attempt and does not authorize an additional retry click.

The approved span configuration is
`0406b4a3-d991-452f-9b50-d475edc7caaf`; upstream termination is
`b0672afc-76ed-42d9-900e-c7c6fc7ac595`. Capture the recompute result,
refreshed counts and new coverage-check start/finish/result, then observe
readiness after the next scheduled drain cycle. If readiness does not reach
zero or the check fails, retain evidence and stop instead of repeating
maintenance.

Authorization does **not** include clearing records, backfill, eligibility
scans, changing/stopping cron jobs, resetting scan claims, deployment, carrier
generation or delivery. The operator performs the actions in their existing
authorized session; the executor still has no direct staging access.
**Approval is not evidence that an action ran or that staging recovered.**

### Ready population, followed by an ending-evidence refusal

The operator reported independently disabling **Process WMB Batch** because
its ongoing processing kept adding stale spans. This was an operator action,
not an executor change and not part of the previously approved scope, which
explicitly left scans running. Record the operational consequence: unfinished
batch scan work is paused, not completed. No re-enable or further cron change
has been authorized or performed by the executor.

At **2026-11-21 17:42:26.776829+00**, both selected denorm configurations had
**119,941 OK, zero missing, zero stale and zero failed**, with admin and
whole-worker EDI counts agreeing. The operator's one span recompute returned
**zero recomputed** and a refresh left counts unchanged. That is an empty
stale batch, not a failed recompute. This is stronger operational evidence
that ongoing scan/source work was preventing a quiet readiness observation;
it is not proof of convergence with scans enabled.

The subsequent saved check, displayed finished **2026-11-21 09:45:07 AM**,
refused with **“Coverage ending evidence needs correction:
termination-coverage-missing”**, rather than the previous stale-readiness
error. If displayed in UTC−08:00, this finish is **17:45:07 UTC**; retain the
displayed value until its raw timestamp is supplied. The attached error
lists **21 examples**, all for one benefit's **November 2026** terminations.
The reader deliberately limits its diagnostic query to 21 rows, so this
does not establish the total affected population. Do not copy the supplied
worker/event identifiers into this incident record.

The check therefore reached maintained ending-evidence validation beyond
the initial readiness gate, but **did not complete Coverage sources**.
An OK denorm status means computation completed; it does not mean the
computed payload is free of evidence issues. Span derivation records
`termination-coverage-missing` when a retained termination event has no
immediately preceding coverage month and has not been retired by current
or later coverage. For the supplied examples the missing prerequisite at
derivation was **October coverage supporting a November ending**.

This narrows the remaining blocker to source/evidence integrity or
invalidation, not an unprocessed stale-row count. Before any correction,
compare the persisted issue against current prior-month coverage, retained
event provenance, the supporting scan's status, and unfinished scan work for
that scan owner. That distinguishes a still-valid missing-source refusal
from a ready-but-outdated diagnostic or bad termination production. Do not
delete events, invent October coverage/dates, exclude people, acknowledge
the issue or repeatedly rebuild to get past it. No successful check or
carrier generation/delivery was reported; the incident remains unresolved.

### Ending-evidence classification at 17:52 UTC

The operator's **2026-11-21 17:52:51.564+00** read-only summary establishes
**60** `termination-coverage-missing` issues for the selected benefit's
November 2026 endings, not merely the error message's 21 examples:

| Event authority | Older coverage before October | Supporting scan | Unfinished owner scan work | Issues |
| --- | --- | --- | --- | ---: |
| Inferred | Yes | None linked | No | 5 |
| Inferred | Yes | None linked | Yes | 2 |
| Other/unmarked | No | Success, COBRA-case trigger | No | 2 |
| Other/unmarked | No | Success, monthly batch | No | 21 |
| Other/unmarked | Yes | Success, monthly batch | No | 30 |

All 60 span statuses were OK, their termination events still existed, and
none had October coverage at the time of this query. Thus the persisted
missing-prior-month issue is not explained by October coverage already
existing but failing to invalidate an old issue. Null linked scans on the
seven inferred events are not failed scans; historical inference has a
different authority. The owner-work flag is not a full family inventory.

Source trace found a specific semantic mismatch to investigate before
correcting the 53 scan-backed events: `benefits-scan` deliberately chooses
`scanType: continue` for a benefit present in **either the previous month
or the current month**. The termination producer interprets failed
`continue` as evidence of a previous-month grant. A deletion of current-only
coverage can therefore produce a nominal termination without that grant.
However, today's missing October rows do not prove they were absent when
each scan ran; later source corrections can also remove a formerly real
October grant. The saved per-person `previousMonthBenefitIds` can distinguish
these cases without inventing source history. Inspect its aggregate
present/absent/unrecorded classification before applying a producer repair
or touching retained events. Preserve both the original scan results and
inferred-event ownership; do not recast refused starts or current-only
deletions as historical continuation evidence.

No repair, rescan, event reconciliation or further staging maintenance was
authorized or performed on the basis of this classification. The batch job
remains operator-paused unless the operator reports otherwise.

### Scan-time evidence at 17:59 UTC and bounded producer correction

The operator's read-only query at **2026-11-21 17:59:37.883729+00**
classified the 53 scan-backed issues using their original saved person
snapshots:

| Trigger | Previous-month benefit in original snapshot | Issues |
| --- | --- | ---: |
| COBRA case saved | Absent | 2 |
| Monthly batch | Absent | 30 |
| Monthly batch | Present | 21 |

This demonstrates the continuation/termination mismatch affected **32**
reported endings. The other **21** scans recorded prior coverage which is
absent now; the query does not explain its subsequent removal. The seven
inferred endings remain a separate source-history discrepancy. None of
these observations authorizes new eligibility decisions or source repair.

The local correction derives a tri-state `previousMonthCovered` fact from
the persisted scan's matching person/source snapshot, then excludes only
explicitly absent previous-month coverage from scan-confirmed termination
production. It does not change eligibility evaluation or the meaning of
`continue` elsewhere. Missing, malformed or ambiguous snapshots retain
legacy behavior and downstream consistency refusals rather than guessing.
Newer coverage cannot promote a failed start into ending evidence.

Recomputation still uses the existing ownership-aware event replacement:
inferred events are protected, confirmed evidence wins collisions, and
actual source changes retain transactional invalidation and after-commit
delivery. Whole-population readiness, claim/generation fencing and final
evidence consistency checks are unchanged. No migration marks statuses
ready or automatically queues a population rebuild.

**Staging remains unresolved.** This correction is local and is not a
deployment or maintenance authorization. After the corrected revision is
separately authorized and deployed, repair needs a separately approved,
bounded recomputation of the evidenced affected termination owners followed
by their span drain, retaining original scan snapshots. Do not blindly
rebuild the whole population. The 21 previously covered and seven inferred
cases require source-history diagnosis before choosing a repair; this
producer correction does not resolve them. The operator-paused batch job,
remaining queue, actual serving revision and a fresh successful coverage-only
check still need correlated recovery evidence. No carrier file was generated
or delivered.

Existing built-in EDI help now distinguishes computed OK from consistent
ending evidence, explains missing prior-month coverage, and warns against
inventing grants, deleting events or running scans merely to pass the check.
The guidance stays in the existing registered wizard help entry.

Local verification: the focused maintained-span PostgreSQL, coverage derivation,
dependent scan/termination and workflow-help suites passed **55 tests**, with
two existing skipped tests. Regression coverage exercises actual storage
snapshot extraction (including other people, source relationships, malformed,
missing and ambiguous snapshots) and the producer's true/false/unknown
handling. Existing fixtures cover real invalidations and generation fencing.
Built-in help sanitization and intended/unrelated path matching passed.
`git diff --check` passed. The development application restarted successfully;
its boot-status reported ready with the drift check passed, and the login
screen rendered. The signed-in help dialog and staging UI were not verified.
The screenshot browser reported a local Vite hot-reload WebSocket connection
failure; the proxied application boot-status and login requests succeeded.
None of this development verification is staging recovery evidence.

### Later October deletions confirmed at 19:55 UTC

The operator's read-only summary at **2026-11-21 19:55:46.854792+00**
returned all **21** previously-covered cases in one group: the latest
terminal October scan succeeded, completed **after** the supporting November
scan, and recorded deletion of the affected person's benefit. Combined with
the earlier evidence (October present in the November snapshot, absent now),
this supports later October source mutation as the explanation for this
group's inconsistent November endings. It is not an unprocessed span row:
the span computation correctly reported the resulting inconsistency.

This does not establish when either job was originally enqueued, exclude
intervening writes, or prove that October's eligibility decision was wrong.
Do not relabel the November snapshot as a failed start: it really recorded
previous coverage when evaluated. The local current-only correction
deliberately retains these 21 events and the downstream refusal.

Queue trace: bulk `enqueueMonth` inserts jobs without `scheduled_for`.
`claimNextJob` orders by `scheduled_for ASC NULLS LAST, id ASC`, not coverage
year/month; `SKIP LOCKED` prevents duplicate claims, not cross-month
dependency violations. `claimJobById` also has no predecessor-month guard.
These paths permit interleaved month evaluation, but the supplied aggregate
does not distinguish overlapping batches from a deliberately later October
correction. A global queue redesign, chronological claim guard, automatic
rescan cascade or synthetic event retirement is therefore not justified by
this evidence alone.

The required recovery for this group is an operator-approved correction
based on authoritative source history, not deletion of offending events.
If October's corrected grants are accepted as authoritative, any proposed
November re-evaluation must first verify those grants are committed and that
earlier work for the affected families is settled; preserve the existing
snapshots before an explicitly bounded chronological rescan. Such scans can
cause billing or notifications and remain **unauthorized** here. Changed
eligibility decisions must use the existing queue-completion and
ownership-aware denorm paths. The seven inferred endings still need their
own source-history classification; a successful scan is not their authority.

An empty monthly queue is not itself the EDI readiness condition. Ongoing
scans can legitimately change sources and invalidate whole-population
readiness; pausing the producer only isolates this behavior. Recovery still
requires approved handling of the paused batch, a fresh successful
coverage-only check and observation across the relevant producer/drain
cycle, without generating or delivering a carrier file.

### Seven inferred endings: October deletion evidence at 19:58 UTC

At **2026-11-21 19:58:35.776705+00**, the operator's read-only aggregate
returned all **seven** inferred-ending issues with both a retained successful
October scan and an affected-person/benefit deletion recorded in such a
scan. The earliest and latest retained deletion completion values were
`2026-11-21 04:56:41.73` and `2026-11-21 09:59:35.182`.
These are the supplied naive timestamp values, not independently verified
UTC instants. The query exposes no event-creation time, so it cannot date the
inference relative to those deletions or exclude intervening writes.

The classification now accounts for the **60** observed November issues:
32 scan candidates with explicitly absent scan-time prior-month coverage,
21 with scan-time prior coverage and later October deletion, and seven
inferred endings whose missing October support also has retained scan
deletion evidence. It does not establish that any October eligibility
decision was correct or incorrect. There is no justification for inventing
October grants or deleting all November endings to obtain a passing check.

#### Recovery decision and scope, not a write authorization

Before proposing eligibility re-evaluation, the operator must decide whether
October's deletion decisions are authoritative. If they are unexpected,
review the corresponding eligibility decisions and source inputs first;
do not restore grants simply because an old ending needs them.

If October's corrected coverage is accepted, prepare a preserved-snapshot,
bounded recovery preview in three separate ownership groups:

1. The 32 proven current-only candidates: after independently verified
   rollout of the producer correction, recompute only the affected
   termination owners and drain their resulting span work. No new
   eligibility decision is needed for this correction.
2. The 21 subsequent-deletion cases: settle earlier work for the affected
   families, preserve the old summaries, and separately authorize any
   November eligibility re-evaluation. It can change grants, billing and
   notifications and must use normal queue completion. Do not rewrite the
   old snapshot as though October had been absent at scan time.
3. The seven inferred cases: review a worker/benefit-bounded dry-run
   reconciliation against accepted retained history and an explicitly
   approved horizon, respecting historical source-completeness rules.
   Only its owning reconciler may change inferred events; this must not
   erase scan-confirmed terminations or broaden into a fleet migration.

Static inspection found the historical reconciler's worker/benefit filters
and dry-run support, but no verified registered operator action for this
exact bounded repair. Do not substitute raw DELETEs or invoke internal
helpers without the required operational gates. Likewise,
`/api/wmb-scan/process-batch` processes the general queue, not a pinned
incident cohort: its batch-size limit is not sufficient scoping while
tens of thousands of unrelated jobs are pending.

No new staging writes, scans, delivery or deployment are authorized by
this evidence. Recovery remains blocked on the source-authority decision,
verified rollout, a reviewed and explicitly authorized bounded execution
path, and a fresh successful coverage-only check with subsequent
producer/drain observation. The batch remains operator-paused unless
reported otherwise.

### Post-scan evidence at 2026-11-25 18:54 UTC and scan-reset handoff defect

GitHub deployment records show `Staging` deployed `d63567789` (which
contains the current-only producer correction) successfully at
**2026-11-22 22:33 UTC**. The saved check finished **11/25 09:20:50**
(display time) and listed 21 examples; the reader caps examples, so 21 is
not the total. The operator's read-only totals at
**2026-11-25 18:54:35.587+00** were **1,600** `termination-coverage-missing`,
**159** `unsupported-termination` and **8** `contradicted-inference`
issues across all months for the span configuration.

November classification (benefit/month scoped, no identifiers):

| Class | Snapshot prior month | Later October deletion | Terminate computed (naive) | Issues |
| --- | --- | --- | --- | ---: |
| Missing coverage, scan-backed | absent | no | 11/20 04:46 – 11/22 15:25 | 252 |
| Missing coverage, scan-backed | present | yes | 11/20 09:12 – 11/23 15:22 | 326 |
| Missing coverage, inferred | n/a | yes | 11/20 12:07 – 11/23 12:42 | 57 |
| Unsupported, scan-backed | present | no | 11/21 14:00 – 11/23 15:30 | 129 |
| Unsupported, scan-backed | present | yes | 11/21 22:36 | 1 |

None had unfinished October/November scan work; all terminate rows were OK.

* **252 absent-snapshot cases:** exactly what the deployed producer
  correction excludes, but their terminate rows were last computed before
  the 22:33 rollout. Nothing re-invalidates a producer when its code changes.
  Recovery is a bounded terminate recompute of these owners (operator
  authorization required), after which changed events invalidate spans.
* **130 unsupported cases:** first hypothesised as a lost span recheck
  after scan reset. That was **disproved**: after the authorized recompute
  (below) these spans were recomputed with scan results present and stayed
  unsupported, so that speculative change was withdrawn.
* **326 + 57 later-October-deletion cases:** source-authority decision, as
  before; no code change is justified.
* The ~965 non-November and 8 contradicted-inference issues remain
  unclassified.

#### Authorized bounded recompute, 2026-11-26

The operator marked terminate and span status rows stale only for workers
with an ending-evidence issue (an earlier attempt ran on another database
first; it marked rows for recalculation only). Terminate recomputed all
119,941 (newest 01:04:37); spans then had 213 stale and were recomputed.
At **01:17:13 UTC**: November missing-coverage **635 → 383** (exactly the
absent-snapshot group cleared), other months **965 → 438**, unsupported
unchanged at **130** November / **29** other, contradicted-inference **8**.

#### Unsupported endings: producer/reader disagreement (fixed)

Read-only classification of the 130: every span was recomputed that night
and each worker had exactly one November scan of their own. For **111**,
another owner's newest November scan named the worker and ended the
benefit; for **128**, the worker's own scan mentioned the benefit. The
terminate producer emits an ending when **any** newest-attempt action for
the person ends the benefit (and no coverage remains), but the span reader
took only the **first** scan in completion order with any matching action
and labelled a non-ending mention as `contradicted`, which derivation
reports as `unsupported-termination`. The reader now applies the producer's
rule: confirmed if any newest-attempt scan for that month ends the benefit
for the person; contradicted only if scans mention it and none end it.
Ownerless actions still belong to the scan owner only. A regression test
fails without the change. Recovery needs deployment, then a span-only
bounded recompute of the issue workers.

October reasons for the 383 remaining missing-coverage cases (aggregate):
dependent no longer selected by a valid subscriber election (222 rule
failures), no linked benefit in October (~330), active election not
covering the benefit (~33), Health Net geography rule (~15+). These are
ordinary eligibility rules; the operator has not yet decided whether
October is authoritative.

**Staging remains unresolved.**

### Initial access and deployment observations

**Unresolved. No staging recovery is established.** The operator's latest
reported check finished at **08:46:23 on 2026-11-21**, with 119,941 people,
zero missing initial records, 113 stale/processing coverage-span rows and zero
failed rows. Its timezone and selected configuration/run identity were not
provided. Earlier counts of 255, 202 and zero do not establish convergence or
identify a producer.

Authorized GitHub read-only observations around **16:51 UTC** established:

| Evidence | Result |
| --- | --- |
| `bao-stg` branch tip | `552d7e57398ece4f0e2e90bbd6430d53691e09bf`, matching the workspace HEAD |
| GitHub deployment `7966195634`, environment `Staging` | Same revision; created **16:36:13 UTC**, reported successful **16:41:44 UTC** |
| Previous staging deployment `7965721815` | `965123fd101c7cdef649b2b25b6aad8d7f8a69b3`; successful **16:03:41 UTC**, marked inactive **16:41:44 UTC** |

The successful deployment status points to the
[Flightcontrol staging deployment](https://app.flightcontrol.dev/org/cmkcpells0069h33qzcdocwlr/environments/cmsoy2hmz000nlnmja06p7r7q/deployments/cmwqmqpdj075228mw486sb789).
These are deployment-controller records, **not** a read of the serving API
process or its database. GitHub supplied no application environment URL.
The initial query using environment `bao-stg` returned no deployments; the
actual GitHub environment is `Staging`. A branch tip or an empty result for
the wrong environment must not be treated as runtime deployment proof.

If the operator's timestamp is Pacific standard time (UTC−08:00), that check
finished at **16:46:23 UTC**, after the newer deployment reported success.
This is conditional, not a confirmed correlation. Do not prescribe deploying
the same revision again as a diagnosis.

### Access blocker and next evidence

The managed production SQL read refused with “This project has no production
database.” Replit deployment metadata also reported no Replit deployment;
neither result describes the external Flightcontrol database. No connected
Flightcontrol, AWS or PostgreSQL integration was available. Existence-only
checks found no `BAO_STG_DATABASE_URL`, `STAGING_DATABASE_URL`,
`AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` secret in this workspace.
No secret values were read. No authorized staging operator session was
available.

Consequently the running API revision, diagnostic table/schema, enabled
configurations, claims, operation-counter deltas and current readiness remain
unverified. There is no evidence yet classifying the 113 rows as finite work,
starvation, legitimate mutations, redundant invalidation or a feedback loop.
The source trace and prior synthetic results below are not that evidence.

To resume, an authorized operator must supply an approved read-only staging
access path, or collect a non-personal evidence bundle using their existing
access:

1. Confirm the operator check's timezone, EDI configuration ID, wizard/run ID
   and start/finish times. Confirm the serving API image revision and startup
   migration/drift result from the linked staging deployment, not the branch.
2. Confirm `coverage_readiness_work` exists with the columns used by
   `scripts/tools/coverage-readiness-snapshot.sql` before running its aggregate
   query. Absence means diagnostics are unavailable, not zero producer work.
3. Capture the existing repeatable-read snapshot for both required denorm
   configurations, then another across an **already scheduled** producer/drain
   cycle. Include the selected configuration IDs and effective enabled state,
   relevant scan/drain cron settings and bounded maintenance run times/results.
   Compare counters only within the same configuration, deployed/schema
   baseline and interval. Do not attach names, worker IDs, scan summaries,
   credentials, cookies or raw request/response payloads.
4. Use those observations to choose a correction or propose a specific
   maintenance action for separate authorization. Do not clear status rows,
   change schedules, run eligibility scans or launch a rebuild to collect
   evidence. After correction and any authorized maintenance, capture a fresh
   **coverage check only**, without generating or delivering a carrier file,
   and observe the next relevant producer/drain cycle.

Only this investigation record changed in this incident pass; no application
defect was inferred or patched without staging evidence. No staging mutation,
deployment, scan, rebuild, cron change or carrier action was performed.
Existing in-app denorm/EDI help still accurately distinguishes missing
backfill from stale recomputation, preserves strict readiness, and warns
against clearing coverage or running eligibility scans as a refresh. No
product behavior or recovery action changed, so no help update or new
regression fixture is warranted yet. The signed-in UI and staging recovery
have not been verified.

## Evidence and limits

On 2026-11-21 the workspace's managed production read refused because this
project has no managed production database. No authorized external production
connection or signed-in operator session was available. The reported population
of 119,941, repeated 24 and zero → 202 transition therefore **cannot be
attributed conclusively** to a live producer from this workspace.

Read-only development observations at 01:09:52 and 01:10:47 UTC found 150 OK,
zero stale and zero errors for both enabled configurations:

- Worker benefit coverage spans: `a102b800-8403-4104-bc69-e78cafdaa805`.
- Trust WMB Terminate Events: `33980444-2856-434a-b6a3-835df505e20a`.

The worker-population join also returned 150, missing zero, OK 150, stale zero,
failed zero for each configuration. Span generations were all 1; upstream
termination generations ranged from 1 to 237. Those generation counts alone
do not identify an invalidating producer. The sole development EDI wizard had
no saved coverage-check status or observation timestamp. This is development
evidence, not verification of the reported environment.

The supplied repeatable-read snapshot was also executed successfully at
01:13:27 UTC: admin and EDI counts agreed in the same snapshot for both
configurations. The development scan queue contained 52 pending jobs across
worker-update, ledger-entry and COBRA-case triggers, with no processing or
recently completed jobs returned. Pending jobs are potential future source
work, not evidence that they caused the reported remote stale counts.

## Producer trace

- **Termination recomputation:** `trustWmbTerminate` rebuilds from persisted
  scan summaries and current granted coverage. Its write passes the full desired
  set to `trustWmbEvents.replaceForWorkerAndType`. Previously every invocation
  invalidated spans *before comparing events*, including empty → empty and
  unchanged inferred rows. A bounded upstream backfill/drain can therefore make
  an already-zero downstream population stale again, even when no ending
  changed. This is a proven redundant producer, not proof of the live 202.
  The repair invalidates only when a delete, insert or JSONB data change actually
  occurs, in the same transaction. JSON object-key ordering is immaterial.
  Inferred events survive absence from scan output; confirmed collisions still
  replace their authority and invalidate the worker and family receivers.
- **Scan completion and reset:** completion hands off `trust-wmb-terminate`
  seeds atomically with persisted results. It no longer blindly invalidates
  every recipient's span on every completion. A changed confirmed termination
  invalidates spans from the event replacement transaction, after semantic
  comparison. Completion still invalidates a span when the scan's new status
  or summary can change a retained coverage-inferred ending; those endings are
  the case where span computation directly consumes scan-summary availability.
  Monthly requeue, single enqueue and single/bulk reset capture retained
  `people`/`actions` recipients under lock before removing or hiding summaries.
  Those transitions remain invalidating because the prior result is no longer
  available to the span reader. These are necessary source/evidence changes,
  not removed. A continuing scan queue can keep producing genuine work.
- **Migration event reconciliation:** the historical reconciler enqueues spans
  only for actual created/removed decisions, preserves confirmed events, and does
  not enqueue in dry-run mode. It is a finite producer when its source traversal
  is finite, not a timer-triggered self-invalidation loop.
- **Coverage/family writes:** coverage creates/deletes and relationship/cascade
  changes go through the shared role-history invalidation helper, which includes
  spans. These preserve affected prior/current recipients. Real source writes
  remain authoritative even if an operator previously saw zero stale.
- **Employer classification:** patches carrying `siriusId` invalidate covered
  workers and families, including same-value patches. There is no evidence here
  of a recurring producer issuing these patches. This conservative invalidation
  remains intact; do not suppress it based on the reported count.
- **Configuration changes:** coverage-span config changes mark existing status
  rows stale through `invalidateOnConfigChange`. Missing-only backfill uses an
  anti-join and does not continually requeue already tracked workers.
- **No self-loop established:** span replacement writes its own payload, not
  upstream termination sources. Termination replacement does not schedule itself.
  Repeated no-op upstream recomputes caused redundant downstream work, but this
  alone is not an infinite loop. If stale work recurs after all upstream work
  stops, capture source operations rather than assuming another backfill.

## Read and retry trace

Admin status groups saved denorm rows by config. EDI joins all workers to the
one selected enabled config per required producer, including missing rows;
ending-enabled checks additionally require the termination producer. Both read
the application database. The read-only facade starts a read-only transaction,
not a replica connection. Generation/claim fencing and final revision checks
remain unchanged.

Admin detail inherited infinite query freshness with no polling; returning
could show an old zero. It now refreshes on mount/focus or **Refresh counts**,
labels the refresh time and prevents HTTP caching. No interval was added.
Historical wizard errors remain stored until a new check is admitted.
The existing safe-retry admission already permits failed/completed coverage
checks and refuses active/unrecognized states; isolated PostgreSQL verifies
this rather than changing the safety predicate. The client now replaces the
old failure display immediately on confirmed admission. New failures record a
finish time; older failures use start time or explicitly report no timestamp.
Each new run has a new identity and review-query key, reads readiness again,
and cannot accept a late result from an earlier attempt.

## Read-only operator correlation

`scripts/tools/coverage-readiness-snapshot.sql` captures matching counts,
generation/time ranges, queue activity, bounded producer aggregates and saved
check timestamps in one repeatable-read transaction without source payloads or
personal details.
Capture once at zero and once after recurrence, noting which configuration
the operator opened. Compare upstream draining/computation times with new
span stale times and existing job history. A shrinking upstream backlog that
eventually stops producing changes is finite catch-up. Continuing source
mutations legitimately requeue work. Identical termination replacements no
longer advance span generations, and ordinary scan completions no longer add a
second blanket span invalidation after the termination producer is scheduled.

`coverage_readiness_work` keeps one aggregate row per denorm configuration and
fixed operation category. It records cumulative call/affected-row counts and
the last call's count/time; it does not retain worker IDs, eligibility payloads,
or an unbounded event history. Scan-completion handoffs to the upstream
termination configuration are recorded separately from span invalidations.
The snapshot query reads these aggregates alongside status generations and queue
activity. This makes future recurrence attributable to a configuration and
operation category, but cannot retrospectively identify the cause of the
reported 255 without an authorized before/after read in that environment.

## Verification scope

Focused isolated PostgreSQL fixtures exercise unchanged and empty replacements,
changed authority, family invalidation, rollback, finite catch-up and convergence,
strict readiness, and failed check → completed recomputation → explicit retry
with a new identity and late-write fencing. Synthetic fixtures are not a
production recovery claim.

All 117 checks in the focused batch passed, with 5 skipped across six test
files. This includes `coverage-spans-postgres.test.ts`,
`coverage-evidence.test.ts`, WMB queue storage and built-in help. The batch
covers the inferred-evidence-only scan handoff, avoids a duplicate span
invalidation when a scan will replace an inferred event, and verifies that a
plain scan does not stale an unrelated span. TypeScript server/client checks
also passed. One-time server rendering verified failed,
in-progress and completed coverage screen states, including the failure time
and absence of obsolete failure text outside the failed state. Help recovery
copy survived the shared sanitizer, and intended paths plus unrelated near
misses were checked. These are source/render checks, not an authenticated
browser session or an opened Help dialog.

The application restarted successfully and passed its startup schema drift
gate. The browser capture of the admin detail route reached the expected
sign-in screen; authentication was not bypassed. The signed-in admin refresh
control, actual coverage retry click and Help dialog remain unverified in a
real operator browser.

No application coverage was cleared, statuses forced to OK, eligibility scans
run, full rebuilds started, or carrier files generated/delivered. Signed-in UI
and real-environment recovery cannot be verified without authorized access.
Help was updated in the existing built-in denorm and EDI wizard guidance; no
local help records were changed.

#### Reader fix verified on staging, 2026-11-30 16:14 UTC

After deployment of `a4b6d717e` (Staging success 2026-11-26 01:31:44 UTC),
the operator marked the 46 span owners with unsupported/contradicted
issues stale; the scheduled drain recomputed them before the manual action
(which then found nothing). At **2026-11-30 16:14:25 UTC** (newest span
compute 15:20:14, zero spans not OK): `unsupported-termination` **0**
(was 130 November / 29 other). `contradicted-inference` is unchanged at
**8** issues for **2** people (non-November); inference contradicted by a
scan is a separate ownership question for the historical reconciler.
`termination-coverage-missing` is unchanged: **383** November issues for
**87** people and **438** other-month issues for **22** people.

Only those three ending reasons refuse the check, and only for the EDI
configuration's benefits and report window. `conflicting-coverage`,
`subscriber-excluded` and `subscriber-missing` are handled as excluded or
refused rows elsewhere in the feed and are not this refusal.

**Staging remains unresolved:** the remaining refusal is the October
source-authority decision (plus any in-window non-November and
contradicted-inference cases), not a processing or invalidation defect.

#### Bounded November rescan and the former-recipient handoff defect, 2026-11-30

The operator confirmed October's removals are authoritative and approved a
November re-evaluation limited to the affected families. A read-only check
found 13 open queue jobs, all `processing` monthly-batch jobs claimed
2026-11-20/21 with no result (abandoned claims; none in affected families,
including relationship links). The queue never reclaims an abandoned
`processing` job; this does not block the check and is a separate defect.

The operator queued the 92 November scan owners through the normal
per-worker queue endpoint and processed them (finished 16:25:50 UTC):
68 succeeded, 21 failed with "No policy found for worker" (dependents' own
rows, scanned through their subscriber) and 3 failed creating November
coverage that already existed under another relationship (the coverage
uniqueness key excludes the source relationship). At **16:32:01 UTC**
November `termination-coverage-missing` fell **383 → 166** (87 → 34 people);
other months unchanged; no denorm rows pending.

**Demonstrated defect:** a rescan overwrites the queue row's previous
result, but the termination handoff covered only people named by the NEW
result. A dependent the subscriber's new scan no longer names (no longer
selected) — or anyone named by a result replaced by an outright failure,
which recorded no handoff at all — kept termination events derived from
evidence that no longer exists. The completion path now also marks the
termination producer stale for everyone the replaced result named, in the
same transaction, including on failure (if that handoff cannot be written
the failure is still recorded and the lost handoff logged). Regression tests
fail without the change.

Recovery for the 34: deploy, then a bounded termination-only recompute of
the people with November missing-coverage issues (the producer then reads
current scan results), after which changed events invalidate their spans.

#### Second fix verified; remaining blocker is stale historical inferred endings, 2026-11-30

After deploying `25e22ecc0` (successful 16:42:44 UTC) the operator marked
the terminate rows of the 34 November-issue people stale and recomputed
terminate then spans. At **16:50:03 UTC** November missing-coverage fell
**166 → 57** (34 → 14 people); nothing pending.

A coverage check finished **16:51:25 UTC** (11/30 8:51:25 AM operator
time) and still refused, naming exactly **7** November endings for the
EDI benefit (list cap is 21, so this is the whole in-scope set; other
months and the 8 contradicted endings are outside this feed's window or
role scope).

Read-only evidence for those 7: every event has provenance
`coverage_inferred`; each person has September coverage and no October
coverage; where a November scan exists (4 of 7) it is this morning's
successful manual rescan with a refused start and
`previousMonthBenefitIds` without the benefit. These are historical
inferences made when October coverage still existed; the confirmed October
correction removed October, so the inferred ending is now one month late.
Scans correctly never delete inferred endings; their only maintainer is the
S1 daily sync's historical WMB event phase (production profile, enabled,
cutoff = current LA month), which removes inferences no longer supported by
stored coverage.

`s1_staging.runs` on the staging database: newest run **837**, finished
**2026-11-02 13:07 UTC**. **Correction from the operator:** the daily S1
sync and the `sirius-migration` ECS task target the **S2 production**
database, never staging. Staging is periodically reset from S2 production
and has not been reset for a long time, so these rows are a copy of
production history from before the last reset, not a stopped staging sync.
Nothing on staging maintains historical inferred endings between resets.

**Staging remains unresolved.** The only reconciler for these endings
(`scripts/oneoffs/backfill-wmb-events.ts`, also the sync's event phase) has
no staging-targeted run path; running the migration task would write to
production. Recovery options, each needing separate authorization: reset
staging from S2 production (production has its own scan history and did not
receive the staging October correction, so the result must be rechecked),
or provide a staging-targeted way to run the bounded reconciler for the 7
people, then recompute spans and run a fresh coverage check.

#### Recovery plan: reset staging from S2 production, 2026-11-30

Read-only S2 production evidence (17:11:15 UTC): no recent ending issues;
`trust-wmb-terminate` enabled; **no coverage-span config or rows** (prod
code predates the span producer); **0** October/November scan results (prod
runs no scans or cron); **242,156** terminate events, all
`coverage_inferred`, rebuilt nightly from S1-loaded coverage. Prod carries
the trust-provider-edi feed configs (BAO Health Net, Kaiser, and the SMF
feeds).

Expected after the operator-chosen reset: staging boot applies pending
migrations and seeds the span config enabled; one span rebuild for the
whole population drains through the bounded ten-minute ticks; endings are
all S1-consistent inferences, so `termination-coverage-missing` cannot arise
by construction and no October/November rescan is required for readiness.
Operator must confirm outbound delivery cannot reach real people from the
copied data before staging boots. Staging-only state (October correction,
rescans, staging configs) is discarded. Recovery evidence still requires
the post-reset Check coverage result.

#### Post-reset failure: out-of-order scans, 2026-12-02

Staging check (Carelon feed) at 2026-12-02 11:31:32 AM ET refused seven
November `termination-coverage-missing` endings. All seven are dependents;
the endings are scan-made (no provenance), not migration inferences. Each
dependent now has no 2026 coverage at all.

Read-only evidence: on 2026-12-01 a `ledger_entry_saved` trigger rescanned
each subscriber for every month January–November 2026, completing in
arbitrary order. Every month's scan removed the dependent's coverage
("Dependent has none of the linked benefits", checked MLK/Health Net/
Kaiser). In all seven cases the November scan read the dependent's October
coverage before the October scan removed it (for one person the October
scan finished 4 s earlier, after November had already read it). The
terminate producer trusted November's snapshot of October indefinitely.

Correction: the scan-results read that derives "covered in the previous
month" now prefers the newest scan of the previous month that finished
after this scan was picked (same person, benefit and source relation) over
the snapshot. It remains scan evidence only; current coverage never
rewrites scan history. Regression: both orders in
`tests/wmb/wmb-terminate-events.test.ts` (fails without the fix).

Recovery requires deploying the fix and recomputing the terminate events
(their compute rule changed), then the coverage spans, then a fresh check.

Separate concern, not addressed here: whether the ledger-triggered
whole-year rescans that removed every month of these dependents' coverage
were intended.

#### Subsequent refusal: six dependent report-month records, 2026-12-02

The operator supplied a saved check displaying completion at
`12/2/2026, 12:10:19 PM`. It refused six November person-months for
`subscriber-missing`, rather than the seven missing-coverage endings.
The displayed timestamp's timezone/revision correlation is not established
by the pasted result alone; do not infer an exact post-deployment timeline.

Operator-run read-only diagnostics show all six source relationships
exist, have a start before November and no end. The six people belong to
three subscribers. Four share one subscriber. For that subscriber and
one other, there are no own or relation-sourced rows for the EDI benefit
in September–December. The remaining subscriber has own September and
October coverage, but no November coverage. Every dependent has
September, October and November rows.

The recent-scan diagnostic returned null for all six: there are no
matching subscriber October/November jobs completed within its rolling
three-day filter. This does NOT prove there are no older scans, active
jobs, or migration-owned records. It does not support attributing these
six records to the previously observed December 1 rescans.

Next evidence needed is retained October/November scan history without
the date cutoff, active job state and record-maintenance timestamps.
No coverage correction, rescan, exclusion or gate change is authorized
by these observations. The operator subsequently confirmed that Carelon
requires subscriber coverage: dependent-only coverage is not valid for
this carrier. The carrier gate must remain intact. The cause of the
inconsistent coverage records remains unproven; investigate older and
unfinished jobs for both subscribers and dependents, without the earlier
three-day completion filter. Staging recovery remains unresolved.

Read-only observation at **2026-12-02 20:25:43 UTC**, covering all three
subscribers and all six dependents: none has a retained October/November
2026 queue job in any status. Five dependents have coverage for every
month January–November, while their two subscribers have no 2026 coverage
for this benefit. The sixth dependent has September–November coverage;
their subscriber has July–October own coverage. Every returned coverage
record has null created/modified metadata. Null history does not prove
import ownership or an original creation time.

The December 1 scan-order explanation is unsupported for this cohort.
Next boundary to inspect: the retained S1 desired spans, their source
coverage dates/status and consumed fingerprints, and the source-to-target
worker/relationship mappings. The loader materializes dependent spans
independently; it does not require an own subscriber span as a condition of
import. This explains how such rows can be represented, not whether these
specific records were imported incorrectly. No correction is demonstrated
yet.

#### Retained source inconsistency established, 2026-12-02

**Subsequent correction:** the imported-span inventory below is incomplete
as an inventory of authoritative S1 coverage. The operator found another
open subscriber Carelon EAP record, beginning March 2024, absent from the
returned desired spans, and confirmed that all three subscribers are covered
in S1. The apparent source inconsistency is not established; tracing the
missing open record through staging, mapping and loader resolution now
takes priority. Do not end dependent coverage or alter source coverage on
the basis of the earlier inventory.

Operator-run read-only evidence at **2026-12-02 20:30:30 UTC** found
retained desired spans and copied S1 records for all nine people. Every
returned desired-span fingerprint matches its copied source record.
Those records were extracted **2026-11-30 08:07:56 UTC**.

Two subscribers' only retained own spans explicitly ended **2025-06-30**
and are inactive. Their five dependent spans remain active with no end:
three began March 2024 and two began July 2025. The third subscriber's
nonempty own span ends **2026-11-01**, correctly materializing only
July–October under the fifteenth-of-month rule; their dependent's active
span begins September 2026 and remains open. Each source dependent span
names the same source subscriber as its corresponding own span.
Two additional same-day start/end source spans yield empty month ranges;
they do not grant the missing November subscriber coverage.

Thus the copied source records themselves assert dependent coverage after
subscriber coverage ends. The independent span materialization preserves
this inconsistency into the report month. Matching fingerprints explain
why these records are unchanged on incremental import; there is no
demonstrated stale-date conversion or cached-source mismatch here.
This evidence concerns the source snapshot retained on staging, not live
S1 today, and does not prove that no additional unmapped source span exists.

The remaining blocker is authoritative source-owner review of the three
families: establish whether subscriber coverage is missing or dependent
coverage should end, with approved dates. No date can be inferred merely
to satisfy the check. Any source correction, sync or staging refresh needs
separate authorization; the production-targeted migration task is not a
staging repair command. Recovery still requires an authorized fresh
staging check after the approved correction reaches staging and downstream
maintenance finishes, without file generation or delivery.

Help review: existing built-in EDI guidance explicitly says missing
subscriber coverage stops the check, excludes nobody, and requires record
correction; denorm guidance says not to clear records for a failed check.
Both remain accurate. No new user-facing recovery mechanism or help change
is introduced by this investigation.

#### Open subscriber record staged but not resolved, 2026-12-02

At **2026-12-02 20:40:31 UTC**, the operator's targeted trace establishes
that the identified open subscriber record is already staged (extracted
November 30), active, beginning March 2024 with no end, but has no desired
span. Worker and subscriber references are equal and mapped to the expected
subscriber; the benefit, employer and election mappings also exist.

The record additionally names a source contact relationship for which no
relation mapping was returned. T17 selects the dependent branch whenever
that reference is present and rejects an unmapped relation, before creating
the desired span. Confirm the benefit source is staged (benefit resolution
also depends on that) and inspect the referenced source relationship.
T15 explicitly refuses owner-equals-alt relationships; a self reference is
a candidate explanation, not yet observed fact. A deleted or genuinely
unresolved dependent relation must not be converted to own coverage merely
because worker and subscriber references agree. The next diagnostic
compares relationship endpoints and import state across the three families.

At **2026-12-02 20:42:37 UTC**, a complete returned set of 13 staged
Carelon records for the three subscriber references establishes:

- The first two subscribers each have an open, active source record with
  a relationship reference whose relationship is neither staged nor mapped.
  Neither record has a desired span. The benefit source is staged, so T17's
  `relation_unmapped` branch explains their omission. The six dependents'
  active source records have staged, mapped relationships and desired spans.
- No self-relationship endpoints were observed. A relationship absent from
  staging is not proof that it is deleted in live S1 or a self-reference.
- The third subscriber's returned staged records contain no open own
  coverage record for this benefit: two ended own spans and two dependent
  spans (one empty, one open). The operator says live S1 covers all three
  subscribers; the exact open record for this third subscriber must be
  identified before assigning the same cause.

Next required source evidence: whether the first two referenced
relationships exist in live S1, and the third subscriber's open Carelon
record identity. If relationships exist, trace extraction/relationship
loading rather than editing coverage. If they do not exist, establish the
source record's intended ownership before any approved routing-field
correction. Do not globally turn dangling dependent references into own
coverage or discard the relationship check.

#### Fund statement and narrow loader correction (2026-12-02)

The user confirmed both referenced relationships are absent from S1 and
stated that the two open records are the subscribers' own coverage:
subscriber and worker are the same contact, so no relationship is needed.
T17 and the month-parity verifier now treat a record as own coverage when
its relationship reference is **unmapped** and subscriber === worker
(reported as `selfSpansIgnoringUnmappedRelation`). A mapped relationship
still follows the dependent rules, and an unmapped reference with a
different worker remains `relation_unmapped`. No logic-version bump is
needed: rejected records re-resolve on every run.

This is a source-loader change. It reaches staging only through the
production S1 sync (staging is reset from production, never synced), so
recovery still needs separately authorized deployment, sync and reset, or
another approved path. It does not address the third subscriber: staging
shows its named own record ending 2026-11-01, so under the 15th-of-month
checkpoint October is its last covered month while a dependent remains
open. That family is a separate, unresolved question.

#### Authorized staging path (2026-12-02)

The user authorized **one benefit-history import run against staging** and
a **manual November entry on staging** for the third subscriber. S1 shows that
subscriber active again after a recent admin reinstatement that has not yet
reached staged data. The loader fix was pushed to `bao-stg` (`21fea8c54`).
The executor has no staging access; the operator runs every step.

Order matters. A staging T17 run deletes any month at or before the horizon
for a migrated worker that has no matching staged span. That would remove a
manual November entry, along with any scan-made months added since the last
reset. So: dry run first and review `diff.stale`; do the real run only if the
diff is explained; add the manual month only after the run. A later staging
T17 run or reset will remove that manual month again until the reinstatement
is in staged data.

#### Superseding operator direction: manual staging repair

The operator subsequently chose a database quick fix on the current S2
staging database instead of running the import. The earlier import plan is
on hold; no import execution or successful recovery has been reported.
Prepare a narrowly scoped repair of the three subscribers' missing November
coverage using verified worker, benefit and employer mappings. Capture current
rows first, retain generation fencing and invalidate the affected family
derivations in the same transaction. Do not change source snapshots, fabricate
history, alter production, or run eligibility scans. A database repair bypasses
normal application audit/event handling and must be identified as such.
Staging resets or later import reconciliation can overwrite this temporary
repair. A fresh coverage-only check is still required.

The operator's read-only snapshot at **2026-12-02 20:59:53.749237 UTC**
returned all three worker mappings and existing October/November own coverage.
None had November own coverage for the affected Carelon benefit; the third
subscriber did have October Carelon coverage. Other benefits already existed
in November and must remain unchanged. Prepared repair scope is three
November own-coverage inserts only, with mapped employers, no source snapshot
edits, and transactional generation-based invalidation of start/restart/
termination, role history and family spans. This is a proposed manual database
repair, not evidence of execution, application audit/event delivery or recovery.

#### Manual repair applied; Coverage sources completed on 2026-12-02

The first repair attempt refused safely: its guard compared the Carelon
benefit's S2 `sirius_id` (actually `CARELONEAP`) to the S1 nid, and named a
span configuration that had since been recreated. Read-only checks then
confirmed the benefit mapping (S1 `13226278` → `c2c9e8f1…`) and exactly one
enabled configuration for each of start, restart, terminate, role history and
spans (span config now `e03af4d7-8bb7-46ba-be47-c9dda97ae7f8`), all with zero
stale rows. The corrected guard used the import id map and per-plugin config
lookup. It inserted the three subscribers' November 2026 own Carelon coverage
and invalidated their upstream derivations and family spans with generation
fencing, in one transaction. This bypassed application audit/event handling
by operator choice; a staging reset or T17 run will undo it until the
reinstatement exists in S1 data.

After the operator drained the calculations in dependency order, the
coverage-only check **completed** for **120,547 people** at
**12/2/2026 1:05:30 PM** (display time): 11 record groups left out (6
conflicting coverage, 5 supplemental not used) and 1,656 warnings (earlier
conflict in the current coverage run), exclusion list acknowledged at
1:06:19 PM. The Coverage sources readiness stage is therefore recovered on
bao-stg.

The operator then proceeded to Generate, which refused before producing any
file: `heapBytes 409215888 > 402653184`, phase *Fingerprinting evidence*,
reference `02e7557e-d31b-4542-a823-d13235142292`. No partial output was
accepted and no carrier file was generated or delivered. The heap ceiling
measures the whole API process (`process.memoryUsage().heapUsed`), not only
the evidence retained by this run, so it is a separate generation-capacity
issue outside this incident's scope.

The heap refusal itself is addressed separately: the heap dimension now
compares memory still in use after a full collection with 75% of the process's
own heap ceiling, and Generate releases its first-pass evidence before final
validation. See "Heap safeguard and Generate final validation" in
`docs/edi-evidence-background-verification.md`. Staging confirmation of
Generate for this configuration remains open.
