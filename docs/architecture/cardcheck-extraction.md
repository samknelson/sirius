# Card Check extraction and verification

Phase started 2026-12-05, approximately 14:59 UTC. The inventory and bounded
verification matrix below were recorded before the costly checks.

## Ownership and bounded verification

- Card Check owns definitions, cards, signing/revocation orchestration,
  status events/notifier, worker card tokens, generic report, worker card tab,
  authorization summary, configuration and exclusive import implementations.
- Core retains workers, membership history, electronic signatures, files,
  worker-list infrastructure and their ordinary authorization.
- BTU retains Organizing, dues/status scans and its dues dashboard. The
  card-specific bargaining-unit summary travels with the Card Check integration. Organizing
  requires both switches locally; unrelated BTU must not require Card Check.
- Benefits retains its eligibility plugin and must use validated optional
  storage, refusing configured requirements without Card Check authority.
- Historical migration identities, exact retained table ownership and saved
  filter vocabulary are compatibility data, not permission to run absent code.

The merged Bulk Messaging owner uses ordinary manifest discovery, lazy browser
contributions, shared contributions, storage factories, metadata declarations,
startup hooks and component-owned help. The worker query host already supplies
normalization, predicate and projection hooks; use those rather than a parallel
registry. Host hooks must load before registration closes.

Before costly checks: run discovery and focused existing Card Check/notifier,
worker-filter and Organizing tests; inspect remaining executable references.
Then verify installed startup/browser/help. Derive actual reverse dependencies
and use one isolated source-omission build for fresh missing and retained
enabled/disabled/no-ownership fixtures, followed by restoration. Do not modify
workspace switches, local help or call live vendors. Reuse passing results until
their inputs change. Completion gates supply final lint/type/migration checks.

## Initial inventory

Identity search includes `cardcheck`, `card-check`, `card_check`, and related
membership/authorization paths, not just direct imports. Important embedded
ownership includes worker token projections, e-signature document dispatch,
worker directory membership rendering, authorization routes, BTU vendor/import
wizards, core migration registration and shared help additions. Retained-host
signature/file policy dispatch needs a generic scoped contribution, not a
mandatory Card Check forwarding module.

## Results

### Discovered ownership

`components/cardcheck/component.json` owns the definition, schema, storage,
metadata, startup, policies, events, notifier, token projection, worker
participation, pages, configuration, BTU card import/vendor integration, tools
and built-in help. No `coreRegistered` flag or core forwarding module remains.
Discovery finds 53 optional owners installed.

Historical core migration versions **3, 1116 and 1130** retain their original
scope and registration identities through `coreMigrations`. The exact historical
table map in core names only `cardcheck_definitions` and `cardchecks`.

The retained worker host owns selection, controls, core worker/membership data
and generic table infrastructure. Card Check supplies its directory column,
filters, queries and signing orchestration through existing contributions and
scoped hooks. `directoryExtensions` is an explicit opt-in; restricted table
consumers do not acquire staff authorization/dues queries. Saved member-status
restrictions remain in request/export state and refuse when unavailable.

The shared document-policy hook preserves file/signature delegation without
importing the Card Check owner. Its declaration loads before registration closes,
including in the source-omission application.

### Independence and compatibility

- BTU now depends on Bargaining Units only. Organizing and the invalid-card
  report remain BTU-owned read-only consumers with local dual gates. Generic
  cards work with BTU off. BTU's unrelated host remains usable with Card Check
  off or absent.
- BTU dues imports can complete without current Card Check evidence. Their
  comparison/rescan result explicitly records unavailability instead of
  manufacturing a no-signature result. Explicit comparison and membership-scan
  requests refuse without the required producer.
- Benefits retains its eligibility plugin, with validated optional storage and
  `unavailableBehavior: "refuse"` for both framework execution paths. A configured
  missing requirement is not silently skipped. Elections similarly reads the
  directory display contract through validated optional storage.
- Existing public routes, component/plugin/configuration IDs, event names,
  notification settings, schema state and migration counters are preserved.
- Owned system help keeps `system:cardcheck-records`, the three original BTU
  import IDs, and the existing shared editor/settings guide IDs. Paths and
  guidance withdraw with owner availability. Core help audit coverage retains
  the other cases in the mixed F25/F39/F43 families; owner cases now live in the
  owner tests. No local database help was edited.
- BTU Organizing's standing domain guidance remains with that retained consumer.
  Card Check's operator guidance and import run instructions travel with its
  source; historical audit evidence was not rewritten.

### Measured checks

