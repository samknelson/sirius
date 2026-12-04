import { afterEach, beforeEach, describe, expect, it } from "vitest";
// Import storage first to avoid the wizard registry initialization cycle.
import { storage } from "../../server/storage";
import { databaseSourceInfo } from "../../server/storage/db";

// Opt in through vitest.wizard-isolated.config.ts; never write application data.
describe.skipIf(String(databaseSourceInfo.source) !== "isolated-test")("wizard run progress (database)", () => {
  let wizardId: string;

  beforeEach(async () => {
    wizardId = (await storage.wizards.create({
      type: "example_feed", status: "draft", currentStep: "validate",
      data: { columnMapping: {} },
    })).id;
  });

  afterEach(async () => {
    await storage.wizards.delete(wizardId);
  });

  it("refuses competing starts, preserves results despite delayed progress, and commits terminal status atomically", async () => {
    const now = new Date().toISOString();
    const [first, competing] = await Promise.all([
      storage.wizards.writeStepProgress(wizardId, "validate", "first",
        { status: "in_progress", heartbeatAt: now }, true),
      storage.wizards.writeStepProgress(wizardId, "validate", "competing",
        { status: "in_progress", heartbeatAt: now }, true),
    ]);
    const winner = first ? "first" : "competing";
    expect(!!first !== !!competing).toBe(true);
    const loser = first ? "competing" : "first";
    expect(await storage.wizards.writeStepProgress(wizardId, "validate", loser,
      { percentComplete: 90 })).toBeUndefined();

    await storage.wizards.mergeData(wizardId, { validationResults: { totalRows: 2000, invalidRows: 0 } });
    await storage.wizards.writeStepProgress(wizardId, "validate", winner,
      { status: "completed", percentComplete: 100 }, false, { result: "saved" }, "complete");
    expect(await storage.wizards.writeStepProgress(wizardId, "validate", winner,
      { status: "in_progress", percentComplete: 25 })).toBeUndefined();
    const persisted = await storage.wizards.getById(wizardId);
    expect(persisted?.status).toBe("complete");
    expect((persisted?.data as any).progress.validate.status).toBe("completed");
    expect((persisted?.data as any).validationResults.totalRows).toBe(2000);
    expect((persisted?.data as any).result).toBe("saved");
  });

  it("keeps retry and expired-lease alternatives inside the requested row fence", async () => {
    const unrelated = await storage.wizards.create({
      type: "other_feed", status: "draft",
      data: { progress: {
        run: { status: "completed", runId: "unrelated-run" },
        validate: { status: "in_progress", runId: "unrelated-validation",
          heartbeatAt: new Date(Date.now() - 3 * 60_000).toISOString() },
      } },
    });
    try {
      for (const [step, policy] of [
        ["run", "safe-retry"], ["validate", "validation-lease"],
      ] as const) {
        expect(await storage.wizards.writeStepProgress(wizardId, step, `requested-${step}`,
          { status: "in_progress" }, true, {}, undefined, undefined, "example_feed", policy)).toBeDefined();
        expect((await storage.wizards.getById(unrelated.id))?.data).toEqual(unrelated.data);
      }
    } finally {
      await storage.wizards.delete(unrelated.id);
    }
  });

  it("recovers an abandoned run after lease expiry and ignores its late writes", async () => {
    const expired = new Date(Date.now() - 3 * 60_000).toISOString();
    await storage.wizards.writeStepProgress(wizardId, "validate", "abandoned",
      { status: "in_progress", heartbeatAt: expired, startedAt: expired }, true, {}, undefined, undefined,
      "example_feed", "validation-lease");
    const fresh = await storage.wizards.writeStepProgress(wizardId, "validate", "restarted",
      { status: "in_progress", heartbeatAt: new Date().toISOString(), percentComplete: 0 }, true, {}, undefined, undefined,
      "example_feed", "validation-lease");
    expect(fresh).toBeDefined();
    expect(await storage.wizards.writeStepProgress(wizardId, "validate", "abandoned",
      { status: "completed" })).toBeUndefined();
    expect(await storage.wizards.mergeData(wizardId,
      { validationResults: { totalRows: 1 } }, "validate", "abandoned")).toBeUndefined();
    expect(await storage.wizards.mergeData(wizardId,
      { validationResults: { totalRows: 2 } }, "validate", "restarted")).toBeDefined();
    await storage.wizards.writeStepProgress(wizardId, "validate", "restarted",
      { status: "failed", error: "Source file unavailable" });
    const refreshed = await storage.wizards.getById(wizardId);
    expect((refreshed?.data as any).progress.validate.status).toBe("failed");
    expect((refreshed?.data as any).progress.validate.error).toBe("Source file unavailable");
    expect((refreshed?.data as any).validationResults.totalRows).toBe(2);
  });

  it("serializes an untouched-draft type change against the first progress write", async () => {
    const fresh = await storage.wizards.create({
      type: "example_feed", status: "draft", currentStep: null, data: {},
    });
    const [changed, started] = await Promise.all([
      storage.wizards.update(fresh.id, { type: "other_feed" }, "example_feed"),
      storage.wizards.writeStepProgress(
        fresh.id, "validate", "first-run", { status: "in_progress" }, true,
        {}, undefined, undefined, "example_feed", "initial",
      ),
    ]);
    expect(Boolean(changed) !== Boolean(started)).toBe(true);
    const saved = await storage.wizards.getById(fresh.id);
    if (started) {
      expect(saved?.type).toBe("example_feed");
      expect((saved?.data as any).progress.validate.runId).toBe("first-run");
    } else {
      expect(saved?.type).toBe("other_feed");
      expect((saved?.data as any).progress).toBeUndefined();
    }
    await storage.wizards.delete(fresh.id);
  });

  it("refuses storage-level retyping after progress or side-effect output exists", async () => {
    const wizard = await storage.wizards.create({
      type: "example_feed", status: "draft", currentStep: null,
      data: { progress: { validate: { status: "completed" } } },
    });
    expect(await storage.wizards.update(wizard.id, { type: "other_feed" })).toBeUndefined();
    expect((await storage.wizards.getById(wizard.id))?.type).toBe("example_feed");
    await storage.wizards.delete(wizard.id);
  });

  it("does not mark a run completed when its terminal payload cannot be saved", async () => {
    await storage.wizards.writeStepProgress(wizardId, "validate", "run",
      { status: "in_progress", heartbeatAt: new Date().toISOString() }, true);
    await expect(storage.wizards.writeStepProgress(wizardId, "validate", "run",
      { status: "completed" }, false, { badPayload: BigInt(1) }, "complete")).rejects.toThrow();
    let saved = await storage.wizards.getById(wizardId);
    expect(saved?.status).toBe("draft");
    expect((saved?.data as any).progress.validate.status).toBe("in_progress");
    await storage.wizards.writeStepProgress(wizardId, "validate", "run",
      { status: "failed", error: "Could not save validation results" });
    saved = await storage.wizards.getById(wizardId);
    expect((saved?.data as any).progress.validate.status).toBe("failed");
  });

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
      // Navigation must remain usable without replacing run data.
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
      const started = await admit("coverage", "new-check", old.data);
      expect(started).toBeDefined();
      expect(await storage.wizards.writeStepProgress(wizard.id, winner, runId,
        { status: "completed" }, false, { coverageSnapshot: { fingerprint: "late" } })).toBeUndefined();
      await storage.wizards.writeStepProgress(wizard.id, "coverage", "new-check",
        { status: "completed" }, false, { coverageSnapshot: { fingerprint: "current" } });
      expect((await storage.wizards.getById(wizard.id))?.data).toMatchObject({ coverageSnapshot: { fingerprint: "current" } });
      expect((await storage.wizards.getById(wizard.id, true))?.data).not.toHaveProperty("coverageSnapshot");
      expect(await admit("run", "stale-input", old.data)).toBeUndefined();
    } finally {
      const saved = (await storage.wizards.getById(wizard.id))?.data as any;
      for (const step of ["coverage", "run"]) if (saved?.progress?.[step]?.status === "in_progress")
        await storage.wizards.writeStepProgress(wizard.id, step, saved.progress[step].runId, { status: "failed" });
      await storage.wizards.delete(wizard.id);
    }
  });
});