# Coverage and limitations

Reviewed application revision: `1fee327877ec22238945f018540f6d4ac02eb7b6`.
This matrix records representative trust-boundary review, not all-line coverage.
Installed source: 5,266 tracked files; 2,971 production-source files; 51 component
manifests. Component inventory is in `evidence/source-inventory.json`.

| Boundary / audience | Source sampled | Verification and outcome |
| --- | --- | --- |
| Internet → entry/service roles | production-entry, app-init, routes, service-roles, shared system-service roles | Source trace; role guard before dispatch; real deployment routing not inspected |
| Anonymous → first admin | modules/system/bootstrap, auth/local-seed refusal integration | Operator-managed/has-users refusal; public first-run window is an intentional deployment concern |
| Local login → account/session | auth/providers/local, auth/index, account-authority, session-store | Password hashing/flood logic sampled; live owner+target/version checks; authority/cookie tests passed |
| External OIDC/Clerk → account linking | auth/providers/replit, okta, clerk; identity-verification/provisioning paths | Source samples; remote claims, provider MFA/revocation policy and knowledge-based assurance not certified |
| SAML → account/session | auth/providers/saml, actual node-saml dependency | Signature required; request correlation defaults to never; SDK probe confirms F5; no full signed replay test |
| Masquerade → effective actor | modules/masquerade, require-permission, account-authority | Source trace and mocked authority tests; no real account used |
| Worker/employer/provider → staff/admin | access-policy-evaluator, shared worker policies, Trust provider contacts/benefits routes | Fail-closed evaluation/gating sampled; not every role/resource combination exercised |
| Core → optional components | component startup manifests, shared alter hooks, extracted Trust startup/context/route/policy files | Integrated extraction reviewed; known denied provider/benefit paths remain separate existing work |
| Generic dispatch → named resource | entity-files, files, token-studio, wizard dispatcher | Component/policy/resource resolution traced; no universal IDOR absence claimed |
| Staff/read-only worker audience → tax data | worker export/detail routes, worker IDs, storage search/export/detail/projection, worker.view, permissions, SSN list routes | Actual CSV confirms F1; actual read-only policy/projection plus detail serialization source trace extend exposure; full detail HTTP/DB not booted |
| User text → spreadsheet | worker export row/CSV shaping | Synthetic formula field emitted unchanged, F4; no desktop app executed |
| User input → SQL/shell/HTML | worker search sort/value SQL, provenance table identifiers, HTML sanitizer/delivery, runtime exec/fetch searches | Sampled values parameterized; identifiers code-owned in inspected paths; no complete SAST result available |
| File upload → parser | bounded-upload callers, wizard dispatcher/feed readers | Transfer/auth limits distinguished from post-transfer parsing; F3/F6 |
| Stored file → browser | files routes, serving-policy, format-verifier, inline-approval, local-path-policy | Actual synthetic policy probes and focused file tests passed; no approved active-document authority bypass claimed |
| Anonymous/public file → storage | public-files live-row/public-FS resolution | Source trace; no real public object downloaded; deployment FS choices unknown |
| Browser → WebSocket | services/websocket, auth/socket/account authority | Origin/pre-101 auth/limits traced; no live signed-in socket test |
| Provider → communication callback | callback verification/handler/Lob/SendGrid | Raw bytes, timestamp and signature code reviewed; real provider requests not sent |
| Provider → payment settlement | ledger/payment-attempts signature/idempotency/status/amount code | Source samples; admission mismatch A1 independently confirmed; no money movement |
| Server → vendor | webclient/vendor-http, endpoint-policy, vendor context, BTU browser adapter | Pure address/scheme probes passed; DNS pinning/redirect/body/deadline source reviewed; no vendor HTTP calls |
| Database → transport | storage/db, pg-pool-config | Unverified certificate modes conditional D1; production URL/CA not inspected |
| Runtime → diagnostic/audit logs | response-redaction, app-init response capture, privacy scan leads, logger/webservice IP paths | Four runtime IP leads accepted-purpose; critical lead traced to synthetic development seed; remaining script leads retained |
| Repository → image/static | Docker variants and ignore files, npm build/prune/runtime copy, server/vite | Six actual no-network COPY/export contexts excluded audit/scratch; non-root image; no production image launch |
| Audit → Git/task integration | security-audit checker, working-files gate, post-merge setup | Starter committed/extracted; nine disposable Git positive/negative fixtures including missing final receipt; final receipt records final proof |
| Audit → public development/publish | .replitignore, vite.config fs.deny, static dist serving | Real isolated Vite 403 with explicit repository allow; publishing exclusion asserted; no app boot |
| Third-party dependencies | npm + legacy pnpm records, pinned npm resolutions, scanner ranges | 128 unique matching npm advisory/version records; reachable XLSX prioritized; other advisories require specific input/operation triage |

## Scanner disposition

- Dependency scan succeeded; raw count 187 includes legacy/duplicate records.
- Static scan returned incomplete and zero results. Manual searches/targeted
  probes do not replace a complete SAST run.
- Privacy scan returned 51 leads: four runtime IP logging, 47 script/fixture
  locations. Only the critical synthetic seed and runtime IP paths were deeply
  traced; do not claim all remaining script data flows are safe.
- Scanner versions: dependency evidence identifies OSV; privacy/static callback
  versions were not supplied by the tools and are unavailable, not guessed.

## Tests and exclusions

Five existing files, 91 tests passed: account-authority, browser-request-protection,
session-cookie-policy, file-inline-trust and worker-export. No permanent tests
were added. Retained harnesses are deliberately invoked manually for this review.

Not verified: production config/IAM/TLS/edge controls, actual enabled components,
external identity-provider policy, stored/logged production data, every callback
vendor, every route/record/role combination, distributed behavior under load,
malicious workbooks, full SAML replay, spreadsheet-client execution, penetration
testing or subsequent source changes. Later docs/help merges are outside the
application snapshot. No assertion of HIPAA/compliance certification is made.
