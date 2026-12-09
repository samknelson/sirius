/**
 * Duplicate-worker match library (build spec Part A): normalization, the
 * three level comparators and the A5 score table, pinned to the examples the
 * fund supplied (A8) plus the two required negatives. Pure — no database.
 */
import { describe, expect, it } from "vitest";
import {
  classifyMatch,
  compareBirthDates,
  compareNames,
  compareSsns,
  nameTokens,
  normalizeBirthDate,
  normalizeIdentity,
  normalizeSsn,
  scoreWorkerMatch,
  ssnBlockingKeys,
  type WorkerIdentityInput,
} from "../../server/services/worker-match";

const TODAY = "2026-12-04";
const id = (input: WorkerIdentityInput) => normalizeIdentity(input, { today: TODAY });
const score = (a: WorkerIdentityInput, b: WorkerIdentityInput) => scoreWorkerMatch(id(a), id(b));

describe("A1 normalization", () => {
  it("strips accents, splits hyphens/apostrophes, drops punctuation and suffixes", () => {
    expect(nameTokens("José-María O'Brien, Jr.")).toEqual(["jose", "maria", "o", "brien"]);
    expect(nameTokens("  Smith   III ")).toEqual(["smith"]);
    expect(id({ given: "Maricruz", family: "Hernandez Murillo" }).tokens).toEqual(["hernandez", "maricruz", "murillo"]);
  });

  it("treats junk SSNs as missing and pads short ones", () => {
    expect(normalizeSsn("199-11-1112")).toBe("199111112");
    expect(normalizeSsn("8620006")).toBe("008620006");
    for (const junk of ["111-11-1111", "123456789", "000123456", "666123456", "912345678", "", "1234567890"]) {
      expect(normalizeSsn(junk)).toBeNull();
    }
  });

  it("treats placeholder, future and impossible dates of birth as missing", () => {
    expect(normalizeBirthDate("1980-05-17", { today: TODAY })).toBe("1980-05-17");
    expect(normalizeBirthDate("1901-01-01", { today: TODAY })).toBe("1901-01-01");
    expect(normalizeBirthDate("1900-12-31", { today: TODAY })).toBeNull();
    expect(normalizeBirthDate("1900-01-01", { today: TODAY })).toBeNull();
    expect(normalizeBirthDate("1899-12-31", { today: TODAY })).toBeNull();
    expect(normalizeBirthDate(TODAY, { today: TODAY })).toBe(TODAY);
    expect(normalizeBirthDate("2026-12-05", { today: TODAY })).toBeNull();
    expect(normalizeBirthDate("2027-01-01", { today: TODAY })).toBeNull();
    expect(normalizeBirthDate("1980-02-30", { today: TODAY })).toBeNull();
  });

  it("produces nine position-tagged SSN keys shared by one-digit-off SSNs", () => {
    const a = ssnBlockingKeys("199111112");
    const b = ssnBlockingKeys("199111113");
    expect(a).toHaveLength(9);
    expect(a.filter((k) => b.includes(k))).toEqual(["8:19911111"]);
  });
});

describe("A2–A4 levels", () => {
  it("names", () => {
    const lvl = (a: WorkerIdentityInput, b: WorkerIdentityInput) => compareNames(id(a), id(b));
    expect(lvl({ given: "Michael", family: "Alvarez" }, { given: "michael", family: "ALVAREZ" })).toBe("exact");
    expect(lvl({ given: "Alvarez", family: "Michael" }, { given: "Michael", family: "Alvarez" })).toBe("swapped");
    expect(lvl({ given: "Maricruz", family: "Murillo" }, { given: "Maricruz", family: "Hernandez Murillo" })).toBe("subset");
    expect(lvl({ given: "M", family: "Alvarez" }, { given: "Michael", family: "Alvarez" })).toBe("initial");
    expect(lvl({ given: "Micheal", family: "Alvarez" }, { given: "Michael", family: "Alvarez" })).toBe("close");
    expect(lvl({ given: "Maria", family: "Lopez" }, { given: "Jose", family: "Lopez" })).toBe("none");
  });

  it("SSNs", () => {
    expect(compareSsns("199111112", "199111113")).toEqual({ level: "one_digit", positions: [8] });
    expect(compareSsns("199111121", "199111112").level).toBe("transposed");
    expect(compareSsns("199111112", "199111112").level).toBe("exact");
    expect(compareSsns("199111112", "245678123").level).toBe("different");
    expect(compareSsns(null, "199111112").level).toBe("missing");
  });

  it("dates of birth", () => {
    expect(compareBirthDates("1980-05-07", "1980-05-07")).toBe("exact");
    expect(compareBirthDates("1980-05-07", "1980-07-05")).toBe("day_month_swapped");
    expect(compareBirthDates("1980-05-17", "1980-05-18")).toBe("one_digit");
    expect(compareBirthDates("1980-05-17", "1985-11-02")).toBe("different");
    expect(compareBirthDates(null, "1985-11-02")).toBe("missing");
  });
});

