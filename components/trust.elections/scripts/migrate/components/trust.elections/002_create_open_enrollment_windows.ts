import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

const COMPONENT_ID = "trust.elections";

/**
 * Retired: window creation now belongs to the component that offers this workflow.
 * Keep this historical migration registered so existing Trust Elections
 * migration state remains valid, but do not create the table for new
 * Trust Elections-only installations.
 */
async function up(): Promise<void> {}

const migration: Migration = {
  version: 2,
  name: "create_open_enrollment_windows",
  description:
    "Retired migration: window creation belongs to the workflow's owning component.",
  up,
};

registerComponentMigration(COMPONENT_ID, migration);

export default migration;
