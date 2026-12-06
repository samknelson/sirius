---
name: Freeman UAT service check
description: Owner-confirmed authentication sequence and intentional cross-environment token-exchange address.
---

For a UAT assignment-export check, use the maintained procedure in
`components/sitespecific.freeman/docs/uat-service-check.md` with the
`FREEMAN_UAT_*` workspace secrets. Generate tokens in memory; never retain
tokens or private record dumps.

**Why:** The owner taught this environment-specific sequence and explicitly
asked that it be retained. The Freeman token exchange intentionally uses
`dev.api.freeman.com`, even though the final service uses `uat.api.freeman.com`.
Changing the exchange hostname to match UAT would contradict the verified
configuration.

**How to apply:** Follow the runbook rather than reusing token examples from
chat. Entra returns `access_token`; Freeman returns `accessToken`. Check both
application success flags and a populated sample, and distinguish that check
from proving the consumer's parser or auditing the entire export.
