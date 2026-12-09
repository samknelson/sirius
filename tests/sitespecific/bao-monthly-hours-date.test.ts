import { describe, expect, it, vi } from "vitest";

const uploadModeRef = vi.hoisted(() => ({ mode: "post_and_flag" as "post_and_flag" | "stop_and_resolve" | null }));
vi.mock("../../server/plugins/wizards/engine/types/bao-verify-workers", async (original) => {
  const real = await original<any>();
  return { ...real, currentVerifyMode: async () => uploadModeRef.mode };
});

import { FeedWizard } from "../../server/plugins/wizards/engine/feed";
import {
  BaoMonthlyHoursWizard,
  baoMonthlyHours,
  DOB_PLACEHOLDER_OR_FUTURE_MESSAGE,
  isPlaceholderOrFutureBirthDate,
} from "../../server/plugins/wizards/engine/types/bao_monthly_hours";

function parseBaoDate(value: unknown): string | null {
  return (baoMonthlyHours as any).parseDate(value);
}

class SharedParserHarness extends FeedWizard {
  name = "shared-parser-harness";
  displayName = "Shared parser harness";
  description = "Tests the non-BAO parser";

  parse(value: unknown): string | null {
    return this.parseDate(value);
  }
}

describe("BAO monthly-hours birth dates", () => {
  it.each([
    ["11/24/90", "1990-11-24"],
    ["1/24/88", "1988-01-24"],
    ["1/15/89", "1989-01-15"],
    ["6/10/90", "1990-06-10"],
    ["6/23/71", "1971-06-23"],
    ["12/31/29", "2029-12-31"],
    ["1/1/30", "1930-01-01"],
    ["1/1/00", "2000-01-01"],
    ["1/1/99", "1999-01-01"],
  ])("normalizes %s with the fixed pivot", (input, expected) => {
    expect(parseBaoDate(input)).toBe(expected);
  });

  it.each([
    ["6/8/1955", "1955-06-08"],
    ["01/02/2015", "2015-01-02"],
    ["1990-11-24", "1990-11-24"],
    [33202, "1990-11-24"],
  ])("preserves existing format support for %s", (input, expected) => {
    expect(parseBaoDate(input)).toBe(expected);
  });

  it.each(["2/29/23", "2/30/90", "13/1/90"])(
    "rejects impossible short-year calendar date %s during validation",
    async (input) => {
      const wizard = new BaoMonthlyHoursWizard();
      const errors = await wizard.validateRow({ dateOfBirth: input }, 0, "update");
      expect(errors.some((error) =>
        error.field === "dateOfBirth" && error.message.includes("Invalid calendar date"),
      )).toBe(true);
    },
  );

  it("shows BAO-specific short-year format guidance", async () => {
    const wizard = new BaoMonthlyHoursWizard();
    const errors = await wizard.validateRow({ dateOfBirth: "1/2/3" }, 0, "update");
    const dobError = errors.find((error) => error.field === "dateOfBirth");
    expect(dobError?.message).toContain("M/D/YY");
    expect(dobError?.message).toContain("MM/DD/YY");
    expect(wizard.getFields().find((field) => field.id === "dateOfBirth")?.description)
      .toContain("M/D/YY");
  });

  it("does not add two-digit years to the shared feed parser", () => {
    const shared = new SharedParserHarness();
    expect(() => shared.parse("11/24/90")).toThrow(/Invalid date format/);
    expect(shared.parse("11/24/1990")).toBe("1990-11-24");
  });
});
describe("BAO uploaded date normalization for raw rows (Identity Review)", () => {
  it.each([
    ["1990-11-24", "1990-11-24"],
    ["11/24/1990", "1990-11-24"],
    ["11/24/90", "1990-11-24"],
    [" 11/24/90 ", "1990-11-24"],
    [33202, "1990-11-24"],
    ["33202", "1990-11-24"],
    ["", null],
    ["not a date", null],
    ["2/30/90", null],
  ])("reads %j as %j", (input, expected) => {
    expect(baoMonthlyHours.normalizeUploadedDate(input)).toBe(expected);
  });
});

describe("placeholder and future DOB validation (F3, F4)", () => {
  it("flags 1900-01-01 and dates after today as placeholder/future", () => {
    expect(isPlaceholderOrFutureBirthDate("1900-01-01", "2026-12-09")).toBe(true);
    expect(isPlaceholderOrFutureBirthDate("2026-12-10", "2026-12-09")).toBe(true);
    expect(isPlaceholderOrFutureBirthDate("2099-05-01", "2026-12-09")).toBe(true);
    expect(isPlaceholderOrFutureBirthDate("1985-03-02", "2026-12-09")).toBe(false);
    expect(isPlaceholderOrFutureBirthDate("2026-12-09", "2026-12-09")).toBe(false);
  });

  it.each(["1900-01-01", "2099-05-01"])(
    "produces a blocking validation error for %s in stop_and_resolve",
    async (dob) => {
      uploadModeRef.mode = "stop_and_resolve";
      const wizard = new BaoMonthlyHoursWizard();
      const errors = await wizard.validateRow({ dateOfBirth: dob }, 0, "create");
      expect(errors.some((e) => e.field === "dateOfBirth" && e.message === DOB_PLACEHOLDER_OR_FUTURE_MESSAGE)).toBe(true);
    },
  );

  it.each(["post_and_flag", null] as const)(
    "does not produce a blocking error for 1900-01-01 or future DOB when mode is %s",
    async (mode) => {
      uploadModeRef.mode = mode;
      const wizard = new BaoMonthlyHoursWizard();
      const placeholderErrors = await wizard.validateRow({ dateOfBirth: "1900-01-01" }, 0, "create");
      const futureErrors = await wizard.validateRow({ dateOfBirth: "2099-05-01" }, 1, "create");
      expect(placeholderErrors.some((e) => e.field === "dateOfBirth")).toBe(false);
      expect(futureErrors.some((e) => e.field === "dateOfBirth")).toBe(false);
    },
  );
});
