/**
 * Upload-row scenario classifier (duplicate-workers v2, section 4), pinned to
 * the spec's examples. Pure — no database.
 */
import { describe, expect, it } from "vitest";
import {
  classifyUploadRowScenario,
  normalizeIdentity,
  scoreWorkerMatch,
  type ClassifyScenarioInput,
  type WorkerIdentityInput,
} from "../../server/services/worker-match";

const TODAY = "2026-12-04";
const id = (input: WorkerIdentityInput) => normalizeIdentity(input, { today: TODAY });

const POST = { uploadMode: "post_and_flag" as const, stopLevels: ["strong" as const], allowInvalidTaxId: false };
const STOP = { ...POST, uploadMode: "stop_and_resolve" as const };

type WorkerFixture = WorkerIdentityInput & {
  hasValidSsn?: boolean;
  reportedByEmployer?: boolean;
};

function classify(
  row: WorkerIdentityInput,
  workers: Record<string, WorkerFixture>,
  settings: ClassifyScenarioInput["settings"] = POST,
  override?: ClassifyScenarioInput["override"],
) {
  const incoming = id(row);
  const candidates = Object.entries(workers).map(([workerId, w]) => {
    const { hasValidSsn, reportedByEmployer, ...ident } = w;
    return {
      workerId,
      score: scoreWorkerMatch(incoming, id(ident)),
      ...(hasValidSsn !== undefined ? { hasValidSsn } : {}),
      ...(reportedByEmployer !== undefined ? { reportedByEmployer } : {}),
    };
  });
  return classifyUploadRowScenario({ row: incoming, candidates, settings, override });
}

const MICHAEL = { given: "Michael", family: "Alvarez", ssn: "199-11-1112", birthDate: "1985-03-02" };

describe("scenario A: apparent SSN keying error", () => {
  it("199-11-1113 against a worker holding 199-11-1112 attaches and records a Reported SSN", () => {
    const r = classify({ ...MICHAEL, ssn: "199-11-1113" }, { w1: MICHAEL });
    expect(r.scenario).toBe("A");
    expect(r.decision).toMatchObject({ action: "attach", workerId: "w1", recordSystemId: { kind: "reported_unconfirmed", value: "199111113" } });
    expect(r.openReview).toBe(true);
    expect(r.reviewReason).toBe("Which SSN is right?");
    expect(r.stops).toBe(false);
    expect(classify({ ...MICHAEL, ssn: "199-11-1113" }, { w1: MICHAEL }, STOP).stops).toBe(true);
  });

  it("a later file with the same reported SSN matches the worker as Strong, still waiting for staff", () => {
    const worker = { ...MICHAEL, altSsns: [{ kind: "reported_unconfirmed" as const, value: "199111113" }] };
    const r = classify({ ...MICHAEL, ssn: "199-11-1113" }, { w1: worker });
    expect(r.scenario).toBe("A");
    expect(r.decision.workerId).toBe("w1");
    expect(r.decision.recordSystemId).toBeNull();
    expect(r.openReview).toBe(true);
  });

  it("once confirmed wrong (Incorrectly reported SSN) with agreeing name+DOB it flags at Strong for confirmation", () => {
    const worker = { ...MICHAEL, altSsns: [{ kind: "incorrectly_reported" as const, value: "199111113" }] };
    const r = classify({ ...MICHAEL, ssn: "199-11-1113" }, { w1: worker }, STOP);
    expect(r.scenario).toBe("A");
    expect(r).toMatchObject({
      openReview: false,
      level: "strong",
      stops: true,
      incorrectlyReportedConfirm: true,
      decision: { action: "attach", workerId: "w1" },
    });
  });

  it("Incorrectly reported SSN with disagreeing name or DOB never attaches silently and opens a staff review item", () => {
    const worker = { ...MICHAEL, altSsns: [{ kind: "incorrectly_reported" as const, value: "199111113" }] };
    const r = classify({ given: "Patricia", family: "Lindqvist", ssn: "199-11-1113", birthDate: "1971-11-30" }, { w1: worker }, STOP);
    expect(r).toMatchObject({
      scenario: "new_worker",
      openReview: true,
      level: "strong",
      stops: true,
      incorrectlyReportedMismatchWorkerId: "w1",
      altIdMismatchKind: "incorrectly_reported",
      decision: { action: "create", workerId: null },
    });
  });

  it("Previous SSN and Alternate Tax ID attach quietly when name+DOB agree, and stop when name or DOB disagrees", () => {
    const prevWorker = { ...MICHAEL, altSsns: [{ kind: "previous" as const, value: "199111119" }] };
    expect(classify({ ...MICHAEL, ssn: "199-11-1119" }, { w1: prevWorker }, STOP)).toMatchObject({
      scenario: "exact",
      openReview: false,
      stops: false,
      decision: { action: "attach", workerId: "w1" },
    });
    expect(classify({ given: "Patricia", family: "Lindqvist", ssn: "199-11-1119", birthDate: "1971-11-30" }, { w1: prevWorker }, STOP)).toMatchObject({
      scenario: "new_worker",
      openReview: true,
      stops: true,
      altIdMismatchKind: "previous",
      decision: { action: "create", workerId: null },
    });

    const altWorker = { given: "Rosa", family: "Delgado", ssn: null, birthDate: "1988-02-09", altSsns: [{ kind: "alt_tax_id" as const, value: "912701234" }] };
    expect(classify({ given: "Rosa", family: "Delgado", ssn: "912-70-1234", birthDate: "1988-02-09" }, { w2: altWorker }, STOP)).toMatchObject({
      scenario: "C",
      openReview: false,
      stops: false,
      decision: { action: "attach", workerId: "w2" },
    });
    expect(classify({ given: "Different", family: "Person", ssn: "912-70-1234", birthDate: "1970-01-01" }, { w2: altWorker }, STOP)).toMatchObject({
      scenario: "C",
      openReview: true,
      stops: true,
      altIdMismatchKind: "alt_tax_id",
      decision: { action: "create", workerId: null },
    });
  });
});

