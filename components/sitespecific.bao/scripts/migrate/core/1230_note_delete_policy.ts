import { registerMigration, type Migration } from "../../../../../server/services/boot/migration-runner";
import componentMigration from "../components/sitespecific.bao/1149_note_delete_policy";

// Run the same guarded, idempotent upgrade for retained tables even when the
// component is already disabled. Re-enabling later may safely run it again.
const migration: Migration = {
  version: 1230,
  name: "bao_note_delete_policy",
  description: "Remove the unconditional linked-note deletion veto from retained BAO tables",
  up: componentMigration.up,
};
registerMigration(migration);
export default migration;
