---
name: EDI family file order
description: How carrier EDI row order is decided and what must stay consistent across outputs.
---
Carrier EDI file order is decided at READBACK, not at save: rows carry a generation sequence and an internal family identity, and one shared ordering step groups each subscriber+benefit family subscriber-first (active before term) for download, preview, QA CSV and SFTP alike.

**Why:** report rows are saved one at a time and read newest-first with timestamp ties, and terminations are generated after all active rows; relying on save order reversed families and split terms from their family.

**How to apply:** any new EDI output path must read rows through the wizard's file-row helper; a new carrier must keep the `wmbId` / `wmbId:relationId` row-key convention (family identity is keyed by it) and build members via the shared member-unit helper. A dependent whose subscriber has no row on the file is HELD BACK (its rows removed after generation, listed on Deliver), never sent alone and never given a synthesized subscriber row. The QMSCO-only Express Scripts feed is exempt (subscribers omitted on purpose).

**Why (user, 2026-12-03):** "a dependent should never be sent on an EDI feed without a corresponding subscriber, period" — applies to every carrier; user chose hold-back over adding the subscriber row or blocking delivery, and kept QMSCO as is. Old runs without the metadata keep their saved order.

**Development delivery safety:** development destination records can point at real carriers. Verification must use a temporary local SFTP destination in the run's own configuration snapshot, never a configured carrier destination.

**Why:** a development database is not evidence that its outbound destinations are safe test systems.

**How to apply:** prove the destination is local before any verification delivery; do not infer safety from the database environment.
