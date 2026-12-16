import "./fixtures/coverage-classification";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse } from "csv-parse/sync";
import { mlkAcct } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-smf-mlk";
import { LEGACY_CSV_LAYOUTS } from "./fixtures/legacy-layouts";
import { ediReadFixture, registeredEdiPlugins, segmentStartRow } from "./fixtures/harness";
import * as coverageEvidenceModule from "../../server/plugins/trust/provider-edi/coverage-evidence";
import { trustProviderEdiWizardPlugin } from "../../server/plugins/wizards/plugins/trust-provider-edi";

const mlkPlugin = registeredEdiPlugins().find((p) => p.id === "sitespecific-smf-mlk")!;
const columns = LEGACY_CSV_LAYOUTS["sitespecific-smf-mlk"].columns;
const memAcctCol = columns.indexOf("MEM ACCT");
const depAcctCol = columns.indexOf("DEP ACCT");
const memDepCol = columns.indexOf("MEM/DEP");

interface DepSpec {
  id: string;
  workerId: string;
  relationSiriusId: string | null;
  workerSiriusId: string | null;
  unionId?: string | null;
  externalId?: string | null;
  ssn?: string | null;
}

async function runMlkBatch(spec: {
  subscriberWorkerId?: string;
  subscriberSiriusId: string | null;
  subscriberUnionId?: string | null;
  subscriberExternalId?: string | null;
  deps: DepSpec[];
}) {
  const subWorkerId = spec.subscriberWorkerId ?? "sub-worker";
  const wmb = {
    id: "wmb-sub",
    workerId: subWorkerId,
    benefitId: "benefit-mlk",
    employerId: "emp-1",
    sourceRelationId: null,
    year: 2026,
    month: 10,
  };
  const subscriber = {
    contactId: "sub-contact",
    workerSiriusId: spec.subscriberSiriusId,
    ssn: "111223333",
    givenName: "Sub",
    familyName: "Member",
    middleName: null,
    email: "sub@example.com",
    birthDate: "1980-01-02",
    genderCode: "M",
  };
  const depRows = spec.deps.map((d, idx) => ({
    depWmbId: `dep-wmb-${idx}`,
    employerId: "emp-1",
    benefitId: "benefit-mlk",
    year: 2026,
    month: 10,
    depWorkerId: d.workerId,
    sourceRelationId: `rel-${d.id}`,
    relationId: `rel-${d.id}`,
    subscriberWorkerId: subWorkerId,
    relationSiriusId: d.relationSiriusId,
    contactId: `dep-contact-${idx}`,
    workerSiriusId: d.workerSiriusId,
    ssn: d.ssn ?? `99900000${idx}`,
    givenName: `Dep${idx}`,
    familyName: "Member",
    middleName: null,
    email: null,
    birthDate: "2010-05-06",
    genderCode: "F",
  }));
  const starts = [
    segmentStartRow(wmb, { restart: 10 }),
    ...depRows.map((d) =>
      segmentStartRow(
        { id: d.depWmbId, workerId: d.depWorkerId, benefitId: d.benefitId, year: d.year, month: d.month },
        { restart: 10 },
      ),
    ),
  ];
  const altIdRows: Array<{ workerId: string; typeId: string; value: string }> = [];
  if (spec.subscriberUnionId != null) {
    altIdRows.push({ workerId: subWorkerId, typeId: "type-union", value: spec.subscriberUnionId });
  }
  if (spec.subscriberExternalId != null) {
    altIdRows.push({ workerId: subWorkerId, typeId: "type-ext", value: spec.subscriberExternalId });
  }
  for (const d of spec.deps) {
    if (d.unionId != null) {
      altIdRows.push({ workerId: d.workerId, typeId: "type-union", value: d.unionId });
    }
    if (d.externalId != null) {
      altIdRows.push({ workerId: d.workerId, typeId: "type-ext", value: d.externalId });
    }
  }
  const postalPhoneReads = depRows.flatMap(() => [[], []]);
  const fixture = ediReadFixture([
    [wmb],
    [{ id: "benefit-mlk", siriusId: "M" }],
    depRows,
    starts,
    // Case-insensitive option name matching for Union ID and External ID
    [
      { id: "type-other", name: "AAT" },
      { id: "type-union", name: "union id" },
      { id: "type-ext", name: "EXTERNAL ID" },
    ],
    altIdRows,
    [subscriber],
    [],
    [],
    ...postalPhoneReads,
  ]);
  const runWarnings: string[] = [];
  fixture.ctx.runWarnings = runWarnings;
  const rows = await mlkPlugin.processBatch(["wmb-sub"], fixture.ctx);
  fixture.assertReadsConsumed();
  const encoded = rows.map((row) => parse(mlkPlugin.encodeRow(row, fixture.ctx))[0] as string[]);
  return { rows, encoded, runWarnings };
}

