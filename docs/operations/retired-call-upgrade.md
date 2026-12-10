# Retired call communications: upgrade refusal

**Audience:** upgrade operators and communication/import developers.
**Update when:** interaction tombstones, migration refusal or import classification
changes. Maintained safety procedure, not proof of any production database's state.

Calls and visits belong in worker Notes. There is no historical interaction
compatibility mode or conversion workflow. SMS, email, postal, in-app and offline
history remain supported. Component importers retain their approved note/log
classification; obsolete call import/reconciliation tools must not be restored.
Enrollment receipts remain parent-only offline communications.

Core migration 1220 removes `comm_interaction` before `options_call_reason`.
Historical migrations remain intact. Fresh bootstrap uses the current schema.
Before either drop, one transaction locks comm parents and interaction children
and counts **all** children and **all** parents whose medium is `interaction`.
Either nonzero count refuses with both aggregate counts: no deletion and no
version advance. Investigate unexpected records; never bypass this refusal.
Missing tables and successful replays are safe. There is no CASCADE or deletion
of unrelated audit, metadata or migration records.

Bootstrap no longer seeds call reasons. Old manual interaction POSTs return 410;
old Log Call URLs redirect to protected history. These runtime/import boundaries
remain even though the tables are retired.

The original development upgrade observed empty interaction parents/children;
synthetic disposable checks verified refusal/replay and supported history.
**No external production database was inspected or proved empty.** An initial
verification connection reached development despite a database-name override;
future fixture work must verify `current_database()` before any write. Never
infer the destination solely from an additional connection option.

Development checkpoint recovery and provider-managed external recovery are
different procedures. Arrange authorized target-specific backup/recovery before
an external upgrade; no cleanup operation here authorizes one.
