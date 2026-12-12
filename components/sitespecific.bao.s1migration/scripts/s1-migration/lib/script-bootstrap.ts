/**
 * Shared bootstrap for every storage-touching S1 migration script.
 *
 * Import this module FIRST in every `load-*`, `seed-*`, `repair-*`,
 * `verify-*`, `report-*`, `sync.ts`, and storage-touching `stage.ts` entry
 * point so standalone scripts boot the storage, component-startup, snapshot,
 * and alter-hook registries the same way `server/app-init.ts` does — without
 * starting HTTP, cron, websockets, or queues.
 *
 * Ordering invariants:
 *   1. Import the aggregate storage (`server/storage/database`) before any
 *      component-internal storage module so component `createStorage()` calls
 *      never run mid-evaluation of a leaf storage file.
 *   2. Run every component startup's `register()` and wire component gates.
 *   3. Close snapshot capture/entity registration, close `alterHooks` with the
 *      real component capability checks, and register the alter catalog.
 *   4. Load the component cache (unless running an import-only `--help` check
 *      or under a partial unit-test storage mock) so synchronous component
 *      gates (`isComponentEnabledSync`, `optionalComponentStorage`, sync alter
 *      hooks, entity-metadata gates) work immediately on the first storage call.
 */
import { storage } from "../../../../../server/storage/database";
import { alterHooks } from "@shared/alter";
import {
  registerComponentStartups,
  wireComponentGates,
  closeComponentRegistrations,
} from "../../../../../server/services/boot/component-registration";
import {
  isCacheInitialized,
  loadComponentCache,
} from "../../../../../server/services/component/cache";

export function isImportOnlyCheck(argv: readonly string[] = process.argv): boolean {
  return argv.includes("--help") || argv.includes("-h") || argv.includes("--check-import");
}

if (!alterHooks.isClosed()) {
  await registerComponentStartups();
  wireComponentGates();
  closeComponentRegistrations();
}

if (
  !isImportOnlyCheck() &&
  !isCacheInitialized() &&
  typeof storage?.variables?.getByName === "function"
) {
  await loadComponentCache();
}
