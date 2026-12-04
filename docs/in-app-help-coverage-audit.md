# In-app help coverage audit

Current completion inventory: [Authenticated help backfill coverage](in-app-help-backfill-coverage.md)
accounts for the retained families, separates payment ownership,
and records source checks separately from protected-browser verification.

Subsequent delivery evidence: [Online checkout and saved-method help (F08/F09)](in-app-help-online-payments.md)
records registered entries, path boundaries, verification results, and signed-in
access limitations as of 2026-10-19. The original findings and counts below remain
the historical audit snapshot. Component-owned portions of that snapshot now
live with their components; original family numbers are retained.

Audit date: 2026-10-14. Scope: checked-out shipped Sirius source and the workspace development database, not production or other organizations' databases.

## Executive summary

The built-in registry contains **one entry**, `system:trust-providers`, with a summary and no expanded details. Read-only inspection of the actual `help` table found **zero local entries** in this workspace. Actual system matching against 497 distinct representative route paths returned only `/trust/providers`; PostgreSQL matching returned no local matches.

The original cross-domain audit assessed **50 authenticated page/workflow families**.
The historical totals were:

| Classification | Families | Meaning |
| --- | ---: | --- |
| Missing help | 47 | No matching built-in or workspace-local entry; useful workflow guidance recommended. |
| Summary-only | 1 | Trust Providers list; no expanded guidance. |
| Adequate help | 0 | No family has verified adequate route-based guidance. |
| Incomplete/outdated guidance | 0 confirmed | No substantive existing entry to establish this finding against. |
| Overlapping/contradictory guidance | 0 confirmed | Neither built-in overlap nor local overlap exists in this database snapshot. |
| Simple screen; no additional help recommended | 2 | Self-service utilities and the existing static changelog. |
| **Total** | **50** | Related tabs, reusable record operations, and workflows are grouped; not a route count. |

An additional **3 public families** and **3 embedded workflow groups** are assessed separately. They do not inflate the 50-family denominator. “Missing” is a finding about these inspected help sources, **not** a claim that the page has no inline instructions, that every component is enabled, or that another deployment lacks organization-specific help.

**Recommended first batch:** benefits interpretation and scan safety, enrollment lifecycle, and online payment/status recovery. Follow with employer uploads. These are content recommendations for selection, not authorization to author entries, execute workflows, or launch backfill work.

No help entries, local procedures, application behavior, configuration, or business records were changed. This audit adds only this report.

## Method, scope, and evidence quality

### Evidence register

References below are repository-relative; line ranges describe the audited snapshot, while named exports/actions are useful if later edits move lines.

| Ref | Evidence inspected | What it establishes / what it does not |
| --- | --- | --- |
| A | `.agents/skills/in-app-help-authoring/SKILL.md`, especially “Read the behavior,” “Select narrow page patterns,” and verification checklist; `replit.md` “User-facing changes MUST include in-app help” | Authoring standard: shipped behavior, exact labels, prerequisites, state meanings, consequential warnings, narrow matching, source ownership. |
| R | `client/src/App.tsx:600–4648` | 498 path declarations, 497 distinct templates (duplicate `/config/users/sessions`). Inventory includes conditional shipped routes, not proof of runtime availability. |
| V | `shared/tabRegistry.ts`; `client/src/components/auth/ProtectedRoute.tsx`; `client/src/config/navigation-registry.ts`; `client/src/hooks/useConfigNavigation.ts`; `client/src/components/layout/Header.tsx`; `server/plugins/menu/resolve.ts` and `plugins/{default,edls}.ts` | Entity tabs, route gates, component filtering, dynamic configuration navigation and server-resolved main menus. A nav link alone is not authority for an action. |
| H | `server/help/system/index.ts`, `server/help/system/trust-providers.ts`, `server/help/path-match.ts`, `server/modules/helps.ts`, `server/storage/helps.ts`, `shared/schema.ts` (`helps` maps to table **`help`**), `client/src/components/HelpDisplay.tsx`, `client/src/pages/config/helps.tsx` | Source registration, both matchers, read/write access, sanitization, inline summary and optional **more** dialog. |
| D | Read-only development SQL on 2026-10-14, queries below | Local help inventory and real PostgreSQL lookup predicate. Does not establish production/local guidance elsewhere. |
| M | One-off `npx tsx -e` importing the actual `getAllSystemHelps`, `findSystemHelpsForPath`, and `likePatternMatches` | Actual built-in conversion and matcher results, not a hand-written approximation. No app boot or mutations. |
| B | Existing **Start application** workflow status: `not_started`, no open port. Screenshot attempt at `/config/helps`: connection refused | No signed-in page or help dialog was rendered. No credentials were retrieved, no auth bypass created, and no workflow was started just to audit. |
| W | `client/src/pages/wizard-view.tsx`; `server/plugins/wizards/index.ts`, `registry.ts`, `dispatcher.ts`, `entity-access.ts`; individual registered plugins | Registered plugin workflows and persisted wizard access. Does not prove a launcher is offered under every configuration or role. |
| T | `client/src/components/comm/ComposeTemplateStudio.tsx`; `client/src/components/template-studio/TokenStudio.tsx`; `client/src/pages/admin/plugin-configs.tsx`; `shared/delivery-fields.ts` | Embedded Studio/context behavior and reusable plugin configuration surface. No standalone Studio route is assumed. |

Safe read-only database checks:

```sql
-- Physical table confirmed from schema and information_schema first.
SELECT id, paths, summary, details FROM help ORDER BY id;
-- Result: zero rows. No local content or IDs to reproduce.

SELECT count(*) AS local_entries,
       count(*) FILTER (WHERE nullif(btrim(details), '') IS NOT NULL)
         AS expanded_entries
FROM help;
-- Result: 0, 0.

-- $1 bound to 497 distinct synthetic route examples extracted from App.tsx.
-- :parameters replaced with "example"; not real entity IDs or browser visits.
SELECT p.path,
       coalesce(array_agg(h.id) FILTER (WHERE h.id IS NOT NULL),
                ARRAY[]::varchar[]) AS matching_ids
FROM unnest($1::text[]) AS p(path)
LEFT JOIN help h ON EXISTS (
  SELECT 1 FROM unnest(h.paths) AS pattern WHERE p.path LIKE pattern
)
GROUP BY p.path ORDER BY p.path;
-- Result: all 497 paths returned [].
```

