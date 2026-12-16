import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BaoPremiumCoverageTier } from "@shared/schema";
import { logger } from "../../../../server/logger";
import { trustProviderEdiPluginRegistry } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/registry";
import type { EdiMemberUnit } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import { BAO_LEGACY_LAYOUTS } from "./fixtures/legacy-layouts";

const { buildMemberUnitsMock, actualBuildMemberUnitsRef } = vi.hoisted(() => ({
  buildMemberUnitsMock: vi.fn(),
  actualBuildMemberUnitsRef: {
    current: null as null | typeof import("../../../trust.providers.edi/server/plugins/trust/provider-edi/base").buildMemberUnits,
  },
}));

vi.mock("../../../trust.providers.edi/server/plugins/trust/provider-edi/base", async () => {
  const actual = await vi.importActual<
    typeof import("../../../trust.providers.edi/server/plugins/trust/provider-edi/base")
  >("../../../trust.providers.edi/server/plugins/trust/provider-edi/base");
  actualBuildMemberUnitsRef.current = actual.buildMemberUnits;
  return {
    ...actual,
    buildMemberUnits: (...args: unknown[]) => buildMemberUnitsMock(...args),
  };
});

import { ediReadFixture } from "../../../trust.providers.edi/tests/edi/fixtures/harness";

import {
  kaiserEncodeNumber,
  kaiserSsn,
  kaiserPremiumTier,
} from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser";

function makeMember(overrides: Partial<EdiMemberUnit["subscriber"]> = {}): EdiMemberUnit["subscriber"] {
  return {
    contactId: "c-1",
    workerSiriusId: null,
    email: null,
    ssn: "123456789",
    givenName: "JANE",
    familyName: "DOE",
    middleName: null,
    birthDate: "1985-04-12",
    genderCode: "F",
    postal: null,
    phoneNumber: null,
    ...overrides,
  };
}

function makeDependent(
  relationId: string,
  overrides: Partial<EdiMemberUnit["dependents"][number]> = {},
): EdiMemberUnit["dependents"][number] {
  return {
    ...makeMember({
      contactId: `c-dep-${relationId}`,
      ssn: "987654321",
      givenName: "CHILD",
    }),
    workerId: `dep-${relationId}`,
    relationId,
    relationSiriusId: "C",
    coverageStartYmd: "2026-01-01",
    isCobra: false,
    ...overrides,
  };
}

function makeUnit(
  id: string,
  dependents: EdiMemberUnit["dependents"],
  subscriberOverrides: Partial<EdiMemberUnit["subscriber"]> = {},
): EdiMemberUnit {
  return {
    wmb: {
      id,
      workerId: `w-${id}`,
      benefitId: "ben-kaiser",
      employerId: "emp-1",
      month: 4,
      year: 2026,
      sourceRelationId: null,
    },
    benefitSiriusId: "K",
    subscriber: makeMember(subscriberOverrides),
    coverageStartYmd: "2026-01-01",
    isCobra: false,
    dependents,
  };
}

function fieldSlice(line: string, fieldName: string): string {
  const layout = BAO_LEGACY_LAYOUTS["sitespecific-bao-kaiser"];
  let offset = 0;
  for (const [name, width] of layout.fields) {
    if (name === fieldName) return line.slice(offset, offset + width);
    offset += width;
  }
  throw new Error(`Unknown field ${fieldName}`);
}

