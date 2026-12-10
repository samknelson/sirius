import { describe, expect, it, vi } from "vitest";
import { storage } from "../../../../server/storage";
import { databaseSourceInfo } from "../../../../server/storage/db";

// Exercise the real owner-supplied SQL policy, without loading vendor runners.
vi.mock("../../../../server/plugins/wizards/registry", async () => {
  const { ediWizardMutationPolicy } = await import("../../server/storage/wizard-policy");
  return { wizardPluginRegistry: {
    list: () => [{ id: "trust_provider_edi", mutationPolicy: ediWizardMutationPolicy }],
    isEnabledSync: () => true,
  } };
});

describe.skipIf(String(databaseSourceInfo.source) !== "isolated-test")("EDI run progress (database)", () => {
  it("fences EDI parameter saves against admission, active generation and terminal races", async () => {
    const wizard = await storage.wizards.create({
      type: "trust_provider_edi", status: "draft", data: { input: { mode: "T" } },
    });
    try {
      const [saved, started] = await Promise.all([
        storage.wizards.update(wizard.id, { data: { input: { mode: "P" } } }, wizard.type, wizard.data),
        storage.wizards.writeStepProgress(wizard.id, "run", "generation", { status: "in_progress" },
          true, {}, undefined, undefined, wizard.type, "safe-retry", wizard.data),
      ]);
      expect(Boolean(saved) !== Boolean(started)).toBe(true);
      if (!started) {
        const fresh = (await storage.wizards.getById(wizard.id))!;
        await storage.wizards.writeStepProgress(wizard.id, "run", "generation", { status: "in_progress" },
          true, {}, undefined, undefined, wizard.type, "safe-retry", fresh.data);
      }
      const active = (await storage.wizards.getById(wizard.id))!;
      expect(await storage.wizards.update(wizard.id, { data: {} }, wizard.type, active.data)).toBeUndefined();
      expect(await storage.wizards.update(wizard.id, { currentStep: "params" }, wizard.type)).toBeDefined();
      await storage.wizards.writeStepProgress(wizard.id, "run", "generation", { status: "completed" },
        false, { reportMeta: { generatedAt: "fixture", recordCount: 1 } });
      expect(await storage.wizards.update(wizard.id, { data: {} }, wizard.type, active.data)).toBeUndefined();
      const completed = (await storage.wizards.getById(wizard.id))!;
      expect(await storage.wizards.update(wizard.id, { data: { input: { mode: "T" }, reportMeta: null } },
        wizard.type, completed.data)).toBeDefined();
    } finally {
      await storage.wizards.delete(wizard.id);
    }
  });

  it("excludes coverage, generation and settings atomically and fences stale review publication", async () => {
    const wizard = await storage.wizards.create({
      type: "trust_provider_edi", status: "draft", data: { input: { fixture: true }, progress: { coverage: null, run: null } },
    });
    const admit = async (step: string, runId: string, data?: unknown) =>
      storage.wizards.writeStepProgress(wizard.id, step, runId, { status: "in_progress" },
        true, {}, undefined, undefined, wizard.type, "safe-retry", data);
    try {
      const [coverage, generation] = await Promise.all([
        admit("coverage", "check", wizard.data), admit("run", "generate", wizard.data),
      ]);
      expect(Boolean(coverage) !== Boolean(generation)).toBe(true);
      const winner = coverage ? "coverage" : "run";
      const runId = coverage ? "check" : "generate";
      expect(await storage.wizards.update(wizard.id, { data: {} }, wizard.type)).toBeUndefined();
      expect(await storage.wizards.mergeData(wizard.id, { input: {} })).toBeUndefined();
      expect(await storage.wizards.delete(wizard.id)).toBe(false);
      expect(await admit("coverage", "duplicate")).toBeUndefined();
      await storage.wizards.writeStepProgress(wizard.id, winner, runId, { status: "completed" });
      const old = (await storage.wizards.getById(wizard.id))!;
      expect(await admit("coverage", "new-check", old.data)).toBeDefined();
      expect(await storage.wizards.writeStepProgress(wizard.id, winner, runId,
        { status: "completed" }, false, { coverageSnapshot: { fingerprint: "late" } })).toBeUndefined();
      await storage.wizards.writeStepProgress(wizard.id, "coverage", "new-check",
        { status: "completed" }, false, {
          coverageSnapshot: { fingerprint: "current" }, coverageDecisions: ["private"],
          reportMeta: { coverageDecisions: ["private"], recordCount: 1 },
        });
      expect((await storage.wizards.getById(wizard.id))?.data).toMatchObject({ coverageSnapshot: { fingerprint: "current" } });
      const progress = (await storage.wizards.getById(wizard.id, true))?.data;
      expect(progress).not.toHaveProperty("coverageSnapshot");
      expect(progress).not.toHaveProperty("coverageDecisions");
      expect(progress).not.toHaveProperty("reportMeta.coverageDecisions");
      expect(progress).toHaveProperty("reportMeta.recordCount", 1);
      expect(await admit("run", "stale-input", old.data)).toBeUndefined();
    } finally {
      const saved = (await storage.wizards.getById(wizard.id))?.data as any;
      for (const step of ["coverage", "run"]) if (saved?.progress?.[step]?.status === "in_progress")
        await storage.wizards.writeStepProgress(wizard.id, step, saved.progress[step].runId, { status: "failed" });
      await storage.wizards.delete(wizard.id);
    }
  });
});
