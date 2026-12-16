import "./fixtures/coverage-classification";
import { describe, expect, it } from "vitest";
import { parse } from "csv-parse/sync";
import { hingeRelationship } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-smf-hinge";
import { LEGACY_CSV_LAYOUTS } from "./fixtures/legacy-layouts";
import { ediReadFixture, registeredEdiPlugins, segmentStartRow } from "./fixtures/harness";

const hingePlugin = registeredEdiPlugins().find((p) => p.id === "sitespecific-smf-hinge")!;
const columns = LEGACY_CSV_LAYOUTS["sitespecific-smf-hinge"].columns;
const subscriberIdCol = columns.indexOf("subscriber_id");
const relationshipCol = columns.indexOf("relationship");

interface DepSpec {
  id: string;
  relationSiriusId: string | null;
  workerSiriusId: string | null;
  ssn?: string | null;
  givenName?: string;
}

async function runHingeBatch(
  subscriberSiriusId: string | null,
  deps: DepSpec[],
  subscriberSsn = "111223333",
) {
  const wmb = {
    id: "wmb-sub",
    workerId: "sub-worker",
    benefitId: "benefit-hinge",
    employerId: "emp-1",
    sourceRelationId: null,
    year: 2026,
    month: 10,
  };
  const subscriber = {
    contactId: "sub-contact",
    workerSiriusId: subscriberSiriusId,
    ssn: subscriberSsn,
    givenName: "Sub",
    familyName: "Member",
    middleName: null,
    email: "sub@example.com",
    birthDate: "1980-01-02",
    genderCode: "M",
  };
  const depRows = deps.map((d, idx) => ({
    depWmbId: `dep-wmb-${idx}`,
    employerId: "emp-1",
    benefitId: "benefit-hinge",
    year: 2026,
    month: 10,
    depWorkerId: `dep-worker-${idx}`,
    sourceRelationId: `rel-${d.id}`,
    relationId: `rel-${d.id}`,
    subscriberWorkerId: "sub-worker",
    relationSiriusId: d.relationSiriusId,
    contactId: `dep-contact-${idx}`,
    workerSiriusId: d.workerSiriusId,
    ssn: d.ssn ?? `99900000${idx}`,
    givenName: d.givenName ?? `Dep${idx}`,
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
  const postalPhoneReads = depRows.flatMap(() => [[], []]);
  const fixture = ediReadFixture([
    [wmb],
    [{ id: "benefit-hinge", siriusId: "HINGEPT" }],
    depRows,
    starts,
    [], // options_worker_id_type
    [subscriber],
    [],
    [],
    ...postalPhoneReads,
  ]);
  const rows = await hingePlugin.processBatch(["wmb-sub"], fixture.ctx);
  fixture.assertReadsConsumed();
  const encoded = rows.map((row) => parse(hingePlugin.encodeRow(row, fixture.ctx))[0] as string[]);
  return { rows, encoded };
}

describe("Hinge EDI relationship mapping", () => {
  it.each([
    [null, "EE"],
    ["SP", "SPOUSE"],
    ["DP", "SPOUSE"],
    ["C", "CHILD"],
    ["G", "CHILD"],
    ["AC", "CHILD"],
    ["H", "CHILD"],
    ["SC", "CHILD"],
    ["QMSCO", "Q"],
    ["RP", "Q"],
    ["EX", "OTHER"],
    ["ES", "OTHER"],
    ["UNKNOWN", "OTHER"],
  ] as const)("maps %s to all-caps %s", (relationSiriusId, expected) => {
    expect(hingeRelationship(relationSiriusId)).toBe(expected);
  });

  it("emits all-caps relationship values in preview rows and CSV column E", async () => {
    expect(relationshipCol).toBe(4);
    const { rows, encoded } = await runHingeBatch("4100", [
      { id: "sp", relationSiriusId: "SP", workerSiriusId: "4101" },
      { id: "dp", relationSiriusId: "DP", workerSiriusId: "4102" },
      { id: "c", relationSiriusId: "C", workerSiriusId: "4103" },
      { id: "q", relationSiriusId: "QMSCO", workerSiriusId: "4104" },
      { id: "rp", relationSiriusId: "RP", workerSiriusId: "4105" },
      { id: "ex", relationSiriusId: "EX", workerSiriusId: "4106" },
    ]);

    const expected = ["EE", "SPOUSE", "SPOUSE", "CHILD", "Q", "Q", "OTHER"];
    expect(rows.map((r) => r.relationship)).toEqual(expected);
    expect(encoded.map((cells) => cells[relationshipCol])).toEqual(expected);
  });
});

describe("Hinge EDI per-person subscriber_id", () => {
  it("uses each covered person's own unpadded Sirius ID in preview rows and CSV column A", async () => {
    expect(subscriberIdCol).toBe(0);
    const { rows, encoded } = await runHingeBatch("42", [
      { id: "sp", relationSiriusId: "SP", workerSiriusId: "9001" },
      { id: "c", relationSiriusId: "C", workerSiriusId: "7" },
    ]);

    expect(rows.map((r) => r.subscriberId)).toEqual(["42", "9001", "7"]);
    expect(encoded.map((cells) => cells[subscriberIdCol])).toEqual(["42", "9001", "7"]);
  });

  it("emits blank subscriber_id without failing or falling back to employee ID or SSN when missing or whitespace-only", async () => {
    const { rows, encoded } = await runHingeBatch(
      "4200",
      [
        { id: "null", relationSiriusId: "SP", workerSiriusId: null, ssn: "222334444" },
        { id: "empty", relationSiriusId: "C", workerSiriusId: "", ssn: "333445555" },
        { id: "spaces", relationSiriusId: "QMSCO", workerSiriusId: "   ", ssn: "444556666" },
      ],
      "111223333",
    );

    expect(rows.map((r) => r.subscriberId)).toEqual(["4200", "", "", ""]);
    expect(encoded.map((cells) => cells[subscriberIdCol])).toEqual(["4200", "", "", ""]);
    // Ensure neither employee Sirius ID nor any SSN leaked onto dependent rows.
    for (const cells of encoded.slice(1)) {
      expect(cells[subscriberIdCol]).toBe("");
      expect(cells[subscriberIdCol]).not.toBe("4200");
    }
  });

  it("allows a subscriber with no Sirius ID while still emitting a dependent's own Sirius ID", async () => {
    for (const missingSubId of [null, "", " \t "]) {
      const { rows, encoded } = await runHingeBatch(
        missingSubId,
        [{ id: "sp", relationSiriusId: "SP", workerSiriusId: "8812", ssn: "555667777" }],
        "111223333",
      );
      expect(rows.map((r) => r.subscriberId)).toEqual(["", "8812"]);
      expect(encoded.map((cells) => cells[subscriberIdCol])).toEqual(["", "8812"]);
    }
  });
});
