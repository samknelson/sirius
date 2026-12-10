# Request-body admission and deployment edges

**Audience:** application maintainers and deployment operators.
**Update when:** parser limits, route exceptions, authentication order, service
roles, HTTP servers or ingress/proxy settings change.

## Application policy

This addresses the pre-authentication parsing path described in
[finding F2](../audits/security/2026-12-05-1fee327877ec/REPORT.md#f2--anonymous-pre-authentication-body-parsing).
That report remains an unchanged historical assessment, not current clearance.

All API roles install the write/maintenance fences, browser request protection,
then the bounded body parser, before session restoration and provider routes.
GET, HEAD and OPTIONS requests with a positive Content-Length or any
Transfer-Encoding are refused with 400 before parsing, even on unknown routes.
Logout also refuses bodies. Empty requests remain valid. This intentionally
does not support GET bodies on machine web services.

The existing mutation Origin/Referer checks and exact protocol exceptions are
unchanged. An Origin or Authorization header is not authentication and cannot
select a larger browser parser.

| Body contract | Limit | Admission | Transfer deadline |
| --- | --- | --- | --- |
| Ordinary JSON, including local login and incoming web services | 100 KiB | 16 active, 16 per transport peer, 600 starts/peer/minute, 1,200 starts/process/minute | 15 seconds |
| Mounted SAML POST callback (form or JSON), communication status callback POST, payment webhook POST | 1 MiB | Separate 8-active pool, 8 per transport peer, same start-rate ceilings | 15 seconds |
| Options import preview/apply POST | 50 MiB JSON | After administrator and component checks; shared large-input pool | 2 minutes |
| Wizard PATCH | 50 MiB JSON | After authentication and record access; shared large-input pool | 2 minutes |
| Wizard step submit/run POST | 50 MiB JSON | After authentication, plugin/entity access and step gates; shared large-input pool | 2 minutes |
| SFTP destination test upload POST, when installed | 50 MiB JSON, including base64 overhead | After authentication, administrator and component checks; shared large-input pool | 2 minutes |
| Multipart file uploads | Existing route-specific file/aggregate limits | Existing post-authorization multipart pool, unchanged | Existing 2/10-minute limits |

KiB/MiB mean 1,024/1,048,576 bytes. JSON/form limits measure encoded HTTP body
bytes, not the size of a file before it is embedded in JSON. Forms use
`extended: false` and at most 256 parameters. Ordinary browser mutations still
require JSON; form support is only selected on the named protocol callbacks.
Their existing assertion/signature validation remains mandatory after parsing.
Protocol paths are matched case-insensitively with one optional trailing slash,
as Express matches them; the SAML path is the one actually mounted at boot.

The large-input pool admits two requests per process, one per authenticated
account, 20 starts/account/minute and 60 starts/process/minute. It reserves
four times the endpoint ceiling per request (400 MiB total). The ordinary and
protocol pools also reserve four times each ceiling. These are conservative
admission weights, **not a measured upper bound on V8 heap**. Reservations stay
held through response close because handlers retain parsed objects. They are
released idempotently on disconnect, timeout, parsing failure or completed
response. The bounded key map has at most 4,096 identities per pool; a refusal
does not allocate another identity or start a decoder.

Other endpoints no longer inherit the former 50 MiB global allowance. If an
existing integration needs more than 100 KiB, define its justified endpoint
contract and add a narrowly matched deferred parser **after its independent
authorization**, rather than increasing the global limit. An absent optional
component never creates a large parser just because its path matches.

## Compression, failures and exact bytes

All non-identity Content-Encoding values (gzip, deflate, br, encoding lists,
unknown values) are rejected with 415 **without starting a decompressor**.
Both Express decoders also set `inflate: false`. There is no decompression
ratio to exploit: admitted wire bytes and expanded bytes are identical.
Multipart remains separately bounded and never receives an inflated stream.
Do not enable inflation in one decoder as an isolated compatibility fix.

Oversized declared bodies are refused before reading. A byte counter also
handles chunked bodies; a wall-clock timer bounds incomplete/stalled transfers.
Malformed JSON/form input is refused locally without relaying parser errors
that can contain private submitted bodies to the general error logger.
The mounted SAML ACS forwards only a new body-free error to its existing
handoff-error handler so its sign-in failure redirect and diagnostics survive;
the original parser error and submitted assertion are never relayed.
Oversize/parameter failures return 413, timeouts 408, unsupported types or
content encodings 415, and exhausted admission 429 with `Retry-After: 60`.
Refusals pause/unpipe input, send `Connection: close`, then destroy the
request after flushing the response; they do not drain arbitrary remaining
bytes for keep-alive reuse.

Signed JSON callbacks retain the original buffered bytes before JSON decoding.
Communication callbacks receive `rawCallbackBody`; payment webhooks receive
`rawBody`. Whitespace, escapes and trailing newline are not reserialized.
SAML form decoding still preserves URL-encoded assertion/RelayState values.
No new Origin exception was added, including for payment webhooks; this task
does not change which external protocols the browser guard admits.

## Required edge controls and limits of this protection

These settings are **per Node process**, not distributed. No production
ingress configuration or live capacity was inspected or changed for this work.
Deployment operators must establish the following for their actual provider:

- A request-size ceiling compatible with the explicit endpoint contracts,
  including multipart framing and base64/JSON overhead; reject bigger bodies
  at the earliest edge rather than buffering them to this application.
- Connection, header, body-transfer and idle deadlines, connection limits and
  rate/concurrency controls across replicas. The application timer begins when
  its parser is admitted, not during TLS, header receipt, session lookup or
  authorization. Edge limits must cover those earlier phases too.
- No automatic upstream decompression. If an edge decompresses and removes
  Content-Encoding, this application can only bound the resulting body;
  compressed-byte/CPU/expansion protection then belongs at that edge.
- Trusted forwarding topology and an origin server inaccessible around it.
  Anonymous admission uses `socket.remoteAddress`, never attacker-supplied
  forwarded addresses. Behind a proxy, many clients intentionally share one
  transport key; the rates above may require a deliberate deployment review.
  Do not replace it with `req.ip` without verifying proxy trust and spoofing.
- Enough process memory for admitted handlers, including object allocation and
  retained buffers. Separate multipart/JSON pools can overlap. Parsed objects
  can cost more than their admission weight, and handlers can outlive responses.

Node timers cannot interrupt synchronous JSON decoding or a blocked event
loop. Small anonymous limits and finite active slots bound the work admitted;
they do not replace edge throttling, server header/request timeouts or process
resource limits. There is no claim of protection against a volumetric attack
or proof of capacity across replicas.

## Verification scope

The focused auth subject suites exercise bodyless-method refusal before a
session canary, unchanged provenance checks, callback/login compatibility,
signed byte preservation, compressed rejection, declared/chunked byte limits,
parameter count, deadlines, reservation contention and abort recovery.
JSON limits are exercised with 32-byte fixtures on isolated ephemeral local
listeners, not large requests against the application or shared infrastructure.
The existing bounded multipart checks remain in the same suite. No load test,
real identity-provider assertion, paid vendor callback or production experiment
is part of this verification.

The existing built-in help entries `system:upload-limits`,
`system:dropdown-options` and `system:sftp-destinations` describe the affected
form/import limits. Their registration, intended/near-miss path matching and
rich-document sanitization were checked from source. The signed-out login page
rendered after restart. Signed-in `/config/helps` and Help dialogs were not
visually verified; no real accounts were provisioned or credentials used for
this task.
