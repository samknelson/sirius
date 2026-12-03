---
name: Legacy account backfill ownership
description: Why legacy scalar-account upgrades are universal rather than plugin-allowlisted.
---

A legacy charge configuration's scalar `settings.accountId` represents the common account relationship regardless of its plugin or client.

**Why:** The owner explicitly approved applying the historical backfill universally instead of adding a client-owned repair migration or another migration registry.

**How to apply:** Keep this upgrade based on the stored account relationship, not a list of client or plugin identities. It may only fill an empty account with a still-valid reference.