An initial query used the TypeScript export name `helps` rather than the physical `help` table and failed with “relation does not exist.” That failure was **not** treated as evidence of missing local documentation; the corrected queries above succeeded.

Component overrides were inspected read-only with `SELECT value FROM variables WHERE name = 'components'`. Explicit `true` overrides included benefits, elections, benefit scan/exemptions, provider/EDI/login, worker relations/login, employer login/company, ledger/payment batches/Stripe/dummy gateway, bulk, facility, cardcheck, SFTP client, and debug. Other components were not asserted enabled: absence from this JSON is **not** “disabled”; runtime resolution falls back to the component registry's defaults. No signed-in role/policy results or active plugin configs were inspected. Even explicitly enabled features may require configured policies, rates, credentials, accounts, templates, or entity access.

### Granularity and notation

- A family is a related user goal or reusable workflow, not each tab, ID, report instance, or plugin config. Financial, coverage, and operational workflows are separated where their risk differs.
- Matrix route sets use **finite brace expansion**, not help patterns: `/x/:id{,/edit,/logs}` means exactly `/x/:id`, `/x/:id/edit`, `/x/:id/logs`. Comma-separated alternatives inside braces are exhaustive for that set. `:id` and optional `:paymentTypeId?` are real router parameter notation. **Never paste these templates or braces into help entries.**
- Every example below is synthetic. Substituting `example` for dynamic parameters yields the representative path used for matching; integer date examples are shown where clearer. Matcher matching is independent of whether a record with that ID exists.
- Common source result **H0** = built-in IDs `[]`, local IDs `[]`, expanded help absent (H/D/M). **H1** = built-in ID `system:trust-providers`, local IDs `[]`, `details: null`. These source/ID statements apply individually to every row using them.
- **M** = missing; **S** = summary-only; **N** = simple/no further entry recommended. **A**, **I**, **O** are reserved for adequate, incomplete/outdated, overlap/contradiction; none confirmed here. Unavailable external-local content and browser checks are **unverified**, never counted as missing.
- Route access shorthand: **tab** = `ProtectedRoute` delegates to the named entity tab's permission/policy/component in V; **policy** = evaluated server-side and may allow an owner or staff, not a hardcoded role promise. All authenticated rows also require sign-in. Conditional gates listed are principal gates, not an exhaustive replacement for action authorization.
- Exhaustiveness check: finite expansion of the matrix accounts for **474 distinct route templates**; the remaining **23 distinct templates** are aliases listed below. Together they reconcile to all **497 distinct templates** in R. Default-subview redirects within a family are not separate family counts.
- Main navigation is fetched from `/api/menu`, not a universal static header. The registered default and EDLS menu plugins apply component/permission/policy gates, drop empty groups, substitute the linked worker, and expand active linked employers. A shipped route can legitimately have no link for a particular user/menu. The selected runtime menu and signed-in links remain unverified.

## Coverage matrix: benefits, finance, uploads, authoring

Each row includes route templates, a matching example, audience/visibility, current source and classification, and a source-backed recommendation. All rows have R/H/D/M evidence in addition to the specific references.