describe("MLK EDI mlkAcct() S1 account resolution", () => {
  it("uses External ID starting with U for subscribers, ignoring Union ID", () => {
    expect(
      mlkAcct({ workerSiriusId: "4100", unionId: "U999", externalId: "U123" }, true),
    ).toBe("U123");
  });

  it("falls back to Sirius ID for subscribers when External ID does not start with U", () => {
    expect(
      mlkAcct({ workerSiriusId: "4100", unionId: "U999", externalId: "X9" }, true),
    ).toBe("4100");
    expect(
      mlkAcct({ workerSiriusId: "4100", unionId: null, externalId: "u123" }, true),
    ).toBe("4100");
  });

  it("prefers Union ID over External ID for dependents when both start with U", () => {
    expect(
      mlkAcct({ workerSiriusId: "5100", unionId: "U5", externalId: "U6" }, false),
    ).toBe("U5");
  });

  it("uses External ID for dependents when Union ID is absent or non-U", () => {
    expect(
      mlkAcct({ workerSiriusId: "5100", unionId: null, externalId: "U6" }, false),
    ).toBe("U6");
    expect(
      mlkAcct({ workerSiriusId: "5100", unionId: "X5", externalId: "U6" }, false),
    ).toBe("U6");
  });

  it("falls back to Sirius ID for dependents when neither Union nor External ID starts with U", () => {
    expect(
      mlkAcct({ workerSiriusId: "5100", unionId: "X5", externalId: "X6" }, false),
    ).toBe("5100");
    expect(
      mlkAcct({ workerSiriusId: "5100", unionId: null, externalId: null }, false),
    ).toBe("5100");
  });

  it("returns empty string when no U-account and no Sirius ID are present", () => {
    for (const sid of [null, "", "   "]) {
      expect(mlkAcct({ workerSiriusId: sid, unionId: null, externalId: "X9" }, true)).toBe("");
      expect(mlkAcct({ workerSiriusId: sid, unionId: "X5", externalId: "X6" }, false)).toBe("");
    }
  });
});

