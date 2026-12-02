---
name: EDI family file order
description: How carrier EDI row order is decided and what must stay consistent across outputs.
---
Carrier EDI file order is decided at READBACK, not at save: rows carry a generation sequence and an internal family identity, and one shared ordering step groups each subscriber+benefit family subscriber-first (active before term) for download, preview, QA CSV and SFTP alike.

**Why:** report rows are saved one at a time and read newest-first with timestamp ties, and terminations are generated after all active rows; relying on save order reversed families and split terms from their family.

**How to apply:** any new EDI output path must read rows through the wizard's file-row helper; a new carrier must keep the `wmbId` / `wmbId:relationId` row-key convention (family identity is keyed by it) and build members via the shared member-unit helper. A dependent with no subscriber row is kept and warned about, never given a synthesized subscriber row (out of scope by user decision). Old runs without the metadata keep their saved order.
