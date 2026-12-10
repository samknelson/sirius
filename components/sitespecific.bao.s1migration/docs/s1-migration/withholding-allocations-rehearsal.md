# Withheld-amounts rehearsal evidence

## Operator-supplied wet run, received 2026-12-04

Evidence: `attached_assets/Pasted--args-loader-s1-withholding-allocations-forceReconcile-_1796390511731.txt`.
The operator confirmed the target was **S2 production**. A subsequent read-only
query identified stored run 1467: started **2026-12-04 06:57:37.660 UTC**,
finished **2026-12-04 06:59:48.909475 UTC**.
This is a non-dry run of `s1-withholding-allocations`, logic version 1,
with `forceReconcile: false` and no allowed rejects. It does not establish
that a staging-only rehearsal occurred: staged S1 source data was used to write
the live S2 destination.

| Measure | Reported count |
|---|---:|
| Parents with allocation data | 1,790 |
| Zero/missing totals | 1,673 |
| Possibly wiped allocation (subset of zero totals) | 594 |
| Invalid allocation rejects | 28 |
| Ambiguous consumption rejects | 27 |
| Months created | 62 |
| Worker allocation rows created | 2,496 |
| Months with inferred consumption | 20 |
| Months without inferred consumption | 42 |
| Header/worker total mismatches | 0 |
| Worker-unmapped / wizard-missing / account-unresolved rejects | 0 reported |
| Rows updated / deleted | 0 / 0 |
| Orphaned parents / invalid merge logs | 0 / 0 |
| Destination verification failures | 0 |
| Ledger entries created | 0 |
| Run total for successfully reconciled months | 1,719,186.62 |

The parent counts reconcile: `1,673 + 28 + 27 + 62 = 1,790`.
The 594 possibly-wiped parents are already included in the 1,673 zero-total
parents; they are not additional rejects. The 62 created summary records
count months, not worker rows.

### Interpretation and outstanding triage

- **Overall run failed its reject gate.** Per-month verification passed, but
  55 rejected parents remain unresolved. The 62 successful months were committed;
  this was not a globally rolled-back run. No allowance is authorized by this
  evidence.
- **Invalid allocation (28):** the parser can reject malformed JSON, a negative
  or unparseable total, a missing/non-object/array worker map for a positive
  total, or a bad worker key/amount. The aggregate export cannot distinguish
  these possibilities. Inspect source shapes before treating them as dirty
  records or relaxing the parser.
- **Ambiguous consumption (27):** possible causes include multiple exact
  migrated payments, a same-employer amount/credit-total match with different
  workers or amounts, several months claiming the same payment, or a payment
  already consuming another wizard. Candidate matching is not restricted by
  month/date; coincidental repeated amounts are a hypothesis to investigate,
  not a confirmed cause. Do not force these months to consumed or available.
- **Possibly wiped (594):** zero/missing total plus a completed correction feed
  is only a signal. It does not prove loss, establish an amount to reconstruct,
  or authorize restoration.
- **Total mismatch (0):** applies only after parsing and wizard/account
  resolution. It does not validate the 28 invalid allocations.
- **Unconsumed (42):** means no relevant payment was found by this inference
  algorithm, not independent proof that S1 never used the amounts.
- The report omits source parent IDs and inference subreasons. Although the
  loader collects reject samples internally, its current result detail does
  not expose them. Counts alone cannot support a reject-class ruling.

### Acceptance still required

1. Identify source staging snapshot and whether employer-wizards, payments
   and ledger had completed there. Execution time is now recorded. The target is
   confirmed as S2 production; no additional production writes are authorized
   by that confirmation.
2. Obtain read-only source/inference evidence for the 28 invalid and 27
   ambiguous parents (IDs, safe shape/reason summaries and match counts;
   no names or per-worker amounts in shared reports).
3. Have the operator rule on any exclusions only after that triage. Keep
   both profiles' withholding `allowRejects` unchanged meanwhile.
4. Retain a dry-run report and an identical-command rerun on the authorized
   environment. A later dry run cannot retroactively prove pre-write behavior.
   The rerun must have zero row creates, updates and deletes, and no verification
   failures. Consumed months may move to `monthsConsumedKept`; `runTotal` is
   accumulated only for actively reconciled months, so it is not a stable
   whole-destination balance to compare across reruns.

No additional loader or database writes were performed during this analysis.

## Read-only next pass

