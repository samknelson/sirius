---
name: Credential redaction topics
description: Index of where credentials leak into logs, relayed answers and vendor replies.
---

- [Credential redaction in logs](audit-log-credential-redaction.md) — two leak paths (storage before/after payload and the API responsePreview allowlist); log identifiers and hasX booleans; prove with a canary scan.
- [Relaying a remote system's answer](relayed-remote-answer.md) — redact the credential out of relayed bodies, headers and errors; the envelope flag decides success, never HTTP 200.
- [Credential redaction in vendor replies](credential-redaction-in-vendor-replies.md) — scrub what the remote says back (echo, headers, status line, escaped spellings); fragment masking is a leak.
