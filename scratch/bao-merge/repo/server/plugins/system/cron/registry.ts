import { logger } from "../../../logger";
import { PluginRegistry } from "../../_core";
import type { CronPlugin, CronManifestEntry, CronJobContext, CronJobResult } from "./types";

/**
 * Registry of cron plugins. Reuses the generic `PluginRegistry` scaffolding
 * (component gating, access-policy gating, manifest shaping) so cron jobs are
 * first-class plugins like every other kind. Metadata is nested under
 * `.metadata`, matching the charge / trust-eligibility convention. The manifest
 * entry also carries the per-job `configSchema`/`uiSchema` so the generic admin
 * Edit modal can render each job's type-specific settings form.
 */
export const cronPluginRegistry = new PluginRegistry<CronPlugin, CronManifestEntry>({
  kind: "cron",
  getMetadata: (p) => p.metadata,
  toManifestEntry: (p) => ({
    ...p.metadata,
    defaultSchedule: p.defaultSchedule,
    defaultEnabled: p.defaultEnabled,
    configSchema: p.configSchema,
    uiSchema: p.uiSchema,
    // Surface the derived-schedule trait so the generic admin UI can render
    // the Schedule envelope field read-only (the server derives + stores it).
    ...(p.deriveSchedule ? { derivedEnvelopeFields: ["schedule"] } : {}),
  }),
});

/** Self-registration helper used by each plugin file under `./plugins/`. */
export function registerCronPlugin(plugin: CronPlugin): void {
  cronPluginRegistry.register(plugin);
  logger.info(`Registered cron plugin: ${plugin.metadata.id}`, {
    service: "cron-registry",
  });
}

export function getCronPlugin(id: string): CronPlugin | undefined {
  return cronPluginRegistry.get(id);
}

/**
 * Execute a registered cron plugin and emit the standard success/failure log
 * lines (service `cron-<id>`), preserving the logging contract the legacy
 * `CronJobRegistry.execute` provided. The scheduler owns run-record bookkeeping
 * (`job_runs`); this helper only runs the plugin and logs its result.
 */
export async function executeCronPlugin(
  id: string,
  context: CronJobContext,
  assertExecutionOwned: () => void = () => {},
): Promise<CronJobResult> {
  const plugin = cronPluginRegistry.get(id);
  if (!plugin) {
    throw new Error(`Cron plugin "${id}" is not registered`);
  }

  const modePrefix = context.mode === "test" ? "[TEST] " : "";
  const serviceName = `cron-${id}`;

  try {
    assertExecutionOwned();
    const result = await plugin.execute(context);
    // A plugin finishing after local lease authority expired must not emit success.
    assertExecutionOwned();
    logger.info(`${modePrefix}${result.message}`, {
      service: serviceName,
      jobId: context.jobId,
      mode: context.mode,
      isManual: context.isManual,
      ...(result.metadata || {}),
    });
    return result;
  } catch (error) {
    logger.error(
      `${modePrefix}Job failed: ${error instanceof Error ? error.message : String(error)}`,
      {
        service: serviceName,
        jobId: context.jobId,
        mode: context.mode,
        isManual: context.isManual,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    throw error;
  }
}