describe("scenario D: name variation", () => {
  it("Alvarez Michael on Michael Alvarez's SSN attaches with an alias and no review", () => {
    const r = classify({ given: "Alvarez", family: "Michael", ssn: "199-11-1112", birthDate: "1985-03-02" }, { w1: MICHAEL }, STOP);
    expect(r.scenario).toBe("D");
    expect(r).toMatchObject({ openReview: false, stops: false, decision: { action: "attach", workerId: "w1", recordAlias: true } });
  });

  it("Maricruz Murillo on Maricruz Hernandez Murillo's SSN is D with no review", () => {
    const worker = { given: "Maricruz", family: "Hernandez Murillo", ssn: "512-34-5678", birthDate: "1990-07-14" };
    const r = classify({ given: "Maricruz", family: "Murillo", ssn: "512-34-5678", birthDate: "1990-07-14" }, { w1: worker });
    expect(r.scenario).toBe("D");
    expect(r.openReview).toBe(false);
    expect(r.decision.recordAlias).toBe(true);
  });

  it("D8: a different name AND birth date on the same SSN is a hard reject in every upload mode and never posts to X or saves an alias", () => {
    const row = { given: "Patricia", family: "Lindqvist", ssn: "199-11-1112", birthDate: "1971-11-30" };
    for (const settings of [
      { ...POST, uploadMode: null, stopLevels: [] },
      { ...POST, stopLevels: [] },
      { ...STOP, stopLevels: [] },
    ]) {
      const r = classify(row, { w1: MICHAEL }, settings);
      expect(r).toMatchObject({
        scenario: "D",
        hardReject: true,
        hardRejectCode: "D8",
        stops: true,
        openReview: false,
        stopReason: "This SSN is in Sirius for someone with a different name and date of birth. Please correct your file. A date of birth can't be changed without documentation; contact the fund if our records are wrong.",
        decision: { action: "reject", workerId: null, recordAlias: false, recordSystemId: null },
      });
    }
  });

  it("B3: when SSN belongs to X and Y matches name+DOB at Strong, is a hard reject in every upload mode and never attaches to Y or X", () => {
    const PATRICIA = { given: "Patricia", family: "Lindqvist", ssn: "523-45-6789", birthDate: "1971-11-30" };
    const row = { given: "Patricia", family: "Lindqvist", ssn: "199-11-1112", birthDate: "1971-11-30" };
    for (const settings of [
      { ...POST, uploadMode: null, stopLevels: [] },
      { ...POST, stopLevels: [] },
      { ...STOP, stopLevels: [] },
    ]) {
      const r = classify(row, { wX: MICHAEL, wY: PATRICIA }, settings);
      expect(r).toMatchObject({
        scenario: "B",
        hardReject: true,
        hardRejectCode: "B3",
        stops: true,
        openReview: false,
        stopReason: "This SSN belongs to a different worker in our records. Please correct the SSN in your file.",
        decision: { action: "reject", workerId: null, recordAlias: false, recordSystemId: null },
      });
    }
  });

  it("B3 follow-up: once X's SSN is marked Incorrectly reported on Y, a repeat upload flags at Strong for confirmation", () => {
    const PATRICIA = {
      given: "Patricia", family: "Lindqvist", ssn: "523-45-6789", birthDate: "1971-11-30",
      altSsns: [{ kind: "incorrectly_reported" as const, value: "199111112" }],
    };
    const row = { given: "Patricia", family: "Lindqvist", ssn: "199-11-1112", birthDate: "1971-11-30" };
    const r = classify(row, { wX: MICHAEL, wY: PATRICIA }, STOP);
    expect(r).toMatchObject({
      scenario: "A",
      openReview: false,
      level: "strong",
      stops: true,
      incorrectlyReportedConfirm: true,
      decision: { action: "attach", workerId: "wY", recordAlias: false },
    });
  });

  it("an exact name on the actual SSN is an exact match", () => {
    expect(classify(MICHAEL, { w1: MICHAEL }, STOP)).toMatchObject({ scenario: "exact", openReview: false, stops: false });
  });

  it("an alias name scores as exact", () => {
    const worker = { ...MICHAEL, aliases: [{ given: "Mike", family: "Alvarez" }] };
    expect(classify({ ...MICHAEL, given: "Mike" }, { w1: worker }).scenario).toBe("exact");
  });

  it("cross-employer exact SSN with a different name opens a review item without stopping (H1)", () => {
    const row = { given: "Mike", family: "Alvarez", ssn: "199-11-1112", birthDate: "1985-03-02" };
    const rPost = classify(row, { w1: { ...MICHAEL, reportedByEmployer: false } }, POST);
    expect(rPost).toMatchObject({
      scenario: "D",
      openReview: true,
      reviewReason: "SSN matches a worker this employer hasn't reported before, under a different name",
      level: null,
      stops: false,
      decision: { action: "attach", workerId: "w1", recordAlias: true },
    });
    const rStop = classify(row, { w1: { ...MICHAEL, reportedByEmployer: false } }, STOP);
    expect(rStop.openReview).toBe(true);
    expect(rStop.stops).toBe(false);
  });

  it("cross-employer exact SSN with an exact name does not open a review item (H1)", () => {
    const r = classify(MICHAEL, { w1: { ...MICHAEL, reportedByEmployer: false } }, STOP);
    expect(r).toMatchObject({ scenario: "exact", openReview: false, stops: false });
  });
});

