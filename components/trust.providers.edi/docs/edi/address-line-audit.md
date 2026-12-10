# Carrier postal address line audit

## Scope and result

The ten side-effect registrations in
`server/plugins/trust/provider-edi/index.ts` are the complete inventory.
Eight formats provide two populated street slots (VSP repeats the pair in
two blocks); MLK provides one; Local 11 provides none.

Carelon was the only verified two-slot omission: its mapper combined
`street` and `street2` in `address1`, never materialized `address2`, and
serialized ADRLN2 as a constant empty cell. It now materializes both keys
and serializes them separately. No other production mapper or layout changed.

## Source and destination inventory

Unless otherwise noted, source means the selected person's **current primary,
active** `contact_postal` record, assembled by `buildMemberUnits` with separate
`street` and `street2` values. The source record is not changed.

The fictional-fixture checks exercise the registered `processBatch`, real shared
member assembly, native serializer, complete file assembly, and Carrier-layout
CSV. “Pass” below includes subscriber and dependent line separation, absent
second lines, source-less blocks, native/QA cell agreement, and fixed-width
truncation where applicable.

| Feed / plugin suffix | Source and existing fallback policy | Destination slots | Formatting preserved | Verification |
| --- | --- | --- | --- | --- |
| Carelon / `smf-carelon` | Member's own block if its first street line is nonempty after quote stripping; otherwise the subscriber's **whole** block. This fallback also applies to QMSCO/RP, unchanged. Both lines always come from the same selected record. | CSV ADRLN1, ADRLN2 (columns 6, 7 of 23), no header | Strip single/double quotes independently on each street line and city; state unchanged; first 5 ZIP digits; RFC-4180 escaping still protects commas/newlines. | Pass; old implementation explicitly fails the new mapping and QA checks. |
| Delta / `smf-delta` | Each person's own record, no subscriber fallback. | Mailing Address 1 / 2, 55 characters each | ZIP digits up to 15; 2,000-character record, header/trailer and reserved blocks unchanged. | Pass, including Delta golden/layout suite. |
| Dentwell / `smf-dentwell` | Each person's own record, no subscriber fallback. | CSV Address1 / Address2 | ZIP first 5 digits; CSV escaping, preamble, blank separators and counts unchanged. | Pass. |
| Express Scripts / `smf-expressscripts` | Each person's own record, no subscriber fallback. Default excludes QMSCO/RP; include mode emits only QMSCO/RP dependents and intentionally omits subscribers. | Address #1 / #2, 30 characters each | ZIP first 5 digits; Address #3/#4 and Expanded blocks remain reserved/blank; header/trailer unchanged. | Pass for ordinary and QMSCO-only populations, with own and missing QMSCO/RP addresses. |
| Health Net / `bao-healthnet` | Each person's own record through `postalFields`, no subscriber fallback. | Address Line 1 / 2, 25 characters each | ZIP first 5 digits, blank +4 extension and all other fixed offsets unchanged. | Pass. |
| Hinge / `smf-hinge` | Use own block when first street line is present; otherwise use subscriber's **whole** block for ordinary dependents only. QMSCO/RP without their own first line get a blank address block. | CSV address1 / address2 | ZIP first 5 digits; escaping unchanged; email's separate existing fallback policy untouched. | Pass, including orphan-unit/no-mixing and QMSCO/RP no-inheritance cases. |
| Kaiser / `bao-kaiser` | Each person's own record through `postalFields`, no subscriber fallback. | Address Line 1 / 2, 40 characters each | ZIP first 5 digits; blank ZIP Plus 4 and all fillers unchanged. | Pass. |
| Local 11 / `smf-local11` | Worker hours/employer data; no postal source is requested. | None; existing 8-column hours CSV | No invented postal columns, no membership address inheritance. | Pass; explicit no-postal-layout assertion and native/QA comparison. |
| MLK / `smf-mlk` | Own block when first line present; otherwise subscriber's whole block for ordinary dependents only. No QMSCO/RP inheritance. | CSV ADDR1 only, combines nonempty `street` and `street2` with `, ` | Both lines retained in the existing single cell; ZIP first 5 digits and CSV quoting unchanged; no extra field added. | Pass, including own, fallback and QMSCO/RP blank blocks. |
| VSP / `smf-vsp` | Each person's own record, no subscriber fallback. | Subscriber Residence Address Line 1 / 2 **and** Subscriber Mailing Address Line 1 / 2, 30 characters per slot, on each person's row | Both blocks carry the same person's pair, including dependent rows despite the field labels; ZIP digits up to 10; existing widths unchanged. | Pass for both address blocks. |

