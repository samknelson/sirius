# Source-removal verification

The extraction was checked in the workspace and in disposable installed-source
and source-absent copies. The latter physically omitted **all four** family
directories before discovery, compilation, linting and building. Its architecture
checks used its own initialized Git snapshot rather than the parent repository.

| Check | Result |
| --- | --- |
| Installed server and browser typechecks | Passed |
| Source-absent server and browser typechecks | Passed |
| All 17 architecture checks, installed and absent | Passed |
| Installed and source-absent production builds | Passed |
| Installed production startup, then startup with the family enabled | Ready; normal drift check passed |
| Source-absent production startup on an empty database | Ready; normal drift check passed |
| Source-absent production startup with retained enabled flags, schema state, configurations and tables | Ready; normal drift check passed |
| Source-absent historical migration-1115 recovery | Ready; upgraded to 1135 and repaired the core vendor-table prerequisite |
| Retained family settings, schema state, plugin configurations, table list and sentinel pension row | Compared identically before and after both removal scenarios |
| Installed historical migration-1013 account assignments | Core, Legal, Shifts and Pension assignments preserved; two executions were safe |
| Source-absent generated bridges | No family identifiers remained |
| Source-absent public browser smoke check | First-administrator page rendered |
| Shared authentication and retained-source route checks | Worker API remained 401; auth-provider listing returned 200; removed pension/cancellation routes returned 404 |

The tests used isolated local PostgreSQL databases without inherited database or
vendor credentials. No production database, deployment or shared schema push was
used for these fixtures. Source removal did not drop retained business data.

## Test limits

Focused upload, charge, payment, notification, identity and migration tests
passed. The final full-suite run passed **2,501 tests** and reported the three
already-known failures in the Freeman host-reference boundary and retained
session-history tests. A storage-import interaction found during extraction
was fixed before that final run.

The browser check did not sign in, submit a real upload, perform a real payment,
cancel a real run or send vendor communications. Signed-in UI behavior was not
verified end-to-end. Existing owned behavior was moved rather than redesigned.

Databases older than core migration 1013 must first complete their upgrade with
the family installed, as described in the component README.
