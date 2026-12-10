import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { RejectLog } from "../../scripts/s1-migration/lib/loader-utils";
import { emptySummary } from "../../scripts/s1-migration/lib/sync";

type StagedRow = {
  nid: number;
  title: string | null;
  changed: number | null;
  fields: Record<string, unknown>;
};

type ExemptionRow = {
  id: string;
  subscriberWorkerId: string;
  benefitId: string;
  eligibilityPlugins: string[];
  startYmd: string;
  endYmd: string | null;
  description: string;
  source: {
    kind: "s1_appeal_election";
    electionNid: string;
    electionName: string;
    policyNid: string | null;
    policyName: string | null;
    startYmd: string;
    endYmd: string | null;
    active: boolean | null;
  };
};

const state = vi.hoisted(() => ({
  benefits: [] as StagedRow[],
  jsonPolicies: [] as StagedRow[],
  trustPolicies: [] as StagedRow[],
  elections: [] as StagedRow[],
  benefitMap: new Map<number, string>(),
  workerMap: new Map<number, { s2Id: string }>(),
  exemptions: [] as ExemptionRow[],
  nextExemptionId: 1,
  bundleComplete: false,
}));

const dialect = new PgDialect();

vi.mock("../../server/storage/db", () => ({
  db: {
    execute: vi.fn(async (query: SQL) => {
      const text = dialect.sqlToQuery(query).sql;
      if (text.includes("FROM trust_benefit_eligibility_exemptions")) {
        const nids = [...new Set(state.exemptions.map((e) => Number(e.source.electionNid)))];
        return { rows: nids.map((nid) => ({ nid })) };
      }
      if (text.includes("s1_staging.range_generations")) {
        return { rows: [{ planned: state.bundleComplete, complete: state.bundleComplete }] };
      }
      return { rows: [] };
    }),
  },
  pool: { end: async () => {} },
}));

vi.mock("../../server/storage/database", () => ({ storage: {} }));
vi.mock("../../server/storage/drain-storage-side-effects", () => ({ drainStorageSideEffects: async () => {} }));
vi.mock("../../server/middleware/request-context", () => ({
  withNotificationsSuppressed: async (fn: () => unknown) => fn(),
  withChargePluginsSuppressed: async (fn: () => unknown) => fn(),
}));
vi.mock("../../server/plugins/system/oneoff/plugins/s1-migration/elections", () => ({
  s1Elections: {},
}));
vi.mock("../../server/plugins/system/oneoff/plugins/s1-migration/eligibility-exemptions", () => ({
  s1EligibilityExemptions: {
    listByS1AppealElectionNids: vi.fn(async (nids: number[]) =>
      state.exemptions.filter((e) => nids.includes(Number(e.source.electionNid))),
    ),
    upsertForS1AppealElection: vi.fn(async (input: {
      electionNid: number;
      electionName: string;
      policyNid?: number | null;
      policyName?: string | null;
      subscriberWorkerId: string;
      benefitId: string;
      eligibilityPlugins: string[];
      startYmd: string;
      endYmd: string | null;
      active?: boolean | null;
    }) => {
      const matches = state.exemptions.filter((e) => Number(e.source.electionNid) === input.electionNid);
      if (matches.length > 1) {
        throw new Error("duplicate S1-owned exemptions exist");
      }
      const row: ExemptionRow = {
        id: matches[0]?.id ?? `ex-${state.nextExemptionId++}`,
        subscriberWorkerId: input.subscriberWorkerId,
        benefitId: input.benefitId,
        eligibilityPlugins: [...input.eligibilityPlugins],
        startYmd: input.startYmd,
        endYmd: input.endYmd,
        description: `S1 appeal election ${input.electionNid}: ${input.electionName}`,
        source: {
          kind: "s1_appeal_election",
          electionNid: String(input.electionNid),
          electionName: input.electionName,
          policyNid: input.policyNid == null ? null : String(input.policyNid),
          policyName: input.policyName ?? null,
          startYmd: input.startYmd,
          endYmd: input.endYmd,
          active: input.active ?? null,
        },
      };
      if (matches.length === 0) {
        state.exemptions.push(row);
        return { exemption: row, created: true, changed: true };
      }
      const idx = state.exemptions.indexOf(matches[0]);
      const changed = JSON.stringify(matches[0]) !== JSON.stringify(row);
      state.exemptions[idx] = row;
      return { exemption: row, created: false, changed };
    }),
    deleteForS1AppealElection: vi.fn(async (electionNid: number) => {
      const matches = state.exemptions.filter((e) => Number(e.source.electionNid) === electionNid);
      if (matches.length > 1) {
        throw new Error("duplicate S1-owned exemptions exist");
      }
      if (matches.length === 0) return false;
      state.exemptions = state.exemptions.filter((e) => Number(e.source.electionNid) !== electionNid);
      return true;
    }),
  },
}));