describe("A5 score — the fund's examples (A8)", () => {
  it("same name, same DOB, different SSN → strong", () => {
    const s = score(
      { given: "Ana", family: "Ruiz", ssn: "245-67-8123", birthDate: "1979-03-14" },
      { given: "Ana", family: "Ruiz", ssn: "312-45-9876", birthDate: "1979-03-14" },
    );
    expect(s.level).toBe("strong");
    expect(s.reasons.staff[0]).toBe("Same name, same date of birth, different SSN");
  });

  it("similar name, same DOB → medium", () => {
    const s = score(
      { given: "Micheal", family: "Alvarez", ssn: "245-67-8123", birthDate: "1979-03-14" },
      { given: "Michael", family: "Alvarez", ssn: "312-45-9876", birthDate: "1979-03-14" },
    );
    expect(s.level).toBe("medium");
  });

  it("Mitchell McTester 199-11-1112 vs 199-11-1113 → strong, staff see last 4 and the position", () => {
    const s = score(
      { given: "Mitchell", family: "McTester", ssn: "199-11-1112", birthDate: "1975-06-01" },
      { given: "Mitchell", family: "McTester", ssn: "199-11-1113", birthDate: "1975-06-01" },
    );
    expect(s.level).toBe("strong");
    expect(s.ssn).toBe("one_digit");
    expect(s.reasons.staff).toContain("SSN differs by one digit (last digit 2 vs 3); existing worker's SSN ends 1113");
    // Employer-safe reasons carry no digit, name or date from the other worker.
    expect(s.reasons.employer.join(" ")).not.toMatch(/\d|mitchell|mctester/i);
  });

  it("Alvarez Michael vs Michael Alvarez → swapped, strong", () => {
    const s = score(
      { given: "Alvarez", family: "Michael", ssn: "245-67-8123", birthDate: "1979-03-14" },
      { given: "Michael", family: "Alvarez", ssn: "312-45-9876", birthDate: "1979-03-14" },
    );
    expect(s.name).toBe("swapped");
    expect(s.level).toBe("strong");
  });

  it("Maricruz Hernandez Murillo vs Maricruz Murillo → subset, strong", () => {
    const s = score(
      { given: "Maricruz", family: "Hernandez Murillo", ssn: null, birthDate: "1988-09-23" },
      { given: "Maricruz", family: "Murillo", ssn: "312-45-9876", birthDate: "1988-09-23" },
    );
    expect(s.name).toBe("subset");
    expect(s.level).toBe("strong");
  });

  it("same name and SSN is the same worker, not a new-worker case", () => {
    const s = score(
      { given: "Ana", family: "Ruiz", ssn: "245678123", birthDate: null },
      { given: "Ana", family: "Ruiz", ssn: "245-67-8123", birthDate: "1979-03-14" },
    );
    expect(s.level).toBe("same_worker");
  });
});

describe("A5 score — negatives", () => {
  it("twins: same family, same DOB, different given and SSN → not flagged", () => {
    const s = score(
      { given: "Maria", family: "Lopez", ssn: "245-67-8123", birthDate: "1990-02-11" },
      { given: "Jose", family: "Lopez", ssn: "312-45-9876", birthDate: "1990-02-11" },
    );
    expect(s.level).toBe("none");
  });

  it("common name with a different DOB and SSN → not flagged", () => {
    const s = score(
      { given: "John", family: "Smith", ssn: "245-67-8123", birthDate: "1970-03-15" },
      { given: "John", family: "Smith", ssn: "312-45-9876", birthDate: "1985-11-02" },
    );
    expect(s.level).toBe("none");
  });
});

describe("A5 table rows", () => {
  it.each([
    ["exact", "one_digit", "different", "medium"],
    ["swapped", "transposed", "missing", "strong"],
    ["close", "one_digit", "missing", "strong"],
    ["initial", "transposed", "different", "none"],
    ["exact", "different", "day_month_swapped", "medium"],
    ["none", "one_digit", "exact", "medium"],
    ["none", "different", "exact", "none"],
    ["subset", "different", "different", "none"],
  ] as const)("%s name / %s SSN / %s DOB → %s", (name, ssn, dob, expected) => {
    expect(classifyMatch(name, ssn, dob)).toBe(expected);
  });
});