Own-address-only feeds deliberately do not invent a subscriber fallback when a
member has no address. If a source record itself has only a second line, that
source's fields are retained according to the existing policy; a line from a
different person is never borrowed to complete it. Delta's residence, responsible
party Contact and COB addresses and Express Scripts' reserved/Expanded address
blocks have no applicable source in these mappings and remain blank.

## Generation, previews, downloads and delivery

1. Shared `buildMemberUnits` selects both postal lines, without concatenating or
   splitting them. Carrier-specific `processBatch` selects the address policy
   and persists mapped rows in wizard report data. The membership lifecycle
   wrapper uses these same carrier mappers for reconstructed termination rows;
   no separate address serializer exists for ended members.
2. The Results preview and generic Results CSV use `getColumns()`, not the
   carrier layout. Some previews show no address columns, and Delta's preview
   shows only its first mailing line. These are intentionally unchanged summary
   views, not a flattening transform or a complete fidelity download. The second
   line remains on the saved mapped row.
3. **Provider file** uses `encodeAllRows` → `assembleEdiFileLines` → the carrier's
   `encodeRow`. Carelon remains exactly 23 columns and headerless.
4. **Carrier-layout CSV** decodes those same serializers, adding QA-only labels
   while retaining every serialized address cell (including fixed-width padding
   and truncation). It does not derive values from the preview columns.
5. Delivery calls the same `encodeAllRows` and converts the native content to a
   UTF-8 buffer. QA selection never changes transmitted format. The integration
   check captures that buffer using a mocked transfer; **no live SFTP or carrier
   transmission was invoked**.
6. Existing saved rows are not re-mapped on download or opening. An old Carelon
   row containing a combined `address1` and no `address2` retains that first cell
   and an empty second cell; downloading does not rewrite it. Generate a new
   run to use corrected source/mapping. No stored file, contact, coverage record,
   or historical run was backfilled.

## Regression and verification evidence

- `tests/edi/fixtures/address-cases.ts` pins explicit source policies, row keys
  and destination slot names for **every** registered feed. Missing registrations,
  missing row properties or missing slots fail rather than conditionally skip.
- `provider-edi-conformance.test.ts` sends fictional distinct subscriber/dependent
  units through real mapped rows. Cases cover absent second lines, incomplete
  addresses with an orphan unit, no postal source, QMSCO/RP policies, punctuation,
  CSV multiline/quote escaping and overflow of both fixed-width lines.
  Blank unsourced/reserved fixed-width fields are also asserted.
- `carrier-layout-csv.test.ts` compares those mapped rows in native and QA
  outputs, with explicit second-slot assertions, both VSP blocks and the
  Express Scripts QMSCO-only split.
- `deliver-export.test.ts` persists real Carelon-mapped fixture rows through the
  Generate handler, verifies 23 native cells and identical QA cells, captures
  identical bytes at the mocked delivery boundary, and proves legacy combined
  rows stay unchanged on download.
- Negative-control verification: temporarily restoring the original Carelon
  mapping/serializer caused all four new Carelon mapping/QA cases to fail.
  The no-source case specifically failed because `address2` was **missing**,
  demonstrating that the original conditional-assertion hole is closed.
- Focused verification command:
  `npm test -- tests/edi/provider-edi-conformance.test.ts tests/edi/carrier-layout-csv.test.ts tests/edi/delta-edi.test.ts tests/edi/deliver-export.test.ts`.
  With `tests/edi/termination-output.test.ts` included, all **508 checks in five
  suites passed**. The unchanged lifecycle suite also verifies subscriber and
  dependent termination serialization through every membership carrier.
- The Carelon database smoke script now checks separate sanitized lines, whole
  fallback, a dependent's own unit, an empty second line and all 23 parsed CSV
  cells. Commas require a real CSV reader; `split(",")` is not a valid check.
  Its updated script/helper passed `npx tsc -p tsconfig.scripts.json --noEmit`.
  The database-mutating smoke run was not invoked; fictional read fixtures
  exercise the real assembly/mapper instead, without creating membership data.

## Historical limits and built-in help

Historical combined first-line text cannot safely be split by punctuation or
guesswork. Current retained contact records, not archived addresses as of the
coverage month, supply demographics even for historical/termination generation.
Correct the contact from an authoritative source and generate again if needed.
No address validation service, import, migration, replay or backfill was run.
Software verification does not establish carrier acceptance or authorize a live
membership export.

Built-in `ediTerminationGuidance` in
`server/help/system/edi-termination-guidance.ts` needs **no change**: its postal
section already explains the existing two slots, single-slot combination,
historical non-splitting, authoritative correction and regeneration; its later
guidance states that saved files do not change merely by opening a run and that
demographics use current contact records rather than archived addresses.
The fix makes Carelon conform to that existing guidance. No help UI, paths,
permissions or local database help changed; a signed-in help dialog was not
visually re-verified for this backend-only correction.