| ID / family | Actual route templates; representative path | Audience / conditional visibility | Source; class | Evidence and recommendation |
| --- | --- | --- | --- | --- |
| F01 Benefits interpretation and scan | `/workers/:id/benefits/{current,history,eligibility,exemptions,scan}`; `/workers/example/benefits/current` | Worker-view policy for read tabs; staff scan/exemptions; `trust.benefits` and exemptions component as declared by tabs | H0; M | `worker-benefits-{current,history,eligibility,scan,exemptions}.tsx`, V. Explain recorded coverage versus eligibility, work/coverage month, direct versus dependent coverage, stale/queued scans, **test/live** and create/delete/no-change results. P1. |
| F02 Elections and enrollment review | `/workers/:id/elections/{current,list}`, `/trust/enrollment-queue`, `/trust/election/:id{,/edit}`; `/trust/election/example` | Worker-view Current; staff list/review; `trust.elections`; launch additionally depends on wizard guards | H0; M | `workers/elections-{current,list}.tsx`, `trust/{enrollment-queue,election-detail,election-edit}.tsx`, enrollment plugins in W. Group shared lifecycle; explain four enrollment types, dependents, effective dates, signature/posting and queue filters. P2. |
| F08 Online payment checkout and receipt | `/workers/:id/ledger/pay`, `/pay/:eaId`, `/pay/receipt/:sessionId`; `/pay/receipt/example` | Worker ledger policy on chooser; shared checkout/receipt authenticated + ledger, API authorizes account/payer/session | H0; M | `worker-ledger-payment.tsx`, `shared-{checkout,payment-receipt}.tsx`, `server/modules/ledger/payment-attempts.ts`. Explain available balance/credits, authorization, compatible methods, pending funds versus posted ledger, uncertain status and constrained cancellation. **Not public checkout.** P4. |
| F09 Saved payment methods | `/workers/:id/ledger/payment-methods`; `/workers/example/ledger/payment-methods` | Ledger + `worker.ledger.methods`; managing a method is not the same permission as using one to pay | H0; M | `worker-payment-methods.tsx`, V, payment gateway/API contracts. Explain attach/remove/default where offered, provider-safe entry and incompatible methods; never include card/bank details in help examples. Pair with P4 after verifying provider mode. Employer methods are F30. |
| F11 Ledger accounts and statements | `/ledger/accounts{,/:id,/:id/edit,/:id/payments,/:id/batches,/:id/transactions,/:id/summary,/:id/participants,/:id/settings}`, `/ea/:id{,/invoices,/invoices/:month/:year,/payments,/transactions,/summary}`, `/workers/:id/ledger/accounts`; `/ea/example/invoices/10/2026` | Ledger; staff account tabs, `ledger.ea.view` for entity-account views; worker `worker.ledger`; batch component on batch tab | H0; M | V, `ea-*.tsx`, `pages/ledger` and ledger modules. Explain account versus participant statement, charges/credits/allocations, balance dates and posted/pending distinction. Reuse concepts with F08/F12, not a blanket `/ledger/%` entry. |
| F12 Staff payment entry and batches | `/ledger/payment/:id{,/edit,/logs}`, `/ledger/accounts/:accountId/payments/new`, `/ea/:id/payments/new/:paymentTypeId?`, `/ledger/payment-batch/:id{,/edit,/payments,/logs}`; `/ledger/payment/example/edit` | Ledger staff policy; EA view route plus action checks; batch tab component/policy | H0; M | `payment-{create,edit,view}.tsx`, `ea-payment-create.tsx`, batch tabs and server ledger validation. Explain payment type/direction, allocation, recording versus provider charging, attachments, edit/delete/void restrictions actually supported. Verify before authoring; P4 covers online flow only. |
| F13 Monthly employer upload monitoring | `/employers/monthly-uploads`, `/employers/compliance`, `/employers/:id/wizards`; `/employers/monthly-uploads` | Monitoring route admin; compliance staff + ledger; employer wizard tab policy can include employer users | H0; M | `employers-monthly-uploads.tsx`, `employer-compliance-dashboard.tsx`, employer wizards, W. Explain month/type/status filters, five-month view, required versus received work, opening/resuming an upload. Separate staff monitor from employer procedure. P7. |
| F14 Shared wizard runner, imports and generated reports | `/wizards/:id`; `/wizards/example` | Route requires auth; API checks plugin component/policy and persisted entity ownership; not every signed-in user may run it | H0; M | W and feed/report engines. Add generic resume/status/error guidance only here. Type-specific help cannot be selected reliably from an opaque wizard ID; document it at real launchers or decide embedded placement later. P7/P9. |
| F15 Direct communications and history | `/workers/:id/comm/{history,send-sms,send-email,send-postal,send-inapp}`, `/employer-contacts/:id/comm/{history,send-sms,send-email,send-postal,send-inapp}`, `/trust-provider-contacts/:id/comm/{history,send-sms,send-email,send-postal,send-inapp}`, `/users/:id/comm/{history,send-sms,send-email,send-postal,send-inapp}`, `/comm/:commId{,/edit}`; `/workers/example/comm/send-email` | Worker/user tab policies; employer contact staff; provider contact staff + providers; provider opt-in/delivery checks remain authoritative | H0; M | Actual compose pages, T, comm modules and medium fields. Group common compose/preview/send history plus channel-specific caveats, recipient/consent/required fields and status versus delivery. Warn before sending. P8. |
| F16 Bulk communications | `/bulk/list`, `/bulk/:id{,/edit,/message,/recipients/list,/recipients/add,/deliver,/test,/logs}`; `/bulk/example/deliver` | Every route uses `bulk.edit`: bulk component plus admin or `staff.bulk` permission, not ordinary staff; delivery actions also need server checks | H0; M | R/V, `bulk-message-*.tsx`, `shared/access-policies/bulk/edit.ts`. Explain recipient selection/snapshot, test versus actual delivery, skipped/failed recipients and resend semantics. Do not copy direct-send assumptions without checking. P8. |
| F17 Reusable letter templates / embedded Studio hosts | `/admin/letter-templates{,/:id}`; `/admin/letter-templates/example` | Staff-gated template routes despite `/admin` prefix; Studio token context/record access also enforced server-side | H0; M | T, `admin/letter-template-detail.tsx`, template APIs. Explain medium/context, token picker, truthful record preview, source/design and applying versus sending. Notifier configs host Studio too (F18/E1). P8. |
| F18 Plugin configuration | `/admin/plugin-configs{,/:kind}`; `/admin/plugin-configs/trust-eligibility` | Admin; server catalog filters component/kind/plugin availability and enforces config scope | H0; M | `admin/plugin-configs.tsx`, plugin kind/config adapters, T. Shared list/edit/enable concepts plus narrow kind entries for eligibility/charges/notifiers/cron/payment gateways. No universal `/admin/plugin-configs/%` instructions about one kind. P9. |
| F19 Benefit/policy/election configuration | `/trust-benefits{,/add,/:id,/:id/edit}`, `/policies/:id{,/edit,/benefits,/eligibility}`, `/config/{policies,default-policy}`; `/policies/example/eligibility` | Staff benefit list/create, benefit/policy tab gates; admin policy/default config | H0; M | R/V, policy/benefit pages and eligibility services. Explain policy assignment, start/continue checks, active dates/defaults and impact on future scans versus existing coverage. P9. |

## Coverage matrix: other shipped authenticated families

These receive breadth-level route/access/source review, not a claim that every mutation/status has been behaviorally tested. Their recommendations describe the investigation/content needed before authoring.

