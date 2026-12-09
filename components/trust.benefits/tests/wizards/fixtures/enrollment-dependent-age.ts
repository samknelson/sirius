import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../../../../../server/services/component/cache", async original => ({
  ...await original<typeof import("../../../../../server/services/component/cache")>(),
  isComponentEnabledSync: () => true,
}));
import { ADULT_ENROLLMENT_RELATIONSHIPS, CHILD_ENROLLMENT_RELATIONSHIPS } from "@shared/utils/enrollment-dependent-age";
import { lookupDependent } from "../../../server/plugins/wizards/enrollment/foundation";
import type { WizardPlugin } from "../../../../../server/plugins/wizards/types";

const options = vi.hoisted(() => new Map<string, { id: string; name: string }>());
vi.mock("../../../../../server/plugins/wizards/attachments", () => ({
  listWizardAttachments: async () => [{ id: "doc" }],
}));
// These pre-existing cases exercise the original staff-assisted add flow.
vi.mock("../../../../../server/services/access-policy-evaluator", () => ({
  checkAccessInline: async () => ({ granted: true }),
}));
vi.mock("../../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({
    get: async (type: string, id: string) => type === "worker-relation-type" ? options.get(id) : undefined,
  }),
  createUnifiedOptionsStorageImpl: () => ({
    get: async (type: string, id: string) => type === "worker-relation-type" ? options.get(id) : undefined,
  }),
}));

const names = [...CHILD_ENROLLMENT_RELATIONSHIPS, ...ADULT_ENROLLMENT_RELATIONSHIPS, "Unknown configured type"];
names.forEach((name, i) => options.set(`configured-${i}`, { id: `configured-${i}`, name }));
afterEach(() => vi.useRealTimers());

function fixture(matched = false, birthDate = "2000-06-15") {
  const worker = { id: "dependent", contactId: "contact" };
  const storage: any = {
    workers: {
      getWorkerBySSN: vi.fn(async () => matched ? worker : undefined),
      getWorker: vi.fn(async () => worker),
      createWorker: vi.fn(async () => worker), updateWorkerSSN: vi.fn(),
      updateWorkerContactBirthDate: vi.fn(), updateWorkerContactGender: vi.fn(),
    },
    contacts: { getContact: vi.fn(async () => ({ birthDate, displayName: "Fictional Dependent" })) },
    workerRelations: { searchWorkerRelations: vi.fn(async () => []), create: vi.fn(async () => ({ id: "relation" })), delete: vi.fn() },
    workerTrustElections: { checkDualCoverage: vi.fn(async () => []), getViewById: vi.fn(async () => undefined) },
  };
  const ctx: any = { storage, wizardId: "wizard", wizard: { status: "draft", data: {
    workerId: "subscriber", eventType: "birth", dependents: [], pendingDocument: { fileId: "doc", fileName: "birth.pdf" },
  } }, input: { action: "add", ssn: "123-45-6789", birthDate, given: "Fictional", family: "Dependent",
    relationTypeId: "configured-0", gender: "gender", documentFileId: "doc" } };
  const assertNoWrites = () => {
    for (const key of ["createWorker", "updateWorkerSSN", "updateWorkerContactBirthDate", "updateWorkerContactGender"]) {
      expect(storage.workers[key]).not.toHaveBeenCalled();
    }
    expect(storage.workerRelations.create).not.toHaveBeenCalled();
    expect(ctx.wizard.data.dependents).toEqual([]);
    expect(ctx.wizard.data.pendingDocument).toEqual({ fileId: "doc", fileName: "birth.pdf" });
  };
  return { ctx, storage, assertNoWrites };
}

