# In-App Help Ownership Inventory

Last refreshed: 2026-12-12

## Resolution & Audience Contract
- **Single-guide rendering:** Every authenticated page renders zero or one inline help summary banner and one Help dialog (`client/src/components/HelpDisplay.tsx`).
- **Effective-user audience precedence:** Derived server-side from verified effective-user permissions (respecting masquerade): `admin` → `staff` → `employer` → `worker` → `general`. Once selected, only exact-audience or `general` entries are eligible (no cross-audience fallback). Non-admin `GET /api/helps` and `GET /api/helps/:id` enforce the same eligibility.
- **Authorized wizard typing:** On `/wizards/:id` and `/wizards/bao-exemptions/:id`, the server checks access via `enforceWizardRecordAccess` and reads persisted `wizard.type`. Wizard guides declare `wizardTypes`; `system:shared-wizard-runner` is `wizardFallback: true`. Unauthorized or missing wizard IDs receive no wizard guide and reveal nothing.
- **Component ownership:** Optional component guidance lives in its owning component and contributes via `systemHelpEntriesHook`; retained core guidance lives in `server/help/system/`.
- **Path matching:** Built-in entries default to segment-bounded matching (`matchMode: "segment"`, where `%` matches `[^/]+`). Local database entries retain PostgreSQL `LIKE` semantics and are never auto-deleted, rewritten, or reinterpreted; compatible local entries appear in the **Organization Procedures** section of the same Help dialog.
- **Ambiguity detection:** Ties at the highest `(wizardTier, patternScore, audienceTier)` tuple set `ambiguous: true` rather than falling back alphabetically.
- **Admin diagnostic:** `/config/helps` includes a read-only **Resolution Preview** (`GET /api/helps/preview`) that shows the selected guide, competing candidates, selection reason, and local matches without touching real wizard records.

## Resolved Overlaps & Consolidation Summary
- **Shared wizard routes (`/wizards/%`, `/wizards/bao-exemptions/%`):** Scoped EDI (`trust_provider_edi`, `admin`), core enrollment (`benefit_election_enrollment`, `life_event_enrollment`), BAO enrollment (`open_enrollment_enrollment`, `bao_cobra_enrollment`), BAO care incentives (`bao_care_incentives`, `admin`/`staff`), BAO exemptions (`bao_exemptions`, `admin`/`staff`), and BAO monthly hours/corrections (`bao_monthly_hours`, `bao_monthly_hours_correction`, split by `admin`/`staff` vs `employer`), with `system:shared-wizard-runner` marked `wizardFallback: true`.
- **Audience-split shared pages:** Split worker ledger accounts (`admin` / `staff` / `worker`), employer ledger accounts (`admin` / `staff`+`employer`), employer upload launcher (`admin`+`staff` / `employer`), worker elections (`admin`+`staff` / `worker`), and BAO COBRA (`admin`+`staff` / `worker`).
- **Stacked add-on banners consolidated into canonical owners:** Merged `compose-message-defaults`, `studio-public-images`, `message-provider-configuration`, and `contact-addresses` into their canonical page owners; narrowed `bao-cobra-case-setup` to `/cobra/cases/add`.
- **Segment-bounded isolation:** Switching built-ins to `matchMode: "segment"` eliminated parent-to-child leaks while explicitly listing intended edit/test/log child routes.

## Local Database Procedures & Verification Status
- **Workspace database (`helium/heliumdb`):** Read-only check confirmed 0 local `helps` rows. Other deployments were not read and may contain local organization procedures; local DB rows are preserved untouched and displayed in the same Help dialog.
- **Source / API & fixture browser verification:** Verified via `npm run check`, `npx tsx scripts/dev/lint.ts`, Vitest suites, and headless Chromium fixture checks (`tests/help/browser.mts`). Live signed-in staging/production accounts were not mutated or exercised.

## Core Registered Built-In Inventory (132 core entries; component-owned entries contribute via `systemHelpEntriesHook`)