Run `scripts/oneoffs/s1-withholding-source-inventory.sql` in the authorized
S2 production PostgreSQL session, not the legacy S1 MariaDB session.
It requires PostgreSQL 16+ (the previously inventoried target was 17.12).
It returns the latest stored loader report and source shape summaries for
nonzero or malformed parents, alongside existing allocation-row counts.
It does not reproduce consumption inference or decide reject allowances.
Its type/shape flags are investigation aids, not a replacement parser.
At preparation time, production execution was outstanding because the workspace's
external source-config connection was unreachable. The operator subsequently
ran it and supplied the results recorded below.

The inventory SQL was syntax/behavior checked on local PostgreSQL 16 using
transaction-scoped temporary fixtures (rolled back): ordinary zero totals
were excluded; negative worker-value shape, malformed JSON, and existing
consumed allocation counts were returned correctly. This is not a real-source
execution; the operator-returned production evidence is recorded separately below.

## Operator-returned production inventory, received 2026-12-04

Evidence:
`attached_assets/Pasted--parent-nid-14803380-source-json-invalid-false-allocati_1796390991821.txt`
plus the operator's query outputs in chat. The database reported `neondb`,
PostgreSQL `170012`, and `transaction_read_only = on`; both required relations
were present. The latest stored report was the original wet run above, not a
new loader execution.

The 117 returned parents reconcile exactly to the wet run's nonzero/invalid
cohort:

- 62 parents have allocation rows, totaling 2,496 rows.
- 20 parents have consumed rows, totaling **371 consumed worker rows**.
  The other 2,125 imported rows are unconsumed.
- 55 parents have no allocation rows.
- All 117 have valid source JSON, object allocation blocks, numeric header
  totals, object worker maps, and string worker amounts.
- None have negative-sign worker values or null/blank worker values under
  this inventory's shape checks.

This rules out the inspected broad shape errors as an explanation for the 28
invalid allocations. It does **not** yet identify their cause: strict decimal
format, nonzero sub-cent digits, worker-key validity and integer-cent bounds
remain untested against real source values. String amounts themselves are
supported and are not a reason to reject.

Next read-only pass:
`scripts/oneoffs/s1-withholding-parser-triage.sql`, against S2 PostgreSQL.
It returns per-parent diagnostic reason counts and redacted character shapes,
without raw worker keys/amounts, for the currently nonzero no-row cohort.
Its numeric-key check is a diagnostic approximation, not a replacement for
JavaScript `Number(key)`. It does not determine consumption.
The SQL was locally checked against rolled-back temporary fixtures covering
trailing decimal points, nonzero sub-cent digits, harmless trailing zeroes,
one-decimal amounts, negative values, invalid keys, commas, and unsafe cents.
At this point, real-source execution and the 28/27 split were outstanding;
the operator's returned results follow.

## Operator-returned parser triage, received 2026-12-04

Evidence:
`attached_assets/Pasted--parent-nid-16500226-parser-triage-no-worker-parser-iss_1796391217700.txt`.

The 55 no-row parents split exactly into 28 with detected worker-parser issues
and 27 with none. This matches the two stored reject counts, though the SQL
remains diagnostic rather than a full reexecution of the loader.

| Diagnostic group | Parents |
|---|---:|
| Suspect worker key only | 19 |
| Nonzero sub-cent amount only | 6 |
| Both | 3 |
| No worker-parser issue detected | 27 |

- 22 suspect keys occur in 22 parents, one per parent. Their exact classes
  (zero, empty, nonnumeric, etc.) have not yet been returned.
- 370 reported nonzero-subcent worker amounts occur across 9 parents.
  The redacted shapes show three decimal places, not malformed decimal syntax.
  This does not establish that the third digit is always 5 or authorize rounding.
- The triage chooses the key issue first when one entry has both a bad key and
  a bad amount, so the 370 count may omit additional sub-cent values on bad-key
  entries. A combined diagnostic must measure these independently.

Next pass: `scripts/oneoffs/s1-withholding-reject-evidence.sql`.
Query 1 returns key classifications and month-level source/rounded total
comparisons. These are hypothetical rounding calculations, not proposed
destination amounts. Query 2 returns exact/partial payment evidence, competing
parent claims and existing consumption elsewhere, without worker amounts.
It checks all parseable parents for competing claims, not only rejected ones.
The SQL does not follow worker merges (the supplied run reported none);
mapping warnings or later merge changes require separate investigation.
The source selection also relies on current wizard provenance rather than
repeating the loader's full feed-handler validation, so results are evidence,
not permission to bypass the loader.