describe("MLK EDI batch account resolution and blank-ID warnings", () => {
  it("resolves subscriber External ID U123 and dependent Union/External/Sirius precedence in preview rows and CSV", async () => {
    expect(memAcctCol).toBe(4);
    expect(depAcctCol).toBe(5);
    expect(memDepCol).toBe(6);

    const { rows, encoded, runWarnings } = await runMlkBatch({
      subscriberWorkerId: "worker-sub-1",
      subscriberSiriusId: "4100",
      subscriberUnionId: "U999",
      subscriberExternalId: "U123",
      deps: [
        { id: "both", workerId: "worker-dep-both", relationSiriusId: "SP", workerSiriusId: "5001", unionId: "U5", externalId: "U6" },
        { id: "ext-only", workerId: "worker-dep-ext", relationSiriusId: "C", workerSiriusId: "5002", unionId: null, externalId: "U6" },
        { id: "fallback", workerId: "worker-dep-sid", relationSiriusId: "C", workerSiriusId: "5003", unionId: "X5", externalId: "X6" },
      ],
    });

    expect(runWarnings).toEqual([]);
    expect(rows.map((r) => [r.memDep, r.memAcct, r.depAcct])).toEqual([
      ["M", "U123", "U123"],
      ["D", "U123", "U5"],
      ["D", "U123", "U6"],
      ["D", "U123", "5003"],
    ]);
    expect(encoded.map((c) => [c[memDepCol], c[memAcctCol], c[depAcctCol]])).toEqual([
      ["M", "U123", "U123"],
      ["D", "U123", "U5"],
      ["D", "U123", "U6"],
      ["D", "U123", "5003"],
    ]);
  });

  it("falls back to subscriber Sirius ID when subscriber External ID is non-U (X9)", async () => {
    const { rows, encoded, runWarnings } = await runMlkBatch({
      subscriberWorkerId: "worker-sub-x9",
      subscriberSiriusId: "4100",
      subscriberExternalId: "X9",
      deps: [
        { id: "dep", workerId: "worker-dep-1", relationSiriusId: "SP", workerSiriusId: "5001" },
      ],
    });

    expect(runWarnings).toEqual([]);
    expect(rows.map((r) => [r.memDep, r.memAcct, r.depAcct])).toEqual([
      ["M", "4100", "4100"],
      ["D", "4100", "5001"],
    ]);
    expect(encoded.map((c) => [c[memDepCol], c[memAcctCol], c[depAcctCol]])).toEqual([
      ["M", "4100", "4100"],
      ["D", "4100", "5001"],
    ]);
  });

  it("emits blank DEP ACCT with a single run warning and no error when a dependent has no Sirius ID or U-account", async () => {
    const { rows, encoded, runWarnings } = await runMlkBatch({
      subscriberWorkerId: "worker-sub-ok",
      subscriberSiriusId: "4100",
      deps: [
        { id: "blank", workerId: "worker-dep-blank", relationSiriusId: "C", workerSiriusId: null, unionId: "X1", externalId: null },
        { id: "ok", workerId: "worker-dep-ok", relationSiriusId: "SP", workerSiriusId: "5002" },
      ],
    });

    expect(rows.map((r) => [r.memDep, r.memAcct, r.depAcct])).toEqual([
      ["M", "4100", "4100"],
      ["D", "4100", ""],
      ["D", "4100", "5002"],
    ]);
    expect(encoded.map((c) => [c[memDepCol], c[memAcctCol], c[depAcctCol]])).toEqual([
      ["M", "4100", "4100"],
      ["D", "4100", ""],
      ["D", "4100", "5002"],
    ]);
    expect(runWarnings).toEqual([
      "MLK: worker worker-dep-blank has no Sirius ID or U-account; MEM/DEP ACCT left blank",
    ]);
  });

  it("emits blank MEM/DEP ACCT with a single run warning and no error when a subscriber has no Sirius ID or U-account", async () => {
    const { rows, encoded, runWarnings } = await runMlkBatch({
      subscriberWorkerId: "worker-sub-blank",
      subscriberSiriusId: null,
      subscriberExternalId: "X9",
      deps: [
        { id: "ok", workerId: "worker-dep-ok", relationSiriusId: "SP", workerSiriusId: "5002" },
      ],
    });

    expect(rows.map((r) => [r.memDep, r.memAcct, r.depAcct])).toEqual([
      ["M", "", ""],
      ["D", "", "5002"],
    ]);
    expect(encoded.map((c) => [c[memDepCol], c[memAcctCol], c[depAcctCol]])).toEqual([
      ["M", "", ""],
      ["D", "", "5002"],
    ]);
    expect(runWarnings).toEqual([
      "MLK: worker worker-sub-blank has no Sirius ID or U-account; MEM/DEP ACCT left blank",
    ]);
  });
});