vi.mock("../../scripts/s1-migration/lib/script-env", () => ({
  getEnvironmentVariable: () => undefined,
}));
vi.mock("../../scripts/s1-migration/lib/staging", () => ({
  ensureStagingSchema: async () => {},
  recordRun: async () => 1,
}));
vi.mock("../../scripts/s1-migration/lib/idmap", () => ({
  ensureIdMap: async () => {},
  getMappings: vi.fn(async (_entity: string, nids: number[]) => {
    const out = new Map<number, { s2Id: string }>();
    for (const nid of nids) {
      const m = state.workerMap.get(nid);
      if (m) out.set(nid, m);
    }
    return out;
  }),
  putMapping: async () => {},
  advanceFingerprints: async () => {},
}));
vi.mock("../../scripts/s1-migration/lib/resolvers", () => ({
  targetNidsOf: () => [],
  resolveBenefitNidMap: vi.fn(async () => ({ map: state.benefitMap })),
}));
vi.mock("../../scripts/s1-migration/lib/loader-utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../scripts/s1-migration/lib/loader-utils")>();
  return {
    ...actual,
    loadStaged: vi.fn(async (bundle: string) => {
      if (bundle === "sirius_trust_benefit") return state.benefits;
      if (bundle === "sirius_json_definition") return state.jsonPolicies;
      if (bundle === "sirius_trust_policy") return state.trustPolicies;
      return [];
    }),
    pagedStaged: vi.fn(async function* (bundle: string) {
      if (bundle === "sirius_trust_worker_election" && state.elections.length > 0) {
        yield state.elections;
      }
    }),
    stagedCountOf: vi.fn(async (bundle: string) => {
      if (bundle === "sirius_json_definition") return state.jsonPolicies.length;
      if (bundle === "sirius_trust_policy") return state.trustPolicies.length;
      return 0;
    }),
  };
});

import { reconcileAppealExemptions } from "../../scripts/s1-migration/load-elections";

function makeElection(nid: number, policyNid: number | null, workerNid = 5001): StagedRow {
  const fields: Record<string, unknown> = {
    field_sirius_worker: workerNid,
    field_sirius_date_start: "2026-01-01 00:00:00",
    field_sirius_active: "Yes",
  };
  if (policyNid != null) fields.field_sirius_trust_policy = policyNid;
  return { nid, title: `Election ${nid}`, changed: 1767225600, fields };
}

function makeOwnedExemption(electionNid: number, id = `ex-${electionNid}`): ExemptionRow {
  return {
    id,
    subscriberWorkerId: "worker-1",
    benefitId: "benefit-delta",
    eligibilityPlugins: ["sitespecific-bao-start-delta"],
    startYmd: "2026-01-01",
    endYmd: null,
    description: `S1 appeal election ${electionNid}: UNITE HERE Plan - Delta Appeal`,
    source: {
      kind: "s1_appeal_election",
      electionNid: String(electionNid),
      electionName: "UNITE HERE Plan - Delta Appeal",
      policyNid: "9001",
      policyName: "UNITE HERE Plan - Delta Appeal",
      startYmd: "2026-01-01",
      endYmd: null,
      active: true,
    },
  };
}

