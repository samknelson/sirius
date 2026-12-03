import { afterEach, describe, expect, it, vi } from "vitest";
import { parse } from "csv-parse/sync";
import { registeredEdiPlugins, uniformRow } from "./fixtures/harness";
import { assembleEdiFileLines } from "../../server/plugins/trust/provider-edi/base";
import { carrierLayoutCsv } from "../../server/plugins/trust/provider-edi/carrier-csv";
import type { TrustProviderEdiContext } from "../../server/plugins/trust/provider-edi/registry";
import { kaiserEncodeNumber } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser";
import { mappedAddressCase } from "./fixtures/address-cases";

const ctx = { input: { asOfDate: "2026-10-01" }, configData: {} } as unknown as TrustProviderEdiContext;
const csv = (text: string): string[][] => parse(text, { relax_column_count: true, skip_empty_lines: false });
afterEach(() => vi.useRealTimers());

describe("carrier QA exports for every registered serializer", () => {
  for (const plugin of registeredEdiPlugins()) {
    it(`${plugin.id} preserves real mapped address cells in Provider and Carrier-layout output`, async () => {
      const { rows, ctx: mappedCtx, expected, contract } = await mappedAddressCase(plugin, "punctuation");
      const qa = csv(carrierLayoutCsv(plugin, rows, mappedCtx));
      const heading = qa.find(r => r[0] === "QA-only field names: detail")!;
      const details = qa.filter(r => r[0] === "QA-only record kind: detail");
      expect(details).toHaveLength(rows.length);
      // Native assembly must include each mapped row, not preview-only columns.
      const native = assembleEdiFileLines(plugin, rows, mappedCtx);
      for (const [i, row] of rows.entries()) {
        const encoded = plugin.encodeRow(row, mappedCtx);
        expect(native).toContain(encoded);
        expect(details[i].slice(1)).toEqual(plugin.csvFields
          ? csv(encoded)[0] : plugin.ediFields.reduce<string[]>((cells, f) => {
            const start = cells.join("").length;
            cells.push(encoded.slice(start, start + f.width));
            return cells;
          }, []));
        for (const slots of contract.slots) for (const [j, slot] of slots.entries()) {
          expect(heading.indexOf(slot), slot).toBeGreaterThan(0);
          const width = plugin.ediFields.find(f => f.name === slot)?.width;
          const value = expected[i].lines[j];
          expect(details[i][heading.indexOf(slot)], slot).toBe(width ? value.slice(0, width).padEnd(width) : value);
        }
      }
    });
  }
  it("keeps Express Scripts QMSCO-only addresses independent, with no subscriber inheritance", async () => {
    const plugin = registeredEdiPlugins().find(p => p.id.endsWith("-expressscripts"))!;
    const { rows, ctx: mappedCtx, expected } = await mappedAddressCase(plugin, "punctuation", true);
    expect(rows.map(r => r.pk)).toEqual(["wmb:rel-3", "wmb:rel-4", "wmb:rel-5"]);
    const qa = csv(carrierLayoutCsv(plugin, rows, mappedCtx));
    const heading = qa.find(r => r[0] === "QA-only field names: detail")!;
    const details = qa.filter(r => r[0] === "QA-only record kind: detail");
    for (const [i, row] of rows.entries()) {
      expect(row).toMatchObject({ street: expected[i].lines[0], street2: expected[i].lines[1], memberLevelAddressType: "C" });
      for (const [j, slot] of ["Address #1", "Address #2"].entries()) {
        expect(details[i][heading.indexOf(slot)]).toBe(expected[i].lines[j].slice(0, 30).padEnd(30));
      }
    }
    expect(expected[0].lines).toEqual(["", ""]);
    expect(expected[1].lines).toEqual(["", ""]);
    expect(expected[2].lines[1]).toContain("Unit");
  });

  for (const plugin of registeredEdiPlugins()) {
    for (const value of ["", "000123", 'Éva,"quoted"\r\nnext', "X".repeat(2400)]) {
      it(`${plugin.id} preserves every serialized cell for ${JSON.stringify(value.slice(0, 30))}`, () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-10-02T12:34:56Z"));
        const rows = [uniformRow(value), uniformRow("second")];
        const native = assembleEdiFileLines(plugin, rows, ctx);
        const qa = csv(carrierLayoutCsv(plugin, rows, ctx));
        const records = qa.filter(row => row[0].startsWith("QA-only record kind:"));
        expect(records).toHaveLength(native.length);
        for (let i = 0; i < native.length; i++) {
          const cells = records[i].slice(1);
          if (plugin.csvFields) {
            expect(cells).toEqual(native[i] === "" ? [] : csv(native[i])[0]);
          } else {
            expect(cells.join("")).toBe(native[i]);
          }
        }
        expect(assembleEdiFileLines(plugin, rows, ctx)).toEqual(native);
        const detailHeading = qa.find(row => row[0] === "QA-only field names: detail")!;
        expect(detailHeading.slice(1)).toEqual((plugin.csvFields ?? plugin.ediFields).map(f => f.name));
        expect(records.filter(row => row[0] === "QA-only record kind: detail")).toHaveLength(rows.length);
      });
    }
    it(`${plugin.id} exposes a layout even with no saved detail rows`, () => {
      const qa = csv(carrierLayoutCsv(plugin, [], ctx));
      expect(qa.some(row => row[0] === "QA-only field names: detail")).toBe(true);
      expect(qa.some(row => row[0] === "QA-only record kind: detail")).toBe(false);
    });
  }

  it("uses distinct file-header and trailer field labels, with padding intact", () => {
    const delta = registeredEdiPlugins().find(p => p.id.endsWith("-delta"))!;
    const qa = csv(carrierLayoutCsv(delta, [{ memberSsn: "000123456", clientGroupId: "PREVIEW-ONLY" }], ctx));
    expect(qa.find(row => row[0] === "QA-only field names: file header 1")?.slice(1, 4))
      .toEqual(["Record Type", "Group ID", "Division ID"]);
    expect(qa.find(row => row[0] === "QA-only field names: file trailer 1")?.slice(1))
      .toEqual(["Record Type", "Record Count", "Filler"]);
    expect(qa.find(row => row[0] === "QA-only record kind: file trailer 1")?.slice(1, 3)).toEqual(["90", "3      "]);
    expect(qa.flat()).not.toContain("PREVIEW-ONLY");
  });

  it("preserves Kaiser overpunch and spaces rather than converting to numbers", () => {
    const kaiser = registeredEdiPlugins().find(p => p.id.endsWith("-kaiser"))!;
    const qa = csv(carrierLayoutCsv(kaiser, [{ duesAmount: kaiserEncodeNumber(-12.34) }], ctx));
    const heading = qa.find(row => row[0] === "QA-only field names: detail")!;
    const record = qa.find(row => row[0] === "QA-only record kind: detail")!;
    expect(record[heading.indexOf("Current Dues Amount")]).toBe("000123M");
    expect(record[heading.indexOf("FILLER1")]).toBe(" ".repeat(36));
  });

  it("keeps Local 11 and Carelon header suppression, and Dentwell's preamble and counts", () => {
    for (const suffix of ["local11", "carelon"]) {
      const plugin = registeredEdiPlugins().find(p => p.id.endsWith(`-${suffix}`))!;
      expect(carrierLayoutCsv(plugin, [uniformRow("0001")], ctx)).not.toContain("QA-only record kind: transmitted column header");
    }
    const dentwell = registeredEdiPlugins().find(p => p.id.endsWith("-dentwell"))!;
    const qa = csv(carrierLayoutCsv(dentwell, [{ memberType: "SUB" }, { memberType: "DEP" }], ctx));
    const records = qa.filter(row => row[0].startsWith("QA-only record kind:"));
    expect(records.map(row => row[0])).toEqual([
      "QA-only record kind: file header 1", "QA-only record kind: file header 2",
      "QA-only record kind: file header 3", "QA-only record kind: transmitted column header",
      "QA-only record kind: detail", "QA-only record kind: detail",
      "QA-only record kind: file trailer 1", "QA-only record kind: file trailer 2",
      "QA-only record kind: file trailer 3",
    ]);
    expect(records.at(-1)?.slice(1)).toEqual(["T", "1", "1"]);
  });

  it.each([false, true])("keeps Dentwell's exact native and QA summary footer (empty=%s)", empty => {
    const plugin = registeredEdiPlugins().find(p => p.id.endsWith("-dentwell"))!;
    const rows = empty ? [] : [{ memberType: "SUB" }, { memberType: "DEP" }, { memberType: "DEP" }];
    const lines = assembleEdiFileLines(plugin, rows, ctx);
    const summary = ["Record Type", "Subscriber Count", "Dependent Count"];
    const totals = empty ? ["T", "0", "0"] : ["T", "1", "2"];
    expect(lines).toEqual([
      "Record Type,Group ID,Report Date", "H,,20261001", "",
      plugin.encodeCsvHeaderRow!(ctx),
      ...rows.map(row => plugin.encodeRow(row, ctx)),
      "", summary.join(","), totals.join(","),
    ]);
    expect(plugin.fileTrailerLayouts?.map(layout => layout.fields.map(field => field.name)))
      .toEqual([[], summary, summary]);
    const qa = csv(carrierLayoutCsv(plugin, rows, ctx));
    expect(qa.slice(-6)).toEqual([
      ["QA-only field names: file trailer 1"],
      ["QA-only record kind: file trailer 1"],
      ["QA-only field names: file trailer 2", ...summary],
      ["QA-only record kind: file trailer 2", ...summary],
      ["QA-only field names: file trailer 3", ...summary],
      ["QA-only record kind: file trailer 3", ...totals],
    ]);
  });

  it("refuses missing or inconsistent layouts rather than guessing from preview columns", () => {
    const plugin = registeredEdiPlugins().find(p => p.id.endsWith("-delta"))!;
    expect(() => carrierLayoutCsv({ ...plugin, fileHeaderLayouts: [] }, [], ctx)).toThrow("layouts are missing");
    expect(() => carrierLayoutCsv({ ...plugin, encodeRow: () => "short" }, [{}], ctx)).toThrow("width does not match");
  });
});
