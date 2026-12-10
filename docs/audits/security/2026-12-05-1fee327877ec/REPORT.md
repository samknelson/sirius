# Deep software security review

**Review completed; remediation NOT performed. This is not a security clearance.**

- **Date:** 2026-12-05 UTC.
- **Reviewed application revision:** `1fee327877ec22238945f018540f6d4ac02eb7b6`.
- **Archive:** `docs/audits/security/2026-12-05-1fee327877ec/`.
- **Method:** dependency and privacy scanners, an incomplete static scanner,
  manual source-to-sink review, isolated synthetic probes and focused existing tests.
- **Scope limit:** representative high-risk flows, not every line of the 2,971
  production-source files. No production access, real records, credential checks,
  paid/vendor calls, live penetration testing or application remediation.

## Executive summary

**Three high-priority findings and three medium-priority findings need review.**
The most concrete disclosure is the ordinary worker CSV export: a staff-only
request returns a complete SSN, despite the permission description stating that
the number itself is never displayed. A synthetic request exercised the real
export handler and confirmed this behavior.

An anonymous GET with a JSON body also reaches body parsing before authentication.
The global limit is 50 MiB; the browser-origin guard does not block this GET.
The safe probe used only 21 bytes. This establishes admission/order, not a
measured production denial of service.

The production lockfile still resolves vulnerable SheetJS `xlsx` 0.18.5, and
uploaded spreadsheets reach its synchronous reader. Other dependency advisories
need package-specific triage; their counts are not confirmed application exploits.

The recent file-inline-trust change has meaningful defenses: content-bound
approval, independent sandbox/CSP isolation, download fallback and no-store.
The shared vendor HTTP transport also validates destinations and DNS, refuses
redirects and has time/response-size limits. These were not reported as unfixed
vulnerabilities.

**Important assurance gap:** the static scanner returned `incomplete: true` and
no findings. That is not a clean scan. Runtime/provider settings and later source
changes remain outside this assessment.

| ID | Priority | Finding | Evidence confidence |
| --- | --- | --- | --- |
| F1 | High | Worker details and unfiltered CSV expose full SSNs | High: source trace, real CSV handler and pure policy/projection probes |
| F2 | High | Anonymous bodies can consume the global 50 MiB parser budget before auth | High for ordering; capacity impact not load-tested |
| F3 | High | Vulnerable spreadsheet reader is reachable from uploaded imports | High for version/reachability; malicious workbook not executed |
| F4 | Medium | Worker CSV preserves spreadsheet formula cells | High for emitted bytes; spreadsheet execution not exercised |
| F5 | Medium | SAML request correlation defaults to disabled | High for configuration/SDK behavior; complete assertion replay not exercised |
| F6 | Medium | Privileged ZIP processing lacks expanded-output/work budgets | High for source path; no oversized archive executed |

## Snapshot and scan accounting

The source contains all five prerequisite merges: Trust extraction, file-inline
trust, Docker centralization, migration-baseline removal and sandbox removal.
Their commits were checked as ancestors before review. Later documentation/help
changes awaiting integration are not covered by the pinned application revision.
Archive-protection changes made during this review were separately exercised.

The inventory contains **5,266 tracked files**, **2,971 production-source files**
under the defined runtime roots and **51 component manifests**. This is an
installed-source inventory, not a claim that every component is enabled.

| Scanner | Recorded outcome | Interpretation |
| --- | --- | --- |
| Dependency / OSV | 187 records: 77 high, 93 moderate, 17 low, 0 critical | Includes npm and legacy pnpm records and duplicates |
| Static / SAST | Incomplete; 0 results returned | Coverage gap, not a pass |
| Privacy / HoundDog | 51 leads: 1 critical, 11 medium, 39 low | Predominantly operator scripts/fixtures; not 51 production leaks |