export function dependentAgePluginChecks(plugins: WizardPlugin[]): void {
  describe.each(plugins)("authoritative dependent add: $id", plugin => {
    const step = plugin.steps?.find(step => step.id === "dependents")!;
    it.each([false, true])("refuses all disallowed and forged options before mutations (matched=%s)", async matched => {
      vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 5, 15, 12));
      for (const relationTypeId of ["configured-0", "configured-1", "configured-2", "configured-3", "configured-4",
        "configured-10", "forged-spouse", "", undefined]) {
        const { ctx, assertNoWrites } = fixture(matched);
        ctx.input = { ...ctx.input, relationTypeId, name: "Spouse", classification: "adult" };
        await expect(step.submit!(ctx)).rejects.toThrow();
        assertNoWrites();
      }
    });
    it.each([false, true])("permits each adult option at the cutoff (matched=%s)", async matched => {
      vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 5, 15, 12));
      for (let i = 5; i < 10; i++) {
        const { ctx, storage } = fixture(matched);
        ctx.input.relationTypeId = `configured-${i}`;
        const result = await step.submit!(ctx);
        expect(result.data?.dependents).toHaveLength(1);
        expect(storage.workers.createWorker).toHaveBeenCalledTimes(matched ? 0 : 1);
        expect(storage.workerRelations.create).toHaveBeenCalledWith(expect.objectContaining({
          worker1: "subscriber", worker2: "dependent", relationType: `configured-${i}`,
        }));
      }
    });
    it("permits all child options during the warning period, and under 25", async () => {
      vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 5, 14, 12));
      for (let i = 0; i < 5; i++) {
        for (const dob of ["2000-06-15", "2002-06-15"]) {
          const { ctx } = fixture(false, dob);
          ctx.input.relationTypeId = `configured-${i}`;
          expect((await step.submit!(ctx)).data?.dependents).toHaveLength(1);
        }
      }
    });
    it("rechecks DOB after lookup; rejects missing, impossible and future DOBs without writes", async () => {
      vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 5, 15, 12));
      for (const birthDate of ["2000-06-16", "2000-02-30", "2030-01-01", "", undefined]) {
        const { ctx, assertNoWrites } = fixture(true);
        ctx.wizard.data.dependentLookup = { status: "matched", workerId: "dependent" };
        ctx.input.birthDate = birthDate;
        ctx.input.relationTypeId = "configured-9";
        await expect(step.submit!(ctx)).rejects.toThrow();
        assertNoWrites();
      }
      const { ctx, storage } = fixture();
      await expect(lookupDependent(storage, ctx.input.ssn, "2000-02-30")).rejects.toThrow("real date");
      expect(storage.workers.getWorkerBySSN).not.toHaveBeenCalled();
    });
    it("preserves documents, duplicate detection, reuse and removal ownership", async () => {
      const { ctx, storage } = fixture(true, "2010-06-15");
      delete ctx.input.documentFileId;
      await expect(step.submit!(ctx)).rejects.toThrow("supporting document");
      ctx.input.documentFileId = "doc";
      ctx.wizard.data.dependents = [{ workerId: "dependent" }];
      await expect(step.submit!(ctx)).rejects.toThrow("already been added");
      ctx.wizard.data.dependents = [];
      storage.workerRelations.searchWorkerRelations.mockResolvedValue([{ id: "existing",
        worker1: "subscriber", worker2: "dependent", relationType: ctx.input.relationTypeId }]);
      const result = await step.submit!(ctx);
      expect(storage.workerRelations.create).not.toHaveBeenCalled();
      expect(result.data?.dependents).toMatchObject([{ createdByWizard: false, relationId: "existing" }]);
      ctx.wizard.data = { ...ctx.wizard.data, ...result.data };
      ctx.input = { action: "remove", relationId: "existing" };
      expect((await step.submit!(ctx)).data?.dependents).toEqual([]);
      expect(storage.workerRelations.delete).not.toHaveBeenCalled();
      ctx.wizard.data.dependents[0].createdByWizard = true;
      await step.submit!(ctx);
      expect(storage.workerRelations.delete).toHaveBeenCalledWith("existing");
    });
  });
}