Both queries were verified against rolled-back temporary fixtures: invalid
keys, sub-cent totals, exact plus partial matches, unresolved worker credits,
one payment claimed by two parents, and payment consumption on another upload.
Production execution was outstanding at this point; returned evidence follows.
No reject policy or parser behavior has changed.

## Operator-returned reject evidence, received 2026-12-04

Evidence:
- `attached_assets/Pasted--parent-nid-16952242-key-issues-kind-empty-key-entries-_1796392208641.txt`
- `attached_assets/Pasted--parent-nid-16500226-year-2025-month-8-unmapped-groups-_1796392213828.txt`

### Invalid allocations: identity and precision are separate issues

All 22 suspect keys are **empty-string keys**, not unmapped numeric S1 worker
IDs. Their amounts total **9,228.82** across the cohort. One entry is zero;
21 carry positive amounts. The evidence does not identify the missing workers.
Ignoring these keys would omit money, not merely repair formatting.

The 9 sub-cent parents contain 370 sub-cent entries, of which **113 are exact
half-cent entries**. Other third-decimal values therefore exist as well.
PostgreSQL's hypothetical per-entry decimal rounding increases the aggregate
worker total by **55.200 cents** (0.552 dollars), with per-parent changes from
**-2.600 to +22.000 cents**. This is not a measurement of S1's actual posting
rule, JavaScript binary rounding, or an approved normalization.

Among the 28 invalid parents, **21** have a nonzero rounded worker/header gap,
and **15** have an absolute gap larger than one dollar. These comparisons
include the amounts under empty keys; those amounts do not, by themselves,
explain the existing header discrepancies. The wet run's `totalMismatch = 0`
did not inspect these parser-rejected parents.

Do not reassign blank-key amounts by guessing, distribute a discrepancy among
workers, or assume rounding makes the headers reconcile.

### Ambiguous consumption: all 27 explained by match multiplicity

The returned 27 parents have zero unmapped worker groups. The diagnostic
payment evidence shows:

| Pattern | Parents |
|---|---:|
| Multiple exact worker/amount matches | 14 |
| Exactly one exact match, plus partial matches | 9 |
| No exact match; one partial match | 4 |

Of the 14 multiple-exact parents, 12 have no partials and 2 also have partials.
Every one of the four partial-only candidates is already consumed by another
upload. None of the compared payment credits has unresolved worker ownership.
These are not missing-worker-map failures.

This does not prove duplicate payments or authorize choosing an exact payment
by chronology. Matching is employer-wide, not restricted by work month; the
diagnostic does not establish which repeated payment corresponds to the upload.
The current loader deliberately treats even one exact match as ambiguous when
there are relevant partial matches.

### Disposition as of this evidence

Both reject classes remain blocking and both profile allow-lists are unchanged.
No operator ruling has yet authorized skipping these whole months, dropping
blank-key entries, rounding source values, or weakening consumption inference.
A blanket allowance would skip all 55 rejected parents, not import their
otherwise valid worker allocations.

The rehearsal remains incomplete: the supplied evidence covers a production
wet run and read-only triage, not a retained dry-run plus identical-command
rerun with zero row changes. Any next production write requires the operator's
authorization; environment confirmation alone was not such authorization.

The operator requested source-side review with worker NIDs. The read-only
MariaDB 10.6 query pack is `scripts/oneoffs/s1-withholding-source-review.sql`.
Each query is an independent SELECT/CTE statement, with inline review cohorts
and no temporary tables, inserts, DDL, or transaction commands, as required
by the operator's read-only S1 connection.
It names the exact 28/27 parent cohorts, returns source worker keys/NIDs and
amounts, and lists candidate S1-allocated payment ledger rows for the 27
ambiguous months. The empty-key rows intentionally have no worker NID to show.
This query pack has been run against S1; the operator-returned findings are
recorded below.

## Operator-returned S1 MariaDB source review, received 2026-12-08