`npm ci` and **package-lock.json are authoritative**. Of the 187 dependency
records, 50 name package versions absent from the current npm tree. Deduplicating
the remaining matching records by advisory/package/version yields **128**:
56 high, 63 moderate and 9 low. Of these, 123 are installed in the runtime
dependency tree and five are dev-only. Runtime-installed records comprise
53 high, 61 moderate and nine low; installation still does not prove reachability.

The obsolete pnpm file contributes 59 raw records, including nine duplicate
advisory/version records. Do not carry its old Vite, ws or multer versions forward
as current application findings. The current npm tree has Vite 8.3.8, ws 8.23.1
and multer 2.5.0. Scanner references, ranges, fixes and lockfile attribution are
retained in the evidence.

The sole critical privacy lead is an explicitly development-only seed printing
an intentionally synthetic invalid SSN fixture, not a production endpoint leaking
a real tax identifier. Four runtime privacy leads concern IP audit logging, an
explicitly accepted purpose. Remaining script leads are retained for operator
privacy review, not collectively dismissed as harmless or promoted to live leaks.

The first combined scanner payload exceeded the session memory limit. The scans
were repeated with each result saved directly to disk and checkpointed in Git.
Only the retained repeat results support the counts above.

## Findings

### F1 — Full SSNs in worker details and ordinary exports

**High; confirmed disclosure behavior.**

- **Path:** authenticated staff → `GET /api/workers/export` →
  `getWorkersForExportBatch` → `_searchWorkers` selects `w.ssn` →
  `workerToCsvRow(..., !ssnFilter)` → CSV download.
- **Related detail path:** `GET /api/workers/:id` permits `worker.view`, including
  the read-only `workers.view` permission without staff; `getWorker` retains
  `ssn`, and the route spreads that record into JSON. `stripWorkerData` removes
  only the internal `data` blob, not SSN. No response-body redaction is applied;
  the app-init wrapper redacts diagnostic copies, not the HTTP response.
- **Source:** `server/modules/workers/export.ts:60-83,127,212,298,390-407,469-470`;
  `server/storage/workers.ts:606,777-812`; `shared/permissions.ts:189-190`.
  Detail path: `server/routes.ts:916-934`;
  `server/storage/workers.ts:949-975`;
  `server/storage/workers/row-projection.ts:1-5`;
  `shared/access-policies/worker/view.ts:29-36`; `server/app-init.ts:153-157`.
- **Prerequisite/audience:** staff permission; no `workers.ssn` permission is
  required on GET. Scope is the population selected by the export filters.
  The detail path also permits the broad read-only worker permission, plus own/
  component-specific grants; those latter grants must be considered separately.
- **Evidence:** the real registered handler returned 200 and the complete invalid
  synthetic identifier to a middleware fixture that grants staff and denies other
  permissions. No real database or real SSN was accessed.
- **Detail validation:** the actual policy granted `workers.view` without staff,
  and the actual projection preserved the complete synthetic SSN. The endpoint's
  query/serialization was source-traced; its complete HTTP/DB path was not booted.
- **Impact:** bulk disclosure of highly sensitive worker identifiers. The
  permission description expressly calls SSN access search-only and says the
  number is never displayed. The filtered path suppresses the SSN column, but
  the ordinary unfiltered path includes it.
- **Existing protections:** session/staff gates, bounded batch queries, streaming
  and query deadlines. These do not authorize or suppress the sensitive column.
- **Recommendation:** project public worker responses and every export variation
  to the search-only contract; remove complete identifiers from ordinary reads.
  Preserve internal identity/reconciliation access rather than blindly dropping
  SSNs from all internal storage methods. If a genuine privileged full-number
  export is required, obtain an explicit product decision and use a separately
  authorized, private/no-store, audited workflow. Do not assume the search
  permission authorizes disclosure.

### F2 — Anonymous pre-authentication body parsing

**High availability risk; admission confirmed, production exhaustion not tested.**

- **Path:** anonymous GET with `Content-Type: application/json` and a body →
  browser guard's safe-method return → global JSON parser → later authentication.