async function runReconcile(dryRun = false) {
  const report: Record<string, unknown> = {};
  const rejects = new RejectLog();
  const summary = emptySummary();
  await reconcileAppealExemptions(report, rejects, summary, state.elections.length, dryRun);
  return {
    report,
    appealExemptions: report.appealExemptions as {
      created: number;
      updated: number;
      unchanged: number;
      deleted: number;
      lifted: number;
      liftedSamples: number[];
      deletionSweepComplete: boolean;
    },
    rejects,
    summary,
  };
}

describe("reconcileAppealExemptions — lifted appeals", () => {
  beforeEach(() => {
    state.benefits = [
      { nid: 2457515, title: "Delta", changed: null, fields: {} },
      { nid: 2457510, title: "Health Net", changed: null, fields: {} },
      { nid: 2457502, title: "Kaiser", changed: null, fields: {} },
    ];
    state.benefitMap = new Map([
      [2457515, "benefit-delta"],
      [2457510, "benefit-healthnet"],
      [2457502, "benefit-kaiser"],
    ]);
    state.workerMap = new Map([[5001, { s2Id: "worker-1" }]]);
    state.jsonPolicies = [
      { nid: 9001, title: "UNITE HERE Plan - Delta Appeal", changed: null, fields: {} },
      { nid: 9002, title: "UNITE HERE Plan", changed: null, fields: {} },
      { nid: 9003, title: "UNITE HERE Plan - Vision Appeal", changed: null, fields: {} },
      { nid: 9004, title: "UNITE HERE Plan", changed: null, fields: {} },
    ];
    state.trustPolicies = [
      { nid: 9004, title: "Restaurant Plan", changed: null, fields: {} },
    ];
    state.elections = [];
    state.exemptions = [];
    state.nextExemptionId = 1;
    state.bundleComplete = false;
  });

  it("removes the exemption for an owned election moved to a non-appeal policy and is idempotent on rerun", async () => {
    state.exemptions = [makeOwnedExemption(101)];
    state.elections = [makeElection(101, 9002)];

    const first = await runReconcile(false);
    expect(first.appealExemptions.deletionSweepComplete).toBe(false);
    expect(first.appealExemptions.lifted).toBe(1);
    expect(first.appealExemptions.liftedSamples).toEqual([101]);
    expect(first.appealExemptions.deleted).toBe(0);
    expect(first.summary.deleted).toBe(1);
    expect(first.rejects.counts).toEqual({});
    expect(state.exemptions).toHaveLength(0);

    const second = await runReconcile(false);
    expect(second.appealExemptions.lifted).toBe(0);
    expect(second.appealExemptions.liftedSamples).toEqual([]);
    expect(second.summary.deleted).toBe(0);
    expect(second.rejects.counts).toEqual({});
  });

  it("counts and samples lifted appeals under --dry-run without deleting the exemption", async () => {
    state.exemptions = [makeOwnedExemption(102)];
    state.elections = [makeElection(102, 9002)];

    const res = await runReconcile(true);
    expect(res.appealExemptions.lifted).toBe(1);
    expect(res.appealExemptions.liftedSamples).toEqual([102]);
    expect(res.summary.deleted).toBe(1);
    expect(res.rejects.counts).toEqual({});
    expect(state.exemptions).toHaveLength(1);
  });

  it("rejects owned elections moved to an uncatalogued appeal policy title and leaves the exemption untouched", async () => {
    state.exemptions = [makeOwnedExemption(103)];
    state.elections = [makeElection(103, 9003)];

    const res = await runReconcile(false);
    expect(res.appealExemptions.lifted).toBe(0);
    expect(res.summary.deleted).toBe(0);
    expect(res.rejects.counts.appeal_name_unmapped).toBe(1);
    expect(res.rejects.samples.appeal_name_unmapped).toEqual([
      { nid: 103, policyNid: 9003, reason: "policy_name_unmapped" },
    ]);
    expect(state.exemptions).toHaveLength(1);
  });

  it("rejects owned elections with removed policy ref, unstaged policy NID, or ambiguous policy node", async () => {
    state.exemptions = [
      makeOwnedExemption(104),
      makeOwnedExemption(105),
      makeOwnedExemption(106),
    ];
    state.elections = [
      makeElection(104, null),
      makeElection(105, 9999),
      makeElection(106, 9004),
    ];

    const res = await runReconcile(false);
    expect(res.appealExemptions.lifted).toBe(0);
    expect(res.summary.deleted).toBe(0);
    expect(res.rejects.counts.appeal_name_unmapped).toBe(3);
    expect(res.rejects.samples.appeal_name_unmapped).toEqual([
      { nid: 104, policyNid: null, reason: "policy_ref_missing" },
      { nid: 105, policyNid: 9999, reason: "policy_source_missing" },
      { nid: 106, policyNid: 9004, reason: "policy_source_ambiguous" },
    ]);
    expect(state.exemptions).toHaveLength(3);
  });

  it("ignores non-owned elections on a normal policy", async () => {
    state.elections = [makeElection(107, 9002)];

    const res = await runReconcile(false);
    expect(res.appealExemptions.lifted).toBe(0);
    expect(res.appealExemptions.created).toBe(0);
    expect(res.summary.deleted).toBe(0);
    expect(res.rejects.counts).toEqual({});
    expect(state.exemptions).toHaveLength(0);
  });

  it("recreates the exemption if a lifted election is later moved back to a catalog appeal policy", async () => {
    state.exemptions = [makeOwnedExemption(108)];
    state.elections = [makeElection(108, 9002)];

    const lifted = await runReconcile(false);
    expect(lifted.appealExemptions.lifted).toBe(1);
    expect(state.exemptions).toHaveLength(0);

    state.elections = [makeElection(108, 9001)];
    const restored = await runReconcile(false);
    expect(restored.appealExemptions.lifted).toBe(0);
    expect(restored.appealExemptions.created).toBe(1);
    expect(restored.rejects.counts).toEqual({});
    expect(state.exemptions).toHaveLength(1);
    expect(state.exemptions[0].source.electionNid).toBe("108");
  });

  it("rejects with appeal_exemption_write_failed when deleting a lifted exemption throws (duplicate owned rows)", async () => {
    state.exemptions = [
      makeOwnedExemption(109, "ex-109-a"),
      makeOwnedExemption(109, "ex-109-b"),
    ];
    state.elections = [makeElection(109, 9002)];

    const dry = await runReconcile(true);
    expect(dry.appealExemptions.lifted).toBe(0);
    expect(dry.rejects.counts.appeal_exemption_write_failed).toBe(1);
    expect(dry.rejects.samples.appeal_exemption_write_failed).toEqual([
      { nid: 109, code: "duplicate_owned_rows" },
    ]);

    const live = await runReconcile(false);
    expect(live.appealExemptions.lifted).toBe(0);
    expect(live.rejects.counts.appeal_exemption_write_failed).toBe(1);
    expect(live.rejects.samples.appeal_exemption_write_failed).toEqual([
      { nid: 109, code: "duplicate_owned_rows" },
    ]);
    expect(state.exemptions).toHaveLength(2);
  });

  it("caps liftedSamples at 25 while counting all lifted appeals", async () => {
    for (let nid = 200; nid < 230; nid++) {
      state.exemptions.push(makeOwnedExemption(nid));
      state.elections.push(makeElection(nid, 9002));
    }

    const res = await runReconcile(false);
    expect(res.appealExemptions.lifted).toBe(30);
    expect(res.appealExemptions.liftedSamples).toHaveLength(25);
    expect(res.appealExemptions.liftedSamples[0]).toBe(200);
    expect(res.appealExemptions.liftedSamples[24]).toBe(224);
    expect(res.summary.deleted).toBe(30);
    expect(res.rejects.counts).toEqual({});
  });
});
