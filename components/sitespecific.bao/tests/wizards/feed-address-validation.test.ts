import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BaoMonthlyHoursWizard } from "../../server/plugins/wizards/engine/types/bao_monthly_hours";
import { buildStatusMappingValidateStep } from "../../../../server/plugins/wizards/plugins/feed-steps";
import { storage } from "../../../../server/storage/index";

const addresses = [
  ["addressLine1", "Address 1", "123 Main St"], ["city", "City", "Boston"],
  ["state", "State", "MA"], ["postalCode", "Postal Code", "02108"],
] as const;
const blanks = [
  ["spaces", "   "], ["tabs", "\t\t"], ["newlines", "\r\n\n"],
  ["nonbreaking spaces", "\u00a0\u00a0"], ["mixed whitespace", " \t\r\n\u00a0 "],
  ["null", null], ["missing", undefined], ["empty string", ""],
] as const;
function validRow(): Record<string, unknown> {
  return { ssn: "512-34-5678", firstName: "Test", lastName: "Worker", dateOfBirth: "1990-01-02",
    phoneNumber: "6175550100", employmentStatus: "Active", numberOfHours: 160,
    ...Object.fromEntries(addresses.map(([id, , value]) => [id, value])) };
}
class BaoHarness extends BaoMonthlyHoursWizard {
  protected async getEmploymentStatusOptions() {
    return [{ id: "active", name: "Active", code: "active", employed: true }];
  }
}
beforeEach(() => {
  vi.spyOn(storage.workers, "getWorkerBySSN").mockResolvedValue({ id: "worker" } as any);
  vi.spyOn(storage.workers, "getWorkersBySSNs").mockImplementation(async ssns =>
    new Map(ssns.map(ssn => [ssn.replace(/\D/g, ""), { id: "worker" } as any])));
});
afterEach(() => vi.restoreAllMocks());

describe.each(["create", "update"] as const)("owned upload addresses in %s mode", mode => {
  describe.each(addresses)("%s", (field, name, realValue) => {
    it.each(blanks)("rejects %s with the existing required error", async (_label, value) => {
      const row = validRow();
      if (value === undefined) delete row[field];
      else row[field] = value;
      expect(await new BaoHarness().validateRow(row, 7, mode))
        .toEqual([{ rowIndex: 7, field, message: `${name} is required`, value }]);
      expect(row[field]).toBe(value);
      if (value === undefined) expect(row).not.toHaveProperty(field);
    });
    it("accepts surrounding whitespace without changing the address input", async () => {
      const row = validRow();
      const padded = ` \t\n\u00a0${realValue}\u00a0\r\n `;
      row[field] = padded;
      expect(await new BaoHarness().validateRow(row, 0, mode)).toEqual([]);
      expect(row[field]).toBe(padded);
    });
  });
  it.each(blanks)("keeps Address 2 optional for %s", async (_label, value) => {
    const row = { ...validRow(), addressLine2: value };
    expect(await new BaoHarness().validateRow(row, 0, mode)).toEqual([]);
    expect(row.addressLine2).toBe(value);
  });
  it("records whitespace as ordinary invalid rows and blocks normal progression", async () => {
    const wizard = new BaoHarness();
    const mappedRows = addresses.map(([field]) => ({ ...validRow(), [field]: " \t\n\u00a0" }));
    mappedRows.push(validRow());
    vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows, mode } as any);
    vi.spyOn(storage.wizards, "getById").mockResolvedValue({ entityId: "employer" } as any);
    const persist = vi.spyOn(storage.wizards, "mergeData").mockResolvedValue({ id: "address-test" } as any);
    const results = await wizard.validateFeedData("address-test");
    expect(results).toMatchObject({ totalRows: 5, validRows: 1, invalidRows: 4 });
    expect(results.errors).toEqual(addresses.map(([field, name], rowIndex) => ({
      rowIndex, field, message: `${name} is required`, value: " \t\n\u00a0",
    })));
    expect(results.errorSummary).toEqual(Object.fromEntries(addresses.map(
      ([field, name]) => [`${field}: ${name} is required`, 1],
    )));
    expect(persist).toHaveBeenCalledWith("address-test", { validationResults: results });
    const step = buildStatusMappingValidateStep(wizard);
    expect(step.getState!({ currentStep: "validate", data: { validationResults: results } } as any)).toBe("in_progress");
    expect(step.getState!({ currentStep: "validate", data: {
      validationResults: { ...results, invalidRows: 0, errors: [] },
    } } as any)).toBe("completed");
  });
});
