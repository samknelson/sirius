---
name: Testing monitor client against this same project
description: Why a self-call needs a private-address opt-in, and why outside servers cannot call the dev copy
---

Inside Replit this project's dev domain resolves to a private address, so the webclient refuses it unless the
development-only `WEBCLIENT_VENDOR_ALLOWED_HOSTS` entry allows that host with `allowPrivateAddresses`.
The dev URL is also private to outsiders: another server can only call a published copy.

**How to apply:** never copy that setting to production.
