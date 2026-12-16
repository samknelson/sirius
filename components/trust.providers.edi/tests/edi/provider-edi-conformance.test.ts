import "./fixtures/coverage-classification";
import { describe, expect, it } from "vitest";
import { describeProviderConformance } from "./fixtures/conformance";
import { LEGACY_CSV_LAYOUTS, LEGACY_LAYOUTS } from "./fixtures/legacy-layouts";
import {
  ediReadFixture,
  padCell,
  registeredEdiPlugins,
  requireEdiPlugin,
  segmentStartRow,
  sliceField,
} from "./fixtures/harness";

describeProviderConformance(registeredEdiPlugins(), LEGACY_LAYOUTS, LEGACY_CSV_LAYOUTS);

describe("VSP and Express Scripts member email contract", () => {
  const subscriber = Object.freeze({
    contactId: "sub-contact",
    workerSiriusId: "1234",
    ssn: "123456789",
    givenName: "Sub",
    familyName: "Member",
    middleName: "A",
    email: "sub.member@example.com",
    birthDate: "1980-01-02",
    genderCode: "F",
  });
  const spouse = Object.freeze({
    ...subscriber,
    contactId: "sp-contact",
    workerSiriusId: "5678",
    ssn: "234567890",
    givenName: "Spouse",
    familyName: "Member",
    email: "spouse.member@example.com",
    depWmbId: "dep-sp-wmb",
    depWorkerId: "dep-sp-worker",
    sourceRelationId: "rel-sp",
    relationId: "rel-sp",
    subscriberWorkerId: "sub-worker",
    relationSiriusId: "SP",
    benefitId: "benefit",
    year: 2026,
    month: 10,
  });
  const noEmailDep = Object.freeze({
    ...spouse,
    contactId: "blank-contact",
    workerSiriusId: "9012",
    ssn: "345678901",
    givenName: "Child",
    email: null,
    depWmbId: "dep-blank-wmb",
    depWorkerId: "dep-blank-worker",
    sourceRelationId: "rel-blank",
    relationId: "rel-blank",
    relationSiriusId: "C",
  });
  const qmscoDep = Object.freeze({
    ...spouse,
    contactId: "qmsco-contact",
    workerSiriusId: "9999",
    ssn: "456789012",
    givenName: "Qmsco",
    email: "qmsco.child@example.com",
    depWmbId: "dep-qmsco-wmb",
    depWorkerId: "dep-qmsco-worker",
    sourceRelationId: "rel-qmsco",
    relationId: "rel-qmsco",
    relationSiriusId: "QMSCO",
  });
  const wmb = {
    id: "wmb",
    workerId: "sub-worker",
    benefitId: "benefit",
    employerId: "employer",
    sourceRelationId: null,
    year: 2026,
    month: 10,
  };
  const history = [
    wmb,
    ...[spouse, noEmailDep, qmscoDep].map((dep) => ({
      id: dep.depWmbId,
      workerId: dep.depWorkerId,
      benefitId: dep.benefitId,
      year: dep.year,
      month: dep.month,
    })),
  ].map((anchor) => segmentStartRow(anchor, { restart: 10 }));

  it("VSP emits each member's own email in Home and Work slots (50 chars) with no subscriber fallback and shows Email in preview", async () => {
    const plugin = requireEdiPlugin("sitespecific-smf-vsp");
    const layout = LEGACY_LAYOUTS["sitespecific-smf-vsp"];
    expect(plugin.getColumns().some((c) => c.id === "email" && c.header === "Email")).toBe(true);

    const fixture = ediReadFixture([
      [wmb],
      [{ id: "benefit", siriusId: "3" }],
      [spouse, noEmailDep, qmscoDep],
      history,
      [], // options_worker_id_type
      [subscriber],
      [], [], // subscriber postal, phone
      [], [], // spouse postal, phone
      [], [], // noEmailDep postal, phone
      [], [], // qmscoDep postal, phone
    ]);

    const rows = await plugin.processBatch(["wmb"], fixture.ctx);
    fixture.assertReadsConsumed();
    expect(rows).toHaveLength(4);

    const expectedByPk: Array<[string, string]> = [
      ["wmb", "SUB.MEMBER@EXAMPLE.COM"],
      ["wmb:rel-sp", "SPOUSE.MEMBER@EXAMPLE.COM"],
      ["wmb:rel-blank", ""],
      ["wmb:rel-qmsco", "QMSCO.CHILD@EXAMPLE.COM"],
    ];
    for (const [pk, expectedEmail] of expectedByPk) {
      const row = rows.find((r) => r.pk === pk);
      expect(row, `missing row ${pk}`).toBeDefined();
      expect(row!.email).toBe(expectedEmail);
      const line = plugin.encodeRow(row!, fixture.ctx);
      expect(line).toHaveLength(layout.totalWidth);
      expect(sliceField(line, layout, "Subscriber Home Email Address")).toBe(
        padCell(expectedEmail, 50),
      );
      expect(sliceField(line, layout, "Subscriber Work Email Address")).toBe(
        padCell(expectedEmail, 50),
      );
    }
  });

  it("Express Scripts emits each member's own email in Primary Email (80 chars) for both standard and QMSCO feeds with no subscriber fallback and shows Email in preview", async () => {
    const plugin = requireEdiPlugin("sitespecific-smf-expressscripts");
    const layout = LEGACY_LAYOUTS["sitespecific-smf-expressscripts"];
    expect(plugin.getColumns().some((c) => c.id === "email" && c.header === "Email")).toBe(true);

    // Standard feed (QMSCO excluded): subscriber, spouse (with email), child (no email)
    const stdFixture = ediReadFixture([
      [wmb],
      [{ id: "benefit", siriusId: "EXPRESSSCRIPTS" }],
      [spouse, noEmailDep, qmscoDep],
      history,
      [], // options_worker_id_type
      [subscriber],
      [], [], [], [], [], [], [], [],
      [], // clientGroupIdsByWorker supplemental coverage read
    ]);
    const stdRows = await plugin.processBatch(["wmb"], stdFixture.ctx);
    stdFixture.assertReadsConsumed();
    expect(stdRows).toHaveLength(3);

    for (const [pk, expectedEmail] of [
      ["wmb", "SUB.MEMBER@EXAMPLE.COM"],
      ["wmb:rel-sp", "SPOUSE.MEMBER@EXAMPLE.COM"],
      ["wmb:rel-blank", ""],
    ] as const) {
      const row = stdRows.find((r) => r.pk === pk);
      expect(row, `missing row ${pk}`).toBeDefined();
      expect(row!.email).toBe(expectedEmail);
      const line = plugin.encodeRow(row!, stdFixture.ctx);
      expect(line).toHaveLength(layout.totalWidth);
      expect(sliceField(line, layout, "Primary Email")).toBe(padCell(expectedEmail, 80));
    }

    // QMSCO-only feed: emits QMSCO dependent's own email
    const qFixture = ediReadFixture([
      [wmb],
      [{ id: "benefit", siriusId: "EXPRESSSCRIPTS" }],
      [spouse, noEmailDep, qmscoDep],
      history,
      [], // options_worker_id_type
      [subscriber],
      [], [], [], [], [], [], [], [],
      [], // clientGroupIdsByWorker supplemental coverage read
    ]);
    qFixture.ctx.input = { ...qFixture.ctx.input, qmsco: "include" };
    const qRows = await plugin.processBatch(["wmb"], qFixture.ctx);
    qFixture.assertReadsConsumed();
    expect(qRows).toHaveLength(1);
    expect(qRows[0].email).toBe("QMSCO.CHILD@EXAMPLE.COM");
    const qLine = plugin.encodeRow(qRows[0], qFixture.ctx);
    expect(qLine).toHaveLength(layout.totalWidth);
    expect(sliceField(qLine, layout, "Primary Email")).toBe(
      padCell("QMSCO.CHILD@EXAMPLE.COM", 80),
    );
  });
});