- **Source:** `server/middleware/browser-request-protection.ts:69-78`;
  `server/app-init.ts:119-145,273`; `server/auth/index.ts:129-140`.
- **Prerequisite/audience:** network access to the application; no account, Origin
  header or valid route is necessary to engage the global parser.
- **Evidence:** real origin middleware plus the source's parser settings accepted
  and parsed a 21-byte anonymous GET body before the synthetic protected handler
  returned 401. The configured ceiling is 50 MiB. No large-body or concurrency
  experiment was run.
- **Impact:** concurrent bodies can consume shared decoding, memory and event-loop
  capacity before identity/resource-specific admission. Compressed request bodies
  are another cost boundary. Deployment edge limits may reduce exposure, but were
  not verified.
- **Existing protections:** same-origin checks on mutations, maintenance/write
  fences and bounded multipart uploads. GET parsing and ordinary JSON do not
  inherit the multipart reservation/deadline controls.
- **Recommendation:** reject bodies on bodyless routes/methods, use a small global
  default, and place explicit larger parsers behind appropriate admission/auth
  checks. Bound compressed input, time and concurrent parsing across replicas.
  Preserve exact SAML/callback raw-byte requirements.

### F3 — Vulnerable spreadsheet parsing on upload paths

**High dependency/input-processing risk; version and source reachability confirmed.**

- **Path:** authorized import operator accepts a supplied CSV/XLS/XLSX document →
  wizard upload authorization/bounded transfer → `parseFileToRows` →
  synchronous `XLSX.read` and worksheet conversion in the application process.
- **Source:** `package.json:164`; npm resolution `node_modules/xlsx` = 0.18.5;
  `server/plugins/wizards/plugins/feed-steps.ts:67-87,142-153`;
  `server/plugins/wizards/engine/feed.ts:280,692`;
  `server/plugins/wizards/dispatcher.ts:258-273`.
- **Advisories:** CVE-2023-30533 / GHSA-4r6h-8v6p-xvw6 (prototype pollution);
  CVE-2024-22363 / GHSA-5pgg-2g8v-p4x9 (ReDoS).
- **Prerequisite/audience:** an authorized importer, or an attacker who persuades
  one to ingest a malicious external workbook; exact permissions vary by wizard.
  This is not anonymous upload access.
- **Evidence:** scanner ranges match the authoritative installed version and the
  source reads uploaded input. No malicious workbook or prototype mutation was
  executed.
- **Impact:** known reader weaknesses can affect shared-process availability and
  parsing integrity. Byte limits alone do not bound synchronous work or expanded
  spreadsheet structure.
- **Existing protections:** wizard ownership/policy checks and transfer budgets.
  These do not patch the reader or isolate parser execution.
- **Recommendation:** choose a maintained, reviewed reader/distribution and
  preserve formatting/tax-identifier semantics during migration. Do not blindly
  run an npm force upgrade: the advisories say patched SheetJS CE releases are
  not available from the legacy npm package. Add process/worker time, memory,
  expansion, sheet/row/cell and concurrency budgets.

Other dependency records remain a triage queue, not additional confirmed
application vulnerabilities. For example, the high DOMPurify advisory explicitly
requires `SAFE_FOR_TEMPLATES` and a downstream template engine; the reviewed
shared sanitizer does not enable that option, and React does not compile DOM
strings as Angular/Vue templates. A generic sanitizer-bypass claim is not proven.

### F4 — CSV formula cells are not neutralized

**Medium; dangerous output form confirmed, spreadsheet execution not tested.**

- **Path:** imported/edited worker contact or identifier text → export row →
  `csv-stringify` without formula-neutralization → staff opens the CSV in a
  spreadsheet application.
- **Source:** `server/modules/workers/export.ts:69-88,390-407`.
- **Prerequisite/audience:** control of an exported text value, directly or through
  an external feed, and an authorized user's spreadsheet-opening action.
- **Evidence:** the real export handler emitted a synthetic `=1+1` name unchanged.
- **Impact:** spreadsheet software can interpret text as a formula, permitting
  deceptive calculations or, depending on client policy/function support,
  external data requests. No server code execution or universal desktop RCE is
  claimed.
