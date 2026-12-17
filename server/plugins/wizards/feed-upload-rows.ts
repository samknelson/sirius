import { parse as parseCSV } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { decodeCsvBytes } from "../../services/files/csv-encoding";

/**
 * Parsing of a feed upload file into the Map step's metadata. A leaf (no
 * storage or plugin imports) so the S1 file loader can prepare a migrated
 * upload for Map exactly as the Upload step does, without running it.
 */

/** Drop columns that are empty across every row (mirrors FeedWizard). */
function filterEmptyColumns(rows: any[][]): any[][] {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const keep: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    const hasData = rows.some((row) => {
      const cell = row[c];
      return cell !== null && cell !== undefined && cell !== "";
    });
    if (hasData) keep.push(c);
  }
  return rows.map((row) => keep.map((c) => row[c] ?? ""));
}

export function parseFileToRows(buffer: Buffer, mimeType: string): any[][] {
  let rows: any[][] = [];
  if (mimeType === "text/csv") {
    rows = parseCSV(decodeCsvBytes(buffer), {
      relax_column_count: true,
      skip_empty_lines: true,
    });
  } else if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mimeType === "application/vnd.ms-excel"
  ) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(firstSheet, {
      header: 1,
      defval: "",
      blankrows: false,
    }) as any[][];
  } else {
    throw new Error("Unsupported file type");
  }
  return filterEmptyColumns(rows);
}

/** What the Upload step stores for Map: column count, first rows, row total. */
export function feedUploadMapMetadata(buffer: Buffer, mimeType: string) {
  const rows = parseFileToRows(buffer, mimeType);
  return { columnCount: rows[0]?.length ?? 0, previewRows: rows.slice(0, 6), totalRows: rows.length };
}
