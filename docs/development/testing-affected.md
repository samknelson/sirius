# Explaining affected tests

**Audience:** contributors. **Update when:** affected selection, resource
declarations, CLI flags or runner behavior changes. Maintained tool instructions.

Use the existing runner:

```sh
npm run test:affected -- origin/main --dry-run
npm run test:affected -- origin/main --dry-run --json
npm run test:affected -- origin/main
# Explicit full-suite escape hatch (review resource isolation first):
npm test
```

The dry run discovers tests and transforms the import graph; it does **not**
collect/execute test modules or start their database/browser fixtures. The real
Vitest config regenerates optional-component contributions before discovery.
JSON output contains every discovered file, selection/skip reasons, component
changes, removed paths, cached failure evidence, and resource annotations.
`--json` requires `--dry-run`.

## Selection

Vitest 5.1.1 remains the authority for changed tests and transitive imports. Its
Git provider already includes committed changes since the merge base, staged
changes, and modified/untracked files. This wrapper uses NUL-delimited Git paths,
adds explicit reader contracts, and executes the **exact** explained test
specifications in that same Vitest instance. It does not run test bodies to
discover them, build another test registry, or use substring execution filters.

Known filesystem readers get supplemental selection for literal repository
paths and relative URL assets. Directory/variable-path contracts cover help and
route contributions, navigation/layout checks, ledger/payment source wiring,
comm fixtures/sending, privacy displays, migration/provenance readers, entity
files, dashboard links, worker ID migrations, component maintenance handlers,
S1 scripts, and retained host-reference scans. Component-owned readers
are included for changes within their exact owner. Dotted IDs imply no
dependency relationship.

The original broad inputs still select the full suite. Additional full fallbacks
cover runner/discovery machinery, deleted paths, removed import/re-export/source
edges, and component additions/removals or unsupported declaration edits. Old manifest definition
paths are read from the merge base as well as current declarations, so moving a
definition or removing a dependency cannot silently lose consumers. Renames are
treated as delete + add. Module edges are compared using the TypeScript parser,
including multiline imports, re-exports, dynamic imports, and literal requires;
ordinary edits to exported calculations do not count as removed dependencies.
Missing history, malformed declarations, unresolved component
dependencies, or failed discovery **refuse planning** with exit status 2.

### Bounded declaration narrowing

The first admitted shared family is provider-EDI conformance, identified in
`docs/audits/test-cost/REPORT.md`. Only edits to an **existing literal**
`dependsOnComponents` array in an optional definition module are eligible;
the rest of that module must be byte-for-byte unchanged. The owner must be
provider EDI itself or a declared reverse-transitive consumer in either the
merge-base or current graph. Both complete dependency snapshots are checked
for missing IDs and cycles. No dotted-ID ancestry is inferred.

For eligible edits, supplementation retains every discovered test owned by the
changed components and their reverse-transitive consumers in **either** graph,
plus every discovered suite directly importing the shared provider-EDI
conformance fixture. Filesystem/discovery readers are retained without ownership
narrowing, including variable-path readers and imports of component discovery
machinery. Vitest's import selection and existing reader mappings still add to
this set; this is not a filter that can discard an import-related test.

Manifests, core declarations, definition moves, other declaration fields,
spreads/computed properties, adding/removing the dependency property, and owners
outside this family retain full fallback. Component additions/removals, deleted
paths, removed module edges and existing broad inputs also remain full even
alongside an eligible edit. Unresolved old dependencies refuse planning rather
than disappearing from the graph.

Arbitrary runtime discovery is not proven complete: additional
registry families should be admitted incrementally with concrete missed-edge
evidence. Ordinary contained changes still use Vitest plus matching readers.

## Resources and outcomes

Selection and resource availability are separate. The audited inventory is
**annotation evidence only**, never a list controlling test discovery. Its
source hash determines whether evidence is current; new/edited files are
explicitly unknown and old annotations are labeled stale. Production transitive
imports and helper changes can invalidate isolation even when the suite itself
is unchanged. Inspect them before executing resource cases.

Known PostgreSQL opt-ins are reported as enabled/disabled without exposing
environment values or enabling anything. PostgreSQL and PDF executables are
checked without starting them. Browser launch availability and application DB
isolation are explicitly unproven; installed executables do not certify a safe
fixture. Never inherit application credentials to repair a blocked fixture.
The audit's identity-fixture failures remain historical evidence, not a claim
that they currently pass or fail. Available runner-cache failures are marked
even when outside the affected graph; their exclusion is not a green baseline.

Execution retains Vitest's failure status. A successful run with selected files
containing known disabled opt-ins or missing executables exits 2 and says
verification is incomplete. Files are not dropped to manufacture a passing
result; mixed files may still run their unguarded cases. A dry run exits 0 when
planning succeeds, **not** when verification succeeds. No selected files means
only “no affected tests,” never full-suite verification. Lint, typecheck, and
migrations remain the existing completion gates; this tool changes none of them.

## Verification scope

The cheap decision checks live in `tests/tools/test-affected.test.ts`.
Provider-EDI narrowing was additionally exercised in a disposable Git repository
against the installed runner: committed old-edge removal plus unstaged/staged
dependency edits selected and executed exactly six of nine synthetic suites.
Old/current transitive consumers, an independently owned shared contract and
an unbounded discovery reader were retained; unrelated calculation suites and a
dotted-name sibling were excluded. Other-field/manifest edits selected the full
suite, and a corrected current declaration with an unresolved base dependency
refused planning with status 2. This probe used no application resources.

The implementation was also exercised against the installed Vitest in a
disposable Git repository: clean and invalid bases; unstaged source edits;
staged/untracked suites with spaces in paths; prose and source readers;
deletions, renames and removed imports; old/current definition paths; component
addition/removal; contained component edits; cached failures; and execution
failure/incomplete exit statuses. These fixtures used only synthetic assertions
and local files, never an application DB, browser or vendor call.

This verifies the selection/execution integration, not every application suite
or the safety of their resource fixtures.