describe("scenario C: invalid tax ID", () => {
  const ROSA = { given: "Rosa", family: "Delgado", ssn: null, birthDate: "1988-02-09" };

  it("an ITIN with no match creates a worker without an SSN and records the ITIN", () => {
    const r = classify({ ...ROSA, ssn: "912-70-1234" }, {});
    expect(r.scenario).toBe("C");
    expect(r.decision).toMatchObject({ action: "create", createWithoutSsn: true,
      recordSystemId: { kind: "alt_tax_id", value: "912701234", subtype: "itin" } });
    expect(r.reviewReason).toBe("Worker has no valid SSN");
    expect(classify({ ...ROSA, ssn: "912-70-1234" }, {}, STOP).stops).toBe(true);
    expect(classify({ ...ROSA, ssn: "912-70-1234" }, {}, { ...STOP, allowInvalidTaxId: true }).stops).toBe(false);
  });

  it("an ITIN matching a worker without a valid SSN attaches with 'Worker has no valid SSN' and does not stop (C1/C8)", () => {
    const r = classify({ ...ROSA, ssn: "912-70-1234" }, { w2: { ...ROSA, hasValidSsn: false } }, STOP);
    expect(r).toMatchObject({
      scenario: "C",
      openReview: true,
      reviewReason: "Worker has no valid SSN",
      level: null,
      stops: false,
      decision: { action: "attach", workerId: "w2", recordSystemId: { kind: "alt_tax_id", subtype: "itin" } },
    });
  });

  it("an invalid SSN matching a worker who already has a valid SSN uses the invalid-SSN-on-valid-worker reason and never stops (C1-C6)", () => {
    const r = classify({ ...MICHAEL, ssn: "000-00-0000" }, { w1: { ...MICHAEL, hasValidSsn: true } }, STOP);
    expect(r).toMatchObject({
      scenario: "C",
      openReview: true,
      reviewReason: "Employer reported an invalid SSN for this worker",
      level: null,
      stops: false,
      decision: { action: "attach", workerId: "w1", recordSystemId: null },
    });
    const rItin = classify({ ...MICHAEL, ssn: "912-70-1234" }, { w1: { ...MICHAEL, hasValidSsn: true } }, STOP);
    expect(rItin).toMatchObject({
      scenario: "C",
      openReview: true,
      reviewReason: "Employer reported an invalid SSN for this worker",
      level: null,
      stops: false,
      decision: { action: "attach", workerId: "w1", recordSystemId: { kind: "alt_tax_id", subtype: "itin" } },
    });
  });

  it("a later file with the same Alternate Tax ID attaches with no flag", () => {
    const worker = { ...ROSA, altSsns: [{ kind: "alt_tax_id" as const, value: "912701234" }] };
    const r = classify({ ...ROSA, ssn: "912-70-1234" }, { w2: worker }, STOP);
    expect(r).toMatchObject({ scenario: "C", openReview: false, stops: false, decision: { action: "attach", workerId: "w2" } });
  });

  it("all zeros is C but is never recorded as an Alternate Tax ID", () => {
    const r = classify({ ...ROSA, ssn: "000-00-0000" }, {});
    expect(r.scenario).toBe("C");
    expect(r.decision.recordSystemId).toBeNull();
    expect(r.decision.createWithoutSsn).toBe(true);
  });

  it.each(["512-00-1234", "512-34-0000"])("%s (zero group or serial) is C and stops in stop mode", (ssn) => {
    const r = classify({ ...ROSA, ssn }, {}, STOP);
    expect(r.scenario).toBe("C");
    expect(r.decision).toMatchObject({ action: "create", createWithoutSsn: true,
      recordSystemId: { kind: "alt_tax_id", value: ssn.replace(/\D/g, ""), subtype: "invalid_ssn" } });
    expect(r).toMatchObject({ openReview: true, stops: true });
  });

  it("an invalid SSN (area 666) is typed Invalid SSN as reported", () => {
    const r = classify({ ...ROSA, ssn: "666-12-3456" }, {});
    expect(r.decision.recordSystemId).toMatchObject({ kind: "alt_tax_id", subtype: "invalid_ssn" });
  });
});

