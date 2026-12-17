import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import AdmZip from "adm-zip";
import { readFileSync } from "node:fs";
import { readSpreadsheetRows, SPREADSHEET_MAX_BYTES } from "../../server/services/files/spreadsheet-reader";
import { decodeCsvBytes } from "../../server/services/files/csv-encoding";
import { parseFileToRows } from "../../server/plugins/wizards/feed-upload-rows";
import { findViolations } from "../../scripts/dev/check-lockfile-registry";
import { likePatternMatches } from "../../server/help/path-match";
import { uploadLimitsHelp } from "../../server/help/system/upload-limits";
import { sanitizeHtml } from "../../shared/utils/html";

const excel = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function fixture(type: "xls" | "xlsx", compression = false) {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["unused", "", "Tax ID", "Hours", "Date", "Text ID"],
    ["value", "", 123456, 10.5, 46000, "0000789"],
  ]);
  sheet.C2.z = "000000000";
  sheet.E2.z = "yyyy-mm-dd";
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Fictional");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["not imported"]]), "Other");
  return XLSX.write(book, { type: "buffer", bookType: type, compression }) as Buffer;
}

describe("bounded spreadsheet parsing with small fictional inputs", () => {
  it.each(["xls", "xlsx"] as const)("preserves %s tax text, compact mappings, numeric hours and raw date serials", async type => {
    const rows = await readSpreadsheetRows(fixture(type, true), type === "xls" ? "application/vnd.ms-excel" : excel,
      { mapping: { col_1: "ssn", col_2: "numberOfHours" } });
    expect(rows[1]).toEqual(["value", "", "000123456", 10.5, 46000, "0000789"]);
    expect(rows).toHaveLength(2);
  });
  it("preserves CSV zeros, dates, quoted line breaks and sparse columns", async () => {
    const rows = await readSpreadsheetRows(Buffer.from('\uFEFFid,,hours,date,note\r\n0000789,,10.5,2026-12-05,"one\n two"\r\n'), "text/csv", { bom: true });
    expect(rows[1]).toEqual(["0000789", "", "10.5", "2026-12-05", "one\n two"]);
    expect(rows[0][0]).toBe("id");
  });
  it("retains formatted-text and fixed-column import modes", async () => {
    const bytes = fixture("xlsx");
    const text = await readSpreadsheetRows(bytes, excel, { text: true });
    expect(text[1][2]).toBe("000123456");
    expect(typeof text[1][4]).toBe("string");
    const fixed = await readSpreadsheetRows(bytes, excel, { identityColumns: [2], fill: true });
    expect(fixed[1][2]).toBe("000123456");
    expect(fixed[1][3]).toBe(10.5);
  });
  it("preserves header-discovered identifiers and preview empty-row handling", async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["Work Location Name", "Person Number"], [], ["Fictional", 123]]);
    sheet.B3.z = "00000";
    XLSX.utils.book_append_sheet(book, sheet, "Fictional");
    const bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
    const fixed = await readSpreadsheetRows(bytes, excel, {
      fill: true, identityHeader: { firstColumn: "work location name", names: ["person number"] },
    });
    expect(fixed[2]).toEqual(["Fictional", "00123"]);
    expect(await readSpreadsheetRows(bytes, excel, { preview: true })).toHaveLength(2);
  });
  it("refuses bytes, column work and declared archive expansion beyond limits", async () => {
    await expect(readSpreadsheetRows(Buffer.alloc(SPREADSHEET_MAX_BYTES + 1), "text/csv")).rejects.toThrow("16 MiB");
    await expect(readSpreadsheetRows(Buffer.from(Array(257).fill("x").join(",")), "text/csv")).rejects.toThrow("limits");
    // Tiny normal archive with an over-budget declared size; no bomb is built.
    const zip = new AdmZip();
    zip.addFile("tiny.xml", Buffer.from("<x/>"));
    const bytes = zip.toBuffer();
    const central = bytes.indexOf(Buffer.from("504b0102", "hex"));
    bytes.writeUInt32LE(17 * 1024 * 1024, central + 24);
    await expect(readSpreadsheetRows(bytes, excel)).rejects.toThrow("limits");
  });
  it("rejects an out-of-budget worksheet range without allocating its grid", async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["small"]]);
    sheet["!ref"] = "A1:IW1"; // metadata only, 257 columns
    XLSX.utils.book_append_sheet(book, sheet, "Fictional");
    await expect(readSpreadsheetRows(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), excel)).rejects.toThrow("limits");
  });
  it("redacts malformed-input diagnostics and allows the next valid parse", async () => {
    await expect(readSpreadsheetRows(Buffer.from("private-canary"), excel)).rejects.toThrow("Expected an XLS");
    await expect(readSpreadsheetRows(Buffer.from('"private-canary'), "text/csv")).rejects.toThrow("Could not safely parse");
    expect(await readSpreadsheetRows(Buffer.from("id\n0001"), "text/csv")).toEqual([["id"], ["0001"]]);
  });
  it("pins only the reviewed vendor tarball and integrity", () => {
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    const entry = lock.packages["node_modules/xlsx"];
    expect(entry.version).toBe("0.20.3");
    expect(XLSX.version).toBe("0.20.3");
    expect(findViolations({ packages: { "node_modules/xlsx": entry } })).toEqual([]);
    expect(findViolations({ packages: { "node_modules/other": entry } })).toHaveLength(1);
    expect(findViolations({ packages: { "node_modules/xlsx": { ...entry, integrity: "sha512-other" } } })).toHaveLength(1);
  });
  it("keeps parsing guidance on existing upload pages and preserves its HTML", () => {
    expect(uploadLimitsHelp.paths.some(path => likePatternMatches(path, "/wizards/fictional"))).toBe(true);
    expect(uploadLimitsHelp.paths.some(path => likePatternMatches(path, "/workers"))).toBe(false);
    expect(sanitizeHtml(uploadLimitsHelp.details!, "rich-document")).toContain("50,000 data rows");
  });
  it("decodes accented CSVs across UTF-8, UTF-8 BOM, Windows-1252/Latin-1, and UTF-16LE/BE with parseFileToRows parity", async () => {
    expect(decodeCsvBytes(Buffer.alloc(0))).toBe("");

    const sampleCsv = "First Name,Last Name,Hours\r\nJosé,Ramírez,120\r\nÓscar,Peña,80\r\n";
    const expected = [
      ["First Name", "Last Name", "Hours"],
      ["José", "Ramírez", "120"],
      ["Óscar", "Peña", "80"],
    ];

    const utf8 = Buffer.from(sampleCsv, "utf8");
    const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8]);
    const latin1 = Buffer.from(sampleCsv, "latin1");
    const utf16le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(sampleCsv, "utf16le")]);
    const utf16beBody = Buffer.from(sampleCsv, "utf16le");
    utf16beBody.swap16();
    const utf16be = Buffer.concat([Buffer.from([0xfe, 0xff]), utf16beBody]);

    for (const bytes of [utf8, utf8Bom, latin1, utf16le, utf16be]) {
      const workerRows = await readSpreadsheetRows(bytes, "text/csv");
      const uploadRows = parseFileToRows(bytes, "text/csv");
      expect(workerRows).toEqual(expected);
      expect(uploadRows).toEqual(expected);
    }

    // Windows-1252 specific bytes in 0x80-0x9F (e.g. right single quote 0x92 in O’Connor)
    const win1252 = Buffer.concat([
      Buffer.from("First Name,Last Name\r\n", "ascii"),
      Buffer.from("Mar", "ascii"), Buffer.from([0xed]), Buffer.from("a,O", "ascii"),
      Buffer.from([0x92]), Buffer.from("Connor-Mu", "ascii"), Buffer.from([0xf1]), Buffer.from("oz\r\n", "ascii"),
    ]);
    const expectedWin1252 = [
      ["First Name", "Last Name"],
      ["María", "O\u2019Connor-Muñoz"],
    ];
    expect(await readSpreadsheetRows(win1252, "text/csv")).toEqual(expectedWin1252);
    expect(parseFileToRows(win1252, "text/csv")).toEqual(expectedWin1252);
  });
  it.each(["xls", "xlsx"] as const)("preserves accented names in %s workbooks across both parsers", async type => {
    const mime = type === "xls" ? "application/vnd.ms-excel" : excel;
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ["First Name", "Last Name", "Hours"],
      ["José", "Ramírez", 120],
      ["Óscar", "Peña", 80],
    ]);
    XLSX.utils.book_append_sheet(book, sheet, "Workers");
    const bytes = XLSX.write(book, { type: "buffer", bookType: type }) as Buffer;
    const expected = [
      ["First Name", "Last Name", "Hours"],
      ["José", "Ramírez", 120],
      ["Óscar", "Peña", 80],
    ];
    expect(await readSpreadsheetRows(bytes, mime)).toEqual(expected);
    expect(parseFileToRows(bytes, mime)).toEqual(expected);
  });
});
