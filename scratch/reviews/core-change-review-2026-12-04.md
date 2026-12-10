# Core change review: BAO merge and extraction

Compared: `main` immediately before the BAO merge (`9d26c351a`, Dec 3) to the current workspace (Dec 4).
Scope: `server/` and `shared/` only. Component directories are excluded.

## Size
- 425 files changed in core: 163 added, 249 modified, 11 deleted, 2 renamed.
- About 33,000 lines added and 6,500 removed.
- Routes: 708 before, 746 after (48 added, 10 removed).
- About 60 new storage methods.

## Main concerns

### 1. Core storage methods that only BAO uses (23)
No core code calls these; their only callers are in `components/sitespecific.bao*`.
- ledger: getByReferencesAndConfig, getOutstandingStatementMonths, hasNonzeroBalanceHistory, listByChargePluginAndConfig, listReferenceIdsByConfigAndType
- trust elections: getActiveByWorkersAsOf
- eligibility exemptions: grantOpenEnded, listBySource, resolveWorkerIdentifier
- wmb: getSubscriberDependentHistory, getSubscriberDependentHistoryStart, getWorkersBenefitPresenceForMonth
- wmb events: listAllByType
- wmb scan queue: getWorkerCoverageHistoryScans
- wizards: withOwnedRun
- worker hours: getWorkerHoursForMonth, getWorkerHoursForEmployerMonth
- workers: getWorkersBySSNs, findPotentialSsnMatches, getWorkerIdsBySiriusId, getWorkerDisplayNames
- exported event helpers called by S1 migration: emitTrustElectionSaved, emitExemptionSaved

Most sensitive: getWorkersBySSNs and findPotentialSsnMatches (bulk and fuzzy SSN lookup in core, used only by BAO).

### 2. New methods with no callers
- employerContacts.hasAssignment
- employerPolicyHistory.getAllEmployerPolicyHistory

### 3. Storage for one-off scripts only
- contacts.listActiveMissingCoordinates: used only by scripts/oneoffs/backfill-address-coordinates.ts

### 4. Unusual storage changes
- server/storage/worker-ban-seed.ts grew from 68 to 261 lines: schema introspection, an advisory lock, a preflight report, and data repair at startup.
- Worker SSN validation has a new bypass flag, `allowSsaRuleInvalid`; the enrollment wizard foundation uses it.

### 5. Routes
- Five routes were added directly to server/routes.ts instead of a module: GET /api/workers/list-settings, POST /api/workers/cardcheck-authorizations, POST /api/workers/election-policies, GET /api/workers/:workerId/benefits/current, GET /api/workers/:workerId/wmb-scan-state.
- Several POST routes are reads: cardcheck-authorizations, election-policies, workers/with-details/paginated, workers/with-details/all-ids.
- New online-payments system: 20 checkout/payment routes in server/modules/ledger/payment-attempts.ts (about 1,050 lines). It includes a public gateway webhook and three parallel route families: checkout, admin-checkout and admin-test-checkout. This is the largest new risk area in core because it handles money.
- Generic plugin configs gained bulk, bulk-settings and merge-phases. merge-phases combines phase-split rows and looks feature-specific on a generic route.
- Okta credentialing routes were added for employer contacts and users.
- Removed: all 9 core BAO routes (good) and GET /api/options/policy.

### 6. Other large core additions
enrollment wizard foundation (1,404 lines), Okta provider (1,000), wmb-auto-rescan (687), worker provisioning, letter PDF/SVG services, and the Stripe/dummy payment vendors.

### 7. Site-specific code still in core
BTU code remains in core: server/modules/sitespecific/btu, its territory storage, and the renamed member-status scan cron. This is not BAO, but it does not follow the component-directory model.

## Clean
No BAO references remain in core except generated component-discovery files.

## Method
Comparison was name-based (route strings and method names) plus caller searches. It may miss renamed methods or dynamically built routes.