describe("scenario B and other matches", () => {
  it("SSN changed with a document replaces the SSN, no review", () => {
    const r = classify({ ...MICHAEL, ssn: "523-45-6789" }, { w1: MICHAEL }, STOP, { kind: "ssn_changed", workerId: "w1", hasDocument: true });
    expect(r).toMatchObject({ scenario: "B", openReview: false, stops: false, refused: null, decision: { replaceSsn: true, workerId: "w1" } });
  });

  it("SSN changed without a document is handled like A", () => {
    const r = classify({ ...MICHAEL, ssn: "523-45-6789" }, { w1: MICHAEL }, POST, { kind: "ssn_changed", workerId: "w1", hasDocument: false });
    expect(r).toMatchObject({ scenario: "B", openReview: true, decision: { replaceSsn: false, recordSystemId: { kind: "reported_unconfirmed" } } });
  });

  it("SSN changed is refused when the SSN belongs to another worker and names the owner (B3)", () => {
    const other = { given: "Ana", family: "Ruiz", ssn: "523-45-6789", birthDate: "1979-01-01" };
    const r = classify({ ...MICHAEL, ssn: "523-45-6789" }, { w1: MICHAEL, w9: other }, POST, { kind: "ssn_changed", workerId: "w1", hasDocument: true });
    expect(r.refused).toMatch(/another worker/);
    expect(r.refusedOwnerWorkerId).toBe("w9");
    expect(r.decision.replaceSsn).toBe(false);
  });

  it("no possible match creates a new worker with no review", () => {
    const r = classify({ given: "Lena", family: "Okafor", ssn: "534-12-9876", birthDate: "1992-05-05" }, { w1: MICHAEL }, STOP);
    expect(r).toMatchObject({ scenario: "new_worker", openReview: false, stops: false, decision: { action: "create" } });
  });

  it("a Strong name+DOB match on a different valid SSN attaches under Scenario B (E1-E3, B2)", () => {
    const rPost = classify({ ...MICHAEL, ssn: "534-12-9876" }, { w1: MICHAEL }, POST);
    expect(rPost).toMatchObject({
      scenario: "B",
      openReview: true,
      reviewReason: "New SSN reported for this worker: SSN changed or a different person?",
      level: "strong",
      stops: false,
      decision: { action: "attach", workerId: "w1", recordSystemId: { kind: "reported_unconfirmed", value: "534129876" } },
    });
    const rStop = classify({ ...MICHAEL, ssn: "534-12-9876" }, { w1: MICHAEL }, STOP);
    expect(rStop).toMatchObject({ scenario: "B", openReview: true, stops: true });
  });

  it("a Medium match on a different valid SSN still creates a new worker with Possible duplicate (E4-E8)", () => {
    const r = classify({ given: "M", family: "Alvarez", ssn: "534-12-9876", birthDate: "1985-03-02" }, { w1: MICHAEL }, POST);
    expect(r).toMatchObject({
      scenario: "new_worker",
      openReview: true,
      reviewReason: "Possible duplicate of an existing worker",
      level: "medium",
      decision: { action: "create" },
    });
  });

  it("an employer-reported SSN change (reported_unconfirmed with employer_ssn_change_report source) matches subsequent uploads cleanly without flagging", () => {
    const worker = {
      ...MICHAEL,
      altSsns: [{ kind: "reported_unconfirmed" as const, value: "534129876", source: "employer_ssn_change_report" }],
    };
    const rPost = classify({ ...MICHAEL, ssn: "534-12-9876" }, { w1: worker }, POST);
    expect(rPost).toMatchObject({
      scenario: "exact",
      openReview: false,
      reviewReason: null,
      stops: false,
      decision: { action: "attach", workerId: "w1", recordSystemId: null, replaceSsn: false },
    });
    const rStop = classify({ ...MICHAEL, ssn: "534-12-9876" }, { w1: worker }, STOP);
    expect(rStop).toMatchObject({
      scenario: "exact",
      openReview: false,
      stops: false,
      decision: { action: "attach", workerId: "w1" },
    });
  });
});