Times are wall-clock unless explicitly labelled Vitest duration. Passing results
were reused until their measured inputs changed.

| Check | Result | Time |
| --- | --- | ---: |
| Initial focused Card Check/notifier/report/Organizing batch | 4 files, 27 assertions passed | 6.978 s |
| Import/dependency boundary audit | passed | 13.135 s |
| Storage encapsulation and outbound maintenance audits | passed; existing exemptions transferred, no blanket exceptions | not separately timed |
| Expanded integration batch | 139 passed; one expectation corrected to require an explicit malformed-contract error | not separately retained |
| Updated eligibility/refusal/help checks | 4 files, 17 assertions passed | 3.530 s |
| Bounded final behavior batch | 18 of 21 files passed immediately; ownership/availability fixtures corrected and rechecked below | 18.884 s |
| Corrected request-input/export/help fixtures | request-input and export cases passed; remaining help path expectation moved to its owner | 3.606 s |
| Final help recheck | 2 files, 45 assertions passed | 2.56 s Vitest |
| Split shared/owned safety and date cases | 29 date cases passed; 48 maintenance cases passed after correcting the fixture's exported hoisted binding | 15.81 s initial split collection; 3.28 s final maintenance recheck |
| Absent-source type and boundary validation | client and boundary passed; two test-only receiver annotations corrected, server then passed | 143.854 s initial combined; 19.323 s server recheck |
| Absent-source production build | passed | 43.348 s |
| Installed production build | passed after rebasing two dashboard imports caught by the first build | 37.720 s final; 39.738 s initial failed build |
| Registered complete installed typecheck, migration validation and completion review | passed | configured completion gates |
| Corrected manifest schema location | passed; all 142 declarations across 45 schema-managing components covered | 0.897 s |

All **23 targeted behavior files** have passing results across the bounded batch
and its invalidated-fixture rechecks. The two mixed suites were split without
duplicating their cases: generic vendor refusal/date coverage remains in core;
only BTU Card Check cases travel with the owner. No passing application behavior
check was invalidated by these test-only corrections.

The affected selector conservatively chose **all 577 files** for this extraction:
shared schema/startup/generated inputs and deleted old paths prevent proving a
narrow graph. It was inspected with `--dry-run`, not executed. The preceding
merged extraction's full run took 760.83 seconds and reported 185 failing cases
across 75 files; that historical result is timing/baseline context, **not** a
passing result for this change. A duplicate full run was not justified.
Final lint, complete installed typecheck and migration validation belong to the
configured completion gates, not duplicate manual full invocations.
The first final lint run passed 19 of 20 rules and caught the definition's stale
pre-move schema location. That declaration was rebased to the owner path and the
targeted manifest-coverage check passed; the final submission rechecks the
configured lint gate. The normal application was restarted after the correction
and reached full readiness again.

### Absence, retained data and restoration

The current discovered reverse-dependency closure is exactly:

1. `cardcheck`
2. `sitespecific.bao.s1migration`

One isolated source tree omitted those two directories, regenerated discovery,
passed retained-source types/boundaries and produced the production build used
for every absent-source scenario. No broad BTU or Benefits deletion was needed.

The private PostgreSQL cluster and child environments contained only synthetic
accounts/records and no live vendor credentials. Real synthetic-account sign-in
was used; authentication and browser-origin protection remained in place.

| Scenario | Full readiness / drift | Relevant result | Startup |
| --- | --- | --- | ---: |
| Fresh absent source, no Card Check tables | ready / passed | Card API 404; directory host 200; saved restriction 400 | 6.863 s first bootstrap; 4.169 s authenticated/browser recheck |
| Installed source, generic cards with BTU off | ready / passed | create definition/card, typed signing, read signature, revoke, reject re-sign, report 200 | 12.201 s first bootstrap; 4.209 s workflow recheck |
| Installed but disabled, retained tables | ready / passed | Card API 403; Organizing 403; directory 200; restriction 400 | 4.271 s |
| Absent, recorded ownership, saved on | ready / passed | Card API 404; retained BTU/worker hosts work; restriction 400 | 4.377 s |
| Absent, recorded ownership, saved off | ready / passed | same authority refusals | 3.945 s |
| Absent, no optional ownership/schema-state evidence, saved on | ready / passed | historical exact-table ownership recognized | 3.998 s |
| Absent, no optional ownership/schema-state evidence, saved off | ready / passed | same authority refusals | 4.021 s |
| Restored source after legacy saved-on omission | ready / passed | same card ID and revoked status; definitions, report and Organizing 200 | 4.109 s |
| Restored enabled directory browser | ready / passed | actual Membership column rendered | 4.423 s |
| Additional saved vendor-config round trip | ready / passed | same config ID, vendor ID, enabled=false and settings hash, absent then restored | 4.110 s absent; 13.701 s restored API-only source entry |
| BTU enabled on the fresh source-absent database | ready / passed | Territories 200 with both Card Check tables genuinely absent; Organizing 403 | 4.191 s |

