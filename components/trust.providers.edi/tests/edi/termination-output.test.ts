import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fixtures/coverage-classification";
import { parse } from "csv-parse/sync";

import { recordMemberFamilies, orderEdiFamilies } from "../../server/plugins/trust/provider-edi/family-order";

const fixture = vi.hoisted(() => ({
  units: [] as any[], events: [] as any[], coverage: [] as any[], relations: [] as any[], contexts: [] as any[],
}));
vi.mock("../../server/plugins/trust/provider-edi/base", async importOriginal => {
  const actual = await importOriginal<typeof import("../../server/plugins/trust/provider-edi/base")>();
  return { ...actual,
    wmbPrimaryKeys: async () => ["active"],
    resolveBenefitIds: async () => ["benefit"],
    buildMemberUnits: async (keys: string[], ctx: any) => {
      fixture.contexts.push(ctx);
      const units = fixture.units.filter(u => keys.includes(u.wmb.id));
      recordMemberFamilies(units, ctx);
      return units;
    },
  };
});
vi.mock("../../server/plugins/trust/provider-edi/termination-population", async importOriginal => {
  const actual = await importOriginal<typeof import("../../server/plugins/trust/provider-edi/termination-population")>();
  // Selection is real. The coverage start is read from lifecycle events in
  // production; here every fixture person has one unbroken run, so it is
  // their first fixture month.
  return { ...actual, loadTerminationCandidates: async (ctx: TrustProviderEdiContext) =>
    actual.selectTerminationCandidates(fixture.events, fixture.coverage, fixture.relations,
      new Set(), String(ctx.input.asOfDate), ctx.terminationPolicy ?? readTerminationPolicy(ctx.configData),
    ).selected.map(({ memberWmbId, ...candidate }) => {
      const first = Math.min(...fixture.coverage.filter(r => r.workerId === candidate.workerId).map(r => r.month));
      return { ...candidate, start: `2026-${String(first).padStart(2, "0")}-01` };
    }),
  };
});
// Generation works from one evidence read. This file is about lifecycle rows,
// so the read reports nothing excluded and leaves candidates to the fixture.
vi.mock("../../server/plugins/trust/provider-edi/coverage-evidence", () => ({
  readCoverageEvidence: async () => ({
    rule: "exclude-conflicting", excludedIds: new Set(), starts: new Map(), terminationCandidates: null,
    exclusions: [], warnings: [], exclusionDigest: "none", fingerprint: "fixture", population: 2, timings: [],
    budget: { check: () => {}, retain: () => {}, release: () => {}, log: () => {}, yield: async () => {} },
  }),
}));
import { registeredEdiPlugins, requireEdiPlugin } from "./fixtures/harness";
import { assembleEdiFileLines } from "../../server/plugins/trust/provider-edi/base";
import { carrierLayoutCsv } from "../../server/plugins/trust/provider-edi/carrier-csv";
import { validateAgainstSchema } from "../../../../server/utils/json-schema-validator";
import { readTerminationPolicy } from "../../server/plugins/trust/provider-edi/termination-policy";
import type { TrustProviderEdiContext } from "../../server/plugins/trust/provider-edi/registry";
import { trustProviderEdiWizardPlugin } from "../../server/plugins/wizards/plugins/trust-provider-edi";

const person = {
  ssn: "001234567", contactId: "contact", workerSiriusId: "123", email: "fixture@example.invalid",
  givenName: "Fixture", familyName: "Person", middleName: null, birthDate: "1980-01-01",
  genderCode: "F", postal: null, phoneNumber: null,
};
function context(subscribers = false, dependents = false): TrustProviderEdiContext {
  return { configId: "fixture", providerId: null, sftpClientId: null,
    configData: { explicitSubscriberTerminations: subscribers, explicitDependentTerminations: dependents },
    input: { asOfDate: "2026-11-01" },
    storage: { readOnly: { query: async () => [] } } as any,
  };
}
beforeEach(() => {
  fixture.contexts = [];
  fixture.units = ["active", "history"].map(id => ({
    wmb: { id, workerId: id, benefitId: "benefit", year: 2026, month: id === "active" ? 11 : 10 },
    benefitSiriusId: "D", isCobra: id === "history", coverageStartYmd: "2026-01-01",
    subscriber: person,
    dependents: [{ ...person, ssn: "009876543", relationId: "relation", relationSiriusId: "SP",
      isCobra: id === "history", coverageStartYmd: "2026-09-01" }],
  }));
  fixture.events = ["history", "child"].map(workerId => ({
    id: workerId, benefitId: "benefit", workerId, year: 2026, month: 11,
    data: { provenance: "coverage_inferred" },
  }));
  fixture.coverage = [
    ...Array.from({ length: 10 }, (_, i) => ({ workerId: "history", month: i + 1, sourceRelationId: null })),
    ...[9, 10].map(month => ({ workerId: "child", month, sourceRelationId: "relation" })),
  ].map(r => ({
    ...r, id: r.workerId === "history" && r.month === 10 ? "history" : `${r.workerId}-${r.month}`,
    benefitId: "benefit", year: 2026, employerId: "COBRA",
  }));
  fixture.relations = [{
    id: "relation", worker1: "history", worker2: "child", startYmd: "2020-01-01", endYmd: "2026-10-31",
  }];
});

