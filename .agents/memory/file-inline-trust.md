---
name: File inline trust
description: Security meaning of approval and pitfalls in isolated PDF verification
---

Inline approval never permits uploaded code to run with application authority.
Do not derive approval from an administrator uploader, a public filesystem,
filename, or claimed MIME. False explicit approval is not a veto of verified
automatic eligibility.

**Why:** The owner requested a central file-serving boundary, not distributed
upload trust rules or a new workflow. Existing files must not be grandfathered.
Authorization, publication, malware scanning, and inline eligibility are separate.

**How to apply:** Preserve the core policy and its content binding when changing
upload/delivery features. Keep active-document isolation independent of approval;
do not use unrestricted provider URLs to restore compatibility.

Chromium's native PDF viewer may use an extension frame and shadow tree with no
light-DOM `embed` element. Verify visible PDF content before concluding sandbox
policy broke previews.

**Why:** A synthetic browser probe rendered the PDF correctly under restrictive
sandbox CSP while its light-DOM embed assertion failed. Loosening isolation would
have treated a harness assumption as a product defect.

**How to apply:** Keep sandbox restrictions, inspect actual browser output, and
account for native-viewer architecture when asserting compatibility.

Format recognition on a public delivery path must not invoke an untrusted
decoder synchronously on the application event loop.

**Why:** The installed PNG decoder's metadata terminator search can loop forever
on truncated text chunks; dimension checks do not bound that work. Catching
exceptions cannot recover from a synchronous infinite loop.

**How to apply:** Keep bounded chunk/inflate verification and enforceable worker
termination. Review parser resource bounds separately from browser authority.