describe("Kaiser EDI dues amount and SSN zero-fill", () => {
  beforeEach(() => {
    buildMemberUnitsMock.mockReset();
    vi.restoreAllMocks();
  });

  it("encodes signed-overpunch dues amounts", () => {
    expect(kaiserEncodeNumber(512.34)).toBe("005123D");
    expect(kaiserEncodeNumber(0)).toBe("000000{");
  });

  it("zero-fills missing and short SSNs to 9 digits", () => {
    expect(kaiserSsn(null)).toBe("000000000");
    expect(kaiserSsn("")).toBe("000000000");
    expect(kaiserSsn("123-45-678")).toBe("012345678");
    expect(kaiserSsn("123456789")).toBe("123456789");
  });

  it("maps dependent counts to coverage tiers", () => {
    expect(kaiserPremiumTier(0)).toBe("1");
    expect(kaiserPremiumTier(1)).toBe("2");
    expect(kaiserPremiumTier(2)).toBe("3+");
    expect(kaiserPremiumTier(3)).toBe("3+");
  });

  it("populates subscriber dues by tier and effective month, leaves dependents 000000{, and zero-fills missing SSNs", async () => {
    const plugin = trustProviderEdiPluginRegistry.get("sitespecific-bao-kaiser")!;
    expect(plugin.getColumns().some((c) => c.header === "Dues Amount")).toBe(true);

    buildMemberUnitsMock.mockResolvedValue([
      makeUnit("wmb-0", []),
      makeUnit("wmb-1", [makeDependent("r1", { ssn: null })]),
      makeUnit("wmb-3", [
        makeDependent("r2"),
        makeDependent("r3"),
        makeDependent("r4"),
      ]),
    ]);

    const rateTable: Array<{ benefitId: string; coverageTier: BaoPremiumCoverageTier; effectiveYmd: string; rate: string }> = [
      { benefitId: "ben-kaiser", coverageTier: "1", effectiveYmd: "2025-01-01", rate: "400.00" },
      { benefitId: "ben-kaiser", coverageTier: "1", effectiveYmd: "2026-01-01", rate: "512.34" },
      { benefitId: "ben-kaiser", coverageTier: "1", effectiveYmd: "2026-07-01", rate: "600.00" },
      { benefitId: "ben-kaiser", coverageTier: "2", effectiveYmd: "2026-01-01", rate: "950.50" },
      { benefitId: "ben-kaiser", coverageTier: "3+", effectiveYmd: "2026-04-01", rate: "1325.00" },
    ];

    const getAllTrustBenefits = vi.fn(async () => [
      { id: "ben-other", siriusId: "HN" },
      { id: "ben-kaiser", siriusId: "K" },
    ]);
    const getEffectiveRate = vi.fn(async (benefitId: string, tier: BaoPremiumCoverageTier, asOfYmd: string) => {
      const matching = rateTable
        .filter((r) => r.benefitId === benefitId && r.coverageTier === tier && r.effectiveYmd <= asOfYmd)
        .sort((a, b) => b.effectiveYmd.localeCompare(a.effectiveYmd));
      return matching[0];
    });

    const ctx = {
      configId: "cfg-1",
      configData: {},
      providerId: null,
      sftpClientId: null,
      input: { asOfDate: "2026-04-15" },
      storage: {
        trustBenefits: { getAllTrustBenefits },
        baoPremiumRates: { getEffectiveRate },
      },
    } as any;

    const rows = await plugin.processBatch(["wmb-0", "wmb-1", "wmb-3"], ctx);

    // Benefit ID resolved once per batch; rates queried once per tier for month start 2026-04-01.
    expect(getAllTrustBenefits).toHaveBeenCalledTimes(1);
    expect(getEffectiveRate).toHaveBeenCalledWith("ben-kaiser", "1", "2026-04-01");
    expect(getEffectiveRate).toHaveBeenCalledWith("ben-kaiser", "2", "2026-04-01");
    expect(getEffectiveRate).toHaveBeenCalledWith("ben-kaiser", "3+", "2026-04-01");

    const byPk = new Map(rows.map((r) => [r.pk as string, r]));
    expect(byPk.get("wmb-0")!.duesAmount).toBe("005123D");
    expect(byPk.get("wmb-0")!.duesAmountDisplay).toBe("$512.34");
    expect(byPk.get("wmb-1")!.duesAmount).toBe(kaiserEncodeNumber(950.5));
    expect(byPk.get("wmb-3")!.duesAmount).toBe(kaiserEncodeNumber(1325.0));

    // All dependent rows always encode 000000{.
    for (const depPk of ["wmb-1:r1", "wmb-3:r2", "wmb-3:r3", "wmb-3:r4"]) {
      expect(byPk.get(depPk)!.duesAmount).toBe("000000{");
    }

    // Encoded fixed-width row for dependent with no SSN carries 000000000 in Member SSN.
    const depNoSsnLine = plugin.encodeRow(byPk.get("wmb-1:r1")!, ctx);
    expect(fieldSlice(depNoSsnLine, "Subscriber SSN")).toBe("123456789");
    expect(fieldSlice(depNoSsnLine, "Member SSN")).toBe("000000000");
    expect(fieldSlice(depNoSsnLine, "Current Dues Amount")).toBe("000000{");
    expect(depNoSsnLine).toContain("123456789000000000");
  });

  it("emits 000000{ and logs one warning per batch when a tier rate is missing", async () => {
    const plugin = trustProviderEdiPluginRegistry.get("sitespecific-bao-kaiser")!;
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => logger);

    buildMemberUnitsMock.mockResolvedValue([
      makeUnit("wmb-a", []),
      makeUnit("wmb-b", []),
    ]);

    const ctx = {
      configId: "cfg-1",
      configData: {},
      providerId: null,
      sftpClientId: null,
      input: { asOfDate: "2026-05-10" },
      storage: {
        trustBenefits: { getAllTrustBenefits: vi.fn(async () => [{ id: "ben-kaiser", siriusId: "K" }]) },
        baoPremiumRates: { getEffectiveRate: vi.fn(async () => undefined) },
      },
    } as any;

    const rows = await plugin.processBatch(["wmb-a", "wmb-b"], ctx);
    expect(rows.map((r) => r.duesAmount)).toEqual(["000000{", "000000{"]);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Missing Kaiser premium rate"),
      expect.objectContaining({ coverageTier: "1", asOfMonth: "2026-05" }),
    );
  });

  it("picks tier '2' and excludes the shell dependent when 1 of 2 dependents is excluded in coverageEvidence", async () => {
    const plugin = trustProviderEdiPluginRegistry.get("sitespecific-bao-kaiser")!;
    buildMemberUnitsMock.mockImplementationOnce((...args: Parameters<NonNullable<typeof actualBuildMemberUnitsRef.current>>) =>
      actualBuildMemberUnitsRef.current!(...args),
    );

    const fixture = ediReadFixture([
      // trustWmb for subscriber key
      [{ id: "wmb-sub", workerId: "w-sub", benefitId: "ben-kaiser", employerId: "emp-1", year: 2026, month: 4, sourceRelationId: null }],
      // trustBenefits
      [{ id: "ben-kaiser", siriusId: "K" }],
      // depWmbRows: 2 dependents, one of which ("wmb-dep-shell") is in excludedIds
      [
        {
          depWmbId: "wmb-dep-real", employerId: "emp-1", benefitId: "ben-kaiser", year: 2026, month: 4,
          depWorkerId: "w-dep-real", sourceRelationId: "rel-real", relationId: "rel-real",
          subscriberWorkerId: "w-sub", relationSiriusId: "C",
          contactId: "c-dep-real", workerSiriusId: "2002", email: null, ssn: "111223333",
          givenName: "REAL", familyName: "CHILD", middleName: null, birthDate: "2015-03-01", genderCode: "F",
        },
        {
          depWmbId: "wmb-dep-shell", employerId: "emp-1", benefitId: "ben-kaiser", year: 2026, month: 4,
          depWorkerId: "w-dep-shell", sourceRelationId: "rel-shell", relationId: "rel-shell",
          subscriberWorkerId: "w-sub", relationSiriusId: "C",
          contactId: "c-dep-shell", workerSiriusId: null, email: null, ssn: null,
          givenName: "SHELL", familyName: "CHILD", middleName: null, birthDate: "2018-06-01", genderCode: "M",
        },
      ],
      // options_worker_id_type, subscriber person, subscriber postal, subscriber phone, real dep postal, real dep phone
      [],
      [{
        contactId: "c-sub", workerSiriusId: "1001", email: null, ssn: "123456789",
        givenName: "JANE", familyName: "DOE", middleName: null, birthDate: "1985-04-12", genderCode: "F",
      }],
      [],
      [],
      [],
      [],
    ]);

    const getEffectiveRate = vi.fn(async (_benefitId: string, tier: BaoPremiumCoverageTier) => {
      if (tier === "2") return { rate: "950.50" };
      if (tier === "3+") return { rate: "1325.00" };
      return { rate: "512.34" };
    });

    fixture.ctx.input = { asOfDate: "2026-04-15" };
    fixture.ctx.coverageEvidence = {
      excludedIds: new Set(["wmb-dep-shell"]),
      starts: new Map([
        ["wmb-sub", { id: "wmb-sub", workerId: "w-sub", benefitId: "ben-kaiser", coverageStartYmd: "2026-01-01", isCobra: false, problem: null, conflictMonths: 0, conflictRecords: 0, monthsRead: 0, monthsBeforeRunStart: 0 }],
        ["wmb-dep-real", { id: "wmb-dep-real", workerId: "w-dep-real", benefitId: "ben-kaiser", coverageStartYmd: "2026-01-01", isCobra: false, problem: null, conflictMonths: 0, conflictRecords: 0, monthsRead: 0, monthsBeforeRunStart: 0 }],
      ]),
    } as any;
    Object.assign(fixture.ctx.storage, {
      trustBenefits: { getAllTrustBenefits: vi.fn(async () => [{ id: "ben-kaiser", siriusId: "K" }]) },
      baoPremiumRates: { getEffectiveRate },
    });

    const rows = await plugin.processBatch(["wmb-sub"], fixture.ctx);
    fixture.assertReadsConsumed();

    expect(rows.map((r) => r.pk)).toEqual(["wmb-sub", "wmb-sub:rel-real"]);
    expect(getEffectiveRate).toHaveBeenCalledTimes(1);
    expect(getEffectiveRate).toHaveBeenCalledWith("ben-kaiser", "2", "2026-04-01");
    expect(rows[0].duesAmount).toBe(kaiserEncodeNumber(950.5));
    expect(rows[0].duesAmountDisplay).toBe("$950.50");
  });
});
