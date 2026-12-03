// Load shared mocks before the plugins.
import { dependentAgePluginChecks } from "./fixtures/enrollment-dependent-age";
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { ADULT_ENROLLMENT_RELATIONSHIPS, CHILD_ENROLLMENT_RELATIONSHIPS, evaluateEnrollmentDependentAge as evaluate, classifyEnrollmentRelationship } from "@shared/utils/enrollment-dependent-age";
import { benefitElectionEnrollmentPlugin } from "../../server/plugins/wizards/plugins/benefit-election-enrollment";
import { lifeEventEnrollmentPlugin } from "../../server/plugins/wizards/plugins/life-event-enrollment";

describe("calendar-day enrollment dependent age policy", () => {
  it.each([
    ["2025-06-14", false, false], ["2025-06-15", true, false],
    ["2026-06-14", true, false], ["2026-06-15", false, true],
    ["2030-06-15", false, true],
  ])("evaluates 2000-06-15 on %s", (today, warned, refused) => {
    const result = evaluate("2000-06-15", "Parent", today);
    expect(!!result.warning).toBe(warned);
    expect(!!result.error).toBe(refused);
    expect(result.adultOnly).toBe(refused);
    if (warned) expect(result.warning).toContain("June 15, 2026");
  });
  it.each(CHILD_ENROLLMENT_RELATIONSHIPS)("warns and then blocks %s, including handicapped child", name => {
    expect(classifyEnrollmentRelationship(name)).toBe("child");
    expect(evaluate("2000-06-15", name, "2025-06-15").warning).toBeTruthy();
    expect(evaluate("2000-06-15", name, "2026-06-15").error).toContain("26 or older");
    expect(evaluate("2000-06-15", name, "2025-06-14").warning).toBeNull();
  });
  it.each(ADULT_ENROLLMENT_RELATIONSHIPS)("permits %s without warning at any age", name => {
    for (const birthDate of ["2002-01-01", "2001-01-01", "2000-01-01", "1950-01-01"]) {
      expect(evaluate(birthDate, name, "2026-01-01")).toMatchObject({ error: null, warning: null });
    }
  });
  it.each(["", undefined, null, 20000101, "2000-2-03", "2000-02-30", "1900-02-29",
    "0000-01-01", "2000-00-01", "2000-13-01", "2000-01-00", "2000-04-31", "2027-01-01",
    "2000-01-01T00:00:00Z"])("rejects invalid/future DOB %s", dob => {
    expect(evaluate(dob, "Spouse", "2026-01-01").error).toBeTruthy();
  });
  it("uses March 1 for Feb 29 in non-leap years and respects leap centuries", () => {
    expect(evaluate("2000-02-29", "Parent", "2025-02-28").warning).toBeNull();
    expect(evaluate("2000-02-29", "Parent", "2025-03-01").warning).toContain("March 1, 2026");
    expect(evaluate("2000-02-29", "Parent", "2026-02-28").error).toBeNull();
    expect(evaluate("2000-02-29", "Parent", "2026-03-01").error).toBeTruthy();
    expect(evaluate("2004-02-29", "Parent", "2030-02-28").error).toBeNull();
    expect(evaluate("2000-02-29", "Parent", "2024-02-29").error).toBeNull();
    expect(evaluate("2100-02-29", "Spouse", "2101-01-01").error).toBeTruthy();
  });
  it("uses the process's application date at timezone midnight, not the UTC date", () => {
    const script = `import {getTodayYmd} from './shared/utils/date.ts';
      const NativeDate = Date;
      globalThis.Date = class extends NativeDate { constructor() { super('2026-06-15T00:30:00Z'); } };
      console.log(getTodayYmd());`;
    const run = (zone: string) => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      env: { ...process.env, TZ: zone }, encoding: "utf8",
    }).trim();
    expect(evaluate("2000-06-15", "Parent", run("America/Los_Angeles")).error).toBeNull();
    expect(evaluate("2000-06-15", "Parent", run("Asia/Tokyo")).error).toBeTruthy();
  });
});

dependentAgePluginChecks([benefitElectionEnrollmentPlugin, lifeEventEnrollmentPlugin]);