- **Existing protections:** CSV quoting handles delimiters/newlines, not formula
  interpretation. Authentication and attachment disposition do not neutralize cells.
- **Recommendation:** apply a consistent export-only formula policy to every
  untrusted text column, including IDs and contributed columns; test leading
  `=`, `+`, `-`, `@` and control-character variations. Preserve stored values and
  avoid damaging legitimate numeric/date exports.

### F5 — SAML request correlation is disabled by default

**Medium conditional replay/login-CSRF exposure; configuration confirmed.**

- **Path:** configured SAML callback → Passport/node-saml strategy → signed
  assertion verification → application account/session provisioning.
- **Source:** `server/auth/providers/saml.ts:440-454`;
  installed `@node-saml/node-saml/lib/saml.js:89,633-648,798-825`.
- **Prerequisite/audience:** a SAML-enabled installation and a valid assertion
  within its acceptance conditions, or a forced-login scenario. An attacker
  cannot forge the IdP signature merely because correlation is absent.
- **Evidence:** the application does not set `validateInResponseTo`; the installed
  SDK defaults to `never`. A synthetic SDK probe accepted an unissued request ID
  with defaults and rejected it with `always`. No signed assertion was generated
  or replayed, so complete exploitation remains unverified.
- **Impact:** a missing SP request-binding boundary and no application-owned
  one-time assertion check on the inspected path leave conditional replay and
  login-CSRF risk. Signature/audience/time validation remain important mitigations.
- **Recommendation:** explicitly choose supported SP-initiated and IdP-initiated
  modes, enforce request correlation where applicable, and consume assertion IDs
  once with an expiry across replicas. Do not blindly require `always` if legitimate
  IdP-initiated app launches are supported.

### F6 — ZIP expansion and processing work are not bounded

**Medium availability risk; source path confirmed, no oversized payload tested.**

- **Path:** administrator's BTU signature-import wizard → retained ZIP →
  selected entry's `getData()` → expanded PDF buffer → attachment creation.
- **Source:** `server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts:65-72,101,261,288-313`.
- **Prerequisite/audience:** enabled BTU component and the wizard's admin policy;
  attacker-supplied archive must be accepted by an operator. Old bespoke route
  definitions without runtime registration are not the finding.
- **Evidence:** the live plugin synchronously inflates entries without a retained
  expanded-byte/ratio/count budget or killable processing boundary. A small,
  harmless actual AdmZip round-trip demonstrates that compressed transfer bytes
  and expanded bytes differ; it is not an archive-bomb exploit.
- **Impact:** a small accepted archive can request disproportionate memory/CPU in
  the shared process. The compressed-upload ceiling does not bound expansion.
- **Existing protections:** component/admin/ownership gates and multipart transfer
  reservations. These lower who can invoke the workflow, not the cost of accepted
  untrusted files.
- **Recommendation:** bound entry count, per-entry/total expanded bytes, ratio and
  wall time; enforce limits during inflation, not just declared ZIP metadata.
  Isolate killable processing and bound concurrent work.

## Controls reviewed and qualifications

- **Identity/sessions:** production secure/HttpOnly/Lax cookies; live owner and
  masquerade-target activity/session-version checks; provider verification,
  refresh/revocation paths and local-password flood checks were sampled. The
  focused account-authority and cookie tests passed. Remote provider revocation,
  MFA policy and worker knowledge-based identity assurance remain deployment/
  product questions, not established by local mocks.
- **Authorization/components/Trust:** inspected central fail-closed policy
  dispatch, component-before-admin checks, effective-actor permission middleware,
  generic attachment/token gates and extracted Trust routes/hooks. Provider
  contacts remain staff/admin-gated. Known provider-contact/benefit extraction
  refusals are existing follow-ups; do not weaken access checks to hide them.