describe("registered carrier lifecycle composition", () => {
  it("exposes validated settings on the retained membership schemas", () => {
    const membership = registeredEdiPlugins().filter(p => p.benefitSiriusIds?.length);
    expect(membership).toHaveLength(7);
    for (const plugin of membership) {
      expect(plugin.configSchema?.properties?.explicitSubscriberTerminations).toBeUndefined();
      expect(plugin.inputSchema?.properties?.explicitSubscriberTerminations).toBeDefined();
      expect(validateAgainstSchema(plugin.inputSchema!, { terminationLookbackMonths: 0 }).valid).toBe(false);
      expect(validateAgainstSchema(plugin.inputSchema!, { explicitDependentTerminations: "true" }).valid).toBe(false);
      expect(validateAgainstSchema(plugin.inputSchema!, {}).valid).toBe(true);
    }
    expect(requireEdiPlugin("sitespecific-smf-local11").configSchema?.properties?.terminationLookbackMonths).toBeUndefined();
    expect(requireEdiPlugin("sitespecific-smf-local11").inputSchema?.properties?.terminationLookbackMonths).toBeUndefined();
  });
  for (const plugin of registeredEdiPlugins().filter(p => p.benefitSiriusIds?.length)) {
    it.each([
      [false, false, false], [true, false, false], [false, true, false], [true, true, false],
      [false, false, true], [true, false, true], [false, true, true], [true, true, true],
    ])(
      `${plugin.id}: selected term roles (%s/%s), COBRA %s`, async (subs, deps, cobra) => {
        fixture.units.find(u => u.wmb.id === "history").isCobra = cobra;
        const ctx = context(subs, deps);
        const baseline = await plugin.processBatch(["active"], context());
        const historical = await plugin.processBatch(["history"], {
          ...context(), input: { asOfDate: "2026-10-31" },
        });
        const params = trustProviderEdiWizardPlugin.steps.find(s => s.id === "params")!;
        const run = trustProviderEdiWizardPlugin.steps.find(s => s.id === "run")!;
        const w = { data: {
          config: { configId: "fixture", pluginId: plugin.id, data: {} },
          input: ctx.input, terminationPolicy: {
            explicitSubscriberTerminations: subs, explicitDependentTerminations: deps, terminationLookbackMonths: 1,
          },
        } } as any;
        expect(run.getRunBlocker!(w)).toBeUndefined();
        expect(params.getSchema!(w)?.description).not.toMatch(/blocked|MSTACD/);
        const keys = await plugin.getPrimaryKeys!(ctx);
        // Split across separate batches to exercise stable keys.
        const rows = (await Promise.all(keys.map(key => plugin.processBatch([key], ctx)))).flat();
        expect(baseline).toHaveLength(2);
        expect(rows.filter(r => !r.terminationRole)).toEqual(baseline);
        const terms = rows.filter(r => r.terminationRole);
        expect(terms).toHaveLength(Number(subs) + Number(deps));
        expect(terms.map(r => r.terminationRole).sort()).toEqual([
          ...(deps ? ["dependent"] : []), ...(subs ? ["subscriber"] : []),
        ]);
        for (const row of terms) {
          expect(row.coverageEnd).toBe("20261031");
          expect(row.coverageStart).toBe(row.terminationRole === "dependent" ? "20260901" : "20260101");
          expect(plugin.encodeRow(row, ctx)).toContain("20261031");
          // All status, demographic, layout and COBRA values come from the
          // existing encoder unchanged; only lifecycle dates/key/evidence differ.
          const original = historical.find(r => r.pk === (row.terminationRole === "subscriber" ? "history" : "history:relation"))!;
          expect(row).toEqual({
            ...original, ediFamily: { ...(original.ediFamily as object), termination: true },
            pk: row.pk, coverageStart: row.coverageStart, coverageEnd: "20261031",
            terminationRole: row.terminationRole, terminationEnd: "2026-10-31", terminationEvidence: "coverage inferred",
          });
        }
        expect(new Set(rows.map(r => r.pk)).size).toBe(rows.length);
        if (terms.length) expect(fixture.contexts.some(c => c.input.asOfDate === "2026-10-31")).toBe(true);
        const qa = parse(carrierLayoutCsv(plugin, rows, ctx), { relax_column_count: true }) as string[][];
        const native = assembleEdiFileLines(plugin, rows, ctx);
        const records = qa.filter(r => r[0].startsWith("QA-only record kind:"));
        expect(records).toHaveLength(native.length);
        records.forEach((record, i) => {
          if (plugin.outputFormat === "csv") expect(record.slice(1)).toEqual(parse(native[i])[0] ?? []);
          else expect(record.slice(1).join("")).toBe(native[i]);
        });
        const fields = plugin.csvFields ?? plugin.ediFields;
        const endIndex = fields.findIndex(f => /^(Eligibility Termination Date|term_date|TERM DT|GRPEXP|TerminationDate|Vision Coverage End Date|Termination Date|Coverage End Date|Participant Expiration Date)$/.test(f.name));
        expect(endIndex).toBeGreaterThanOrEqual(0);
        const details = qa.filter(r => r[0] === "QA-only record kind: detail");
        expect(details.map(r => r[endIndex + 1].trim())).toEqual(rows.map(r => String(r.coverageEnd ?? "")));
        if (plugin.id.endsWith("-delta")) expect(native.at(-1)?.slice(2, 9).trim()).toBe(String(rows.length + 2));
      },
    );
  }
  it("keeps missing settings equivalent to false for saved runs", async () => {
    const plugin = requireEdiPlugin("sitespecific-smf-delta");
    const ctx = context();
    const before = await plugin.processBatch(["active"], ctx);
    ctx.configData = {};
    expect(await plugin.processBatch(["active"], ctx)).toEqual(before);
  });
  it.each([
    [false, false], [true, false], [false, true], [true, true],
  ])("keeps the ESI QMSCO feed split for both ended roles (%s/%s)", async (subs, deps) => {
    const plugin = requireEdiPlugin("sitespecific-smf-expressscripts");
    for (const qmsco of ["include", "exclude"]) {
      fixture.units.forEach(u => { u.dependents[0].relationSiriusId = "QMSCO"; });
      const ctx = context(subs, deps);
      ctx.input.qmsco = qmsco;
      const baseline = await plugin.processBatch(["active"], { ...ctx, configData: {} });
      const rows = await plugin.processBatch(await plugin.getPrimaryKeys!(ctx), ctx);
      expect(rows.filter(r => !r.terminationRole)).toEqual(baseline);
      const terms = rows.filter(r => r.terminationRole);
      expect(terms.map(r => r.terminationRole)).toEqual(
        qmsco === "include" ? (deps ? ["dependent"] : []) : (subs ? ["subscriber"] : []),
      );
      for (const row of terms) {
        expect(row.coverageEnd).toBe("20261031");
        expect(row.memberLevelAddressType).toBe(qmsco === "include" ? "C" : "");
        expect(row.contractType).toBe("CB");
      }
    }
  });
  it("sorts Express Scripts family rows by relationship code in processBatch and across wizard readback surfaces", async () => {
    const plugin = requireEdiPlugin("sitespecific-smf-expressscripts");
    const makeDeps = (order: Array<[string, string, string]>) =>
      order.map(([relationId, relationSiriusId, givenName]) => ({
        ...person,
        givenName,
        ssn: "009876543",
        relationId,
        relationSiriusId,
        isCobra: false,
        coverageStartYmd: "2026-09-01",
      }));

    // Regardless of dependent record ID / input order, processBatch emits 1, 2, 3, 3, 5, 7, "".
    const firstOrder = makeDeps([
      ["rel-9", "C", "ChildB"],
      ["rel-1", "EX", "ExSpouse"],
      ["rel-8", "DP", "Partner"],
      ["rel-3", "C", "ChildA"],
      ["rel-7", "H", "Handicapped"],
      ["rel-5", "SP", "Spouse"],
    ]);
    const reversedOrder = [...firstOrder].reverse();

    fixture.units[0].dependents = firstOrder;
    const rowsA = await plugin.processBatch(["active"], context());
    fixture.units[0].dependents = reversedOrder;
    const rowsB = await plugin.processBatch(["active"], context());

    expect(rowsA.map(r => r.relationshipCode)).toEqual(["1", "2", "3", "3", "5", "7", ""]);
    expect(rowsA.map(r => r.pk)).toEqual([
      "active",
      "active:rel-5",
      "active:rel-9",
      "active:rel-3",
      "active:rel-7",
      "active:rel-8",
      "active:rel-1",
    ]);
    expect(rowsB.map(r => r.relationshipCode)).toEqual(["1", "2", "3", "3", "5", "7", ""]);
    expect(rowsB.map(r => r.pk)).toEqual([
      "active",
      "active:rel-5",
      "active:rel-3",
      "active:rel-9",
      "active:rel-7",
      "active:rel-8",
      "active:rel-1",
    ]);

    // Readback through Results preview, Provider download, and Carrier QA CSV
    // places a terminated spouse (2) before active children (3).
    const persisted = [
      {
        pk: "active",
        data: {
          ...rowsA[0],
          ediSeq: 0,
          ediFamily: { subscriberWorkerId: "active", benefitId: "benefit", role: "subscriber", dependentWorkerId: null, dependentName: null, termination: false },
        },
      },
      {
        pk: "active:rel-9",
        data: {
          ...rowsA[2],
          ediSeq: 1,
          ediFamily: { subscriberWorkerId: "active", benefitId: "benefit", role: "dependent", dependentWorkerId: "child-b", dependentName: "ChildB Person", termination: false },
        },
      },
      {
        pk: "term:active:rel-5",
        data: {
          ...rowsA[1],
          pk: "term:active:rel-5",
          coverageEnd: "20261031",
          ediSeq: 2,
          ediFamily: { subscriberWorkerId: "active", benefitId: "benefit", role: "dependent", dependentWorkerId: "spouse", dependentName: "Spouse Person", termination: true },
        },
      },
    ];
    const wizard = {
      id: "esi-order-test",
      data: {
        config: { configId: "esi-cfg", pluginId: "sitespecific-smf-expressscripts", name: "ESI", providerId: null, sftpClientId: null, data: {} },
        input: { asOfDate: "2026-11-01", mode: "P" },
        reportMeta: { recordCount: persisted.length, columns: plugin.getColumns() },
      },
    };
    const wizardCtx = {
      wizardId: "esi-order-test",
      wizard,
      storage: {
        wizards: {
          getById: async () => wizard,
          getReportData: async () => [...persisted].reverse(),
        },
      },
    } as any;

    const resultsStep = trustProviderEdiWizardPlugin.steps.find(s => s.id === "results")!;
    const deliverStep = trustProviderEdiWizardPlugin.steps.find(s => s.id === "deliver")!;
    const preview = await resultsStep.getData!(wizardCtx);
    expect((preview.records as Array<Record<string, unknown>>).map(r => r.relationshipCode)).toEqual(["1", "2", "3"]);

    const providerFile = await deliverStep.exportFile!(wizardCtx, "provider");
    const detailLines = providerFile.content.trim().split("\r\n").slice(1, -1);
    const relOffset = plugin.ediFields
      .slice(0, plugin.ediFields.findIndex(f => f.name === "Relationship Code"))
      .reduce((sum, f) => sum + f.width, 0);
    expect(detailLines.map(line => line.slice(relOffset, relOffset + 1))).toEqual(["1", "2", "3"]);

    const qaCsv = await deliverStep.exportFile!(wizardCtx, "carrier-csv");
    const qaRows = (parse(qaCsv.content, { relax_column_count: true }) as string[][])
      .filter(r => r[0] === "QA-only record kind: detail");
    const relIndex = plugin.ediFields.findIndex(f => f.name === "Relationship Code") + 1;
    expect(qaRows.map(r => r[relIndex].trim())).toEqual(["1", "2", "3"]);
  });
  it("still refuses a missing historical row that the carrier did not intentionally exclude", async () => {
    fixture.units = fixture.units.filter(u => u.wmb.id !== "history");
    const plugin = requireEdiPlugin("sitespecific-smf-carelon");
    const ctx = context(true, true);
    const keys = await plugin.getPrimaryKeys!(ctx);
    await expect(plugin.processBatch(keys, ctx)).rejects.toThrow(/could not be reconstructed/);
  });
  it("all nine serializers and QA layouts carry their declared end date field", () => {
    for (const plugin of registeredEdiPlugins().filter(p => p.benefitSiriusIds?.length)) {
      const end = plugin.id.includes("carelon") ? "20261031" : "20260930";
      const row = { coverageEnd: end, memberType: "SUB" };
      expect(plugin.encodeRow(row, context())).toContain(end);
      expect(carrierLayoutCsv(plugin, [row], context())).toContain(end);
    }
  });
  it("generates from the selected snapshot, persists truthful counts and invalidates on new parameters", async () => {
    const ctx = context(false, true);
    const selected = {
      configId: ctx.configId, pluginId: "sitespecific-smf-delta", name: "Fixture",
      providerId: null, sftpClientId: null, data: structuredClone(ctx.configData),
    };
    const persisted: Record<string, unknown>[] = [];
    const runContext = {
      wizardId: "fixture", wizard: { data: { config: selected, input: ctx.input } },
      storage: { ...ctx.storage, wizards: {
        mergeData: vi.fn(async () => ({ id: "fixture" })),
        deleteReportData: vi.fn(),
        saveReportData: async (_id: string, pk: string, row: Record<string, unknown>) => {
          persisted.push(row);
          return { id: `id:${pk}` };
        },
        deleteReportDataById: async (id: string) => {
          const at = persisted.findIndex(r => `id:${r.pk}` === id);
          if (at < 0) return false;
          persisted.splice(at, 1);
          return true;
        },
      } },
      reportProgress: vi.fn(), input: { asOfDate: "2026-12-01" },
    } as any;
    ctx.configData.explicitSubscriberTerminations = true; // edited live configuration
    ctx.configData.explicitDependentTerminations = false;
    const step = trustProviderEdiWizardPlugin.steps.find(s => s.id === "run")!;
    const result = await step.run!(runContext);
    // The ended dependent's subscriber is not on this file (subscriber
    // terminations off): a dependent is never sent without its subscriber,
    // so its row is held back, uncounted, and named on Deliver.
    expect(persisted).toHaveLength(2);
    expect(persisted.filter(r => r.terminationRole)).toEqual([]);
    expect(result?.data?.reportMeta).toMatchObject({
      recordCount: 2, terminationCounts: { subscribers: 0, dependents: 0, inferred: 0 },
      familyWarnings: { count: 1, heldBack: true, dependents: [{ subscriberWorkerId: "history", dependentName: "Fixture Person" }] },
    });
    expect(persisted.map(r => r.ediSeq)).toEqual([0, 1]);
    const ordered = orderEdiFamilies(persisted, r => r);
    expect(ordered.map(r => [(r.ediFamily as any).subscriberWorkerId, (r.ediFamily as any).role])).toEqual([
      ["active", "subscriber"], ["active", "dependent"],
    ]);
    const params = trustProviderEdiWizardPlugin.steps.find(s => s.id === "params")!;
    expect(await params.submit!(runContext)).toMatchObject({ data: { reportMeta: null, delivery: null } });
  });
});

