# Worker CSV export: reproducible completion check

**Historical benchmark:** audience: export/performance reviewers; 2026-09-23
synthetic development sample. Not evidence of production throughput.
Reproduction is resource-gated and write-sensitive despite rollback; never run
it merely to check documentation paths.
## Selectable sets compatibility adaptation

The four worker-export handoffs were compared as source, not installed as a
replacement application. Their buffered CSV service was **not** adopted.
The existing 250-row keyset stream, timeouts, backpressure, disconnect checks,
prompt headers, and connection-per-batch behavior remain in place.

`GET /api/workers/export-sets` and GET/POST `/api/workers/export` are
authenticated staff routes, registered before worker-ID catch-alls. POST
retains its additional `workers.ssn` permission and body-only SSN filter.
Both list paths and exports now use the same actual directory parser.

Explicit repeated `groups` select `identity`, `contact`, `employment`,
`membership`, `benefits`, and `sensitive`; Identity is required. No groups
means nonsensitive legacy defaults, with Benefits enabled only by
`includeBenefits=true` (string or boolean) and the enabled component.
Explicit invalid/unavailable groups fail before CSV headers.

Unlike the source handoff, the destination has system historical/reported SSN
and tax-ID types. These are **sensitive**, never ordinary Identity columns.
Current SSNs are projected as NULL and system ID values are excluded from
storage enrichment unless explicitly selected. An SSN-filtered export
suppresses every sensitive identifier even when selected. No permission
redesign was made. Metadata contains type labels, not worker values.

Configured identifiers use type-keyed cells with ordered columns, preserving
duplicate headings and multiple values. Contact selection remains unchanged:
primary/oldest phone (not newly active-only), active primary/oldest postal.
The destination's `verified` status exports as Deliverable; Vacant and
Returned Mail remain distinct rather than being collapsed to Unknown.
Consent uses existing normalized lookup conventions in bounded batches.

## Adaptation verification (2026-12-07)

- Focused route/contract checks cover privacy defaults, system-ID bypass,
  keyed headings, consent, optional columns, group validation, permissions,
  secure filtering, interrupted streams, slow readers and cancellation.
- The rollback-only development fixture traversed 10,000 synthetic workers
  in three sort/filter combinations and compared **every list page**, not
  one oversized page. The older one-page comparison could exclude trailing
  synthetic records when unrelated existing workers filled that page.
- Local HTTP EOF checks returned 10,150 unfiltered rows (10,000 synthetic),
  first byte 17 ms / completion 626 ms; filtered EOF returned 10,000 rows,
  first byte 4 ms / completion 1,691 ms. These measurements used synthetic
  contacts without representative employment distributions.
- The directory rollback fixture exercised the real parser and storage for
  employment, multibenefit, benefit-role/history, disabled components, ID
  order/multiple values, and NULL SSN projection/suppression.
- The one-time synthetic browser fixture rendered the actual Workers page
  and sanitized built-in Help dialog, and checked applied versus draft
  filters, sensitive reset, secure POST, retryable metadata/download errors,
  completion, and mobile dialog layout.
- Vite and server esbuild compilation ran directly, **without** `npm run
  build`, `db:push`, or schema changes.

Browser fixtures intercept fictional session/API responses only. They do not
prove a real signed-in deployment session, its configured help listing, or
production-proxy behavior. No production performance claim is made.

Run against a **development** PostgreSQL schema with the worker tables and optional benefits component installed:

```sh
RUN_WORKER_EXPORT_DB_SCALE=1 npx vitest run tests/workers/worker-export-db-scale.test.ts
cat /tmp/worker-export-scale.jsonl
npx vitest run tests/workers/worker-export.test.ts tests/workers/secure-worker-export.test.ts
```

The scale test creates 10,000 synthetic workers and contacts inside a transaction, downloads the unfiltered and contact-filtered CSVs over local HTTP, parses every row, verifies unique identities, compares keyset traversal against the list's ordering, and rolls the fixture back. It tests first byte **and** response EOF. It also runs a representative narrow legacy OFFSET SQL baseline and early/late query-plan comparison. The baseline excludes the old route's enrichment, serialization, and network time, so **do not** compare its total directly with the complete download time.

Sample development run (2026-09-23, 10,000 fixture workers plus 29 existing rows):

| Workload | Rows | Bytes | First byte | Early/late DB batch | Completion |
| --- | ---: | ---: | ---: | ---: | ---: |
| Narrow legacy OFFSET SQL only | 10,000 | — | — | 13 / 34 ms | 1,022 ms |
| New last-name reader | 10,000 | 551,436 | — | 16 / 4 ms | 1,049 ms |
| New contact-filtered first-name reader | 10,000 | 549,667 | — | 15 / 4 ms | 884 ms |
| New name-filtered employer reader (benefits requested) | 10,000 | 549,667 | — | 43 / 7 ms | 2,251 ms |
| Unfiltered local HTTP download | 10,029 | 831,464 | 9 ms | — | 476 ms |
| Contact-filtered local HTTP download (benefits requested) | 10,000 | 839,830 | 2 ms | — | 2,049 ms |

The representative late-batch `EXPLAIN (ANALYZE)` took 28.05 ms with OFFSET, 12.77 ms with keyset selection, and 17.56 ms for the employer/benefit keyset path on this fixture. Synthetic workers have no employment records, so the employer plan does not model a production distribution. Neither plan nor the small development database establishes a production speedup: the dataset, caches, production proxy, and employer distribution differ. The automated route suite also exercises a short idle-timeout local proxy, slow reads, paused consumers, exact batch boundaries, cancellation, and truncated streams. **The deployed proxy and production database have not been measured**; authenticated end-to-end throughput there remains unverified. Runtime batch logs report read, enrichment, write, bytes, and terminal completion without search terms or SSNs.