| ID / family | Actual route templates; representative path | Audience / conditional visibility | Source; class | Evidence and recommendation |
| --- | --- | --- | --- | --- |
| F21 Worker directory / create / delete | `/workers{,/add,/:id/delete}`; `/workers/add` | List `worker.list`; staff create; delete tab policy | H0; M | R/V, `workers*.tsx`. Group filters/export privacy, duplicate prevention and deletion limits; warn before export/delete. |
| F22 Worker record, identity and relationships / user contact details | `/workers/:id{,/name,/email,/ids,/birth-date,/gender,/phone-numbers,/addresses,/relations,/work-status,/member-status}`, `/users/:id/contact/{email,phone-numbers,addresses}`; `/workers/example/ids` | Per-field worker/user tab policies (view/edit not interchangeable); relationships require `worker.relations`; optional status components | H0; M | R/V and corresponding worker/user pages. Explain identifiers, contact verification, relationship direction and history/effective-date behavior; no need for separate help per ordinary field editor. Enrollment-specific dependent changes remain F02. |
| F23 Employment and hours | `/workers/:id/employment/{current,history,monthly,daily,tos}`, `/hours/:hoursId{,/edit,/delete}`; `/hours/example/edit` | Worker employment tab gates; staff hour view/edit/delete; TOS optional | H0; M | R/V, employment/hour pages. Explain period, employer, hours versus dollars, correction/removal effects and coverage downstream; avoid implying instant recalculation. |
| F24 Skills, certifications and ratings | `/workers/:id/{skills,certifications,ratings}`, `/worker-certification/:id{,/edit}`; `/worker-certification/example` | Optional worker skill/certification/rating tab components; certification edit staff | H0; M | R/V. Group validity/expiry, evidence and eligibility effects; verify rating scale and configuration. |
| F25 Union, cardchecks, stewardship and bans | `/workers/:id/union/{bargaining-unit,cardchecks,steward}`, `/workers/:id/bans`, `/cardchecks/:id`, `/cardcheck-definitions{,/:id,/:id/edit}`, `/bargaining-units{,/:id,/:id/edit,/:id/delete}`, `/stewards`, `/config/{bargaining-units,steward-settings,workers/tos}`; `/workers/example/bans` | Tab policies + cardcheck/steward/ban/TOS components; staff/admin configuration varies | H0; M | R/V. Separate reusable record maintenance from consequential ban/cardcheck effects; explain dates, evidence and notifications where verified. |
| F26 Reusable notes, files, grievances and history | `/workers/:id/{notes,files,grievances,logs}`, `/employers/:id/{notes,files,grievances,logs}`, `/trust/provider/:id/{notes,files,logs}`; `/workers/example/files` | Entity tab gates; entity-file/note setup and grievance components apply | H0; M | R/V; entity-files/notes components. Explain attachment prerequisites, access and delete/replacement limits. Specialized record workflows belong with their owning component; grievance actions are in F37. |
| F27 Linked user, personal dashboard and access tokens | `/workers/:id/{user,dashboard,aat}`, `/users/:id{,/dashboard,/logs}`; `/workers/example/aat` | Worker/user tab policies; linked-user/login/token capabilities conditional | H0; M | R/V. Explain account linkage, whose dashboard is displayed, token issue/revoke/security consequences after verifying controls. Never include real bearer links. |
| F28 Employer / company / facility records | `/employers{,/add,/onboarding,/:id,/:id/edit,/:id/workers,/:id/contacts,/:id/policy-history,/:id/union/stewards,/:id/dispatch,/:id/school-attributes}`, `/companies{,/add,/:id,/:id/edit,/:id/logs}`, `/facilities{,/new}`, `/facility/:id{,/edit,/email,/addresses,/phone-numbers,/logs}`; `/employers/example/policy-history` | Staff employer lists/create; employer tabs can allow scoped employer users; company/facility/school/dispatch/steward features conditional | H0; M | R/V, employer onboarding plugin. Group record setup and ownership; explain policy history's effective dates and onboarding versus completed upload. |
| F29 Organizing and site attributes | `/employers/organizing`, `/employers/:employerId/missing-cardchecks`, `/workers/:id/political`; `/employers/example/missing-cardchecks` | Organizing staff + BTU or cardcheck; political tab has its own site gate | H0; M | R/V, organizing/political pages. Explain completeness/filter scope and sensitive exports without generalizing site-specific fields to all organizations. |
| F30 Employer accounting and methods | `/employers/:id/ledger/{customer,payment_methods,accounts}`; `/employers/example/ledger/payment_methods` | Ledger + employer ledger tab policy; payment requires `employer.ledger.pay.own`, saved-method management requires `employer.ledger.methods.manage.own`; each also requires current contact assignment | H0; M | R/V, `employers/{customer,payment-methods}.tsx`, employer account wrapper. Permissions cover all currently assigned employers, not individual contact links. Do not rename actual underscore path. |
| F31 Employer/provider contacts and account links | `/employer-contacts/{all,:id,:id/edit,:id/name,:id/email,:id/phone-numbers,:id/addresses,:id/employers,:id/user}`, `/trust-provider-contacts/:id{,/edit,/name,/email,/phone-numbers,/addresses,/providers,/user}`; `/employer-contacts/example/employers` | Employer-manage versus staff gates; provider contacts mostly staff + providers, user-link provider-manage policy | H0; M | R/V. Explain contact versus user, organization memberships, linkage and shared-record implications; comm tabs in F15. |
| F32 Trust Providers list | `/trust/providers`; `/trust/providers` | `trust.providers` + staff permission | H1; S | `trust-providers.tsx`, built-in H1. Summary accurately identifies purpose; no steps/prerequisites/state guidance and no **more**. Keep summary; expand only if verified create/search/navigation tasks need it. |
| F33 Provider records and EDI | `/trust/provider/:id{,/edit,/contacts}`, `/trust/provider-edi`; `/trust/provider-edi` | Provider tab gates can include scoped provider users; EDI dashboard specifically admin + `trust.providers.edi`, with configuration required | H0; M | R/V, `trust/provider-edi-dashboard.tsx`, `trust-provider-*.tsx`, registered EDI wizard. Explain benefit/file scope, periods, generation/status/download and no-data/failure boundaries. H1 does not reach this family. |
| F34 Dispatch and dispatch configuration | `/dispatch/jobs`, `/dispatch/job/new`, `/dispatch/job/:id{,/edit,/run/control,/run/batch,/run/settings,/dispatches/list,/dispatches/cbn,/eligible-workers/list,/eligible-workers/check,/sitespecific_t631_interviews,/sitespecific_t631_interviews/offers,/employer_contacts,/foreperson}`, `/dispatch/job_groups`, `/dispatch/job_group/new`, `/dispatch/job_group/:id{,/edit,/logs}`, `/dispatch/:id{,/edit,/manage}`, `/workers/:id/dispatch/{status,do-not-call,departments,hold-for-employer,eba,sitespecific_t631_interviews,asi,list}`, `/config/dispatch-job-types`, `/config/dispatch-job-type/:id{,/edit,/notifications,/eligibility-plugins,/delete,/run-settings}`, `/config/dispatch/{dnc,eba,seniority-reset,backfill}`, `/config/sitespecific/hta/home-employment-statuses`; `/dispatch/job/example/run/control` | Dispatch staff + entity policies; DNC/EBA/job groups/T631/HTA gates vary, config usually admin (HTA staff) | H0; M | R/V, `pages/dispatch`, dispatch modules. Later focused group: eligibility versus availability, run/batch/offer outcomes, manual changes, bans, contact notifications and backfill. Do not document dispatch as enabled everywhere. |
| F35 EDLS scheduling and site extensions | `/edls/sheets`, `/edls/tos`, `/edls/sheet/:id{,/next-assignments,/assignments,/manage,/edit,/logs,/logs/snapshots}`, `/edls/freeman/crewleads`, `/workers/:id/edls{,/assignments}`, `/workers/:id/sitespecific-freeman-2shift`, `/config/edls/{settings,tasks,t631-ms}`, `/admin/sitespecific/freeman/edls/migrate`; `/edls/sheet/example/manage` | EDLS `edls.any`/tab policies; TOS/Freeman/T631 extensions and migration gates vary | H0; M | R/V, EDLS pages/modules. Explain assignment lifecycle, publication/worker response and read-only legacy links versus authorized response; keep migration instructions admin-scoped and credential-free. Public counterpart P03. |
| F36 Events / registration / check-in | `/events{,/new,/:id,/:id/edit,/:id/delete,/:id/register,/:id/roster,/:id/self-register,/:id/scan-checkin}`, `/config/event-types`; `/events/example/scan-checkin` | Event component; admin list/create/type config, tab policies can offer participant actions | H0; M | R/V, event pages. Group recurrence/occurrence, register versus check-in, roster and deletion effects; sample device/camera prerequisites later. |
| F37 Grievance handling and timelines | `/grievances{,/add}`, `/grievance/:id{,/edit,/status-history,/logs,/notes,/timeline,/settlements,/files}`, `/grievance-timeline-templates`, `/grievance-timeline-template/:id{,/edit,/items,/logs}`; `/grievance/example/timeline` | Grievance component; staff workflow, admin timeline templates; entity tabs enforce access | H0; M | R/V, grievance pages. Explain case status versus deadline/timeline completion, settlement and attachments; organization legal procedure remains local. |
| F38 Contracts and articles | `/contracts`, `/contract/:id{,/edit,/article/:articleId/edit,/articles,/articles/outline,/articles/edit,/outline,/full-text,/logs}`; `/contract/example/articles/outline` | Contract component, staff list and entity tab gates | H0; M | R/V, `pages/contracts`. Explain outline versus full text, article/section edits and publishing/visibility only if supported. |
| F39 BTU operations and imports | `/sitespecific/btu/{csgs,csgs/new,csg/:id,csg/:id/edit,employer-map,territories,school-types,regions,worker-import,dues-allocation,cardcheck-import,cardcheck-sig-import,cardcheck-scrape-import,building-rep-import}`; `/sitespecific/btu/cardcheck-import` | Admin + BTU; plugin availability and required input data further constrain imports | H0; M | R/V/W. Group geographic maintenance separately from reusable import safety; verify column mappings, duplicates and processing effects for each import before authoring. |
| F40 GBHET pension | `/workers/:id/vdb-pension`, `/sitespecific/gbhet/pension/{plan-years,employer-plans,accrual-tiers,benefit-schedules,actuarial-factors,payout-calculator,share-values,annual-summaries}`; `/sitespecific/gbhet/pension/payout-calculator` | GBHET pension component; staff worker/calculator/summaries, admin tables | H0; M | R/V, corresponding pension pages. Explain estimate versus authoritative benefit, plan-year/effective data and configuration prerequisites. No universal pension promise. |
| F41 Reports and exports | `/reports{,/workers,/employers,/ledger,/compliance,/btu,/edls,/trust,/cardchecks,/political-profiles,/contact-export,/:reportType}`; `/reports/contact-export` | Mostly admin; staff cardcheck/political/contact export, EDLS/site components and wizard plugin gates | H0; M | R/W, report catalog/pages. Group selection, run/resume/download and privacy; type-specific meaning only after source verification. Report instances also use F14, not new route families. |
| F42 Config navigation, catalogs, dropdowns, files and notes setup | `/config`, `/config/catalogs{,/:catalogId}`, `/config/options{,/:type/list,/:type/export,/:type/import}`, `/config/{entity-files,entity-notes,addresses}`; `/config/options/example/list` | Admin; catalog-resolved lists retain optional component gates; no hardcoded assumption of all option types | H0; M | V, catalog/options/setup pages. Explain code-defined catalog versus editable choices, imports and scope; file-system/directory/extension prerequisites for attachments. Avoid one entry for every dropdown type. |
| F43 User/security/access administration | `/admin/users/{list,roles,permissions,policies,sessions,flood-events,flood-events/config,masquerade}`, `/admin/permissions`, `/config/{auth-settings,employers/user-settings,trust/providers/user-settings,workers/user-settings,workers/list-settings}`; `/admin/users/masquerade` | Admin except explicit masquerade policy; list settings cardcheck; user-type login/component prerequisites | H0; M | R/V, user/security pages. Explain users/roles/policies and masquerade implications, session/flood actions; don't expose operational secrets in globally readable help. |
| F44 System operations and monitoring | `/config/{system-mode,worker-sirius-id-authority,env,timezone,system-status,logs}`, `/admin/{denorm,denorm/:plugin_config_id,restart,ebs,wmb-scan-queue,wmb-scan/:id,file-browser,file-browser/:id,metadata,metadata/list,metadata/backfill,debug/event-bus}`; `/admin/denorm/example` | Admin; benefit-scan/debug component gates; config/DB availability matters | H0; M | R/V, corresponding admin pages. Group read-only diagnosis separately from restart/reload/rebuild/backfill/purge actions; queued is not complete. Never include credentials, real record content or deployment-only runbooks in authenticated-global help. |
| F45 Incoming/outgoing integrations and SFTP | `/admin/ws{,/services,/stats,/clients,/clients/:id,/clients/:id/logs,/clients/:id/test,/clients/:id/swagger,/clients/:id/ip-rules,/clients/:id/credentials}`, `/admin/wc{,/overview,/cache,/stats}`, `/config/sftp/clients`, `/config/sftp/client/:id{,/connection,/test,/logs,/edit}`; `/admin/wc/cache` | Admin; SFTP component, vendor/client settings; “test” is not evidence of consequence-free behavior | H0; M | R/V, WS/WC/SFTP pages. Explain inbound versus outbound, cache/status, credentials handling and possible paid/network effects before testing. Keep infrastructure procedures local. |
| F46 Calendars and scheduled jobs | `/config/business-calendars{,/:id,/:id/closed-days,/:id/vacations,/:id/open-days,/:id/test}`, `/cron-jobs{,/:name/view,/:name/run,/:name/history}`; `/cron-jobs/example/run` | Admin; individual job/plugin component and environment schedule policy apply | H0; M | R/V/W, calendar/cron pages. Explain calendar exceptions/time zone, automatic schedule versus manual run, history/failures; warn that a manual run can mutate data/send messages. |
| F47 Messaging providers and ledger authorization configuration | `/config/{email,postal,ledger/settings,ledger/payment-types}`; `/config/ledger/settings` | Provider config admin; ledger component + admin except staff payment types | H0; M | R/V, provider and ledger config pages, payment APIs. Separate safe setup explanations from vendor credentials and live tests; authorization changes do not retroactively establish historical consent. P9. |
| F48 Appearance, components and help administration | `/config/{site,terminology,components,helps}`; `/config/helps` | Admin; component changes can alter availability/schema, terminology is deployment-specific | H0; M | R/V/H. Help Text guidance should explain System/Built-in versus editable local, path/content filters and `%` scope. Component enable/disable needs a distinct warning-focused entry, not cosmetic setup instructions. |
| F49 Simple signed-in utilities | `/dashboard`, `/bookmarks`, `/account/password`, `/my-qr-code`, `/alerts{,/unread,/read,/all}`, `/go`; `/bookmarks` | Auth; bookmarks staff; dashboard content is plugin/role dependent, record-go resolves access | H0; N | R, `pages/{bookmarks,account-password,alerts,dashboard,record-go}.tsx`. Current controls/inline guidance are the right place for these short tasks. No generic page-help backfill recommended. Reassess if a dashboard plugin introduces a substantive workflow; this does not certify every plugin self-explanatory. |
| F50 Static site changelog | `/static/sitespecific/freeman/changelog`; same path | Authenticated static route; site-specific material, not a general feature guide | H0; N | R. The page is already reference content; adding a separate Help entry would duplicate its purpose. |