Evidence:
- `attached_assets/Pasted--parent-nid-16952242-reject-class-allocation-invalid-js_1796753142048.txt` (1,908 rows across all 28 invalid parents)
- `attached_assets/Pasted--parent-nid-16500226-reject-class-allocation-consumptio_1796753148088.txt` (827 rows across all 27 ambiguous parents)
- `attached_assets/Pasted--parent-nid-16500226-withholding-worker-nid-2586056-pay_1796753153309.txt` (5,046 rows across candidate S1 payments; below the 20,000-row cap, so complete for this query scope)

### 1. Invalid allocations (28 parents): employer concentration and sub-cent signatures

- **Employer concentration:** 25 of the 28 parents belong to three employers:
  `2470090` (9), `2470089` (9), and `2470088` (7). The remaining 3 are single
  months on `2470146` (`16952242`, 2025-11), `18207556` (`18647010`, 2026-09),
  and `2470136` (`17852505`, 2026-05).
- **Empty worker keys (22 parents, 3 overlapping with sub-cents):** every bad
  key is `EMPTY_KEY_NO_WORKER_NID` (1 per parent). 21 of 22 carry positive
  withheld amounts totaling **9,228.82** (`2470090`: 3,915.75 across 8 months;
  `2470089`: 2,657.84 across 6 months; `2470088`: 811.87 across 5 positive
  months plus 1 zero-amount empty key on `18147118` 2026-07; `2470146`: 866.60;
  `18207556`: 976.76). S1 stores no worker NID for these entries.
- **Sub-cent amounts (9 parents, 3 overlapping with empty keys):**
  - `2470088` (2 months) and `2470089` (3 months): 100% of sub-cent entries end
    in `.xx5` (half-cents).
  - `2470090` (3 months): 100% of sub-cent entries end in `.xx2`, `.xx4`,
    `.xx6`, or `.xx8` (fifths of a cent).
  - `2470136` (1 month, `17852505`): third-decimal digits span `1`–`9`.

### 2. Ambiguous consumption (27 parents): all flat-rate ($50/$25) on one account

All 27 ambiguous parents are flat-rate withholding ($50 or $25 per worker, plus
3 higher multiples) on S1 account `2457513`, across 8 employers (`6632928`: 5,
`6638673`: 5, `17299102`: 4, `17301253`: 4, `17293051`: 3, `8865844`: 3,
`17302790`: 2, `17293415`: 1). Cross-checking S1 candidate payments against the
S2 production diagnostic splits all 27 cleanly into three mechanisms:

| Mechanism | Parents | S1 + S2 evidence |
|---|---:|---|
| Unique exact match in S2, blocked only by same-total payments from other months | 9 | `17293051` (2026-06/07/09), `6632928` (2025-08/11, 2026-05), `6638673` (2025-10, 2026-01/05). Each has 1 unique cleared payment matching 100% of workers and amounts, not held by any other upload; `classifyConsumption` rejected them solely because another month's payment summed to the same flat-rate dollar total. |
| Zero exact matches in S2, blocked only by a same-total payment already consumed by another upload | 4 | `17539329` (`6638673` 2026-03) and `18887339` (`17293415` 2026-10) have no exact payment in S1 either (their partial matches are from other months and already consumed). `18920871` (`8865844` 2026-10, 1 worker, $50) only matches 10 pre-October S1 payments (`2025-08-19`..`2026-09-28`) and 1 already-consumed S2 partial. `18920191` (`6638673` 2026-10, $900) had only 1 already-consumed S2 partial on Dec 4, but S1 now shows an exact cleared payment `18948111` (`2026-11-17`, 19/19 workers) that was absent from S2's Dec 4 matched cohort. |
| Identical multi-month rosters sharing `N` identical cleared payments for `N` months | 14 | 5 pairs of 2 months sharing 2 identical payments (`17299102` 2026-06/07 and 2026-08/10; `17302790` 2026-07/08; `6632928` 2025-09/10; `8865844` 2026-06/07) plus 1 group of 4 identical months sharing 4 identical payments (`17301253` 2026-06/07/08/09). Every group has exact `N`-for-`N` payment count parity in S1, so all 14 months appear paid, but worker-vector matching alone cannot pair specific payments to specific months without an explicit pairing rule. |

No code or reject-allowance changes have been made pending operator rulings.
Dry run + identical-command rerun on an authorized environment remain
outstanding.

## Operator-returned Q0 employer & industry breakdown, received 2026-12-09

Evidence:
`attached_assets/Pasted--reject-class-allocation-consumption-ambiguous-employer_1796829558612.txt`.

The 55 rejected parents split **100% cleanly by employer industry**:

