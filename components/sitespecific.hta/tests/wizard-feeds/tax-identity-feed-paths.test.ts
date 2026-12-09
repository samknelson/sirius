import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ storage: {} as any, charges: vi.fn() }));
vi.mock("../../../../server/plugins/ledger/charge", () => ({
  executeChargePlugins: state.charges,
  TriggerType: { DUES_IMPORT_SAVED: "dues_import_saved" },
}));
vi.mock("../../../../server/storage", () => ({ storage: state.storage }));
vi.mock("../../../../server/storage/database", () => ({ storage: state.storage }));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({ list: async (kind: string) =>
    kind === "worker-id-type" ? [{ id: "payroll", name: "Person Number" }]
      : [{ id: "active", name: "Active", code: "A", employed: true }] }),
  createUnifiedOptionsStorageImpl: () => ({ list: async (kind: string) =>
    kind === "worker-id-type" ? [{ id: "payroll", name: "Person Number" }]
      : [{ id: "active", name: "Active", code: "A", employed: true }] }),
}));
import { ALTERNATE_TAX_ID } from "../../../../shared/utils/worker-tax-identity";
import { HtaUnionImportWizard } from "../../server/plugins/wizards/engine/types/hta_union_import";

beforeEach(() => {
  state.charges.mockReset().mockResolvedValue({ executed: [] });
  const worker = { id: "existing", ssn: "123456789", contactId: "contact" };
  Object.assign(state.storage, {
    workers: {
      getWorkerBySSN: async (value: string) => value === worker.ssn ? worker : undefined,
      getWorker: async (id: string) => id === worker.id ? worker : undefined,
    },
    workerIds: {
      getWorkerIdByTypeAndValue: async (type: string, value: string) =>
        type === ALTERNATE_TAX_ID && value === "000123456" || type === "payroll" && value === "001" ? { workerId: worker.id } : undefined,
    },
    employers: { getAllEmployers: async () => [{ id: "employer", name: "Employer" }] },
    wizards: {
      getById: async () => ({ entityId: "employer", data: { launchArguments: { year: 2026, month: 11 }, weekDates: {} } }),
      update: vi.fn(),
    },
    pluginConfigs: { search: async () => [] },
    wizardEmploymentStatusMappings: { getByEmployer: async () => [] },
  });
});

describe("HTA tax identity decisions", () => {
  it("HTA update validation accepts alternate matches but refuses placeholders and unmatched values", async () => {
    const feed = new HtaUnionImportWizard();
    const row = { ssn: "000-12-3456", firstName: "Existing", lastName: "Worker", employerName: "Employer" };
    expect(await feed.validateRow({ ...row }, 0, "update")).toEqual([]);
    expect((await feed.validateRow({ ...row, ssn: "900123456" }, 0, "update")).some(error => error.message.includes("No worker"))).toBe(true);
    const invalid = await feed.validateRow({ ...row, ssn: "999-99-9999" }, 0, "create");
    expect(invalid.some(error => error.message.includes("placeholder"))).toBe(true);
    expect(JSON.stringify(invalid)).not.toContain("999-99-9999");
    const raw = { ...row, ssn: "A00123" };
    expect(await feed.validateRow(raw, 0, "create")).toEqual([]);
    expect(raw.ssn).toBe("A00123");
  });
});