- **Files/content:** controlled download/public-row resolution, content-hash-bound
  approval, sandbox/CSP/nosniff/no-referrer/no-store, immutable template handling,
  bounded format workers and physical local-path checks. Synthetic stale approval
  became an attachment; approved SVG still had no script/same-origin allowance.
- **Public protocols:** WebSocket canonical Origin, pre-upgrade account/session
  authority, size/rate/concurrency admission; communication callback raw-body
  signatures/timestamp checks and payment signature/idempotency code were sampled.
  No live callback or socket authority test against real accounts was performed.
- **Egress/injection:** shared HTTP capability pins validated DNS to the socket,
  requires HTTPS, refuses redirects, limits responses and time. Private/metadata/
  mapped addresses and HTTP were rejected by pure probes. SDK/browser transports
  refuse active allowlists they cannot enforce; they are not assumed to use the
  shared transport silently. Sampled SQL values/sort identifiers and HTML
  sanitization were traced; this is not proof every sink is safe.
- **Build/roles:** npm lockfile, production entry/role guard, runtime-only Docker
  copy, non-root runtime and optional-browser policy were reviewed. All six
  maintained Docker context variants excluded the audit and scratch in real
  no-network BuildKit COPY/export checks.

## Additional issues and deployment checks

1. **Payment webhook admission:** the real browser guard returned 403 for a
   no-Origin payment webhook POST before a synthetic signature handler could run.
   The payment callback route is absent from its protocol exception list.
   This is a confirmed admission mismatch, not a signature bypass. Verify the
   intended provider delivery path and add only a narrowly scoped, independently
   signature-validated exception if appropriate.
2. **Database TLS:** `server/storage/db.ts:74-98,261-266` defaults missing/require/
   no-verify modes to encryption without certificate verification and warns.
   Verify actual production uses a CA and verify-full; source alone does not
   establish the live setting. No database was contacted.
3. **First-run/debug/edge:** public bootstrap is intentionally available only
   before any user and without operator-managed provisioning. Secure that window.
   Verify stable session secrets, debug/boot-error flags, proxy trust topology,
   TLS, edge request/connection limits, public filesystem choices and log retention.
   Their deployed values were not inspected.
4. **Privileged capabilities:** admin-managed endpoints, filesystem roots,
   browser executables and full diagnostic captures are high-trust operations.
   Their existence alone is not an anonymous RCE or IDOR finding. Browser-backed
   optional integrations still need deployment isolation and maintenance.

## Verification and retention

- **91 existing focused tests passed** across five files: account authority,
  browser-request protection, cookie policy, file-inline trust and worker export.
  Passing tests describe covered behavior; the export tests do not disprove F1.
- Scripts TypeScript checking passed. No full suite, live database test or
  permanent browser suite was added.
- Retention verification exercised nine disposable Git cases, including missing
  index/report/archive, modified bytes, ignored tracked files, symlinks and
  untracked reports. All were handled as expected.
  Completed assessments also require their verified receipt; starter assessments
  can be checked before the final receipt exists.
- Six real no-network Docker context checks excluded the archive and scratch.
  An isolated real Vite filesystem check denied the synthetic audit probe with
  403 even with the repository explicitly allowed.
- Starter report/evidence were committed and verified in a fresh Git extraction
  before scanning. Scanner/probe results were checkpointed separately.
- Final delivery requires ordinary committed blobs, full Markdown read-back,
  manifest checks and fresh-checkout verification, recorded in
  `retention-verification.json`. Manifest and receipt avoid self-hashing cycles.
- The existing architecture gate now verifies the retained archive; post-merge
  setup verifies actual committed report bytes before installation. There is no
  cleanup/rotation step for these assessments.
- This task ran on the main working branch. Its final receipt identifies the
  exact committed checkpoint it verified. Future task integration runs the same
  check automatically; a future verification is not claimed in advance.

The complete coverage matrix, reproducible safe harnesses, scanner records,
lockfile reconciliation, commands and limitations are retained beside this report.
**No vulnerabilities were remediated by this assessment.**
