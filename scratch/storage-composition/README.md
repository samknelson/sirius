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