### Redirects, duplicates, and route-count exclusions

The family denominator does not count aliases or duplicate registrations as pages. Checked examples:

- `/` → dashboard; `/admin` → config; `/admin/users` and `/config/users` → canonical users listing.
- `/config/users/{list,roles,permissions,policies,sessions,flood-events}` → corresponding `/admin/users/...` pages. `/config/users/sessions` is also declared a second time later; the earlier redirect wins the Switch. Do not add help to that unreachable duplicate page.
- `/admin/users/:id` and `/config/users/:id` → `/users/:id`.
- `/config/ledger/accounts{,/:id,/:id/edit,/:id/payments}` → canonical `/ledger/accounts...`.
- `/config/options/:type` → its list; worker/user `comm/log-call` → history; `/alerts` uses its redirect component within the alerts family.
- `/cron-jobs/:name{,/settings}` → view/plugin settings, `/admin/cron-jobs` → `/cron-jobs`.
- `/admin/ws`, `/admin/wc`, `/admin/metadata` select their default subview; no extra documentation family.
- `/workers/:id/ledger/pay/:eaId` redirects through `WorkerLedgerPaymentEntryRedirect` to the chooser query parameter. F08 counts the destination and shared checkout, not a separate checkout flow.
- Catch-all Not Found and access-denied states are not shipped workflow families. The standalone design explorations excluded from the original audit have since been removed.