- **All 27 `allocation_consumption_ambiguous` parents ($39,775.00 across 8 employers) are Event Center (`tid=1494`).**
- **All 28 `allocation_invalid` parents ($1,849,050.35 across 6 employers) are Hospitality (`tid=1493`):**
  - `2470090` PARADIES - LOS ANGELES (9 months, $788,330.41)
  - `2470088` PARADIES LB (7 months, $531,804.41)
  - `2470089` PARADIES SNA (9 months, $180,046.70)
  - `2470146` SHERATON GATEWAY HOTEL (1 month, $231,008.18)
  - `2470136` HYATT CENTRIC DELFINA SANTA MONICA (1 month, $97,871.47)
  - `18207556` HUDSON BURBANK (1 month, $19,989.18)

The operator flagged that **only Event Centers should be doing contribution
withholding**. Because the 62 months already imported in Run 1467 totaled
**$1,719,186.62**, an immediate next check was to inspect the employer and
industry breakdown of those 62 already-imported months.

## Operator-returned 62-imported-month industry breakdown, received 2026-12-09

Evidence:
`attached_assets/Pasted--employer-nid-16928206-employer-name-LEGENDS-AT-BMO-emp_1796829897962.txt`.

The 62 months imported in Run 1467 split sharply across the two industries:

| Industry | Employers | Months imported | Sum of header totals |
|---|---:|---:|---:|
| Event Center (`tid=1494`) | 9 | 33 | $58,642.24 |
| Hospitality (`tid=1493`) | 8 | 29 | $1,660,544.38 |
| **Total** | **17** | **62** | **$1,719,186.62** |

The 29 imported Hospitality months include the same Paradies, Hudson, and Hyatt
employers (`2470088`, `2470089`, `2470090`, `2470136`, `18207556`) plus
`2470093` HUDSON SNA (10), `2470239` HUDSON ONTARIO (10), and `2470091` HUDSON
LAX (1). Combined with the 28 invalid Hospitality months, Hospitality accounts
for 57 of the 117 nonzero S1 allocation parents and $3,509,594.73 of the
$3,608,011.97 total, while Event Center accounts for all 60 remaining parents
(33 imported + 27 ambiguous = $98,417.24).

The operator confirmed there are no transactions associated with the 28 invalid
Hospitality allocations and indicated they are safe to ignore. Because 29
additional Hospitality months ($1,660,544.38) were already imported in Run 1467,
the operator ran Q4 against S1 to inspect those 29 Hospitality months.

## Operator-returned Q4 Hospitality check, received 2026-12-09

Evidence:
`attached_assets/Pasted--parent-nid-19014888-employer-nid-18207556-employer-nam_1796830401298.txt`
cross-referenced with the S2 production inventory
(`attached_assets/Pasted--parent-nid-14803380-source-json-invalid-false-allocati_1796390991821.txt`).

- **Every single one of the 8 Hospitality employers in the 29 imported months
  pays on S1 account `2457512` (employer-side hourly contributions, plus
  `17602972` on Hyatt Centric) — never on `2457513` (worker-side withholding).**
- Per-worker amounts on those 29 months are employer hourly contribution
  amounts ($300–$2,700/worker/month), not flat-rate Event Center worker
  withholding.
- Cross-referencing with S2 production's Run 1467 inventory proves:

| Industry | Months imported | Existing rows | Consumed months | Consumed rows | Unconsumed months | Unconsumed rows | Header total |
|---|---:|---:|---:|---:|---:|---:|---:|
| Hospitality (`tid=1493`) | 29 | 1,424 | 0 | 0 | 29 | 1,424 | $1,660,544.38 |
| Event Center (`tid=1494`) | 33 | 1,072 | 20 | 371 | 13 | 701 | $58,642.24 |
| **Total** | **62** | **2,496** | **20** | **371** | **42** | **2,125** | **$1,719,186.62** |

All 29 imported Hospitality months (1,424 rows) are sitting **unconsumed** in
S2 production. Because none are consumed, scoping the S1 withholding loader to
Event Center employers will simultaneously eliminate all 28 `allocation_invalid`
rejects and cleanly remove all 1,424 unconsumed Hospitality rows on the next
reconcile via `emptyPlans`.

## Operator ruling & loader update (2026-12-09)

