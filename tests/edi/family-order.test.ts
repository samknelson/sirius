import { describe, expect, it } from "vitest";
import {
  dependentRowsWithoutSubscriber, familiesWithoutSubscriber, orderEdiFamilies, type EdiFamilyIdentity,
} from "../../server/plugins/trust/provider-edi/family-order";

type Row = Record<string, unknown>;
let seq = 0;
function row(
  label: string, subscriber: string, role: "subscriber" | "dependent",
  opts: { dep?: string; term?: boolean; benefit?: string; omitted?: boolean } = {},
): Row {
  const ediFamily: EdiFamilyIdentity = {
    subscriberWorkerId: subscriber, benefitId: opts.benefit ?? "B1", role,
    dependentWorkerId: role === "dependent" ? opts.dep ?? `${label}-worker` : null,
    dependentName: role === "dependent" ? label : null,
    termination: !!opts.term,
    ...(opts.omitted ? { subscriberOmitted: true } : {}),
  };
  return { pk: label, ediFamily, ediSeq: seq++ };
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
});
