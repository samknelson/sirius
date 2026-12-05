# Method, replay commands and retention

## Snapshot

Run from the repository root. Original source revision:
`e5f5e132fe5cbc4253f59193530d7cfea09120d0`. Initial commands:

```sh
git branch --show-current
git rev-parse HEAD
git status --short
date -u +%F
```

These returned `main`, the revision above, a clean tree and `2026-12-05`.
A documentation-only starter commit preceded extended inspection. No source
checkout, branch change, dependency install, application import, database
connection or workflow command was used.

## Existing inventory reuse

Read `scripts/tools/audit-components.ts`,
`scripts/tools/component-audit-ownership.ts`, `scripts/optional-components.ts`
(through the existing auditor), the existing dated component reports and their
index, and `docs/architecture/optional-components.md`.
The full existing auditor was called without its output/index-writing CLI:

```sh
node --import tsx --input-type=module -e '
import {componentAudit} from "./scripts/tools/audit-components.ts";
import {execFileSync} from "node:child_process";
import {writeFileSync} from "node:fs";
const files=execFileSync("git",[
  "ls-files","--","components","server","shared","client/src","scripts","tests"
],{encoding:"utf8"}).trim().split("\n");
const audit=componentAudit(process.cwd(),files);
writeFileSync(
  "docs/audits/components/2026-12-05-e5f5e132fe5c-site-ownership/structural-evidence.json",
  JSON.stringify(audit,null,2)+"\n"
);
'
```

The JSON was subsequently whitespace-compacted. No output fields were omitted.
This reuses TypeScript import/barrel resolution, discovery, ownership mapping,
namespace discovery, table-reference analysis, source hashes and scope labels.
It does not import the application or query a database. No route/storage
unused-consumer scanner was available in this source: their separate audits
were running in other task workspaces, recorded in `related-tasks.json`.

## Forward search construction

Use the same tracked path list, retaining JS/TS/JSX/TSX/MJS/CJS source but excluding
`.d.ts`. Site entry roots are:

- every path under `components/sitespecific.`;
- every retained path containing `/sitespecific/btu/`;
- filename prefixes matched by `/(?:btu[-_A-Z]|report[-_]btu)`.

The exact 980 selected paths are in `source-searches.json.siteSourceFiles`,
not an implicit glob that changes during replay.

The literal storage search is:

```sh
rg --json -n -- '\bstorage\??(?:\??\.[A-Za-z_][A-Za-z_0-9]*)+' <site paths>
```

This also sees `ctx.storage`, `deps.storage` and `this.storage` suffixes; it
does **not** establish their runtime identity by spelling alone. It is a
source-search tabulation, not a new scanner or permanent call-graph tool.

Normalize `?.` to `.` and discard terminal
`bind/call/apply/mock/calls/mockResolvedValue/mockRejectedValue/`
`mockResolvedValueOnce/mockRejectedValueOnce/mockImplementation` observation
suffixes. Retain chains with at least a namespace and another property. Group
unique source locations by chain, retaining scope and path-owner labels.
The result is `forward-surfaces.json` (483 rows). A property chain alone is not
necessarily a method; `ledger.ea`, `ledger.entries` and `contacts.addresses`
are retained as aggregate-only unresolved references.

The second search captures `*Storage`/`Storage`, factories, optional storage,
`Reflect.get/apply`, brackets and tax-identity dispatch. This is the raw
alias/injection evidence, not silently resolved whole-program analysis.

## Reverse search and caller checking

All 11 exact successful `rg --json -n -- PATTERN FILE...` argument arrays and
normalized matching lines are saved in `source-searches.json.searches`.
They include:

1. forward aggregate storage chains;
2. factory/contract/alias/reflection leads;
3. site HTTP paths/request/query-key consumers;
4. retained/core production site identities, IDs and raw-table names;
5. scan projection/service/HTTP entrypoints;
6. latest-dues and shared worker predicate consumers;
7. specialized ledger/identity read candidates;
8. BTU route/factory/plugin registrars and assembly;
9. component definitions/startup/storage contributions;
10. civic cache, sync, CSG and early-upload helper callers;
11. alias-bearing BTU route and injected helper methods.

The JSON records `argv`, `exitCode`, `file`, `line`, `scope`, path-based `owner`,
source `text` and exact matched substrings. For reverse checks, the file list is
the full tracked maintained source set, not just the site roots. For the
site-identity reverse sweep, generated/test/migration/tool files and component
directories are separated from retained production source.

To replay the exact raw searches without changing the app or inventing a new
scanner, in a workspace at the pinned source with this evidence bundle present:

