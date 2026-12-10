import { afterEach, describe, expect, it, vi } from "vitest";
import { storage } from "../../server/storage";
import { baoMonthlyHoursCorrection } from "../../components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours";
import {
  baoMonthlyHoursCorrectionPlugin,
  baoMonthlyHoursPlugin,
  prepareBaoDataUpdate,
} from "../../components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours";
import { WITHHOLDING_NOT_COLLECTED_REFUSAL } from "../../shared/s1-imported-upload";
import { CORRECTION_REQUIRES_COMPLETED_MONTHLY } from "../../components/sitespecific.bao/shared/wizard-process-lifecycle";

/**
 * Corrections are their own wizard type: created only against a completed
 * monthly upload (any number per month), never collecting withholding.
 */
const launch = { year: 2026, month: 11, confirmCorrectionFile: true };
const completedOriginal = { id: "original", type: "bao_monthly_hours", status: "completed" };

function fakeStorage(completed: unknown) {
  const created: any[] = [];
  return {
    created,
    storage: { wizards: {
      findCompletedMonthlyWizardForPeriod: vi.fn(async () => completed),
      findMonthlyWizardsForPeriod: vi.fn(async (_e: string, _y: number, _m: number, type: string) =>
        type === "bao_monthly_hours" ? [completedOriginal] : created),
      createMonthlyWizard: vi.fn(async (params: any) => {
        const wizard = { id: `correction-${created.length + 1}`, ...params.wizard };
        created.push(wizard);
        return wizard;
      }),
    } },
  };
}
const createCorrection = (s: any, data: any = { launchArguments: launch }) =>
  baoMonthlyHoursCorrectionPlugin.create!({
    input: { type: "bao_monthly_hours_correction", entityId: "employer-a", data }, storage: s,
  } as any) as Promise<any>;
const mapStep = baoMonthlyHoursCorrectionPlugin.steps.find(s => s.id === "map")!;
const mapping = (withWithholding: boolean) => Object.fromEntries(
  ["ssn", "firstName", "lastName", "dateOfBirth", "employmentStatus", "numberOfHours", "phoneNumber",
    "addressLine1", "city", "state", "postalCode", ...(withWithholding ? ["withholdingAmount"] : [])]
    .map((id, i) => [id, `col_${i}`]));

afterEach(() => vi.restoreAllMocks());

describe("creating a correction", () => {
  it("is refused unless the monthly upload for that month is completed", async () => {
    const { storage: s, created } = fakeStorage(undefined);
    expect(await createCorrection(s)).toEqual({ error: CORRECTION_REQUIRES_COMPLETED_MONTHLY, status: 400 });
    expect(created).toHaveLength(0);
  });

  it("requires the correction-file confirmation", async () => {
    const { storage: s } = fakeStorage(completedOriginal);
    const result = await createCorrection(s, { launchArguments: { year: 2026, month: 11 } });
    expect(result.status).toBe(400);
  });

  it("is accepted with a completed monthly upload, links it, and allows any number", async () => {
    const { storage: s, created } = fakeStorage(completedOriginal);
    for (let i = 0; i < 3; i++) {
      const result = await createCorrection(s, { launchArguments: launch, withholdingEnabled: true, correctsWizardId: "forged" });
      expect(result.error).toBeUndefined();
      expect(result.wizard.data).toEqual({ launchArguments: launch, correctsWizardId: "original" });
    }
    expect(created).toHaveLength(3);
    expect(s.wizards.createMonthlyWizard).toHaveBeenLastCalledWith(
      expect.objectContaining({ employerId: "employer-a", year: 2026, month: 11 }));
  });

  it("still refuses a second monthly upload for the month", async () => {
    const { storage: s } = fakeStorage(completedOriginal);
    const result: any = await baoMonthlyHoursPlugin.create!({
      input: { type: "bao_monthly_hours", entityId: "employer-a", data: { launchArguments: launch } }, storage: s,
    } as any);
    expect(result.status).toBe(400);
    expect(s.wizards.createMonthlyWizard).not.toHaveBeenCalled();
  });

  it("keeps the link to the original fixed through PATCH", () => {
    const existing = { id: "c", type: "bao_monthly_hours_correction", data: { correctsWizardId: "original" } };
    const result: any = prepareBaoDataUpdate({ existing, incoming: { correctsWizardId: "other" },
      merged: { correctsWizardId: "other" } } as any);
    expect(result.data.correctsWizardId).toBe("original");
  });
});

describe("correction fields and withholding", () => {
  const wizard = { id: "c", type: "bao_monthly_hours_correction", currentStep: "map", data: { correctsWizardId: "original" } };

  it("has no withholding field", async () => {
    expect(baoMonthlyHoursCorrectionPlugin.getFields!().some((f: any) => f.id === "withholdingAmount")).toBe(false);
    const data: any = await mapStep.getData!({ wizard, wizardId: wizard.id } as any);
    expect(data.fields.some((f: any) => f.id === "withholdingAmount")).toBe(false);
    // Even a correction carrying a stale withholding flag never collects it.
    expect(baoMonthlyHoursCorrection.collectsWithholding({ withholdingEnabled: true })).toBe(false);
  });

  it("refuses a withholding mapping through the step and PATCH", async () => {
    const ctx = (columnMapping: Record<string, string>) =>
      ({ wizard, wizardId: wizard.id, input: { columnMapping, mode: "create" } } as any);
    expect(() => mapStep.submit!(ctx(mapping(true)))).toThrow(WITHHOLDING_NOT_COLLECTED_REFUSAL);
    expect(await mapStep.submit!(ctx(mapping(false)))).toMatchObject({ data: { columnMapping: mapping(false) } });
    expect(prepareBaoDataUpdate({ existing: wizard, incoming: { columnMapping: mapping(true) },
      merged: { ...wizard.data, columnMapping: mapping(true) } } as any))
      .toEqual({ error: WITHHOLDING_NOT_COLLECTED_REFUSAL, status: 400 });
  });

  it("never writes a withholding allocation", async () => {
    const upsert = vi.spyOn(storage.baoWithholdingAllocations, "upsert" as any);
    await (baoMonthlyHoursCorrection as any).processWorkerPayments("worker", { withholdingAmount: "12.50" },
      { ...wizard, entityId: "employer-a", data: { ...wizard.data, withholdingEnabled: true, launchArguments: launch } });
    expect(upsert).not.toHaveBeenCalled();
  });
});