## Public routes: separate placement assessment

These paths sit outside the normal authenticated layout. Matching help reads require sign-in, so adding an ordinary route pattern does not make anonymous guidance available. No new public-help UI/API or authorization change is proposed by this audit.

| ID / family | Actual templates; representative path | Audience / source and class | Evidence and recommendation |
| --- | --- | --- | --- |
| P01 Account entry and recovery states | `/bootstrap`, `/login`, `/verify-worker`, `/register`, `/unauthorized`, `/auth-error`; `/verify-worker` | Anonymous/setup or sign-in failure; H0; **placement gap**, not part of authenticated “missing” totals | R and corresponding pages. Review existing inline instructions and deployment-specific identity-provider policy first. Bootstrap is consequential setup, not a harmless onboarding demo. Public recovery wording belongs in existing screen copy or a separately approved design, not `/config/helps` alone. |
| P02 SMS consent link | `/sms/optin/:token`; `/sms/optin/example` | Bearer-link holder; H0; **placement gap** | R, `sms-optin.tsx`. Consent meaning, expiry/invalid link and next steps need page-local verification; never copy a real token into help. No consent action exercised. |
| P03 Worker schedule link | `/edls-sched/:id`; `/edls-sched/example` | Anonymous link holder or signed-in staff; H0; **placement gap** for anonymous flow | R (`EdlsScheduleRoute`), `edls-schedule.tsx` and schedule endpoints. Signed-in staff get AuthenticatedLayout/help; anonymous visitors do not. Verify read-only legacy links versus AAT-authorized final accept/decline. Do not document all schedule links as accepting changes. |

`/pay/:eaId` and `/pay/receipt/:sessionId` are **authenticated**, despite their short shareable-looking URLs; they are F08, not P01–P03. Webhooks, auth callback/API endpoints, and raw downloads are not user-facing help routes.

## Embedded and plugin workflows: no false route precision

| ID | Hosts and evidence | Coverage / placement recommendation |
| --- | --- | --- |
| E1 Template Studio / rich authoring | T; direct compose routes F15, bulk message F16, reusable templates F17, notifier/plugin config F18 | H0 on hosts. No standalone `/template-studio` page. Parent path does not distinguish dialog-open state, channel, token context or source/design/preview mode. Put shared instructions in narrowly scoped host guidance; deeper editor assistance needs a later placement decision. Do not imply a new toolbar/help control. |
| E2 Wizard steps | W; `/wizards/:id`, launcher pages in F02/F13/F28/F39/F41 | H0. Upload, mapping, validation, new-worker verification, processing/review, signatures and report generation share a runner but have different effects. A pattern on an opaque wizard ID cannot target a plugin type. Generic runner guidance can cover stale status/resume; type-specific instructions need launch-host context or a later approved embedded design. Query strings cannot solve this. |
| E3 Record dialogs and reusable controls | V; files/notes (F26), payment editor (F12), eligibility/charge/notifier configuration forms (F18), dropdown import/editor (F42) | H0 on hosts. Explain create/edit/delete/empty/pending/error states in the relevant family, not invented dialog URLs. Actual read-only prerequisites and action validation must be checked before content ships; do not propose one Help entry for each modal. |

Registered wizard imports were inspected, not inferred from draft tasks: enrollment foundation variants, employer onboarding, provider EDI, GBHET legal workers, worker ratings, HTA union import, BTU worker/dues/cardcheck/signature/scrape/building-rep imports, and report plugins for the retained report families.

Registration proves code inclusion only. Individual component/policy/entity/config guards determine availability. Help must describe each implementation's actual guards and limited behavior, not the broader intent of a task title.

## Matcher findings and safe candidate pattern rules

### Existing help lookup results

