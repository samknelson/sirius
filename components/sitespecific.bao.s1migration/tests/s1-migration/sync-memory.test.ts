import { afterEach, describe, expect, it, vi } from "vitest";
import { buildLoaderResult, emptySummary } from "../../scripts/s1-migration/lib/sync";
import {
  evaluateLoaderMemoryWarning,
  formatChildProcessFailure,
  isOomKillExit,
  MEMORY_WARNING_THRESHOLD,
  resolveEcsTaskMemoryMb,
} from "../../scripts/s1-migration/lib/sync-memory";
import { fetchEcsMetadata } from "../../../../server/services/container-facts";

describe("S1 loader memory telemetry and sync OOM/warning helpers", () => {
  const originalFetch = globalThis.fetch;
  const originalEcsUri = process.env.ECS_CONTAINER_METADATA_URI_V4;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalEcsUri === undefined) {
      delete process.env.ECS_CONTAINER_METADATA_URI_V4;
    } else {
      process.env.ECS_CONTAINER_METADATA_URI_V4 = originalEcsUri;
    }
  });

  describe("buildLoaderResult runtime.memory", () => {
    it("captures peakRssMb, raw maxRssKb, and process.memoryUsage() in runtime.memory", () => {
      const result = buildLoaderResult({
        loader: "t3t1-contacts-workers",
        logicVersion: 5,
        dryRun: true,
        forceReconcile: false,
        summary: emptySummary(),
        verifyFailures: 0,
      });

      const mem = result.runtime.memory;
      expect(mem).toBeDefined();
      expect(typeof mem.maxRssKb).toBe("number");
      expect(mem.maxRssKb).toBeGreaterThan(0);
      expect(mem.peakRssMb).toBe(Math.round((mem.maxRssKb / 1024) * 10) / 10);
      expect(mem.memoryUsage.rss).toBeGreaterThan(0);
      expect(mem.memoryUsage.heapTotal).toBeGreaterThan(0);
      expect(mem.memoryUsage.heapUsed).toBeGreaterThan(0);
      expect(Number.isFinite(mem.memoryUsage.external)).toBe(true);
      expect(Number.isFinite(mem.memoryUsage.arrayBuffers)).toBe(true);
    });
  });

  describe("OOM / SIGKILL failure formatting", () => {
    it("names exit 137 as likely OOM with ECS task memory when available", () => {
      expect(isOomKillExit(137, null)).toBe(true);
      expect(formatChildProcessFailure(137, null, 2048)).toBe(
        "killed (likely out of memory; task memory 2048 MB)",
      );
    });

    it("names SIGKILL as likely OOM with ECS task memory when available", () => {
      expect(isOomKillExit(1, "SIGKILL")).toBe(true);
      expect(formatChildProcessFailure(1, "SIGKILL", 4096)).toBe(
        "killed (likely out of memory; task memory 4096 MB)",
      );
    });

    it("falls back to task memory unknown when ECS task memory is unavailable", () => {
      expect(formatChildProcessFailure(137, null, null)).toBe(
        "killed (likely out of memory; task memory unknown)",
      );
      expect(formatChildProcessFailure(137, "SIGKILL", undefined)).toBe(
        "killed (likely out of memory; task memory unknown)",
      );
    });

    it("formats ordinary non-zero exits and other signals without blaming OOM", () => {
      expect(isOomKillExit(1, null)).toBe(false);
      expect(formatChildProcessFailure(1, null, 2048)).toBe("process exit 1");
      expect(formatChildProcessFailure(1, "SIGTERM", 2048)).toBe(
        "killed by signal SIGTERM (exit 1)",
      );
    });
  });

  describe("75% peak RSS warning threshold", () => {
    it("returns null at or below 75% of task memory", () => {
      expect(MEMORY_WARNING_THRESHOLD).toBe(0.75);
      expect(evaluateLoaderMemoryWarning("contacts-workers", 1000, 2048)).toBeNull();
      expect(evaluateLoaderMemoryWarning("contacts-workers", 1536, 2048)).toBeNull();
    });

    it("returns a non-failing warning when peakRssMb exceeds 75% of task memory", () => {
      const warning = evaluateLoaderMemoryWarning("contacts-workers", 1600, 2048);
      expect(warning).not.toBeNull();
      expect(warning!.stepId).toBe("contacts-workers");
      expect(warning!.peakRssMb).toBe(1600);
      expect(warning!.taskMemoryMb).toBe(2048);
      expect(warning!.pctOfTaskMemory).toBe(78.1);
      expect(warning!.message).toContain("contacts-workers");
      expect(warning!.message).toContain("1600 MB");
      expect(warning!.message).toContain("2048 MB");
    });

    it("returns null when taskMemoryMb or peakRssMb is unavailable", () => {
      expect(evaluateLoaderMemoryWarning("contacts-workers", 1800, null)).toBeNull();
      expect(evaluateLoaderMemoryWarning("contacts-workers", null, 2048)).toBeNull();
      expect(evaluateLoaderMemoryWarning("contacts-workers", 1800, 0)).toBeNull();
    });
  });

  describe("ECS task metadata Limits.Memory", () => {
    it("extracts Limits.Memory as memoryLimitMb from the ECS v4 task metadata document", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        type: "basic",
        json: async () => ({
          Cluster: "bao-prod",
          Family: "bao-s1-sync",
          Limits: { CPU: 1, Memory: 2048 },
        }),
      }) as unknown as typeof fetch;

      const lookup = await fetchEcsMetadata("http://169.254.170.2/v4/abc123");
      expect(lookup.reachable).toBe(true);
      expect(lookup.metadata?.memoryLimitMb).toBe(2048);
    });

    it("resolveEcsTaskMemoryMb reads ECS_CONTAINER_METADATA_URI_V4 and degrades to null when unset", async () => {
      delete process.env.ECS_CONTAINER_METADATA_URI_V4;
      expect(await resolveEcsTaskMemoryMb()).toBeNull();

      process.env.ECS_CONTAINER_METADATA_URI_V4 = "http://169.254.170.2/v4/test";
      const limit = await resolveEcsTaskMemoryMb(async () => ({
        reachable: true,
        metadata: { memoryLimitMb: 2048 },
      }));
      expect(limit).toBe(2048);

      const unreachable = await resolveEcsTaskMemoryMb(async () => ({
        reachable: false,
        reason: "timeout",
      }));
      expect(unreachable).toBeNull();
    });
  });
});
