import { storage } from "../../../server/storage";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

/**
 * One time: turn on the new "worker" and "employer" components, whose screens
 * every existing site already had. New sites get them from `enabledByDefault`.
 */
async function up(): Promise<void> {
  const enabled = { worker: true, employer: true };
  const existing = await storage.variables.getByName("components");
  if (existing) {
    await storage.variables.update(existing.id, { value: { ...(existing.value as Record<string, boolean>), ...enabled } });
  } else {
    await storage.variables.create({ name: "components", value: enabled });
  }
}

const migration: Migration = {
  version: 1238,
  name: "enable_worker_employer",
  description: "Enable the worker and employer components on existing sites",
  up,
};

registerMigration(migration);

export default migration;