| Path supplied to actual system lookup | Built-in IDs | Local PostgreSQL IDs | Expanded guidance |
| --- | --- | --- | --- |
| `/trust/providers` | `system:trust-providers` | `[]` | No |
| `/trust/providers/` | `[]` | No rows can match in this snapshot | No |
| `/trust/providers/extra` | `[]` | No rows can match in this snapshot | No |
| `/trust/provider/example` | `[]` | `[]` | No |
| `/trust/provider/example/contacts` | `[]` | `[]` | No |
| `/trust/provider-edi` | `[]` | `[]` | No |
| `/Trust/providers` | `[]` | No rows can match in this snapshot | No |
| `/config/helps` | `[]` | `[]` | No |

The 497 system probes cover adjacent worker tabs/list/detail paths and all other route declarations after synthetic substitution. The SQL sweep uses the **same** `EXISTS ... path LIKE pattern` predicate as storage, not the system matcher for database rows. There are no local IDs, accidental broad local matches, or source contradictions to report here. Other deployments remain unverified.

Important boundaries for backfill:

- Existing H1 is anchored and case-sensitive; it does not accidentally cover provider detail/EDI/configuration. It is accurate at summary level, not stale or contradictory merely because it is short.
- `%` crosses `/` and can match empty text: the actual matcher returned true for both `/workers/example/benefits/current` and `/workers/a/b/benefits/current` against `/workers/%/benefits/current`. This is a **candidate-pattern caveat**, not an existing bad help entry.
- Prefer exact list routes and explicit suffixes for dynamic detail families. A pattern ending in `/%` also matches empty/nested paths; use only with that known limitation and inspect near misses. No segment-only wildcard exists.
- Never use `/workers/%`, `/config/%`, `/admin/%` or `%` to attach one workflow's instructions globally.
- PostgreSQL `LIKE` additionally treats `_` as a wildcard and backslash as an escape; the system matcher treats `_` literally. T631 underscore routes and employer `payment_methods` deserve real DB lookup checks if local help ever targets them. Empty local table means equivalence on those edge cases was **not** demonstrated.
- Queue/filter query parameters (enrollment `?type=` and upload period/type/status) do not select distinct Wouter-path help. Cover all supported filters in one relevant entry.
- All matching entries are displayed; source order is not precedence. Future built-in text must be compared with deployment-local procedures before expansion. Discovering contradictory local wording is a reason to report it, not overwrite it.

## Ranked documentation backlog

These are grouped content scopes, **not authored entries**. Patterns are proposed examples, not registered. `%` caveats above apply to every dynamic example. Every candidate must follow A's ordered sections (Purpose; Before you start; How to use; Results/statuses; Limitations/problems) with real UI labels, safe fictional examples, and warnings before consequential actions.

### P1 — Understand coverage and avoid unintended live scans

- **User problem/risk:** People can mistake qualification or an old recorded benefit for current coverage, or run a live scan expecting a harmless preview.
- **Scope/patterns:** Explicit `/workers/%/benefits/current`, `/workers/%/benefits/history`, `/workers/%/benefits/eligibility`; separate staff `/workers/%/benefits/scan` and `/workers/%/benefits/exemptions`.
- **Topics:** Recorded benefits versus eligibility/elections; coverage month versus work month; direct/dependent source; last scan, queued/in-progress and failed; test versus live; Start/Continue and Create/Delete/No Change; prerequisites and missing policy/benefit config.
- **Evidence:** `worker-benefits-current.tsx` shows last/queued scans, `activeInCurrentMonth`, dependent source and “No recorded benefits”; scan page sends `mode: test|live`. `server/modules/worker-benefits-scan.ts` checks staff, month/year/mode and includes dependents. Live results report created/deleted/unchanged and per-action errors.
- **Required verification before authoring:** Read `benefits-scan.ts` and current/history response builders through empty, gap, ended, dependent and partial-failure cases. Confirm exact interpretation of current/ended display and queue refresh timing. Do not run even a test scan during this audit. Later UI check with authorized existing data; no promise that every edit instantly changes coverage.

### P2 — Complete the correct enrollment workflow

- **User problem/risk:** Starting the wrong enrollment type or misunderstanding effective dates/dependent changes can create incorrect elections.
- **Scope/patterns:** `/workers/%/elections/current`, `/workers/%/elections/list`, exact `/trust/enrollment-queue`, and `/trust/election/%`, `/trust/election/%/edit` (overlap needs care: the former also matches edit; do not duplicate identical blocks). Generic `/wizards/%` belongs to P7, not enrollment-only instructions.
- **Topics:** First-Time versus Life Event/Open Enrollment/COBRA, employer/policy selection where offered, dependent conflicts, effective date, signature, draft versus posted election and Review; queue filters All/First-Time/Life Event/Open Enrollment/COBRA, not an assumed approval-state queue.
- **Evidence:** Queue filters use `enrollmentType` and **Review**. Life Event implementation carries employer/policy/benefits forward and changes dependents only (birth/marriage add; divorce/death remove), rather than a general benefits-change editor. Other plugins supply their own admission and date rules.
- **Required verification:** Trace the shared enrollment foundation, launch controls, active-election and plugin admission guards, signature requirements, dependent component checks, effective-date boundaries, conflict errors and server commit effects. Confirm cancellation does not undo already-created dependent records before describing it. Never turn a proposed task's broader intent into current instructions.

### P4 — Pay once and recover safely from uncertain payment status

- **User problem/risk:** A timeout or “processing” state can lead to a duplicate payment; saved methods, consent and balances can be misunderstood.
- **Scope/patterns:** `/workers/%/ledger/pay`, `/workers/%/ledger/payment-methods`; `/pay/%` for **shared checkout-and-receipt general safety only** (it also matches receipt); `/pay/receipt/%` for receipt-specific details. Avoid separate overlapping checkout-only instructions on `/pay/%`. Explain overlap in content or choose another exact host scope; do not change routing for help.
- **Topics:** Choose an enabled account, available amount/credits/full-balance restrictions, compatible method, authorization before provider entry, unfinished payments/status link, processing funds versus ledger posting, safe retry/contact staff, cancellation only when offered. Saving a method is not proof of payment authority or historical consent.
- **Evidence:** Worker chooser lists “Awaiting payment details,” “Awaiting confirmation,” “Processing funds,” and “Awaiting ledger posting.” Shared checkout warns not to start another payment until status is known; API checks authority/idempotency/session ownership and constrains cancellation.
- **Required verification:** Read entire shared checkout/receipt, payable calculation and cancellation/provider handlers for pending/unknown/failed/succeeded-but-unposted paths. Confirm active gateways/config and test/live restrictions before saying payment is available; do not assert test mode globally or promise refunds. Distinguish F12's manual payment recording from provider charging. No charge, method attachment, cancellation or webhook exercised here.