describe("EDI wizard runWarnings persistence and refresh-pass reset", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("persists MLK run warnings in reportMeta and Deliver step data, and resets them on a refreshed pass", async () => {
    const wmb = {
      id: "wmb-sub",
      workerId: "worker-sub-blank",
      benefitId: "benefit-mlk",
      employerId: "emp-1",
      sourceRelationId: null,
      year: 2026,
      month: 10,
    };
    const subscriber = {
      contactId: "sub-contact",
      workerSiriusId: null,
      ssn: "111223333",
      givenName: "Sub",
      familyName: "Blank",
      middleName: null,
      email: "sub@example.com",
      birthDate: "1980-01-02",
      genderCode: "M",
    };
    const onePassReads = () => [
      // wmbPrimaryKeys: resolveBenefitIds + wmbRows
      [{ id: "benefit-mlk", siriusId: "M" }],
      [{ ...wmb, subscriberWorkerId: null, employerSiriusId: "100" }],
      // buildMemberUnits: wmbRows, trustBenefits, depWmbRows, starts, optionsWorkerIdType, subscriber, postal, phone
      [wmb],
      [{ id: "benefit-mlk", siriusId: "M" }],
      [],
      [segmentStartRow(wmb, { restart: 10 })],
      [],
      [subscriber],
      [],
      [],
    ];
    // Two passes (initial + refreshed after fingerprint change on final validation)
    const dbFixture = ediReadFixture([...onePassReads(), ...onePassReads()]);

    let evidenceCalls = 0;
    vi.spyOn(coverageEvidenceModule, "readCoverageEvidence").mockImplementation(async () => ({
      rule: "exclude-conflicting",
      excludedIds: new Set(),
      starts: new Map(),
      terminationCandidates: null,
      exclusions: [],
      warnings: [],
      chosenSources: [],
      invalidatedChoices: [],
      exclusionDigest: "none",
      // Different fingerprint on second call forces a refreshed pass
      fingerprint: ++evidenceCalls === 1 ? "fp-1" : "fp-2",
      population: 1,
      timings: [],
      budget: {
        check: () => {},
        retain: () => {},
        release: () => {},
        log: () => {},
        yield: async () => {},
      },
    }) as any);

    const persisted: Record<string, unknown>[] = [];
    const wizardData: Record<string, unknown> = {
      config: {
        configId: "cfg-mlk",
        pluginId: "sitespecific-smf-mlk",
        name: "MLK",
        providerId: null,
        sftpClientId: null,
        data: {},
      },
      input: { asOfDate: "2026-10-01" },
      terminationPolicy: {
        explicitSubscriberTerminations: false,
        explicitDependentTerminations: false,
        terminationLookbackMonths: 1,
      },
    };
    const runStep = trustProviderEdiWizardPlugin.steps.find((s) => s.id === "run")!;
    const deliverStep = trustProviderEdiWizardPlugin.steps.find((s) => s.id === "deliver")!;

    const result = await runStep.run!({
      wizardId: "wiz-mlk",
      wizard: { id: "wiz-mlk", type: "trust_provider_edi", data: wizardData } as any,
      storage: {
        readOnly: dbFixture.ctx.storage.readOnly,
        wizards: {
          mergeData: async () => ({ id: "wiz-mlk" }),
          deleteReportData: async () => { persisted.length = 0; },
          saveReportData: async (_id: string, pk: string, row: Record<string, unknown>) => {
            persisted.push(row);
            return { id: `id:${pk}` };
          },
          deleteReportDataById: async () => true,
        },
      } as any,
      reportProgress: vi.fn(),
      input: {},
    } as any);

    dbFixture.assertReadsConsumed();
    expect(evidenceCalls).toBe(2);

    const expectedRunWarnings = {
      count: 1,
      warnings: [
        "MLK: worker worker-sub-blank has no Sirius ID or U-account; MEM/DEP ACCT left blank",
      ],
    };
    expect((result?.data?.reportMeta as any)?.runWarnings).toEqual(expectedRunWarnings);

    const deliverData = await deliverStep.getData!({
      wizardId: "wiz-mlk",
      wizard: {
        id: "wiz-mlk",
        type: "trust_provider_edi",
        data: {
          ...wizardData,
          ...result?.data,
          progress: { run: { status: "completed" } },
        },
      } as any,
      storage: {} as any,
    } as any);

    expect(deliverData).toMatchObject({
      ready: true,
      runWarnings: expectedRunWarnings,
    });
  });
});
