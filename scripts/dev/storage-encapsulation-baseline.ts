/**
 * Shrink-only baseline for the `storage-encapsulation` architecture-lint rule
 * (scripts/dev/check-storage-encapsulation.ts).
 *
 * Each entry is a server file that already built database queries outside the
 * storage layer when the rule was tightened to catch drizzle-orm operators,
 * `getClient`, `db` imports and schema-table imports. A listed file is not
 * reported. Do NOT add entries: new query code belongs in a storage method.
 *
 * The rule fails when an entry's file no longer exists or no longer violates,
 * so when you move a file's queries into storage, delete its entry here.
 *
 * Key: repo-relative path. Value: why the file is still here / what to move.
 */
export const STORAGE_ENCAPSULATION_BASELINE: Record<string, string> = {
  // Owner-approved: oneoffs intentionally support direct database reads/writes,
  // including the runner's bookkeeping and explicit read-write client contract.
  // These existing exceptions are not storage-encapsulation cleanup targets.
  'server/plugins/system/oneoff/runner.ts': 'intentional oneoff job_runs reads/writes via db/getClient + drizzle operators',
  'server/modules/system/oneoff.ts': 'intentional oneoff module database access',
  'server/plugins/system/oneoff/plugins/test.ts': 'intentional oneoff direct SQL through its database-access contract',

  // Quicksearch shared SQL helpers: sql`` fragments shared by quicksearch
  // plugins; shared infra without its own needsReadOnlyDb flag.
  'server/plugins/quicksearch/sql.ts': 'quicksearch shared sql`` helpers outside storage',

  // Route registration: uses the sql`` template directly.
  'server/routes.ts': 'routes.ts imports sql from drizzle-orm',

  // Boot / schema infrastructure that drives DDL or pool lifecycle.
  'server/services/component/schema-push.ts': 'component schema push compiles DDL with PgDialect over the schema namespace',
  'server/services/maintenance-mode.ts': 'maintenance mode registers a pool checkout initializer on the db module',
  'server/services/restart-control.ts': 'restart control dynamically imports the pool to drain it',

  // bao-stg merge: BAO code merged in place, to be extracted later. These
  // entries leave with that extraction; nothing new may join them.
  // S1 migration oneoff steps: same owner-approved oneoff exception as the
  // runner above (oneoffs intentionally reach the database directly).
  'server/plugins/system/oneoff/plugins/s1-migration/elections.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/eligibility-exemptions.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/employer-wizards.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/entity-notes.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/index.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/payments.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/routes.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/sirius-id-ownership.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/users.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/wmb-events.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/worker-hours.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/plugins/system/oneoff/plugins/s1-migration/workers.ts': 'BAO S1 migration oneoff step; intentional oneoff direct database access',
  'server/services/app-write-fence.ts': 'Cross-process write fencing owns a separate infrastructure pool for synchronization locks',
  // BAO features that still build their queries outside storage.
  'server/plugins/wizards/plugins/bao-care-incentives.ts': 'BAO care-incentives wizard queries via getClient + drizzle; move into storage during BAO extraction',
  'server/services/bao-member-status-scan.ts': 'BAO member-status scan queries via getClient + drizzle; move into storage during BAO extraction',
  'server/modules/ledger/payment-type-correction.ts': 'BAO payment-type correction route queries ledger tables directly; move into storage.ledger',
  'server/modules/ledger/payment-type-option-validation.ts': 'BAO payment-type option validation reads ledger payments directly; move into storage.ledger',
  // Report the boot-resolved database target (driver/host/name, no credentials).
  'server/modules/system/system-info.ts': 'reads databaseSourceInfo (boot-resolved connection description) from the db module; no queries',
  'server/plugins/system/status/plugins/database-connection.ts': 'reads databaseSourceInfo (boot-resolved connection description) from the db module and runs a SELECT 1 probe',

};