### P7 — Submit employer hours once and understand validation/processing

- **User problem/risk:** Treating a clean validation or lost progress heartbeat as completed processing can create duplicates or hide rejected workers/payments.
- **Scope/patterns:** Exact `/employers/monthly-uploads`, `/employers/compliance`; `/employers/%/wizards`; generic `/wizards/%` for shared status/resume/recovery only.
- **Topics:** Period/type/status filters, selecting/resuming the correct employer upload, plugin-defined steps, unmapped values, validation results, row failures, running/finished status and what to do when status cannot be read. Do not assume all plugins create workers or post payments.
- **Evidence:** Monthly upload pages select only wizard types declared `isMonthly`. The runner warns “This does not prove processing stopped” and “do not resubmit Process.” Processing policy and step sequences belong to each plugin.
- **Required verification:** Reconcile exact step order and preview choices from the selected plugin, feed engine and run ownership/status responses. Confirm mappings, partial failures, correction/re-upload behavior and actual write effects. Review employer ownership versus staff/admin monitor access. Never run Validate/Process or upload real PII for this audit.

### P8 — Preview and send the intended message, not raw tokens

- **User problem/risk:** Confusing a template draft with the rendered message can send unresolved tokens, overwrite manual edits or notify the wrong recipients.
- **Scope/patterns:** Explicit compose suffixes `/workers/%/comm/send-email` etc. across F15's entity hosts; `/admin/letter-templates`, `/admin/letter-templates/%`; `/bulk/%/message`, `/bulk/%/test`, `/bulk/%/deliver`; notifier guidance at exact `/admin/plugin-configs/event-notifier`. No fictitious Studio URL.
- **Topics:** Medium/context and available token roots, whose record is previewed, no preview data/error versus empty value, saved template versus one-off compose, render/apply versus send, manual-edit overwrite warning, required fields/consent, test versus actual delivery/status and postal limitations.
- **Evidence:** Compose Studio retains token draft, server-renders into ordinary form fields, warns before overwriting hand edits and refuses sends still containing token syntax. TokenStudio fetches context/catalog/record/template state; availability is not evidence that every possible root resolves.
- **Required verification:** Trace compose renderer/server record gates and every channel's send handler, saved/notifier template host behavior, bulk recipient lifecycle, sanitized HTML and source/design parity. Verify actual modal/keyboard/scrolling and preview states later without sending, uploading assets or invoking vendor rendering just for this audit. Shared parent-path help cannot respond to a modal's active tab.

### P9 — Configure consequential behavior with truthful prerequisites

- **User problem/risk:** Enabling a plugin or changing effective rates/windows/authorization can be mistaken for immediate recalculation or universal availability.
- **Scope/patterns:** Exact `/admin/plugin-configs/trust-eligibility`, `/admin/plugin-configs/charge`, `/admin/plugin-configs/event-notifier`, `/admin/plugin-configs/cron`, `/admin/plugin-configs/payment-gateway`; explicit F19/F47 config paths. These are dynamic `:kind` examples; confirm live offered kind IDs before authoring.
- **Topics:** Shared plugin list/edit/enable/sequence/scope concepts; dependent component/config requirements; start versus continue eligibility; charge/rate effective dating; per-recipient notification templates and send effects; environment/time-zone/reload versus restart; queued recomputation versus immediate completion. Separate unrelated kind instructions.
- **Evidence:** Generic plugin UI reads server kind/config metadata and schema; config navigation reads catalog and policy/component answers. Effective dates and payment authorization are separate concerns, not all fields in one universal plugin form.
- **Required verification:** Inspect each chosen kind's schema adapter, normalization, validation, component and action guards, config dependency constraints and downstream runtime consumer. Confirm whether save triggers background work, future-only use, notifications or no immediate effect. Sample signed-in read views; do not change configuration, run a cron or trigger a gateway test.

## Verification limits and handoff

1. **Source verified:** broad route/navigation/tab inventory, both help implementations, registry content, selected high-risk UI controls and server refusals, actual registered wizard families. Lower-risk matrix rows are breadth review, not complete action-by-action specifications.
2. **Matcher verified:** actual built-in registry/matcher on 497 distinct synthetic representatives; named adjacent/near-miss paths; `%` multi-segment caveat. All local representative lookups used the real SQL predicate.
3. **Database verified read-only:** workspace development `help` inventory (0 rows/0 expanded); component overrides only. No local content was rewritten, no help entry created or deleted. Other deployment/production help, policies, roles and plugin configurations were not inspected and remain **unverified**.
4. **Authenticated HTTP APIs not verified:** no existing signed-in session supplied; `/api/helps` listing/lookup and runtime authorization were not called under a user identity. SQL corroborates local matching but is **not** an authenticated API result. System source corroborates content but is **not** proof of API composition in the running server.
5. **Rendered browser not verified:** workflow was not started; preview screenshot failed because no server was listening. `/config/helps` System/Built-in labels, inline help, absence of **more** for H1, expanded dialog formatting/scroll/mobile behavior and signed-in high-priority pages were not visually checked. No existing dialog was opened. No UI change is implied or required by this report.
6. **No consequential verification:** no POST/PUT/PATCH/DELETE, setup, record edits, new wizard, scan, processing, notifications, payments, credential access, vendor tests or component changes. Some “preview/test” actions can still write status or call vendors; they were not assumed safe.
7. **Not covered as shipped product:** proposed tasks, disabled-as-universal features, design/mockup artifact explorations, external operational runbooks and per-organization legal/trustee procedures.

Before shipping a selected backfill batch, inspect that deployment's local help through existing authenticated GET surfaces, compare overlaps, verify behavior claims against current UI/server/configuration, and check actual matching and signed-in rendering using the authoring standard. Preserve all local entries. Do not treat this snapshot's empty table as permission to replace local procedures elsewhere.

**Recommended selection:** begin with P1–P4 as four focused documentation scopes; only include each scope's verified surfaces, and defer unknown claims rather than inventing them. P5–P7 follow closely because of decision/billing/upload consequences; P8–P9 should follow once their host/context-specific behavior is verified. Ordinary CRUD, administration reference and simple utilities should not delay these higher-risk guides. This report intentionally does not author/register help or automatically start that work.
