# Threat Model

## Project Overview

Sirius is a TypeScript Express/React/PostgreSQL worker-management application.
Its browser APIs manage worker and employer records, tax identities, benefits,
dispatch, payments, communications, documents, and optional site-specific features.
Database-backed sessions can originate from local passwords or external identity
providers. Policies, permissions, relationships, component availability, and the
effective masqueraded actor jointly determine access.

One source image can run user-API, service-client-API, and static-serving roles.
Removable components register routes, policies, plugins, and startup behavior.
Configuration and enabled components vary by installation. Source-visible defaults
are not evidence of deployed configuration.

This is a maintained security reference, not an assurance statement or a findings
tracker. Permanent security assessments and sanitized evidence belong in the
Git-tracked `docs/audits/security/` archive; other working reviews use tracked
scratch. Audit archives must not ship or be publicly served.

## Assets

- Worker/contact identity: tax identifiers, birth dates, names, contact details,
  employment, benefits, grievances, and signed documents.
- Account authority: password hashes, identity links, session cookies and rows,
  session-version revocation, roles, permissions, and masquerade provenance.
- Financial integrity: payment-method references, attempts, settlements, balances,
  gateway callbacks, and reconciliation/idempotency records.
- Communications: content, recipients, delivery status, callback authenticity,
  private attachments, and public bearer links.
- Operational credentials: database, identity-provider, vendor, filesystem, service
  client, and file-transfer secrets; environment overrides and bootstrap controls.
- Availability and evidence: API/worker capacity, scheduled work, audit/history,
  operational logs, build artifacts, and deployment role isolation.

## Trust Boundaries

| Boundary | Required separation |
| --- | --- |
| Internet/browser → HTTP and WebSocket listeners | Origin checks protect browser authority, not against arbitrary server clients. Parsing and upgrades need independent resource bounds. |
| Anonymous → session/account | Provisioning must establish identity; live account/session revocation must apply to HTTP, sockets, and masquerade owners/targets. |
| User/worker/employer/provider → staff/admin | Resource authorization, field exposure, and write schemas must use the effective actor and the named record. Authentication alone is insufficient. |
| Core → optional components and plugins | Disabled or absent owners must fail closed at dispatch and resource resolution, including generic routes and public links. |
| User API → service-client API/static role | Role ownership must be enforced before dispatch. Internal test authority must not become public authority. |
| Server → database, audit, caches | Parameterized values, trusted identifiers, transaction ownership, secret-safe projections, and viewer-correct caching are required. |
| Untrusted files/content → storage/browser/parser | Filename/path, MIME, active content, decompression, parser cost, public access, and signed-link lifetime are independent checks. |
| Server → vendors/storage/file transfer | Destination, DNS, redirect, TLS, credential, timeout, response-size, and maintenance restrictions must survive transport adapters. |
| Provider → public callback | Provider signature/token validation and replay/idempotency controls replace browser-session authorization only on explicitly scoped routes. |
| Repository/build → deployed service | Reviewed dependencies, production-only artifacts, non-root runtime, secrets, proxy trust, TLS, headers, and safe flags require deployment verification. |

## Scan Anchors

- Entry/assembly: `server/production-entry.ts`, `server/app-init.ts`,
  `server/routes.ts`, `server/services/service-roles.ts`.
- Identity: `server/auth/`, especially `account-authority.ts`, `session-store.ts`,
  `worker-provisioning.ts`, and `identity-verification.ts`.
- Authorization: `server/services/access-policy-evaluator.ts`,
  `server/middleware/require-permission.ts`, `shared/access-policies/`,
  and component-owned policies.
- Registration: `server/generated/component-startups.ts`,
  `components/*/server/startup.ts`, component early/routes modules, fixed
  webservice/wizard/plugin dispatchers, and generic catalog/configuration modules.
