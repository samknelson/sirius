# Route audit verification notes

**Audience:** reviewers and future scanner maintainers.
**Snapshot:** 2026-12-05 implementation review; the dated bundle pins its exact
revision, working-tree limits, implementation hashes and source hashes.

## Scope and interpretation

This change adds developer tooling and retained documentation only. No server,
shared or client application source, route, permission or behavior was changed.
There is no new UI and no in-app help update is appropriate. The application was
not started or probed; no workflow restart, browser session, secrets, remote
services, production logs or database access was needed or authorized.

The inventory is a bounded source analysis, not a traffic report or deletion
recommendation. Optional components are discovered from physical directories and
their manifests, not from potentially stale generated lists. Manifest `client`
owns browser contributions; manifest `contributions` owns shared contributions
such as tab URL templates. A syntactic registration chain is not deployment
reachability. Stored provider callbacks remain unresolved.

## Manual repository review

The candidate list was read by family, with additional repository-wide searches
for stable path segments and the registration/consumer patterns below. Searches
covered `server`, `client`, `shared`, `components`, `scripts`, `tests` and `docs`;
the inventory pins every read file and retains secondary references. These are
source observations, not authorization to remove any candidate.

| Family / source evidence | Search / finding | Interpretation |
| --- | --- | --- |
| BTU building-rep, scraper and signature imports; `server/modules/sitespecific/btu/{building-rep-import,scraper-import,sig-import}.ts` | `rg -n 'btu-building-rep-import\|btu-scraper-import\|btu-sig-import\|registerBtuBuildingRepImportRoutes\|registerBtuScraperImportRoutes\|registerBtuSigImportRoutes' server client shared components scripts tests docs` | Seven concrete declarations have no modeled root invocation. Their source and retained help/history do not mount them. No cleanup performed. |
| Worker, employer, provider and system tabs; `shared/tabRegistry.ts`, component shared contributions | `rg -n 'hrefTemplate' shared components`; inspected `TabDefinition`, the central worker tree and component contributions | These are real generated navigation offers, not unrelated path strings. `{id}` is a dynamic placeholder; offers are possible consumers, not proof of actual clicks. |
| Browser contributions; `client/src/App.tsx`, `client/src/lib/component-contributions.tsx`, component manifests | Inspected `componentBrowserContributions.flatMap(...routes).map(({path,page...}) => <Route path={path}...>)`, the generated bridge, and provider/bulk manifests | Inventory comes from physical manifest `client` declarations. The generic host projection is excluded, not counted as an unresolved duplicate page. |
| Web services; `server/modules/webservices/index.ts:142,220,228`, `server/plugins/web-service/plugins/{ping,swagger}.ts`, Freeman `edls-sheet-export.ts` | Inspected Router mount, ALL dispatcher and all `registerWebServicePlugin` operation arrays | Config/alias is runtime data; ping, swagger and sheet export are retained as operation declarations, not falsely claimed to be statically enumerable URLs. Wildcard refusal does not consume every API route. |
| Boot probes; `server/services/boot/status-http.ts:264`, `server/index.ts:46` | Inspected `BOOT_STATUS_PATHS`, finite for-of registration and top-level entry invocation | Six health/status addresses are explicitly external/probe surfaces, even if deployment references are absent here. |
| SAML/Okta/Replit; `server/auth/index.ts`, `server/auth/providers/{saml,okta,replit}.ts` | Searched callback/login paths and inspected provider dispatch plus configurable callback construction | Exact fallback and unresolved custom path are both retained. Class/provider route registration is not assumed reachable from a literal string. External IdP settings were not inspected. |
| Delivery callbacks; `server/modules/comm.ts:553,557`, `server/services/comm/callback-handlers/url-builder.ts:27` | `rg -n 'statuscallback\|statusCallback' server components` | Vendor callback contracts are external entries, not unused merely because there is no browser fetch. |
| Payment webhook and legacy API surfaces; `server/modules/ledger/payment-attempts.ts:330,331,348,912,925,987` | Searched `payment-attempts`, `payment-intent`, `payable-accounts`, `payable`, `webhook`; inspected route registrations | Webhook is an external contract. Other legacy surfaces remain candidates/secondary-only as their evidence dictates; auth, handlers and clients were not changed. |
| Bulk download; `components/bulk/client/src/lib/bulk-mail-csv.ts:26`, `pages/bulk-message-deliver.tsx:356` | Searched `mail-csv`, inspected injectable `request=fetch` wrapper and caller | One bounded wrapper hop identifies POST consumption. Injection is not mistaken for a missing literal fetch at the caller. |
| Template Studio seed endpoints; `client/src/components/template-studio/TokenStudio.tsx:139,166`, bulk message page seed helper | Searched `preview-seeds`, inspected context-derived query URL and prop-supplied endpoint | Full arbitrary React prop flow is not modeled. A remaining candidate/secondary-only result may still be constructed dynamically. Retain the sink target and review composition, not deletion. |
| EBS/cache lists; `client/src/pages/admin/{ebs,wc-cache}.tsx` | Inspected `buildParams`, query keys `[base, params]` and `serializeQueryKey` | An opaque second key can be an object or segment. Keep both possible shapes; invalidation keys do not establish requests. |
| Message defaults; `server/modules/message-defaults.ts:26` | Inspected computed verb and path sharing the `preview` condition | PUT base and POST preview are paired. The scanner must not invent POST base / PUT preview routes by cross product. |
| Generic entity/files/plugin routes; `server/modules/{files,record-go}.ts`, `server/modules/system/plugins-{admin,config}.ts` | Inspected regex public file handler, route path array, plugin meta/config helpers and source references | Array aliases are inventoried individually; regex and arbitrary configuration/prop flow stay unresolved rather than being silently declared clean. |
| Pension pages; `components/sitespecific.gbhet.pension/client/src/contributions.tsx`, shared contributions | Searched route suffixes and inspected contributed worker tab plus child page destinations | Several standalone pages have no recognized navigation sink here. That is not evidence that the URLs are safe to remove or inaccessible to bookmarks. |
| Duplicate employer DELETE; `server/routes.ts:1177`, `server/modules/employers/employers.ts:382` | Inspected both declarations and their registration chains | Both rows are retained. Express ordering/permission remediation is outside this audit. No shadowing fix performed. |

