import { describe, expect, it } from "vitest";
import {
  ALLOWED_BAD_RATE_ENTRIES,
  ER_HOURLY_RATE_UUIDS,
  HWP_HOURLY_RATE_UUIDS,
  employerRatesMatchDesired,
  buildEmployerRateSnapshot,
  checkFamilyZeroLoadedGuard,
  evaluateEmployerRateDurability,
  extractShopHourlyRatesForFamily,
  parseRate,
} from "../../scripts/s1-migration/lib/employer-rate-sync";
import { PROFILES } from "../../scripts/s1-migration/sync-config";

const migrated = (effectiveYmd: string, rate: string) => ({
  effectiveYmd,
  rate,
  data: { source: "s1-migration" },
});

describe("employer rate fingerprint fast path", () => {
  const desired = [
    { date: "2025-01-01", rate: "6.5000" },
    { date: "2026-01-01", rate: "7.0000" },
  ];

  it("refuses an empty or incomplete target", () => {
    expect(employerRatesMatchDesired([], desired)).toBe(false);
    expect(
      employerRatesMatchDesired([migrated("2025-01-01", "6.5000")], desired),
    ).toBe(false);
  });

  it("refuses mismatched and stale migration-owned rates", () => {
    expect(
      employerRatesMatchDesired(
        [
          migrated("2025-01-01", "6.7500"),
          migrated("2026-01-01", "7.0000"),
        ],
        desired,
      ),
    ).toBe(false);
    expect(
      employerRatesMatchDesired(
        [
          migrated("2025-01-01", "6.5000"),
          migrated("2026-01-01", "7.0000"),
          migrated("2024-01-01", "5.0000"),
        ],
        desired,
      ),
    ).toBe(false);
  });

  it("accepts complete numeric-equivalent rows and ignores foreign extras", () => {
    expect(
      employerRatesMatchDesired(
        [
          migrated("2025-01-01", "6.5"),
          migrated("2026-01-01", "7.00"),
          { effectiveYmd: "2024-01-01", rate: "5.0000", data: null },
        ],
        desired,
      ),
    ).toBe(true);
  });
});

describe("employer rate post-fleet durability gate", () => {
  it("fails when rows verified by the loader disappear later", () => {
    const expected = buildEmployerRateSnapshot([
      { employerId: "e1", effectiveYmd: "2025-01-01", rate: "6.5", data: { source: "s1-migration" } },
    ]);
    expect(evaluateEmployerRateDurability(expected, buildEmployerRateSnapshot([]))).toMatchObject({ status: "fail" });
  });

  it("fails when an unrelated row masks a missing expected row", () => {
    const expected = buildEmployerRateSnapshot([
      { employerId: "e1", effectiveYmd: "2025-01-01", rate: "6.5", data: null },
    ]);
    const masked = buildEmployerRateSnapshot([
      { employerId: "e2", effectiveYmd: "2025-01-01", rate: "6.5", data: null },
    ]);
    expect(evaluateEmployerRateDurability(expected, masked)).toMatchObject({ status: "fail" });
  });

  it("passes unchanged all-foreign adoption and an empty no-source account", () => {
    const foreign = buildEmployerRateSnapshot([
      { employerId: "e1", effectiveYmd: "2025-01-01", rate: "6.5", data: null },
    ]);
    expect(evaluateEmployerRateDurability(foreign, foreign)).toEqual({ status: "pass", failures: [] });
    const empty = buildEmployerRateSnapshot([]);
    expect(evaluateEmployerRateDurability(empty, empty)).toEqual({ status: "pass", failures: [] });
  });
});

describe("parseRate", () => {
  it("normalizes leading-dot decimals, integers, and standard decimals to four decimal places", () => {
    expect(parseRate(".14")).toBe("0.1400");
    expect(parseRate(" .5 ")).toBe("0.5000");
    expect(parseRate("0.14")).toBe("0.1400");
    expect(parseRate("6")).toBe("6.0000");
    expect(parseRate("6.5")).toBe("6.5000");
    expect(parseRate("6.50")).toBe("6.5000");
    expect(parseRate(0.14)).toBe("0.1400");
  });

  it("rejects colon typos, empty strings, bare dots, trailing dots, and non-numeric values", () => {
    expect(parseRate("6:75")).toBeNull();
    expect(parseRate("")).toBeNull();
    expect(parseRate("   ")).toBeNull();
    expect(parseRate(".")).toBeNull();
    expect(parseRate("6.")).toBeNull();
    expect(parseRate("-0.14")).toBeNull();
    expect(parseRate("abc")).toBeNull();
    expect(parseRate(null)).toBeNull();
    expect(parseRate(undefined)).toBeNull();
  });
});

