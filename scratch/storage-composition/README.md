# Storage composition — working material

Evidence and one-off tooling from the work that made the shared `storage`
object the only way to reach a storage. The maintained write-up is
`docs/architecture/storage-composition.md`; the enforced rule is
`scripts/dev/check-storage-composition.ts`.

| File | What it is |
| --- | --- |
| `inventory.ts`, `inventory.txt`, `inventory.json` | The survey that scoped the work: every `create…Storage` factory, which declare a logging/read-cache config, which are composed, and who calls them outside an assembly. Regex-based — a guide, not a gate. |
| `convert.ts` | The one-off codemod that renamed raw constructors to `…Impl` and published accessors. **Spent.** Kept as a record of exactly which modules were converted; re-running it would double-rename. |
| `smoke-accessors.ts` | Live check against the dev database: each accessor resolves to the composed instance, carries the logging marker, and reads. Safe to re-run (`npx tsx scratch/storage-composition/smoke-accessors.ts`). |
| `full-suite-2.log` | The whole Vitest suite after the change. Its 67 failing files are a subset of the 71 that fail on the same machine without it (DB-dependent suites that are red here already); no file fails because of this work. |

The remaining bypasses are listed in
`scripts/dev/storage-composition-baseline.json` and belong to the follow-on
work that routes those callers through `storage.x`.

## 2026-12-09 — baseline emptied

`full-suite-2465.log` is the full Vitest run after the last callers moved onto
the composed storage. 72 failing files against 67 in `full-suite-2.log` (the
run on the same tree before this change); the five extra are
`tests/bringup/half-migrated-report`, `tests/components/configuration-multiprocess`,
`tests/migrations/local-rename-guard`,
`components/sitespecific.bao/tests/sitespecific/bao-dp-report-routes` and
`components/trust.providers.edi/tests/edi/coverage-spans-postgres` — all hook or
test timeouts and one throughput assertion, all passing when run on their own.
A typecheck was running alongside the suite, which is the likely cause.