- **Event Center scoping approved:** The operator approved restricting
  `s1-withholding-allocations` (now `LOGIC_VERSION = 2`) to Event Center
  employers only (`options_industries` matching `Event Center`, failing closed
  if that industry option is missing). Non-Event-Center parents are skipped
  before parsing (`nonEventCenterSkipped`) and any previously imported
  unconsumed rows for them converge to empty (`monthsEmptied`).
- **Two safe consumption-matcher fixes approved (2026-12-09):**
  1. Unique exact worker-vector match beats coincidental same-total partial
     matches from other months (unless an unheld partial has unresolved worker
     entries).
  2. Partial matches already consumed by another upload (`consumingWizards`)
     do not block an unconsumed month.
  - Expected effect on the Dec 4 cohort: **0** `allocation_invalid` rejects
    (all 28 Hospitality parents skipped), **29** previously imported unconsumed
    Hospitality months (1,424 rows) emptied cleanly, **13** of the 27 Event
    Center ambiguous months resolved cleanly (9 consumed + 4 unconsumed/pending),
    and **14** genuinely indistinguishable identical-roster Event Center months
    remaining in `allocation_consumption_ambiguous` (still blocking;
    `allowRejects` unchanged).
- **Verification:** Isolated-PostgreSQL test suite
  (`tests/s1-migration/withholding-allocations.test.ts`, 11 tests) and
  `tests/s1-migration/fleet-gate.test.ts` (5 tests) pass.
- **Outstanding to complete Task 1106:** Run `--dry-run`, wet reconcile, and
  identical rerun of `load-withholding-allocations.ts` (logic v2) on the
  authorized environment and record the aggregate counts.

## Operator-returned Q5 payment metadata review, received 2026-12-09

Evidence:
`attached_assets/Pasted--employer-nid-8650549-employer-name-null-employer-indus_1796831049577.txt`
(40 candidate S1 payments for the 27 Event Center ambiguous parents).

Inspecting S1 payment notes and dates proves that **23 of the 27 months are
paid in S1** and **4 of the 27 are genuinely unpaid/unconsumed**:

- **9 unique-exact-match months — all 9 paid (100% confirmed by payment notes/dates):**
  - `17293051` Disney (2026-06 → `18166015`, 2026-07 → `18464517` "July 2026",
    2026-09 `18639220` → `18726368` "September work hours").
  - `6632928` SoFi (2025-08 → `16961879` "Aug 25", 2025-11 → `17236841` "Nov 2025",
    2026-05 → `17866947` rcvd 2026-06-11).
  - `6638673` Santa Anita (2025-10 → `17247614` "October Contribution", 2026-01 →
    `17267041` "Jan 2026", 2026-05 → `17866937` rcvd 2026-06-15).
- **4 zero-exact-match months in S2 (blocked only by an already-consumed partial):**
  - `17539329` Santa Anita 2026-03 ($1,000): **unpaid** (partial `17160166` is
    2026-01-21, already consumed).
  - `18887339` NBC Universal 2026-10 ($2,650): **unpaid** (partial `18867445` is
    explicitly "Sept 2026", already consumed).
  - `18920871` Los Alamitos 2026-10 ($50, 1 worker): **unpaid** (all 10 S1 $50
    matches are pre-October worker self-pay Stripe payments, not employer
    payments; S2 partial is already consumed).
  - `18920191` Santa Anita 2026-10 ($900): **paid in S1** by `18948111` (rcvd
    2026-11-17, 19/19 exact match), which was not yet in S2's Dec 4 matched
    cohort; blocked in S2 only by `18063406` ("June 2026", already consumed).
- **14 identical-roster multi-month cases — 13 paid, 1 unpaid (`18915241`):**
  - `17299102` DreamWorks: 2026-06 (`18464533` "June"), 2026-07 (`18464527`
    "July"), and 2026-08 (`18867144` "Aug") are paid, while `18867360` is
    explicitly **"Sep 2026"** — proving **2026-10 (`18915241`) is unpaid**.
    This proves chronological N-for-N pairing without month evidence would have
    mis-assigned September's payment to October and must **not** be implemented.
  - `17301253` Sony Pictures (4 months: 2026-06/07/08/09 → `18166624`, `18464963`
    "July", `18464965` "Aug", `18867654` "Sep"): all 4 paid.
  - `17302790` Paramount (2026-07 → `18464535` "July", 2026-08 → `18867859`
    "Aug"): both paid.
  - `6632928` SoFi (2025-09 → `16962071` "Sept-25", 2025-10 → `16962024`
    "October25"): both paid.
  - `8865844` Los Alamitos (2026-06 → `17952979`, 2026-07 → `18161566`): both paid.