- Public protocols: `server/middleware/browser-request-protection.ts`,
  `server/services/websocket.ts`, `server/middleware/webservice-auth.ts`,
  comm callback handlers, and ledger payment-attempt routes.
- Sensitive data: `server/storage/workers/`, worker/contact exports,
  storage logging/history, `server/privacy/`, and private HTTP scopes.
- Files/content: `server/modules/files.ts`, `server/modules/entity-files.ts`,
  `server/services/files/`, HTML utilities, delivery shaping, document parsers.
- Egress: `server/services/webclient/`, vendor plugins, filesystem providers,
  identity-provider clients, and component file-transfer adapters.
- Build/deployment: npm `package-lock.json`, `package.json`,
  `docker/Dockerfile.universal`, `vite.config.ts`, `server/vite.ts`, environment
  registry, and database TLS configuration. The secondary pnpm lockfile must not
  be mistaken for the npm production dependency tree.
- `server/`, `shared/`, `client/`, and component runtime trees are production
  review surfaces. Tests, development tooling, migration/oneoff scripts, and the
   retired design snapshots need separate execution/reachability classification.

## Threat Categories

### Spoofing

Impersonation exposes worker records and lets an attacker act in another user's
employment or financial workflows.

- Sessions MUST be unforgeable, use secure production cookies, resist fixation,
  and honor durable revocation and account deactivation.
- Provisioning MUST not treat an unverified provider claim, guessed personal
  information, or an untrusted forwarded address as sufficient authority.
- Service-client restrictions and callback validation MUST use independently
  authenticated identities and trusted network context.

### Tampering

Incorrect writes can change eligibility, dispatch, signed records, or balances
even when the attacker cannot read the underlying private record.

- All record mutations MUST validate accepted fields and authorize the named
  resource, owner/component, action, and effective actor.
- SQL values MUST be parameterized; dynamic identifiers MUST come from validated
  code-owned declarations.
- Payment and communication callbacks MUST validate provider authenticity before
  writes and enforce idempotency/correlation and appropriate lifecycle ordering.

### Repudiation

Disputed financial and employment actions need honest actor evidence without
turning diagnostic or audit storage into a second credential repository.

- Sensitive writes MUST have attributable audit evidence without persisting
  credentials or unnecessarily duplicating personal data.
- Masquerade MUST retain real-owner provenance while treating the target as the
  effective actor. Deferred work MUST retain honest transaction/actor context.
- Diagnostic captures MUST have explicit privileged scope, access, and retention.

### Information Disclosure

Tax identities, grievances, benefits, and private communications can be exposed
through indirect downloads, exports, or histories as well as primary APIs.

- Responses, exports, public links, caches, logs, and histories MUST expose only
  fields appropriate to the authorized audience; presentation masking is not an
  API security boundary.
- Uploaded or generated active content MUST NOT inherit application-origin
  authority. Private filesystem rows and object access MUST stay aligned.
- Secrets MUST remain outside source, browser bundles, diagnostics, and relayed
  vendor errors. Transport encryption MUST include peer verification where
  required by the deployment threat model.

### Denial of Service

Shared API capacity and background processing are vulnerable to disproportionate
work from uploads, public authentication protocols, and document processing.

- Anonymous and authenticated parsing, upgrades, document/archive processing,
  expensive queries, and outbound calls MUST have proportionate size, rate,
  concurrency, timeout, and expansion bounds.
- Authentication/authorization SHOULD precede expensive parsing wherever the
  protocol permits; browser-origin checks MUST NOT substitute for rate limits.
- Dependency advisories MUST be reassessed against the current authoritative
  lockfile and actual input reachability.

#### Implemented upload and socket admission boundaries

- Mounted multipart parsers use `server/middleware/bounded-upload.ts` after
  authentication. The BAO rate-source attachment route also checks its component
  and admin policy before parsing; wizard dispatch and administrative filesystem
  uploads retain their existing pre-parser authorization. Entity attachment
  policies that depend on form fields still run after bounded parsing.