```sh
node --input-type=module <<'JS'
import fs from "node:fs";
import {spawnSync} from "node:child_process";
const base="docs/audits/components/2026-12-05-e5f5e132fe5c-site-ownership/";
const evidence=JSON.parse(fs.readFileSync(base+"source-searches.json","utf8"));
for (const search of evidence.searches) {
  const p=spawnSync(search.argv[0],search.argv.slice(1),{
    encoding:"utf8",maxBuffer:64*1024*1024
  });
  if (![0,1].includes(p.status)) throw Error(search.id+": "+p.stderr);
  const matches=p.stdout.trim().split("\n").filter(Boolean)
    .map(line=>JSON.parse(line)).filter(row=>row.type==="match");
  const actual=matches.map(({data:d})=>({
    file:d.path.text,line:d.line_number,text:d.lines.text.trimEnd(),
    matches:d.submatches.map(s=>s.match.text)
  }));
  const expected=search.matches.map(({file,line,text,matches})=>({
    file,line,text,matches
  }));
  if (JSON.stringify(actual)!==JSON.stringify(expected)) {
    throw Error(search.id+": source/search result changed");
  }
  console.log(search.id,actual.length,"matches");
}
JS
```

Order is not significant across files; compare sorted `(file,line,text,matches)`
tuples if the local ripgrep filesystem traversal order differs. Do not overwrite
this historical evidence to make a changed source pass.

## Semantic adjudication and complete candidate reconciliation

Read implementations, not merely counts. Trace both source imports and framework
registration. Resolve registrar invocation separately from route declaration.
Examine availability, auth, wrapper placement, caller transaction, after-commit
events, plugin IDs/data and public URLs. Do not infer authorship from exclusivity.

`inventory.json` is the manually authored semantic adjudication. It includes
transitive service/framework callers and the following checked alias/injection
chains:

- the six route-local assignments listed in
  `surface-review.json.verifiedAliases`;
- `btuStorage = createBtuWorkerImportStorage()` in the BPS wizard/import;
- `organizing = createBtuOrganizingQueries(storage)` and its destructured getters;
- `cacheStorage = options?.districtCacheStorage` in civic lookup;
- `reads = await ids()` in Freeman reconciliation (default/imported/injected
  `WorkerIdStorage`), with logged shared writes through database storage;
- generic cron/dashboard/wizard dispatch and worker-sync registration.

The six local BTU route aliases add 42 previously absent method chains.
`surface-review.json` therefore reconciles 525 unique literal/alias candidates.
It adds all-source literal reverse references, implementation module/assembly
locations and lexical definition candidates. Namespace maps come from the
existing auditor plus the explicit retained storage assembly. A module's
overloaded or nested same-named definitions are **candidates**, not asserted
unique method resolution. Generic type parameters and imported/re-exported
helpers were checked explicitly; missing methods remain unresolved.

`SURFACES.md` renders every row, including tests/tools-only and unresolved cases.
Classification attaches a semantic review group, not an assertion that all
dynamic callers or every implementation line were proved. Relevant group
decisions are:

- BTU scan projection bundle: R1;
- already-owned BTU factories: A1–A5;
- directory-owned site/provider storage: A6/A7/C4 (provider-owned, not core leak);
- parameter-driven shared domain reads/writes: C1–C5;
- aggregate/missing implementation or ambiguous chains: U2/U3.

Complete owned Organizing/import factory method lists and non-storage
route/helper decisions are in `inventory.json`, supplementing the property
table. No new source-removal/UI tests or lint rules were created.

## Scope labels and uncertainty

`generated` precedes other scopes, followed by test paths or `.test/.spec`,
component/core migration paths, scripts (oneoff vs maintained tool), then
production. These are source-role labels, not evidence that tools execute
automatically. A method in logging metadata is a before/after callback consumer,
not a new product entrypoint. Raw search matches retain source text so this
distinction is reviewable.

The structural auditor's own ownership map can attribute BTU legacy sources
approximately. Caller owners in the semantic records override it. Aliases
outside the checked chains, arbitrary reflection/computed imports/URLs,
untracked/ignored code, remote consumers and source not connected to any search
root remain unresolved. No live evidence or historical-modification claims
were sought.

## Retention checks

The starter and final report/evidence are retained by Git. Verify:

```sh
git diff --name-only e5f5e132fe5cbc4253f59193530d7cfea09120d0
git diff --check
git check-ignore --no-index -- docs/audits/components/2026-12-05-e5f5e132fe5c-site-ownership/REPORT.md
```

The last command must exit **1** (not ignored). Validate every JSON, every
manifest byte count/hash, source hashes, classification totals and local links.
Compare all saved source hashes to both working-tree bytes and `git show
<source revision>:<path>`; a changed source invalidates the pinned assessment.

Stage only this bundle and the existing component index; commit, then extract
the committed bundle with `git archive HEAD <bundle> | tar -x` into a fresh
temporary directory and compare every file to committed bytes and the manifest.
Use a temporary directory for read-back only, never as the sole deliverable.
The verification record and manifest exclude their own recursive hashes in the
documented way. The verified workspace is this isolated task workspace, not
post-merge main. No app start, database/vendor call or expensive test suite
belongs in these documentation verification commands.
