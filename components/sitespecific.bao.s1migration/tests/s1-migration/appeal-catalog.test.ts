import { describe, expect, it } from "vitest";
import {
  APPEAL_CATALOG,
  appealForPolicyTitle,
  benefitKindForExactName,
  classifyAppealExemption,
  classifyElectionAppealPolicy,
  deletedAppealElectionNids,
  resolveAppealBenefitKinds,
  type AppealOwnedRow,
} from "../../scripts/s1-migration/lib/appeal-catalog";
import { PROFILES } from "../../scripts/s1-migration/sync-config";
import {
  createTrustBenefitEligibilityExemptionRequestSchema,
  trustBenefitEligibilityExemptionSourceSchema,
} from "../../../trust.benefits.eligibility.exemptions/shared/schema/trust/eligibility-exemptions-schema";
import { TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION } from "../../shared/exemption-source";

describe("S1 appeal catalog", () => {
  it("contains all nine exact policy titles", () => {
    expect(Object.keys(APPEAL_CATALOG)).toHaveLength(9);
    for (const title of [
      "EVENT CENTER Plan - Delta Appeal", "Participation Agreement - Delta Appeal",
      "RESTAURANT Plan - Delta Appeal", "UNITE HERE Plan - Delta Appeal",
      "EVENT CENTER Plan - HealthNet Appeal", "UNITE HERE Plan - HealthNet Appeal",
      "EVENT CENTER Plan - Kaiser Appeal", "RESTAURANT Plan - Kaiser Appeal",
      "UNITE HERE Plan - Kaiser Appeal",
    ]) expect(appealForPolicyTitle(title)).toBeDefined();
  });
  it("rejects unknown policy names and fuzzy benefit names", () => {
    expect(appealForPolicyTitle("Unknown Appeal")).toBeUndefined();
    expect(benefitKindForExactName("Delta Dental Plus")).toBeUndefined();
    expect(benefitKindForExactName("Delta Dental")).toBe("delta");
    expect(benefitKindForExactName("Delta")).toBe("delta");
    expect(benefitKindForExactName("Health Net")).toBe("healthnet");
    expect(benefitKindForExactName("Kaiser")).toBe("kaiser");
  });

  it("resolves the evidenced Delta title only through its unique mapped S1 NID", () => {
    const staged = [
      { nid: 2457515, title: "Delta" },
      { nid: 2457510, title: "Health Net" },
      { nid: 2457502, title: "Kaiser" },
      { nid: 99, title: "Delta Plus" },
    ];
    const mapped = new Map([[2457515, "target-delta"], [2457510, "target-healthnet"], [2457502, "target-kaiser"]]);
    const resolved = resolveAppealBenefitKinds(staged, mapped);
    expect(resolved.get("delta")).toEqual({ target: "target-delta", candidates: 1 });
    expect(resolved.get("healthnet")).toEqual({ target: "target-healthnet", candidates: 1 });
    expect(resolved.get("kaiser")).toEqual({ target: "target-kaiser", candidates: 1 });
    expect(resolveAppealBenefitKinds(staged, new Map()).get("delta")).toEqual({
      reason: "target_unmapped", candidates: 1,
    });
    expect(resolveAppealBenefitKinds([{ nid: 1, title: "Unknown" }], mapped).get("delta")).toEqual({
      reason: "missing", candidates: 0,
    });
    expect(resolveAppealBenefitKinds([...staged, { nid: 100, title: "Delta Dental" }], mapped).get("delta")).toEqual({
      reason: "ambiguous", candidates: 2,
    });
  });

  it("allows the ruled appeal date reject in production but never unmapped appeal benefits", () => {
    const allowed = PROFILES.production.steps.elections.allowRejects ?? [];
    expect(allowed).toContain("appeal_end_not_after_start");
    expect(allowed).not.toContain("appeal_benefit_unmapped");
    expect(PROFILES.dev.steps.elections.allowRejects).not.toContain("appeal_benefit_unmapped");
  });

  it("classifies create, stable rerun, correction, and withdrawal without adopting foreign rows", () => {
    const desired = {
      electionNid: 42,
      workerId: "worker-a",
      benefitId: "delta",
      plugin: "sitespecific-bao-start-delta",
      startYmd: "2026-01-01",
      endYmd: null,
    };
    const manual: AppealOwnedRow = {
      sourceKind: null,
      electionNid: null,
      workerId: "worker-a",
      benefitId: "delta",
      plugins: [desired.plugin],
      startYmd: desired.startYmd,
      endYmd: null,
    };
    const nativeBao = { ...manual, sourceKind: "bao_appeal" };
    expect(classifyAppealExemption([manual, nativeBao], desired)).toBe("create");

    const owned: AppealOwnedRow = {
      ...manual,
      sourceKind: "s1_appeal_election",
      electionNid: 42,
    };
    expect(classifyAppealExemption([manual, nativeBao, owned], desired)).toBe("unchanged");
    expect(classifyAppealExemption([owned], { ...desired, workerId: "worker-corrected" })).toBe("update");
    expect(classifyAppealExemption([owned], { ...desired, endYmd: "2026-06-01" })).toBe("update");
    expect(classifyAppealExemption([owned, { ...owned }], desired)).toBe("duplicate");
  });

  it("deletes vanished owned sources only with complete staging evidence", () => {
    expect(deletedAppealElectionNids([10, 20], new Set([10]), false)).toEqual([]);
    expect(deletedAppealElectionNids([10, 20], new Set([10]), true)).toEqual([20]);
    expect(deletedAppealElectionNids([20], new Set(), true)).toEqual([20]);
  });

  it("retains owned exemptions while their election still exists, even when classification fails", () => {
    const stagedElectionNids = new Set([10, 20, 30]);
    // The staged set deliberately includes unknown-title, ambiguous-policy, and
    // missing-policy rows; classification success is not a deletion condition.
    expect(deletedAppealElectionNids([10, 20, 30], stagedElectionNids, true)).toEqual([]);
    expect(deletedAppealElectionNids([10, 20, 30], new Set([10, 30]), true)).toEqual([20]);
    expect(deletedAppealElectionNids([10, 20, 30], new Set(), false)).toEqual([]);
  });

  it("classifies catalog, lifted, rejected, and ignored election policies", () => {
    expect(classifyElectionAppealPolicy({
      policyNid: 100,
      policyMatches: [{ title: "UNITE HERE Plan - Delta Appeal" }],
      owned: false,
    })).toEqual({
      kind: "catalog",
      catalog: { benefit: "delta", plugin: "sitespecific-bao-start-delta" },
      policyTitle: "UNITE HERE Plan - Delta Appeal",
    });

    // Owned election moved to a single staged non-appeal policy -> lifted
    expect(classifyElectionAppealPolicy({
      policyNid: 200,
      policyMatches: [{ title: "UNITE HERE Plan" }],
      owned: true,
    })).toEqual({ kind: "lifted", policyTitle: "UNITE HERE Plan" });

    // Non-owned election on a normal policy -> ignored
    expect(classifyElectionAppealPolicy({
      policyNid: 200,
      policyMatches: [{ title: "UNITE HERE Plan" }],
      owned: false,
    })).toEqual({ kind: "ignore" });

    // Unknown title containing "appeal" after normalization -> rejected (owned and non-owned)
    expect(classifyElectionAppealPolicy({
      policyNid: 201,
      policyMatches: [{ title: "UNITE HERE Plan - Vision Appeal" }],
      owned: true,
    })).toEqual({ kind: "reject", reason: "policy_name_unmapped" });
    expect(classifyElectionAppealPolicy({
      policyNid: 201,
      policyMatches: [{ title: "Special Ap-peal" }],
      owned: false,
    })).toEqual({ kind: "reject", reason: "policy_name_unmapped" });

    // Missing policy ref, unstaged policy node, ambiguous policy node -> rejected when owned
    expect(classifyElectionAppealPolicy({ policyNid: null, policyMatches: [], owned: true }))
      .toEqual({ kind: "reject", reason: "policy_ref_missing" });
    expect(classifyElectionAppealPolicy({ policyNid: 999, policyMatches: [], owned: true }))
      .toEqual({ kind: "reject", reason: "policy_source_missing" });
    expect(classifyElectionAppealPolicy({
      policyNid: 202,
      policyMatches: [{ title: "UNITE HERE Plan" }, { title: "Restaurant Plan" }],
      owned: true,
    })).toEqual({ kind: "reject", reason: "policy_source_ambiguous" });

    // Missing/unstaged/ambiguous non-appeal policy on non-owned election -> ignored
    expect(classifyElectionAppealPolicy({ policyNid: null, policyMatches: [], owned: false }))
      .toEqual({ kind: "ignore" });
    expect(classifyElectionAppealPolicy({ policyNid: 999, policyMatches: [], owned: false }))
      .toEqual({ kind: "ignore" });
    expect(classifyElectionAppealPolicy({
      policyNid: 202,
      policyMatches: [{ title: "UNITE HERE Plan" }, { title: "Restaurant Plan" }],
      owned: false,
    })).toEqual({ kind: "ignore" });
    // Ambiguous policy containing an appeal title on non-owned election -> rejected
    expect(classifyElectionAppealPolicy({
      policyNid: 203,
      policyMatches: [{ title: "UNITE HERE Plan - Delta Appeal" }, { title: "UNITE HERE Plan" }],
      owned: false,
    })).toEqual({ kind: "reject", reason: "policy_source_ambiguous" });
  });

  it("validates truthful migration provenance without exposing provenance on staff create", () => {
    const source = trustBenefitEligibilityExemptionSourceSchema.parse({
      kind: TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION,
      electionNid: "42",
      electionName: "EVENT CENTER Plan - Delta Appeal",
      policyNid: "9001",
      policyName: "EVENT CENTER Plan - Delta Appeal",
      startYmd: "2026-01-01",
      endYmd: null,
      active: true,
    });
    expect(source.kind).toBe(TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION);
    expect(() => createTrustBenefitEligibilityExemptionRequestSchema.parse({
      subscriberWorkerId: "worker-a",
      benefitId: "delta",
      eligibilityPlugins: ["sitespecific-bao-start-delta"],
      startYmd: "2026-01-01",
      source,
    })).toThrow();
  });
});