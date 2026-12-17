import { describe, expect, it } from "vitest";
import {
  dependentRowsWithoutSubscriber, familiesWithoutSubscriber, orderEdiFamilies, type EdiFamilyIdentity,
} from "../../server/plugins/trust/provider-edi/family-order";
import { compareEsiFamilyDependents } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-smf-expressscripts";

type Row = Record<string, unknown>;
let seq = 0;
function row(
  label: string, subscriber: string, role: "subscriber" | "dependent",
  opts: { dep?: string; term?: boolean; benefit?: string; omitted?: boolean; relationshipCode?: string } = {},
): Row {
  const ediFamily: EdiFamilyIdentity = {
    subscriberWorkerId: subscriber, benefitId: opts.benefit ?? "B1", role,
    dependentWorkerId: role === "dependent" ? opts.dep ?? `${label}-worker` : null,
    dependentName: role === "dependent" ? label : null,
    termination: !!opts.term,
    ...(opts.omitted ? { subscriberOmitted: true } : {}),
  };
  return {
    pk: label,
    ediFamily,
    ediSeq: seq++,
    ...(opts.relationshipCode !== undefined ? { relationshipCode: opts.relationshipCode } : {}),
  };
}
const labels = (rows: Row[]) => rows.map(r => r.pk);

describe("EDI family ordering", () => {
  it("keeps every family subscriber-first, terms inside their family, and never adds or drops rows", () => {
    seq = 0;
    // Saved newest-first and interleaved, the way the old readback returned them.
    const generated = [
      row("A", "a", "subscriber"),
      row("A-spouse", "a", "dependent", { dep: "as" }),
      row("B", "b", "subscriber"),
      row("A-child", "a", "dependent", { dep: "ac" }),
      row("B-child", "b", "dependent", { dep: "bc" }),
      // A second benefit for subscriber a: its own subscriber-first block.
      row("A-vision", "a", "subscriber", { benefit: "B2" }),
      row("A-vision-spouse", "a", "dependent", { dep: "as", benefit: "B2" }),
      // Terminations generated after every active row.
      row("A-child-term", "a", "dependent", { dep: "ac2", term: true }),
      row("C-term", "c", "subscriber", { term: true }),
      row("C-spouse-term", "c", "dependent", { dep: "cs", term: true }),
      // Dependent term under an active subscriber's existing dependent.
      row("B-child-term", "b", "dependent", { dep: "bc", term: true }),
      // No family identity (legacy or hours-only): keeps its sequence position.
      { pk: "plain", ediSeq: seq++ },
    ];
    const input = [...generated].reverse();
    const ordered = orderEdiFamilies(input, r => r);
    expect(labels(ordered)).toEqual([
      "A", "A-spouse", "A-child", "A-child-term",
      "B", "B-child", "B-child-term",
      "A-vision", "A-vision-spouse",
      "C-term", "C-spouse-term",
      "plain",
    ]);
    expect(ordered).toHaveLength(input.length);
    expect(new Set(ordered)).toEqual(new Set(input));
    // Deterministic: the same rows in any saved order give the same file.
    expect(labels(orderEdiFamilies([...input].sort(() => 0.5 - Math.random()), r => r))).toEqual(labels(ordered));
    expect(familiesWithoutSubscriber(ordered)).toEqual([]);
  });

  it("puts a subscriber's active row before their termination row", () => {
    seq = 0;
    const rows = [row("S-term", "s", "subscriber", { term: true }), row("S", "s", "subscriber"), row("D", "s", "dependent")];
    expect(labels(orderEdiFamilies(rows, r => r))).toEqual(["S", "S-term", "D"]);
  });

  it("keeps rows without sequence numbers in their saved order", () => {
    const legacy = [{ pk: "z" }, { pk: "y" }, { pk: "x" }];
    expect(labels(orderEdiFamilies(legacy, r => r))).toEqual(["z", "y", "x"]);
  });

  it("keeps a dependent without a subscriber row in its own family and names it", () => {
    seq = 0;
    const rows = [
      row("A", "a", "subscriber"),
      row("Orphan", "x", "dependent", { dep: "o", term: true }),
      row("A-child", "a", "dependent", { dep: "ac" }),
      row("Qmsco", "q", "dependent", { dep: "qc", omitted: true }),
    ];
    expect(labels(orderEdiFamilies(rows, r => r))).toEqual(["A", "A-child", "Orphan", "Qmsco"]);
    expect(familiesWithoutSubscriber(rows)).toEqual([
      { dependentWorkerId: "o", dependentName: "Orphan", subscriberWorkerId: "x", benefitId: "B1" },
    ]);
    // Generation holds back every row of that dependent; QMSCO rows stay.
    expect(dependentRowsWithoutSubscriber([...rows, row("Orphan-2", "x", "dependent", { dep: "o" })]))
      .toEqual(["Orphan", "Orphan-2"]);
  });

  it("orders dependent groups with an optional comparator, keeping subscribers first, active before term, ties in generation order, and blanks last", () => {
    seq = 0;
    const generated = [
      row("sub", "a", "subscriber", { relationshipCode: "1" }),
      row("ex-spouse", "a", "dependent", { dep: "ex", relationshipCode: "" }),
      row("child-first", "a", "dependent", { dep: "c1", relationshipCode: "3" }),
      row("dp", "a", "dependent", { dep: "dp", relationshipCode: "7" }),
      row("child-second", "a", "dependent", { dep: "c2", relationshipCode: "3" }),
      row("handicapped", "a", "dependent", { dep: "h", relationshipCode: "5" }),
      row("missing-code", "a", "dependent", { dep: "missing" }),
      // Termination rows generated after all active rows:
      // - terminated spouse (2) must sort before active children (3)
      // - child-first's termination must stay immediately after child-first's active row
      row("spouse-term", "a", "dependent", { dep: "sp", term: true, relationshipCode: "2" }),
      row("child-first-term", "a", "dependent", { dep: "c1", term: true, relationshipCode: "3" }),
      row("sub-term", "a", "subscriber", { term: true, relationshipCode: "1" }),
    ];

    const reversed = [...generated].reverse();
    const ordered = orderEdiFamilies(reversed, r => r, compareEsiFamilyDependents);
    expect(labels(ordered)).toEqual([
      "sub",
      "sub-term",
      "spouse-term",
      "child-first",
      "child-first-term",
      "child-second",
      "handicapped",
      "dp",
      "ex-spouse",
      "missing-code",
    ]);

    // Without a comparator, existing first-appearance order is preserved unchanged.
    const defaultOrdered = orderEdiFamilies(reversed, r => r);
    expect(labels(defaultOrdered)).toEqual([
      "sub",
      "sub-term",
      "ex-spouse",
      "child-first",
      "child-first-term",
      "dp",
      "child-second",
      "handicapped",
      "missing-code",
      "spouse-term",
    ]);
  });

  it("compares Express Scripts relationship codes numerically with blanks last and ties equal", () => {
    expect(compareEsiFamilyDependents({ relationshipCode: "2" }, { relationshipCode: "3" })).toBeLessThan(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "3" }, { relationshipCode: "5" })).toBeLessThan(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "5" }, { relationshipCode: "7" })).toBeLessThan(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "7" }, { relationshipCode: "10" })).toBeLessThan(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "7" }, { relationshipCode: "" })).toBeLessThan(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "" }, { relationshipCode: undefined })).toBe(0);
    expect(compareEsiFamilyDependents({ relationshipCode: "3" }, { relationshipCode: "3" })).toBe(0);
  });
});
