# Carrier EDI reference

**Audience:** carrier integrators and acceptance reviewers. **Update when:**
authoritative layouts, mappings, termination or QA/export contracts change.
Maintained specifications; unresolved carrier confirmations stay open.
All source/test paths below are repository-root relative.

EDI is implemented under `components/trust.providers.edi`, disabled by default,
and requires SFTP, Relationships, Benefits and Providers. This reference is not
runtime configuration and proves no production enablement, transfer or cadence.

Consolidated, in-repository reference for every carrier eligibility (EDI)
file the trust-provider EDI plugin kind produces
(`components/trust.providers.edi/server/plugins/trust/provider-edi/`). One document per carrier, written
against the carrier's own specification — not against the legacy S1
generator or the current plugin source.

## Why this exists

Carrier files are parsed by byte offset by a third party. The only
defensible source of truth is the carrier's published layout, and the only
way to keep a plugin honest against it is to transcribe that layout into
the repository once, map every field to its authoritative S2 source, and
pin both in tests. The Delta Dental entry is the first completed reference
and the template for correcting the remaining carriers.

## Completed references

| Carrier | Plugin | Document |
| --- | --- | --- |
| Delta Dental (SMF) | `sitespecific-smf-delta` | [smf-delta-dental.md](smf-delta-dental.md) |

## Cross-carrier implementation audits

- [Postal address separation](address-line-audit.md): all ten registered feeds,
  their existing address sources and slots, native/QA/delivery paths, regression
  evidence, and historical-address limitations. This is an implementation audit,
  not a substitute for a carrier's published specification.

## How each reference is structured (the template)

Wizard-only subscriber/dependent termination settings, evidence rules,
calendar windows and generation support for all nine membership carriers are
documented in [termination-policy.md](termination-policy.md). New runs default
to subscriber on, dependent off; legacy runs retain saved choices or omission
when absent. Generation support is not carrier acceptance. Local 11 hours is
not a membership file.

Every carrier document records, in this order:

1. **Source specification** — the carrier document name, version, and date
   the transcription was made from. If the specification arrived as an
   attachment, name it here; the transcribed tables in the document are
   the durable copy.
2. **Record inventory** — every record type in the file (header, detail,
   trailer, …), its record-type constant, and its exact byte length.
3. **Field tables** — for each record type: field name, one-based
   position, width, required status, format rule, and the S2 mapping.
   The S2 mapping column takes one of:
   - a concrete source (`contacts.family`, `trust_wmb` coverage run, …)
     plus any transformation (date compaction, digit stripping, padding);
   - a constant, with where it is configured;
   - **blank — no S2 source**, with the rationale. An optional carrier
     field with no authoritative source stays blank; inventing data is
     never acceptable.
4. **Membership rule** — which people appear on the file and how
   subscriber/dependent family linkage is expressed.
5. **Synthetic examples** — golden records built from invented data,
   mirrored by the golden test suite.
6. **Open carrier questions** — every place the implementation and the
   specification disagree, or where the specification is ambiguous, with
   the current ruling and what confirmation is still needed.

## Where the enforcement lives

- Layout pin: `components/trust.providers.edi/tests/edi/fixtures/legacy-layouts.ts` — transcribed from the
  spec or the legacy generator, never derived from the plugin. Fixed-width
  files pin field names, order, widths and total record width
  (`LEGACY_LAYOUTS`); CSV files pin column names and order
  (`LEGACY_CSV_LAYOUTS`). Every registered plugin must appear in the map
  matching the format it produces.
- Structural conformance for every registered plugin:
  `components/trust.providers.edi/tests/edi/provider-edi-conformance.test.ts`. Fixed-width: offsets,
  padding, truncation, constants, record width. CSV: column order, one cell
  per column when values hold delimiters, quotes or line breaks.
- Carrier-specific golden records, header/trailer behavior, and code
  mappings: `components/trust.providers.edi/tests/edi/<carrier>-edi.test.ts`.