describe("explicit bad_rate allow-list and sync profile hardening", () => {
  const toYmd = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const erUuid = ER_HOURLY_RATE_UUIDS[0];
  const hwpUuid = HWP_HOURLY_RATE_UUIDS[0];

  it("ships with an empty explicit bad_rate allow-list and no blanket bad_rate allowance in dev or production profiles", () => {
    expect(ALLOWED_BAD_RATE_ENTRIES).toEqual([]);
    expect(PROFILES.dev.steps["employer-rates"]?.allowRejects ?? []).not.toContain("bad_rate");
    expect(PROFILES.production.steps["employer-rates"]?.allowRejects ?? []).not.toContain("bad_rate");
  });

  it("parses leading-dot HWP rates cleanly without emitting bad_rate", () => {
    const extracted = extractShopHourlyRatesForFamily({
      shopNid: 4001,
      settings: {
        [hwpUuid]: {
          rates: {
            history: [
              { date: "2024-07-01", rate: ".14" },
              { date: "2025-07-01", rate: ".18" },
            ],
          },
        },
      },
      allowedUuids: HWP_HOURLY_RATE_UUIDS,
      toYmd,
      parseRate,
    });

    expect(extracted.entries).toEqual([
      { date: "2024-07-01", rate: "0.1400", uuid: hwpUuid, ts: null },
      { date: "2025-07-01", rate: "0.1800", uuid: hwpUuid, ts: null },
    ]);
    expect(extracted.badRates).toBe(0);
    expect(extracted.badRatesAllowListed).toBe(0);
    expect(extracted.rejects).toEqual([]);
  });

  it("skips explicitly allow-listed (shopNid, uuid, date) bad rates without emitting bad_rate while rejecting unlisted ones", () => {
    const settings = {
      [erUuid]: {
        rates: {
          history: [
            { date: "2023-01-01", rate: "6:75" },
            { date: "2024-01-01", rate: "6:00" },
            { date: "2025-01-01", rate: "6.75" },
          ],
        },
      },
    };

    const withDefaultList = extractShopHourlyRatesForFamily({
      shopNid: 5001,
      settings,
      allowedUuids: ER_HOURLY_RATE_UUIDS,
      toYmd,
      parseRate,
    });
    expect(withDefaultList.badRates).toBe(2);
    expect(withDefaultList.badRatesAllowListed).toBe(0);
    expect(withDefaultList.rejects.map((r) => ({ reason: r.reason, date: r.detail.date }))).toEqual([
      { reason: "bad_rate", date: "2023-01-01" },
      { reason: "bad_rate", date: "2024-01-01" },
    ]);

    const withExplicitAllow = extractShopHourlyRatesForFamily({
      shopNid: 5001,
      settings,
      allowedUuids: ER_HOURLY_RATE_UUIDS,
      toYmd,
      parseRate,
      allowedBadRates: [
        { shopNid: 5001, uuid: erUuid, date: "2023-01-01", reason: "known colon typo" },
        // Different shopNid/date/uuid must not match 2024-01-01 on shop 5001.
        { shopNid: 9999, uuid: erUuid, date: "2024-01-01" },
        { shopNid: 5001, uuid: hwpUuid, date: "2024-01-01" },
      ],
    });
    expect(withExplicitAllow.badRatesAllowListed).toBe(1);
    expect(withExplicitAllow.badRates).toBe(1);
    expect(withExplicitAllow.rejects).toEqual([
      { reason: "bad_rate", detail: { nid: 5001, uuid: erUuid, date: "2024-01-01" } },
    ]);
    expect(withExplicitAllow.entries).toEqual([
      { date: "2025-01-01", rate: "6.7500", uuid: erUuid, ts: null },
    ]);
  });
});

describe("checkFamilyZeroLoadedGuard", () => {
  it("fails when an enabled family sees entries but produces zero loaded and zero fast-path-verified employers", () => {
    const res = checkFamilyZeroLoadedGuard({
      family: "hwp",
      entriesSeen: 65,
      employersLoaded: 0,
      fastPathSkips: 0,
    });
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/VERIFY \(hwp\).*65/);
  });

  it("passes when steady-state incremental re-runs fast-path-skip all unchanged employers", () => {
    expect(
      checkFamilyZeroLoadedGuard({
        family: "hwp",
        entriesSeen: 65,
        employersLoaded: 0,
        fastPathSkips: 22,
      }),
    ).toEqual({ ok: true });
  });

  it("passes when employers are loaded or when no entries were seen", () => {
    expect(
      checkFamilyZeroLoadedGuard({
        family: "er",
        entriesSeen: 698,
        employersLoaded: 136,
        fastPathSkips: 0,
      }),
    ).toEqual({ ok: true });

    expect(
      checkFamilyZeroLoadedGuard({
        family: "hwp",
        entriesSeen: 0,
        employersLoaded: 0,
        fastPathSkips: 0,
      }),
    ).toEqual({ ok: true });
  });
});