## Operator ruling on the 14 identical-roster Event Center months (2026-12-09)

- **Explicit pairings approved (`LOGIC_VERSION = 3`):** The operator ruled to
  apply explicit pairings for these 14 months (`EXPLICIT_CONSUMPTION_RULINGS` in
  `scripts/s1-migration/lib/withholding-allocations.ts`) rather than relaxing
  `allocation_consumption_ambiguous` in `scripts/s1-migration/sync-config.ts`:
  - Each of the 13 paid months maps `(employerNid, YYYY-MM)` to its proven S1
    payment NID (`ledger_payments.details->>'s1Nid'`), still verified fail-closed
    against employer ownership, exact worker-credit vector parity, and
    non-consumption by another upload.
  - DreamWorks `17299102/2026-10` (parent `18915241`) excludes the two proven
    earlier-month identical payments (`18867144` Aug, `18867360` Sep) so it
    imports as unconsumed/selectable today while still matching automatically if
    a new October payment is recorded in S1.
- **`sync-config.ts` aligned:** `withholding-allocations` `logicVersion` is
  updated to `3` to match `load-withholding-allocations.ts`; `allowRejects`
  remains unset on both profiles so any future `allocation_consumption_ambiguous`
  month continues to fail closed.

## Target-database rehearsal (logic v3), 2026-12-09

Target: S2 production (`neondb`, `America/Los_Angeles` runtime and DB session timezone).
Logic version 3 includes both the logic v2 changes (Event Center scoping and safe consumption-matcher fixes) and the 14 explicit identical-roster Event Center rulings.

### 1. Dry run (`--dry-run`, 2026-12-09 11:44–11:46)

- Command: `npx tsx scripts/s1-migration/load-withholding-allocations.ts --dry-run`
- `loader`: `s1-withholding-allocations`, `logicVersion`: `3`, `dryRun`: `true`, `forceReconcile`: `false`
- `rejectGate`: `pass` (`counts: {}`, `allowed: []`, `disallowed: []`)
- `verify`: `pass` (`failures: 0`), `findings: []`, `blockingFindings: []`

| Measure | Dry-run count |
|---|---:|
| Summary: created / updated / unchanged / deleted | 27 / 0 / 33 / 29 |
| Summary: deactivated / reportOnly / rejected | 0 / 0 / 0 |
| Parents with allocation data (`parentsWithAllocate`) | 1,806 |
| Non-Event-Center skipped (`nonEventCenterSkipped`) | 1,552 |
| Zero/missing totals (`zeroTotal`, of which `allocationPossiblyWiped`: 59) | 194 |
| Months planned / written (`monthsPlanned` / `monthsWritten`) | 60 / 40 |
| Months consumed kept (`monthsConsumedKept`, `consumedKeptDiffers`: 0) | 20 |
| Months handed off (`monthsHandedOff`) | 0 |
| Consumed inferred (`consumedInferred`, incl. `explicitRulingsApplied`: 14) | 22 |
| Unconsumed (`unconsumed`) | 18 |
| Months emptied (`monthsEmptied`, `staleRowsKept`: 0) | 29 |
| Worker rows: created / updated / unchanged / deleted | 827 / 0 / 701 / 1,424 |
| `eaMissingInDryRun` / `workersMerged` / `totalMismatch` | 0 / 0 / 0 |
| `orphanedParents` / `mergeLogInvalid` | 0 / 0 |
| `ledgerEntriesCreated` | 0 |
| `runTotal` | 77,342.24 |
| `verification` | `plan-only` |

Reconciliation: `1,552 + 194 + 60 = 1,806` parents; `20 consumedKept + 40 written = 60` Event Center months (`20 + 22 = 42` consumed, `18` unconsumed); `29` unconsumed Hospitality months (`1,424` rows) queued for deletion; `27` newly resolved Event Center months (`827` rows) queued for creation; `701` existing unconsumed Event Center rows unchanged; `0` rejects.

### 2. Wet reconcile (2026-12-09)

