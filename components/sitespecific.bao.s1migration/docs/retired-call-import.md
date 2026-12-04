# Retired call import boundary

The active S1 sync entry remains `load-log-notes.ts`. Its approved log
classification, note types and BAO tags are unchanged.

`load-call-logs.ts`, its private communication reconciliation operations,
call-reason seed and obsolete call-log trap helper are retired. The combined
status smoke tool retains its member-status create, update, empty-set and
deletion checks. Do not restore the call importer when adjusting note sync.