Every retained-source-omission/disabled case preserved a hash over definitions,
cards, signatures, marker notification settings/configuration IDs, entity
metadata, Card Check audit history and the core migration counter. Saved switch
values and any pre-existing component schema counter were also checked
independently and remained unchanged. Restoration preserved the same hash.
The legacy fixture deliberately had no prior component counter to lose; normal
restoration could record its newly discovered ownership.

Chromium checked generic cards with BTU off, retained workers/employers with the
owner absent, restored definitions/cards, rendered owner help details and the
enabled directory Membership column. Compact results/screenshots are retained
under `scratch/cardcheck-extraction/`. Private databases, builds, source copies,
logs and disposable proof code are ignored under `scratch/.cache/`.

The additional vendor-row check reused the absent production artifact and used
the installed **source** entry in the `api-user` role for its restored API check.
Restarting the normal development workflow had removed the root installed build
output; no passing full production build was repeated merely to recreate it.
The earlier complete installed production/browser results remain the evidence
for the production-format UI.

The fresh BTU check enabled Bargaining Units and BTU without any Card Check
source or tables. Territories remained usable. The separately switched Political
Profile child was deliberately left off (403), rather than being enabled merely
to satisfy a parent-component check.

The workspace workflow was restarted and reached full readiness; its normal
sign-in screen was checked. Shared-account signed-in UI was not tested. The
signed-in browser checks above used isolated production fixtures instead.
The localhost capture's development HMR warning is not production browser
evidence.

### Intentional remaining references

| Retained surface | Reason |
| --- | --- |
| `shared/legacy-component-ownership.ts` | exact historical retained tables; necessary on the first source-omitting upgrade |
| worker query normalization | immutable saved-restriction vocabulary and fail-closed refusal, not a Card Check query implementation |
| BTU Organizing routes/storage/pages/menu/help and access test | BTU-owned report with local dual gates and approved read-only SQL |
| BTU invalid-card report and its input page/help | consumer-owned read-only report; optional table references are behind both gates |
| BTU dues import, dues dashboard and feed comparison view | consumer-owned historical comparison; validated optional evidence and explicit current unavailability |
| BTU membership scan service/cron | consumer algorithm; unavailable evidence refuses, cron declares both gates |
| Benefits eligibility and automatic rescan | consumer-owned requirement/listener; no optional schema import or blanket dependency |
| Elections membership evidence | consumer-owned display integration through the validated directory settings contract |
| BAO migration component | actual required reverse dependent, omitted with Card Check |
| web-client operation aliases | legacy stored identifier canonicalization; no vendor execution |
| comments, historical baselines/audits, generated files | examples/history or ordinary discovery output, not retained implementation |

`remaining-reference-files.txt` records the non-owner core/source reference scan.

### Limitations and next-task handoff

- No live vendor request, destructive schema operation, shared switch change or
  local help edit was performed as a verification step.
- The older standalone directory browser harness first needed its alter-hook
  fixture lifecycle initialized, then remained at its authorization-loading
  screen without an uncaught page exception. It is **not** counted as passing.
  Actual production-fixture directory/browser assertions passed instead.
- This is a representative source-omission/restoration matrix, not every
  component combination or every user role. Worker/refusal/notifier boundaries
  use focused existing tests; no permanent removal/browser suite was added.
- The fake outbound maintenance fixture's Lob case was updated from obsolete
  HTML-string input to a synthetic PDF payload so it reaches the mocked
  transport rather than testing an already-refused payload.
- The seed record's early Organizing probe used an incorrect legacy spelling
  and returned 404. The matrix used the actual `/api/employers/organizing` route
  and verified its 403 unavailable / 200 restored behavior.

For Contract Management, re-inventory this merged tree. Reuse normal discovery,
lazy guarded route helpers, existing table/slot mechanisms and scoped host
hooks; load retained declarations before registration closes. Move data and
algorithms, not just their entrypoints. Keep consumer-specific reports and
compatibility refusals with their hosts, preserve historical migration scopes,
and derive the actual reverse closure before choosing the single absent build.
Inspect affected-test fallback and existing baseline timing before running a
broad suite. The configured final gates already provide installed lint/types/
migration validation.