- Evidence: `attached_assets/Pasted--args-loader-s1-withholding-allocations-forceReconcile-_1796835231771.txt`
- Command: `npx tsx scripts/s1-migration/load-withholding-allocations.ts`
- `loader`: `s1-withholding-allocations`, `logicVersion`: `3`, `dryRun`: `false`, `forceReconcile`: `false`
- `rejectGate`: `pass` (`counts: {}`, `allowed: []`, `disallowed: []`)
- `verify`: `pass` (`failures: 0`), `findings: []`, `blockingFindings: []`

| Measure | Wet reconcile count |
|---|---:|
| Summary: created / updated / unchanged / deleted | 27 / 0 / 33 / 29 |
| Summary: deactivated / reportOnly / rejected | 0 / 0 / 0 |
| Parents with allocation data (`parentsWithAllocate`) | 1,806 |
| Non-Event-Center skipped (`nonEventCenterSkipped`) | 1,552 |
| Zero/missing totals (`zeroTotal`, of which `allocationPossiblyWiped`: 59) | 194 |
| Months planned / written (`monthsPlanned` / `monthsWritten`) | 60 / 40 |
| Months consumed kept (`monthsConsumedKept`, `consumedKeptDiffers`: 0) | 20 |
| Months handed off (`monthsHandedOff`) | 0 |
| Consumed inferred (`consumedInferred`, incl. `explicitRulingsApplied`: 14) | 22 |
| Unconsumed (`unconsumed`) | 18 |
| Months emptied (`monthsEmptied`, `staleRowsKept`: 0) | 29 |
| Worker rows: created / updated / unchanged / deleted | 827 / 0 / 701 / 1,424 |
| `eaMissingInDryRun` / `workersMerged` / `totalMismatch` | 0 / 0 / 0 |
| `orphanedParents` / `mergeLogInvalid` | 0 / 0 |
| `ledgerEntriesCreated` | 0 |
| `runTotal` | 77,342.24 |
| `verification` | `transactional-per-month` |

The wet reconcile matched the dry-run plan identically on every counter, with transactional per-month verification passing (`failures: 0`) and zero ledger entries created.

### 3. Identical rerun (2026-12-09)

- Evidence: `attached_assets/Pasted--args-loader-s1-withholding-allocations-forceReconcile-_1796835225845.txt`
- Command: `npx tsx scripts/s1-migration/load-withholding-allocations.ts`
- `loader`: `s1-withholding-allocations`, `logicVersion`: `3`, `dryRun`: `false`, `forceReconcile`: `false`
- `rejectGate`: `pass` (`counts: {}`, `allowed: []`, `disallowed: []`)
- `verify`: `pass` (`failures: 0`), `findings: []`, `blockingFindings: []`

| Measure | Identical rerun count |
|---|---:|
| Summary: created / updated / unchanged / deleted | 0 / 0 / 60 / 0 |
| Summary: deactivated / reportOnly / rejected | 0 / 0 / 0 |
| Parents with allocation data (`parentsWithAllocate`) | 1,806 |
| Non-Event-Center skipped (`nonEventCenterSkipped`) | 1,552 |
| Zero/missing totals (`zeroTotal`, of which `allocationPossiblyWiped`: 59) | 194 |
| Months planned / written (`monthsPlanned` / `monthsWritten`) | 60 / 18 |
| Months consumed kept (`monthsConsumedKept`, `consumedKeptDiffers`: 0) | 42 |
| Months handed off (`monthsHandedOff`) | 0 |
| Consumed inferred (`consumedInferred`, incl. `explicitRulingsApplied`: 14) | 0 |
| Unconsumed (`unconsumed`) | 18 |
| Months emptied (`monthsEmptied`, `staleRowsKept`: 0) | 0 |
| Worker rows: created / updated / unchanged / deleted | 0 / 0 / 823 / 0 |
| `eaMissingInDryRun` / `workersMerged` / `totalMismatch` | 0 / 0 / 0 |
| `orphanedParents` / `mergeLogInvalid` | 0 / 0 |
| `ledgerEntriesCreated` | 0 |
| `runTotal` | 43,217.24 |
| `verification` | `transactional-per-month` |

Reconciliation: all 22 newly inferred consumed months moved into `monthsConsumedKept` (`20 + 22 = 42`, `consumedKeptDiffers: 0`), leaving the 18 unconsumed Event Center months (`823` rows unchanged, `runTotal: 43,217.24`) as the only actively reconciled months. Zero rows were created, updated, or deleted, and zero verification failures occurred. The rehearsal is complete.