describe("wizard-owned settings and legacy editing", () => {
  const params = trustProviderEdiWizardPlugin.steps.find(s => s.id === "params")!;
  const config = trustProviderEdiWizardPlugin.steps.find(s => s.id === "config")!;
  const run = trustProviderEdiWizardPlugin.steps.find(s => s.id === "run")!;
  function wizard(data: any = {}) {
    return { id: "fixture", type: "trust_provider_edi", data: {
      config: { configId: "old", pluginId: "sitespecific-smf-delta", data: {} },
      input: { asOfDate: "2026-11-01", mode: "T" }, ...data,
    } } as any;
  }
  const policy = (sub = false, dep = true, months = 3) => ({
    explicitSubscriberTerminations: sub, explicitDependentTerminations: dep, terminationLookbackMonths: months,
  });
  it("creates durable defaults, never using live carrier settings", async () => {
    const result = await trustProviderEdiWizardPlugin.create!({
      input: { type: "trust_provider_edi", data: { terminationPolicy: policy(false, true, 9) } },
      storage: { wizards: { create: async (value: any) => value } }, req: {},
    } as any);
    const created = result.wizard!;
    expect((created.data as any).terminationPolicy).toEqual(policy(true, false, 1));
    const selected = await config.submit!({
      wizard: created, input: { configId: "new" },
      storage: { pluginConfigs: { getWithSubsidiary: async () => ({
        config: { id: "new", pluginKind: "trust-provider-edi", enabled: true,
          pluginId: "sitespecific-smf-delta", data: policy(false, true, 9) },
      }) } },
    } as any);
    expect(selected.data?.terminationPolicy).toEqual(policy(true, false, 1));
  });
  it.each([policy(false, false, 1), policy(true, false, 2), policy(false, true, 3), policy(true, true, 12)])(
    "restores saved choices %j across JSON reload, retry and schema defaults", async choices => {
      const w = wizard({ terminationPolicy: choices,
        config: { configId: "old", pluginId: "sitespecific-smf-delta", data: policy(true, true, 9) },
        progress: { run: { status: "failed", error: "Old failure" } },
        reportMeta: { recordCount: 7 }, delivery: { deliveredAt: "old" },
      });
      const seed = params.getFormData!(JSON.parse(JSON.stringify(w)));
      expect(seed).toEqual({ asOfDate: "2026-11-01", mode: "T", ...choices });
      expect(run.getRunBlocker!(w)).toBeUndefined();
      const saved = await params.submit!({ wizard: w, input: seed } as any);
      Object.assign(w.data, saved.data);
      expect(w.data).toMatchObject({
        terminationPolicy: choices, reportMeta: null, delivery: null,
        previousGeneration: { error: "Old failure" }, progress: { run: null },
      });
      expect(run.getState!(w)).toBe("pending");
      expect(params.getFormData!(JSON.parse(JSON.stringify(w)))).toEqual(seed);
      const empty: any = {};
      expect(validateAgainstSchema(params.getSchema!(w)!, empty).valid).toBe(true);
      expect(empty).toMatchObject(choices);
    },
  );
  it("shows and adopts legacy snapshot choices, not new defaults", async () => {
    for (const legacy of [{}, policy(false, true, 4)]) {
      const w = wizard({ config: { configId: "old", pluginId: "sitespecific-smf-delta", data: legacy } });
      const expected = Object.keys(legacy).length ? legacy : policy(false, false, 1);
      const seed = params.getFormData!(w);
      expect(seed).toMatchObject(expected);
      expect((await params.submit!({ wizard: w, input: seed } as any)).data?.terminationPolicy).toEqual(expected);
      expect(w.data.terminationPolicy).toBeUndefined(); // reads/unsaved edits cannot mutate old runs
    }
  });
  it("retains legacy policy on carrier reselection and admits Carelon after Parameters save", async () => {
    const w = wizard({ config: { configId: "old", pluginId: "sitespecific-smf-delta", data: policy(false, true, 4) } });
    const selected = await config.submit!({
      wizard: w, input: { configId: "carelon" }, storage: { pluginConfigs: {
        getWithSubsidiary: async () => ({ config: { id: "carelon", enabled: true,
          pluginKind: "trust-provider-edi", pluginId: "sitespecific-smf-carelon", data: policy(true, false, 1) } }),
      } },
    } as any);
    Object.assign(w.data, selected.data);
    expect(w.data.terminationPolicy).toEqual(policy(false, true, 4));
    expect(run.getRunBlocker!(w)).toMatch(/Save Parameters/);
    const saved = await params.submit!({ wizard: w, input: params.getFormData!(w) } as any);
    Object.assign(w.data, saved.data);
    expect(params.getSchema!(w)?.description).toMatch(/Generation does not establish carrier acceptance/);
    expect(params.getFormData!(w)).toMatchObject(policy(false, true, 4));
    expect(run.getRunBlocker!(w)).toBeUndefined();
  });
  it("rejects parameter changes while generating and rejects invalid lookbacks", () => {
    expect(() => params.submit!({ wizard: wizard({ progress: { run: { status: "in_progress" } } }), input: policy() } as any)).toThrow(/Generation is active/);
    for (const months of [0, 13, 1.5, "2", null]) {
      expect(() => params.submit!({ wizard: wizard(), input: { ...policy(), terminationLookbackMonths: months } } as any)).toThrow();
    }
  });
});