| Help ID | Audiences | Context / Wizard Types | Paths |
|---|---|---|---|
| system:admin-assisted-worker-payment | admin | — | /workers/%/ledger/accounts, /admin-pay/worker/%/%, /admin-pay/receipt/% |
| system:admin-test-payment | admin | — | /employers/%/ledger/accounts, /admin-test-pay/%/%/%, /admin-test-pay/receipt/% |
| system:admin-user-permissions | general | — | /admin/users/permissions |
| system:administrative-file-browser | general | — | /admin/file-browser, /admin/file-browser/% |
| system:auth-provisioning-settings | general | — | /config/auth-settings |
| system:background-work-monitoring | general | — | /admin/ebs |
| system:bao-monthly-hours-wizard | admin, staff | wizardTypes: bao_monthly_hours, bao_monthly_hours_correction | /wizards/% |
| system:bao-monthly-hours-wizard-employer | employer | wizardTypes: bao_monthly_hours, bao_monthly_hours_correction | /wizards/% |
| system:bargaining-unit-account-rates | general | — | /bargaining-units/%/edit |
| system:benefit-policy-configuration | admin | — | /policies/%, /policies/%/edit, /config/policies, /config/default-policy |
| system:btu-building-rep-import | general | — | /sitespecific/btu/building-rep-import |
| system:btu-dues-import | general | — | /sitespecific/btu/dues-allocation |
| system:btu-invalid-cardcheck-report | general | — | /reports/report_btu_workers_invalid_cardcheck |
| system:btu-reference-maintenance | general | — | /sitespecific/btu/csgs, /sitespecific/btu/csgs/new, /sitespecific/btu/csg/%, /sitespecific/btu/csg/%/edit, /sitespecific/btu/employer-map, /sitespecific/btu/territories, /sitespecific/btu/school-types, /sitespecific/btu/regions |
| system:btu-worker-import | general | — | /sitespecific/btu/worker-import |
| system:business-calendars | general | — | /config/business-calendars, /config/business-calendars/%, /config/business-calendars/%/closed-days, /config/business-calendars/%/vacations, /config/business-calendars/%/open-days, /config/business-calendars/%/test |
| system:charge-plugin-configuration | general | — | /admin/plugin-configs/charge |
| system:client-injection-configuration | general | — | /admin/plugin-configs/client-injection |
| system:communication-history | general | — | /workers/%/comm/history, /users/%/comm/history, /employer-contacts/%/comm/history, /comm/%, /comm/%/edit |
| system:company-records | general | — | /companies, /companies/add, /companies/%, /companies/%/edit |
| system:component-administration | admin | — | /config/components |
| system:configuration-navigation | general | — | /config, /config/catalogs, /config/catalogs/% |
| system:contact-export | general | — | /reports/contact-export |
| system:contact-field-configuration | general | — | /config/addresses |
| system:contact-information | general | — | /workers/%/email, /workers/%/phone-numbers, /users/%/contact/email, /users/%/contact/phone-numbers, /employer-contacts/%/email, /employer-contacts/%/phone-numbers, /trust-provider-contacts/%/email, /trust-provider-contacts/%/phone-numbers, /facility/%/email, /facility/%/phone-numbers |
| system:cron-jobs | general | — | /cron-jobs, /admin/cron-jobs, /cron-jobs/%/view, /cron-jobs/%/run, /cron-jobs/%/history |
| system:cron-plugin-configuration | general | — | /admin/plugin-configs/cron |
| system:dashboard-plugin-configuration | general | — | /admin/plugin-configs/dashboard |
| system:denorm-maintenance | admin | — | /admin/denorm/% |
| system:denorm-plugin-configuration | general | — | /admin/plugin-configs/denorm |
| system:denorm-relationships | admin | — | /admin/denorm/relationships |
| system:denorm-status | admin | — | /admin/denorm |
| system:direct-communications | general | — | /workers/%/comm/send-email, /workers/%/comm/send-sms, /workers/%/comm/send-postal, /workers/%/comm/send-inapp, /users/%/comm/send-email, /users/%/comm/send-sms, /users/%/comm/send-postal, /users/%/comm/send-inapp, /employer-contacts/%/comm/send-email, /employer-contacts/%/comm/send-sms, /employer-contacts/%/comm/send-postal, /employer-contacts/%/comm/send-inapp |
| system:dispatch-configuration | general | — | /config/dispatch-job-types, /config/dispatch-job-type/%, /config/dispatch-job-type/%/edit, /config/dispatch-job-type/%/notifications, /config/dispatch-job-type/%/delete, /config/dispatch-job-type/%/run-settings, /config/dispatch/dnc, /config/dispatch/eba, /config/dispatch/seniority-reset, /config/dispatch/backfill, /config/sitespecific/hta/home-employment-statuses |
| system:dispatch-jobs | general | — | /dispatch/jobs, /dispatch/job/new, /dispatch/job/%, /dispatch/%, /dispatch/job/%/edit, /dispatch/job/%/dispatches/list, /dispatch/job/%/dispatches/cbn, /dispatch/job/%/eligible-workers/list, /dispatch/job/%/eligible-workers/check, /dispatch/job/%/foreperson, /dispatch/job/%/employer_contacts, /dispatch/job_groups, /dispatch/job_group/new, /dispatch/job_group/%, /dispatch/job_group/%/edit, /dispatch/job_group/%/logs |
| system:dispatch-run | general | — | /dispatch/job/%/run/control, /dispatch/job/%/run/batch, /dispatch/job/%/run/settings, /dispatch/%/manage, /dispatch/%/edit |
| system:dropdown-options | general | — | /config/options, /config/options/%/list, /config/options/%/export, /config/options/%/import |
| system:edls-configuration | general | — | /config/edls/settings, /config/edls/tasks, /config/edls/t631-ms, /admin/sitespecific/freeman/edls/migrate |
| system:edls-population-report | general | — | /reports/report_edls_soop |
| system:edls-scheduling | general | — | /edls/sheets, /edls/sheet/%, /edls/sheet/%/next-assignments, /edls/sheet/%/assignments, /edls/sheet/%/manage, /edls/sheet/%/edit, /edls/sheet/%/logs, /edls/sheet/%/logs/snapshots |
| system:edls-spacing-report | general | — | /reports/report_edls_scheduled_too_soon |
| system:edls-worker-extensions | general | — | /edls/tos, /edls/freeman/crewleads, /workers/%/edls, /workers/%/edls/assignments, /workers/%/sitespecific-freeman-2shift |
| system:eligibility-plugin-configuration | general | — | /admin/plugin-configs/dispatch-eligibility, /config/dispatch-job-type/%/eligibility-plugins |
| system:email-message-defaults | admin | — | /config/email |
| system:employer-compliance-monitor | general | — | /employers/compliance |
| system:employer-gateway-customer | general | — | /employers/%/ledger/customer |
| system:employer-ledger-accounts | staff, employer | — | /employers/%/ledger/accounts |
| system:employer-onboarding | general | — | /employers/onboarding |
| system:employer-payment-methods | general | — | /employers/%/ledger/payment_methods |
| system:employer-policy-history | general | — | /employers/%/policy-history |
| system:employer-record-maintenance | general | — | /employers, /employers/add, /employers/%, /employers/%/edit, /employers/%/workers, /employers/%/contacts, /employers/%/school-attributes, /employers/%/dispatch |
| system:employer-upload-launcher | admin, staff | — | /employers/%/wizards |
| system:employer-upload-launcher-employer | employer | — | /employers/%/wizards |
| system:employer-user-report | general | — | /reports/report_employer_users |
| system:employment-hours | general | — | /workers/%/employment/current, /workers/%/employment/history, /workers/%/employment/monthly, /workers/%/employment/daily, /hours/%, /hours/%/edit, /hours/%/delete |
| system:entity-account-statements | general | — | /ea/%, /ea/%/invoices, /ea/%/invoices/%/%, /ea/%/payments, /ea/%/transactions, /ea/%/summary |
| system:entity-files | general | — | /workers/%/files, /employers/%/files, /grievance/%/files |
| system:entity-files-configuration | general | — | /config/entity-files |
| system:entity-notes | general | — | /workers/%/notes, /employers/%/notes, /grievance/%/notes |
| system:entity-notes-configuration | general | — | /config/entity-notes |
| system:entity-record-history | general | — | /workers/%/logs, /employers/%/logs, /companies/%/logs, /facility/%/logs, /users/%/logs |
| system:entity-related-work | general | — | /workers/%/grievances, /employers/%/grievances |
| system:environment-timezone | general | — | /config/env, /config/timezone, /config/system-mode, /config/worker-sirius-id-authority |
| system:event-management | general | — | /events, /events/new, /events/%, /events/%/edit, /events/%/delete, /events/%/register, /events/%/roster, /events/%/self-register, /config/event-types |
| system:event-scan-checkin | general | — | /events/%/scan-checkin |
| system:facility-records | general | — | /facilities, /facilities/new, /facility/%, /facility/%/edit |
| system:gateway-plugin-configuration | general | — | /admin/plugin-configs/payment-gateway |
| system:grievance-timeline-templates | general | — | /grievance-timeline-templates, /grievance-timeline-template/%, /grievance-timeline-template/%/edit, /grievance-timeline-template/%/items, /grievance-timeline-template/%/logs |
| system:grievance-workflow | general | — | /grievances, /grievances/add, /grievance/%, /grievance/%/edit, /grievance/%/status-history, /grievance/%/timeline, /grievance/%/settlements, /grievance/%/logs |
| system:help-text-listing | admin | — | /config/helps |
| system:identity-anomaly-reports | general | — | /reports/report_workers_duplicate_ssn, /reports/report_workers_invalid_ssn, /reports/report_workers_missing_ssn |
| system:incoming-web-services | general | — | /admin/ws, /admin/ws/services, /admin/ws/stats, /admin/ws/clients, /admin/ws/clients/%, /admin/ws/clients/%/logs, /admin/ws/clients/%/test, /admin/ws/clients/%/swagger, /admin/ws/clients/%/ip-rules, /admin/ws/clients/%/freeman-bearer-authorization, /admin/ws/clients/%/credentials |
| system:ledger-accounts | admin, staff | — | /ledger/accounts, /ledger/accounts/%, /ledger/accounts/%/edit, /ledger/accounts/%/payments, /ledger/accounts/%/batches, /ledger/accounts/%/transactions, /ledger/accounts/%/summary, /ledger/accounts/%/participants, /ledger/accounts/%/settings |
| system:ledger-authorization-settings | general | — | /config/ledger/settings |
| system:ledger-integrity-report | general | — | /reports/report_ledger_integrity |
| system:ledger-payment-types | general | — | /config/ledger/payment-types |
| system:letter-template-studio | general | — | /admin/letter-templates, /admin/letter-templates/% |
| system:linked-user-settings | general | — | /config/employers/user-settings, /config/workers/user-settings |
| system:mask-mode | admin | — | /mask-mode |
| system:masquerade | general | — | /admin/users/masquerade |
| system:monthly-upload-monitor | general | — | /employers/monthly-uploads |
| system:notifier-plugin-configuration | general | — | /admin/plugin-configs/event-notifier |
| system:oneoff | general | — | /admin/oneoff |
| system:online-payment-checkout | general | — | /pay/0%, /pay/1%, /pay/2%, /pay/3%, /pay/4%, /pay/5%, /pay/6%, /pay/7%, /pay/8%, /pay/9%, /pay/a%, /pay/b%, /pay/c%, /pay/d%, /pay/e%, /pay/f% |
| system:online-payment-receipt | general | — | /pay/receipt/% |
| system:organization-contact-links | general | — | /employer-contacts/all, /employer-contacts/%, /employer-contacts/%/edit, /employer-contacts/%/name, /employer-contacts/%/employers |
| system:organizing-completeness | general | — | /employers/organizing, /employers/%/missing-cardchecks |
| system:outgoing-web-services | general | — | /admin/wc, /admin/wc/overview, /admin/wc/cache, /admin/wc/stats |
| system:payment-batches | general | — | /ledger/payment-batch/%, /ledger/payment-batch/%/edit, /ledger/payment-batch/%/payments, /ledger/payment-batch/%/logs |
| system:pension-calculation | general | — | /workers/%/vdb-pension, /sitespecific/gbhet/pension/payout-calculator, /sitespecific/gbhet/pension/annual-summaries |
| system:pension-configuration | general | — | /sitespecific/gbhet/pension/plan-years, /sitespecific/gbhet/pension/employer-plans, /sitespecific/gbhet/pension/accrual-tiers, /sitespecific/gbhet/pension/benefit-schedules, /sitespecific/gbhet/pension/actuarial-factors, /sitespecific/gbhet/pension/share-values |
| system:plugin-configuration-list | general | — | /admin/plugin-configs |
| system:postal-address-lines | general | — | /workers/%/addresses, /employer-contacts/%/addresses, /facility/%/addresses, /users/%/contact/addresses |
| system:postal-message-defaults | admin | — | /config/postal |
| system:quicksearch-plugin-configuration | general | — | /admin/plugin-configs/quicksearch |
| system:record-dashboard | general | — | /workers/%/dashboard, /users/%/dashboard |
| system:record-metadata-maintenance | general | — | /admin/metadata, /admin/metadata/list, /admin/metadata/backfill |
| system:reports-and-exports | general | — | /reports, /reports/% |
| system:restart-reload | general | — | /admin/restart |
| system:retention-plugin-configuration | general | — | /admin/plugin-configs/data-retention |
| system:session-flood-administration | general | — | /admin/users/sessions, /config/users/sessions, /admin/users/flood-events, /admin/users/flood-events/config |
| system:sftp-destinations | general | — | /config/sftp/clients, /config/sftp/client/%, /config/sftp/client/%/connection, /config/sftp/client/%/test, /config/sftp/client/%/logs, /config/sftp/client/%/edit |
| system:shared-wizard-runner | general | wizardFallback | /wizards/% |
| system:site-appearance | admin | — | /config/site, /config/terminology |
| system:staff-payment-entry | general | — | /ledger/payment/%, /ledger/payment/%/edit, /ledger/payment/%/logs, /ledger/accounts/%/payments/new, /ea/%/payments/new, /ea/%/payments/new/% |
| system:system-log-retention | general | — | /config/logs/retention |
| system:system-status-logs | general | — | /config/system-status, /admin/debug/event-bus |
| system:t631-dispatch-interviews | general | — | /dispatch/job/%/sitespecific_t631_interviews, /dispatch/job/%/sitespecific_t631_interviews/offers, /workers/%/dispatch/sitespecific_t631_interviews |
| system:union-records | general | — | /workers/%/union/bargaining-unit, /workers/%/union/steward, /bargaining-units, /bargaining-units/%, /bargaining-units/%/delete, /stewards, /config/bargaining-units, /config/steward-settings, /employers/%/union/stewards |
| system:upload-limits | general | — | /wizards/%, /workers/%/files, /employers/%/files, /trust/provider/%/files, /admin/file-browser, /admin/file-browser/%, /config/entity-files |
| system:users-roles-policies | general | — | /admin/users/list, /admin/users/roles, /admin/users/policies, /admin/permissions, /config/users/list, /config/users/roles, /config/users/policies, /config/users/permissions |
| system:web-service-plugin-configuration | general | — | /admin/plugin-configs/web-service |
| system:worker-access-tokens | general | — | /workers/%/aat |
| system:worker-bans | general | — | /workers/%/bans |
| system:worker-comms-compliance | general | — | /workers/comms-compliance |
| system:worker-deletion | general | — | /workers/%/delete |
| system:worker-directory | general | — | /workers, /workers/add |
| system:worker-dispatch-preferences | general | — | /workers/%/dispatch/status, /workers/%/dispatch/do-not-call, /workers/%/dispatch/departments, /workers/%/dispatch/hold-for-employer, /workers/%/dispatch/eba, /workers/%/dispatch/asi, /workers/%/dispatch/list |
| system:worker-identity | general | — | /workers/%/name, /workers/%/birth-date, /workers/%/gender, /workers/%/work-status, /workers/%/member-status |
| system:worker-ids | general | — | /workers/%/ids |
| system:worker-ledger-accounts-self | worker | — | /workers/%/ledger/accounts |
| system:worker-ledger-accounts-staff | staff | — | /workers/%/ledger/accounts |
| system:worker-linked-user | general | — | /workers/%/user, /employer-contacts/%/user, /trust-provider-contacts/%/user, /users/%, /users/%/session_history |
| system:worker-list-plugin-configuration | general | — | /admin/plugin-configs/worker-list |
| system:worker-online-payment-accounts | general | — | /workers/%/ledger/pay |
| system:worker-payment-methods | general | — | /workers/%/ledger/payment-methods |
| system:worker-political-profile | general | — | /workers/%/political |
| system:worker-ratings | general | — | /workers/%/ratings |
| system:worker-relationship-election-options | general | — | /config/options/worker-relation-type/list |
| system:worker-relationships | general | — | /workers/%/relations |
| system:worker-skills-certifications | general | — | /workers/%/skills, /workers/%/certifications, /worker-certification/%, /worker-certification/%/edit |
| system:worker-time-off-sick | general | — | /workers/%/employment/tos, /config/workers/tos |