- Each request permits one file, 16 fields (64 KiB each), 17 parts, 100-byte
  field names and 64 header pairs. Aggregate streamed bytes are bounded to the
  file ceiling plus 1 MiB of fields and 64 KiB framing, even without Content-Length.
  Existing file ceilings are retained: contact export 5 MiB, signature document
  20 MiB, ordinary/entity/BAO attachments 50 MiB, admin filesystem 100 MiB,
  wizard dispatcher 500 MiB. Transfer deadlines are two minutes, or ten minutes
  for the large wizard dispatcher. Parser errors return 400/413; timeout returns
  408; refused requests close the connection rather than drain an unbounded body.
- Upload admission is per process: four active handlers, two per authenticated
  account, 20 starts/account/minute and 120 starts/process/minute. A 1200 MiB
  reservation pool accounts for twice the maximum aggregate body size to cover
  buffering/copy overhead; a large wizard upload therefore excludes another large
  upload. Reservations last through response closure. Bookkeeping holds at most
  4096 identities. Capacity/rate refusals return 429 and Retry-After: 60.
- Browser provenance remains mandatory, but is not authentication. Mounted upload
  paths accept only multipart bodies before global JSON/urlencoded middleware.
  Reviewed mounted paths include files, entity files, filesystem administration,
  signature documents, worker contact export, wizard dispatch, and the optional
  BAO intake/rate-source routes. The old BTU signature/building-rep upload route
  definitions have no runtime registrars and are not live endpoints; their
  replacement wizard uploads use the dispatcher budget.
- `/ws` alone owns its upgrade listener; other upgrade paths, including Vite HMR,
  remain untouched. Canonical Origin is checked first. Sockets pause before
  session restoration, persisted-session validation, and live owner/masquerade
  account checks; no WebSocket receiver or 101 reply exists before those pass.
  Upgrade head bytes are capped at 4 KiB and pending authentication at five
  seconds. Outstanding checks have process/per-transport-address concurrency
  limits of 32/4 and start limits of 600/120 per minute, with 4096 address slots.
  Timed-out or disconnected checks remain counted until their promises settle,
  preventing repeated disconnects from multiplying outstanding database work.
- Established sockets are capped at 1024/process and eight/account, with
  600/process and 60/account starts per minute. Incoming messages are limited to
  4 KiB, 128 fragments and 128 buffered chunks; compression is disabled.
  Application messages are limited to 120/minute/socket and 16 pending messages,
  sharing one concurrent acknowledgement authority check. Live session/account revocation checks
  and notification acknowledgement authority remain in place.
- Multer 2.5.0 and ws 8.23.1 replace the vulnerable direct lockfile resolutions;
  no automatic force fixes or incompatible major upgrades are involved.

These are local safety limits, not distributed quotas or a complete availability
guarantee. A reverse proxy may group callers under one transport address; forwarded
headers are deliberately not trusted as independent rate identities. Deployments
still need edge connection/header/rate controls across replicas. Global non-upload
JSON/form parsing (currently up to 50 MiB), archive expansion, downstream document
processing, and vendor/storage latency are separate boundaries, not protected by
the multipart transfer deadline. Verification uses small isolated synthetic
requests and in-memory sockets, not production/vendor traffic or load testing.

### Elevation of Privilege

The many role, relationship, component, and plugin combinations make indirect
authority and generic dispatch as important as direct admin-route checks.

- Policies MUST fail closed on missing context or disabled components, including
  generic endpoints and indirect file access. A UI gate MUST NOT be the only gate.
- Shared caches MUST NOT extend revoked or another viewer's authority.
- HTML/template, upload, SQL, shell, and destination-policy boundaries MUST
  prevent user-controlled input becoming code, paths, or privileged requests.
- Admin configuration powers MUST be explicit; deployment break-glass and debug
  capabilities MUST NOT silently become lower-privilege capabilities.
