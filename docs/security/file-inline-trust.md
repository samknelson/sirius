# File inline trust

**Audience:** file-service developers and rollout operators. **Update when:**
inspection, approval binding, delivery headers or cache/link lifetime changes.
Maintained contract; deployment-specific PDF/header/link expiry checks remain
separately authorized verification, not completed by this cleanup.

The core files framework owns this policy. Upload features do not choose whether
their content is safe to render on the application origin.

## Meaning and approval

`files.trusted` is **explicit administrator approval for inline eligibility**.
It is not read access, publication, malware clearance, or authority to run code.
Existing and newly created records default to false. False means *not manually
approved*, not a veto of the automatic allowlist.

The shared `isTrusted` decision is automatic verified eligibility OR explicit
approval with a matching SHA-256 of the delivered bytes. The automatic allowlist
is PNG, JPEG (bounded dimensions, recognized structure), and PDF with a readable
page tree. Actual bytes, not extensions, upload/provider MIME, filesystem privacy,
or uploader roles, determine the effective MIME. Damaged, unknown, oversized
dimension images and unreadable PDFs download instead.

Potentially expensive format verification runs outside the application event
loop, with a three-second termination deadline, bounded V8 heap, a 50 MB input
limit and at most two concurrent inspectors. Saturation or inspection failure
falls back to binary attachment, never relaxed headers. PNG uses bounded chunk
parsing and bounded zlib expansion (at most 64 MB), not UPNG's metadata decoder;
ancillary compressed metadata is never expanded. A large or busy-file preview
may therefore download rather than render inline. These are core safety limits,
not a configurable trust framework.

An administrator with existing `file.read` access may use:

```
PUT /api/files/<file-id>/inline-approval
Content-Type: application/json

{"trusted":true}
```

Use `{"trusted":false}` to revoke explicit approval. This operation is separate
from ordinary metadata editing; generic inserts/updates cannot set approval.
It reads the existing object's bytes, observes published-image and wizard
immutability restrictions, uses the files storage audit mechanism with the
effective request actor, and refuses missing/non-live rows. The response names
both stored approval (`file.trusted`) and effective trust (`isTrusted`).
An automatically eligible image remains eligible after manual approval is revoked.
There is no new file-management or approval screen.

Approval binds to content. Retargeting a row or replacing a key through the core
service clears approval; harmless name/metadata edits do not. Every response
reclassifies and hashes the exact buffer sent, so externally changed bytes cannot
use a previous approval even when provider metadata and the row are unchanged.

## Delivery and compatibility

Both authenticated downloads and live-row-only public delivery apply one shared
response policy. Authorization, filesystem privacy and published-image permanence
remain separate. Untrusted files are binary attachments. Explicit download
requests always get attachment disposition with unchanged bytes and safe names.
Unsupported formats remain binary downloads even after approval.

Recognized, explicitly approved SVG/HTML/XML can be inline, but all file responses
carry `nosniff`, no-referrer and a restrictive sandbox CSP: **no scripts, same-origin
privileges, forms, popups, external resources or top navigation**. Approval never
removes isolation. PDF uses the browser's native viewer under that policy.
This is not sanitization or antivirus scanning.

Stable public PNG/JPEG URLs are unchanged. Public S3/Replit delivery now streams
through the app rather than redirecting to a provider. `/api/files/<id>/url`
returns the controlled authenticated route, with `expiresIn: 0`; it is not a
transferable signed credential. The high-level service no longer mints
browser-facing provider URLs. Provider signing remains internal transport
functionality; do not hand those internal URLs to clients. Email/public image
consumers should continue using existing public URLs, not authenticated URLs.

Files previously previewed solely because they claimed `image/*` may now
download (for example GIF/WebP/BMP/TIFF without explicit supported-inline handling).
PNG/JPEG and supported ordinary PDFs remain automatic. Upload acceptance rules
are unchanged. A failed preview still offers authorized download.

## Rollout boundaries

New replies are `Cache-Control: no-store` to avoid replaying approval after
revocation or key replacement. Previously cached public app responses/redirects
may remain usable for their former 300-second cache lifetime, subject to
intermediary behavior. Previously issued authenticated provider links normally
defaulted to 3600 seconds, but callers could request another lifetime; there is
no reliable global expiry bound for links already issued. Internal provider
transport links used 900 seconds. This change cannot retroactively revoke
provider credentials, copied files or independently published bucket URLs.
Operators must expire/purge old caches and links (or revoke their provider access)
when immediate cutover is required, and keep buckets non-public except through
the intended delivery boundary.

No production browser exploitation was claimed or verified. Run the opt-in
synthetic harness with:

```
node --import tsx tests/server/file-inline-trust-browser.mts
```

It uses only a disposable loopback server, fictional cookie/storage canaries,
generated files and Chromium. Evidence goes to the printed temporary directory.
Permanent focused policy/storage/route checks are in
`tests/server/file-inline-trust.test.ts`. Deployment-specific proxy/header
preservation, native PDF viewers in other browsers, and expiry of previously
issued links still require separately authorized verification after rollout.

Affected built-in finance help explains preview versus download.
Studio public-image help remains accurate: it already restricts publication to
PNG/JPEG, describes permanent public URLs, and does not promise trust from role
or MIME. No local help records need modification.
