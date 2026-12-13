/**
 * Memory telemetry, OOM/SIGKILL failure formatting, and 75% task-memory
 * warning helpers for the S1 sync orchestrator (`sync.ts`).
 *
 * Pure helpers (except `resolveEcsTaskMemoryMb`, which queries the ECS v4
 * task-metadata endpoint when `ECS_CONTAINER_METADATA_URI_V4` is injected by
 * the platform).
 */
import { getPlatformEnvironmentVariable } from "../../../../../server/config/env-registry";
import { fetchEcsMetadata } from "../../../../../server/services/container-facts";

/** Non-failing warning threshold: warn when a loader's peak RSS exceeds 75% of task memory. */
export const MEMORY_WARNING_THRESHOLD = 0.75;

export interface LoaderMemoryWarning {
  stepId: string;
  peakRssMb: number;
  taskMemoryMb: number;
  pctOfTaskMemory: number;
  message: string;
}

/**
 * Fetch the ECS task memory limit (MiB) once at `sync.ts` startup via
 * `ECS_CONTAINER_METADATA_URI_V4` → `Limits.Memory`. Returns `null` when not
 * running on ECS or when the metadata endpoint is unreachable. Never throws.
 */
export async function resolveEcsTaskMemoryMb(
  fetchMetadata: typeof fetchEcsMetadata = fetchEcsMetadata,
): Promise<number | null> {
  const uri = getPlatformEnvironmentVariable("ECS_CONTAINER_METADATA_URI_V4");
  if (!uri) return null;
  try {
    const lookup = await fetchMetadata(uri);
    if (
      lookup.reachable &&
      typeof lookup.metadata?.memoryLimitMb === "number" &&
      Number.isFinite(lookup.metadata.memoryLimitMb) &&
      lookup.metadata.memoryLimitMb > 0
    ) {
      return lookup.metadata.memoryLimitMb;
    }
    return null;
  } catch {
    return null;
  }
}

/** True when a child process exited with code 137 or was terminated by SIGKILL. */
export function isOomKillExit(
  exitCode: number,
  signal: NodeJS.Signals | string | null | undefined,
): boolean {
  return exitCode === 137 || signal === "SIGKILL";
}

/**
 * Format a non-zero child process termination for the sync report and logs.
 * Exit 137 or SIGKILL is named explicitly as a likely OOM kill with the ECS
 * task memory limit (or `unknown` when unavailable).
 */
export function formatChildProcessFailure(
  exitCode: number,
  signal: NodeJS.Signals | string | null | undefined,
  taskMemoryMb: number | null | undefined,
): string {
  if (isOomKillExit(exitCode, signal)) {
    const limitLabel =
      typeof taskMemoryMb === "number" &&
      Number.isFinite(taskMemoryMb) &&
      taskMemoryMb > 0
        ? `${taskMemoryMb} MB`
        : "unknown";
    return `killed (likely out of memory; task memory ${limitLabel})`;
  }
  if (signal) {
    return `killed by signal ${signal} (exit ${exitCode})`;
  }
  return `process exit ${exitCode}`;
}

/**
 * Evaluate whether a fleet loader's peak RSS exceeded 75% of the ECS task
 * memory limit. Returns a non-failing warning record when exceeded, else null.
 */
export function evaluateLoaderMemoryWarning(
  stepId: string,
  peakRssMb: number | null | undefined,
  taskMemoryMb: number | null | undefined,
): LoaderMemoryWarning | null {
  if (
    typeof peakRssMb !== "number" ||
    !Number.isFinite(peakRssMb) ||
    peakRssMb < 0 ||
    typeof taskMemoryMb !== "number" ||
    !Number.isFinite(taskMemoryMb) ||
    taskMemoryMb <= 0
  ) {
    return null;
  }
  if (peakRssMb <= taskMemoryMb * MEMORY_WARNING_THRESHOLD) {
    return null;
  }
  const pctOfTaskMemory = Math.round((peakRssMb / taskMemoryMb) * 1000) / 10;
  return {
    stepId,
    peakRssMb,
    taskMemoryMb,
    pctOfTaskMemory,
    message: `${stepId}: peak RSS ${peakRssMb} MB exceeded 75% of task memory (${taskMemoryMb} MB, ${pctOfTaskMemory}%)`,
  };
}
