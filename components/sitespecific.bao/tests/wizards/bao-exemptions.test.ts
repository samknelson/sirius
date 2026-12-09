import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { baoExemptionsConfigSchema } from "../../shared/bao-exemptions";
import type { Wizard } from "@shared/schema";
import type { WizardStepContext } from "../../../../server/plugins/wizards/types";

const f = vi.hoisted(() => ({
  reports: new Map<string, any>(),
  bytes: Buffer.from("worker\n00123\n00123\nunknown\nambiguous\n"),
  matches: new Map<string, string[]>([["00123", ["worker-one"]], ["ambiguous", ["worker-two", "worker-three"]]]),
  grants: [] as any[],
  failBenefit: "",
}));
vi.mock("../../../../server/storage", () => ({
  storage: {
    files: { getById: async () => ({ id: "file", mimeType: "text/csv" }) },
    trustBenefits: { getActiveTrustBenefitOptions: async () => [{ id: "medical", name: "Medical" }, { id: "dental", name: "Dental" }] },
    trustBenefitEligibilityExemptions: {
      resolveWorkerIdentifier: async (_kind: string, value: string) => f.matches.get(value) ?? [],
      grant: async (input: any) => {
        if (input.benefitId === f.failBenefit) throw new Error("temporary DB failure");
        f.grants.push(input);
        return { exemption: { id: `grant-${input.benefitId}` }, created: true };
      },
    },
    wizards: {
      getReportData: async () => [...f.reports].map(([pk, data]) => ({ pk, data })),
      saveReportData: async (_id: string, pk: string, data: unknown) => { f.reports.set(pk, structuredClone(data)); },
      withOwnedRun: async (_id: string, _step: string, _run: string, work: () => Promise<any>) => work(),
    },
  },
}));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({ list: async () => [{ id: "badge", name: "Badge ID" }] }),
  createUnifiedOptionsStorageImpl: () => ({ list: async () => [{ id: "badge", name: "Badge ID" }] }),
}));
vi.mock("../../../../server/plugins/wizards/attachments", () => ({
  downloadWizardAttachment: async () => f.bytes,
  createWizardAttachment: vi.fn(),
}));
vi.mock("../../../../server/plugins/wizards/registry", () => ({ registerWizardPlugin: vi.fn() }));
vi.mock("../../../../server/modules/masquerade", () => ({ getEffectiveUser: vi.fn() }));
vi.mock("../../../../server/plugins/_core/gating", () => ({
  isPluginComponentEnabledAsync: async () => true, enforcePluginGating: async () => ({ ok: true }),
}));
vi.mock("../../../trust.benefits/server/plugins/trust/eligibility/registry", () => ({
  eligibilityPluginRegistry: {
    getAll: () => ["hours", "employment"].map(id => ({ id, metadata: { id, name: id } })),
  },
}));

import { storage } from "../../../../server/storage";
import { baoExemptionsPlugin } from "../../server/plugins/wizards/plugins/bao-exemptions";
import { parseExemptionFile, resolvePopulation } from "../../server/plugins/wizards/plugins/bao-exemptions-data";

const config = {
  workerIdentifierKind: "id-type:badge", startYmd: "2026-02-01", endYmd: "2026-06-01", description: "Fictional verification",
  benefits: [
    { benefitId: "dental", eligibilityPlugins: ["employment"] },
    { benefitId: "medical", eligibilityPlugins: ["hours"] },
  ],
};
let wizard: Wizard;
const step = (id: string) => baoExemptionsPlugin.steps.find(s => s.id === id)!;
function context(input = {}): WizardStepContext {
  return { wizardId: wizard.id, wizard, input, req: {} as any, storage, runId: "fixture-run", reportProgress: async () => {} };
}
async function validate() {
  const out = await step("validate").run!(context());
  Object.assign(wizard.data!, out?.data);
}
async function confirm() {
  const out = await step("confirm").submit!(context({ snapshot: (wizard.data as any).validationSnapshot, acceptValidSubset: true }));
  Object.assign(wizard.data!, out.data);
}