Useful rerunnable searches:

```sh
rg -n 'api/access/cache|worker-dispatch-status|manual-vacations|config-options' server client shared components scripts tests docs
rg -n 'preview-seeds|payment-attempts|payment-intent|payable-accounts' server client shared components scripts tests docs
rg -n 'registerReadRoutes|registerS1MigrationRoutes' server components
rg -n '\\.use\\(.*router|\\.route\\(' server components
```

The complete candidate tables include every no-consumer and secondary-only row;
the inventory separately preserves every consumed/unresolved/excluded observation.
No blanket API-prefix exemption or candidate baseline is used.

## Verification and cost

- Nine focused parser tests under `tests/architecture/route-consumers.test.ts`.
  They protect against false-clean results for verb mismatches, mounted/chained
  routers, import/constant/helper composition, default GET query keys, object
  query parameters, invalidation/custom queryFn keys, physical component
  contributions, tab templates, unknown/external/unmounted cases, test-only
  references, computed verb correlation, array aliases, wrapper requests,
  opaque fetch options, missing entry sources, parse failures and deterministic
  output/count reconciliation. No application fixtures or database are loaded.
- The normal application typecheck excludes root scripts, so the changed tooling
  also received a strict direct TypeScript check. The existing
  `npx tsc -p tsconfig.scripts.json --noEmit` passed before first execution.
- Initial broad prototype: 19.42 seconds / 1,216,540 KiB peak RSS. Before including
  it in normal lint, vocabulary filtering, bounded resolution and segment-bucket
  matching reduced the final analysis probe to 10.43 seconds / 938,792 KiB peak
  RSS (shared development container, not an isolated benchmark). It runs once as
  a separate process in the existing sequential architecture suite; no new
  workflow or blocking heuristic gate was added.
- A stripped-environment probe (`env -i` with only PATH/HOME for Node) completed
  with outbound socket connections set to throw and import hooks rejecting all
  executable application modules under server/client/shared/components. This
  demonstrates the source scan does not require application secrets, boot, DB or
  network access. Source files are read as text, not executed.
- Read-only lint, byte-identical regeneration and committed-byte retention checks
  are recorded below after the dated bundle is generated.

### Final bundle checks

Bundle: `2026-12-05-adea8c717aab/`, pinned to the scanner implementation
revision named in its report. The scanned working tree was clean.

- Reran the complete analysis with no application environment variables, socket
  connections forbidden, and executable application imports forbidden. Rebuilt
  `inventory.json` and rendered `REPORT.md` were **byte-identical** to the retained
  files. All classification, registration and kind counts summed to 1,646.
  File byte lengths and SHA-256 hashes matched the retention manifest.
- This final repeatability run took 10.04 seconds, with 982,292 KiB peak RSS
  (includes loading the 7 MB retained JSON and doing byte comparisons).
- Ran `npm run lint -- route-consumers`: 9.66 seconds analysis; advisory
  findings printed, exit zero. Compared both content hashes **and modification
  times** before/after for the entire route-audit directory and all three
  generated application-module directories: no changes.
- Final inventory: 1,162 HTTP route rows and 484 page rows across 52 physical
  component directories; 104 no-consumer, 74 secondary-only, 15 external-only,
  four unresolved without a matching consumer, 457 exact and 992 possible source
  consumers. Registration is separate: 1,623 modeled mounts, seven unmounted,
  16 unresolved. Three web-service operation collections and all 1,383
  unresolved/non-local sink observations are retained, not dropped.
- No application files changed. The existing three completion gates are used;
  there is no additional validation workflow.
- Retention verified in this task workspace: extracted the committed audit and
  both indexes into a fresh temporary Git archive under `scratch/.cache/`, read
  the full Markdown/JSON back, checked all manifest hashes/byte lengths and
  reconciled the 1,646 route count. The temporary extraction was removed. This
  verifies the task's committed bytes, not a later merge into the main app.
