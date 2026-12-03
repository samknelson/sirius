import { getEnvironmentVariable } from "../../../config/env-registry";

export const CRON_EXECUTION_ENV = "CRON_EXECUTION";

export interface CronExecutionPolicy {
  allowed: boolean;
  configuredValue: "enabled" | "disabled" | "missing" | "invalid";
  reason: string;
  requiresRestartAfterDatabaseRefresh: boolean;
}

/**
 * The one authority for whether this process may execute cron work.
 *
 * Cron runs by default. `CRON_EXECUTION=disabled` (from the deployment
 * environment or an override) suppresses all execution while leaving the
 * enabled job configurations in place; any other value fails closed.
 */
export function getCronExecutionPolicy(): CronExecutionPolicy {
  const raw = getEnvironmentVariable(CRON_EXECUTION_ENV)?.trim().toLowerCase();

  if (raw === undefined || raw === "") {
    return {
      allowed: true,
      configuredValue: "missing",
      reason: "Cron execution is enabled by default because CRON_EXECUTION is not set.",
      requiresRestartAfterDatabaseRefresh: true,
    };
  }

  if (raw === "enabled") {
    return {
      allowed: true,
      configuredValue: "enabled",
      reason: "Cron execution is enabled for this deployment.",
      requiresRestartAfterDatabaseRefresh: true,
    };
  }

  if (raw === "disabled") {
    return {
      allowed: false,
      configuredValue: "disabled",
      reason:
        "Cron configurations remain enabled in the database, but execution is suppressed for this deployment.",
      requiresRestartAfterDatabaseRefresh: true,
    };
  }

  return {
    allowed: false,
    configuredValue: "invalid",
    reason: "Cron execution is suppressed because CRON_EXECUTION must be exactly enabled or disabled.",
    requiresRestartAfterDatabaseRefresh: true,
  };
}

export class CronExecutionSuppressedError extends Error {
  readonly code = "CRON_EXECUTION_SUPPRESSED";
  readonly status = 409;

  constructor(readonly policy: CronExecutionPolicy = getCronExecutionPolicy()) {
    super(policy.reason);
    this.name = "CronExecutionSuppressedError";
  }
}

export function assertCronExecutionAllowed(): CronExecutionPolicy {
  const policy = getCronExecutionPolicy();
  if (!policy.allowed) throw new CronExecutionSuppressedError(policy);
  return policy;
}