beforeEach(() => {
  f.reports.clear(); f.grants.length = 0; f.failBenefit = "";
  f.matches.set("00123", ["worker-one"]);
  wizard = {
    id: "00000000-0000-4000-8000-000000000464", type: "bao_exemptions", status: "draft",
    data: { uploadedFileId: "file", columnMapping: { workerIdentifier: "col_0" }, hasHeaders: true, config },
  } as Wizard;
});

describe("bulk exemption wrong-worker and irreversible-write safeguards", () => {
  it("preserves CSV and formatted Excel leading zeros and rejects impossible dates", async () => {
    expect((await parseExemptionFile(f.bytes, "text/csv"))[1][0]).toBe("00123");
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["worker"], [123]]);
    sheet.A2.z = "00000";
    XLSX.utils.book_append_sheet(book, sheet, "Fictional");
    const bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
    expect((await parseExemptionFile(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))[1][0]).toBe("00123");
    expect(baoExemptionsConfigSchema.safeParse({ ...config, startYmd: "2026-02-30" }).success).toBe(false);
    expect(baoExemptionsConfigSchema.safeParse({ ...config, endYmd: config.startYmd }).success).toBe(false);
    expect(baoExemptionsConfigSchema.parse({ ...config, endYmd: "" }).endYmd).toBeNull();
  });
  it("collapses repeated workers and rejects unknown and ambiguous identifiers without creating workers", async () => {
    const review = await resolvePopulation(wizard);
    expect(review.rows.map(r => r.status)).toEqual(["applicable", "duplicate-input", "rejected", "rejected"]);
    expect(review.summary).toMatchObject({ matchedWorkers: 1, proposedExemptions: 2, duplicates: 1, rejected: 2 });
    expect(f.grants).toHaveLength(0);
  });
  it("refuses a missing identifier type, unavailable choices, stale confirmation and changed worker resolution", async () => {
    await expect(step("configure").submit!(context({ ...config, workerIdentifierKind: "" }))).rejects.toThrow();
    await expect(step("configure").submit!(context({ ...config, workerIdentifierKind: "id-type:gone" }))).rejects.toThrow();
    await expect(step("configure").submit!(context({ ...config, benefits: [{ benefitId: "medical", eligibilityPlugins: ["gone"] }] }))).rejects.toThrow();
    await validate();
    await expect(step("confirm").submit!(context({ snapshot: "made-up", acceptValidSubset: true }))).rejects.toThrow();
    await expect(step("confirm").submit!(context({ snapshot: (wizard.data as any).validationSnapshot }))).rejects.toThrow();
    await confirm();
    f.matches.set("00123", ["worker-other"]);
    await expect(step("process").prepareRun!(context())).rejects.toThrow("Worker matches changed");
    expect(f.grants).toHaveLength(0);
  });
  it("cannot confirm an old snapshot after configuration changes or process an empty population", async () => {
    await validate();
    (wizard.data as any).config = { ...config, startYmd: "2026-03-01" };
    await expect(confirm()).rejects.toThrow();
    (wizard.data as any).config = config;
    f.matches.set("00123", []);
    await validate();
    await expect(confirm()).rejects.toThrow("no applicable");
    expect(step("process").getRunBlocker!(wizard)).toBeTruthy();
  });
  it("applies independent plugin sets and preserves successful results through partial failure and retry", async () => {
    await validate(); await confirm();
    f.failBenefit = "medical";
    await step("process").run!(context());
    expect(f.grants).toHaveLength(1);
    expect(f.grants[0]).toMatchObject({
      benefitId: "dental", eligibilityPlugins: ["employment"], startYmd: config.startYmd, endYmd: config.endYmd,
      source: { kind: "bao_exemptions", wizardId: wizard.id },
    });
    let results = await step("results").getData!(context());
    expect(results.counts).toMatchObject({ created: 1, failed: 1, "duplicate-input": 1, rejected: 2 });
    f.failBenefit = "";
    await step("process").run!(context());
    expect(f.grants).toHaveLength(2);
    expect(f.grants[1]).toMatchObject({ benefitId: "medical", eligibilityPlugins: ["hours"] });
    await step("process").run!(context());
    expect(f.grants).toHaveLength(2);
    results = await step("results").getData!(context());
    expect(results.counts).toMatchObject({ created: 2, failed: 0 });
  });
});
