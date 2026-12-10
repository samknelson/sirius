# Spreadsheet import reader remediation

This is remediation evidence for finding F3 in
`docs/audits/security/2026-12-05-1fee327877ec/REPORT.md`, not a revision of that
immutable assessment. No exploit workbook, production import, or production
vendor call was executed.

## Distribution decision

Reviewed on 2026-12-05:

- The [official release index](https://cdn.sheetjs.com/) identifies **SheetJS CE
  0.20.3** as its current recommended release.
- [CVE-2023-30533](https://cdn.sheetjs.com/advisories/CVE-2023-30533)
  affects releases through 0.19.2; the vendor fixes it in 0.19.3.
- [CVE-2024-22363](https://cdn.sheetjs.com/advisories/CVE-2024-22363)
  affects releases through 0.20.1; the vendor fixes it in 0.20.2.
- The [vendor advisory index](https://cdn.sheetjs.com/advisories) lists these two
  CE advisories. This establishes coverage for the cited findings, not a claim
  that all spreadsheet parsing is safe or that every scanner record is an exploit.
- [CE licensing](https://docs.sheetjs.com/docs/miscellany/license/) is Apache-2.0,
  allowing proprietary/commercial use with attribution. This is CE, not Pro.

`package.json` and `package-lock.json` pin the official, versioned distribution:
`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
The npm lock SHA-512 integrity is:

```
sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==
```

Installation verifies the locked tarball's integrity. The installed package also
reports 0.20.3. The lockfile registry gate permits **only** this package path,
version, exact URL and integrity outside npm's public registry. It does not
allow arbitrary vendor-CDN packages, evergreen URLs, or proxy URLs.

The legacy npm `xlsx` package is not the patched release source; a force upgrade
there would not fix these advisories. Retaining the official CE API and its
BIFF/XLS support avoids a second, less-tested reader for legacy Excel files.
Vendor source files are unmodified; npm distributions retain their LICENSE and
copyright notices. See `docs/licenses/sheetjs-ce-NOTICE.txt` for attribution.
The vendor release/advisory review is not an independent audit of all CE source.

## Reachability and ownership

All current direct runtime workbook readers now use
`server/services/files/spreadsheet-reader.ts`, including:

- shared feed upload preview, mapped reads and validation/process reloads;
- BTU worker, card-check and dues-allocation bespoke reads;
- Worker Ratings and GBHET Local 26 hourly imports;
- BAO exemptions and care-incentive imports (including re-reads);
- the retained signed-card import command.

The sole `XLSX.read` invocation is in the isolated worker source. The
`spreadsheet-tax-text` helper only converts already-built worksheets and remains
for its existing small fixture test. ExcelJS usage in the report-generation
oneoff only writes output. Searches exclude scratch/historical/legacy copies.

Attachment resolution, access checks, mapping normalization, import behavior,
and writes remain owned by their original callers. The reader receives bytes,
not file IDs, credentials or a storage handle. Cached feed rows still require
scoped attachment resolution before cache access. A parser error cannot
successfully associate a new upload through the shared upload step.

## Parsing budgets

The boundary follows the existing file-inspection worker pattern:

| Resource | Limit |
| --- | --- |
| Input bytes | 16 MiB, including CSV and previously stored uploads |
| Admission | 2 active parsers per application process, no waiting queue |
| Wall time | 10 seconds, then worker termination |
| V8 memory | 256 MiB old generation, 32 MiB young generation, 4 MiB stack |
| ZIP entries | 2,048; encrypted, multi-disk and ZIP64 archives refused |
| ZIP actual expansion | 64 MiB total, 16 MiB per entry |
| Per-entry expansion ratio | 200x, with a 1 MiB allowance for small entries |
| Worksheets | 32, only the first imported |
| Grid | 50,001 rows including header; 256 columns; 1,000,000 cells total across sheets |
| CSV record | 1 MiB |
| Individual text cell | 65,536 characters |
| Returned text | 8 Mi characters |
| Serialized returned rows | 16 Mi characters |

ZIP sizes are not trusted: deflate has a hard output limit and actual length/CRC
are checked. Validated contents are rebuilt as a stored ZIP so SheetJS cannot
repeat an unbounded decompression of attacker-controlled compressed data.
Worksheet full ranges are checked before conversion (including truncated-range
metadata), and row/cell/text limits are checked before returning results.
Oversized work is rejected, never silently imported as a truncated dataset.

V8 limits are not an OS RSS cap or a security sandbox. Buffers live outside the
V8 heap; input, per-entry/total expansion and output limits separately bound those
allocations. There can be transient copies, including rebuilding the ZIP and
worker structured cloning. Other parts of Node still share process resources.
Admission is per process, not a distributed deployment-wide quota. Ordinary
transfer authorization, byte reservations and rate/concurrency limits remain in
place before parsing. This is deliberately stricter than the generic wizard
transfer ceiling and can refuse very large formerly accepted imports.

## Compatibility and checks

Small fictional fixtures cover actual XLS and XLSX parsing (including compressed
XLSX), CSV text identifiers/leading zeros/quoted newlines, formatted numeric
identifiers after empty-column removal, raw numeric hours/date serials,
fixed-column/header-discovered identifiers, full-text site-specific reads,
first-sheet selection and preview blank-row handling.

Separate cheap worker-boundary fixtures check deadline termination, concurrency
refusal, cleanup and recovery after worker errors. Limit tests use a small
257-column grid and tiny archive with an over-budget declared size; no dangerous
workbook is executed. Existing BAO exemption fixtures verify the asynchronous
reader handoff without application or vendor calls.

Help entry `system:upload-limits` retains its existing paths and explains the
smaller spreadsheet limits, first-sheet behavior, rejection/retry guidance and
processing-result precautions. Matching and sanitizer checks are source-level
tests; the signed-in Help dialog is not verified by those tests.

Run the focused fixtures with:

```
npx vitest run tests/files/spreadsheet-reader.test.ts tests/files/spreadsheet-admission.test.ts components/sitespecific.bao/tests/wizards/bao-exemptions.test.ts
```

The usual lint, typecheck and migration gates still apply. No change was made to
the assessment's other findings, their severity or exploitability claims.
