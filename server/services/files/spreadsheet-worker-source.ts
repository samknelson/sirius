import { decodeCsvBytesWorkerSource } from "./csv-encoding";

/**
 * Plain JS, like format-verifier: works in tsx and bundled native ESM without
 * shipping a TS loader or a second build entry. No application/storage imports.
 */
export const spreadsheetWorkerSource = decodeCsvBytesWorkerSource + "\n" + String.raw`
const { parentPort, workerData } = require("node:worker_threads");
const { inflateRawSync, crc32 } = require("node:zlib");
const fail = message => { throw new Error(message); };
const limit = () => fail("Spreadsheet exceeds safe parsing limits. Split the file into smaller imports.");
const MAX_EXPANDED = 64 * 1024 * 1024;
const MAX_ROWS = 50001, MAX_COLS = 256, MAX_CELLS = 1000000;

// Validate actual inflation, not just attacker-controlled directory sizes.
// Rebuild a stored ZIP so SheetJS never runs its own unbounded decompressor.
function boundedZip(b) {
  let end = -1;
  for (let p = b.length - 22; p >= Math.max(0, b.length - 65557); p--) {
    if (b.readUInt32LE(p) === 0x06054b50 && p + 22 + b.readUInt16LE(p + 20) === b.length) { end = p; break; }
  }
  if (end < 0) fail("Invalid spreadsheet archive.");
  const count = b.readUInt16LE(end + 10), start = b.readUInt32LE(end + 16);
  if (b.readUInt16LE(end + 4) || b.readUInt16LE(end + 6) ||
      b.readUInt16LE(end + 8) !== count || count === 65535 ||
      start + b.readUInt32LE(end + 12) !== end) fail("Unsupported spreadsheet archive.");
  if (count > 2048) limit();
  const locals = [], central = [], names = new Set();
  let p = start, expanded = 0, outputOffset = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || b.readUInt32LE(p) !== 0x02014b50) fail("Invalid spreadsheet archive.");
    const flags = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10);
    const packed = b.readUInt32LE(p + 20), size = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32);
    const offset = b.readUInt32LE(p + 42);
    if (flags & 1 || ![0, 8].includes(method) || b.readUInt16LE(p + 34) ||
        p + 46 + nl + el + cl > end || offset + 30 > start ||
        b.readUInt32LE(offset) !== 0x04034b50) fail("Unsupported spreadsheet archive.");
    const name = b.subarray(p + 46, p + 46 + nl);
    const key = name.toString("utf8");
    if (names.has(key)) fail("Duplicate spreadsheet archive entry.");
    names.add(key);
    const dataStart = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28);
    if (dataStart + packed > start) fail("Invalid spreadsheet archive.");
    if (size > 16 * 1024 * 1024 || expanded + size > MAX_EXPANDED ||
        size > Math.max(1024 * 1024, packed * 200)) limit();
    const input = b.subarray(dataStart, dataStart + packed);
    const data = method === 0 ? input : inflateRawSync(input, { maxOutputLength: Math.max(1, size) });
    if (data.length !== size || crc32(data) !== b.readUInt32LE(p + 16)) fail("Invalid spreadsheet archive.");
    expanded += data.length;
    const local = Buffer.alloc(30), dir = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags & 0x800, 6); local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(size, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(nl, 26);
    dir.writeUInt32LE(0x02014b50); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(flags & 0x800, 8); dir.writeUInt32LE(crc32(data), 16);
    dir.writeUInt32LE(size, 20); dir.writeUInt32LE(size, 24); dir.writeUInt16LE(nl, 28);
    dir.writeUInt32LE(outputOffset, 42);
    locals.push(local, name, data); central.push(dir, name);
    outputOffset += 30 + nl + size;
    p += 46 + nl + el + cl;
  }
  if (p !== end) fail("Invalid spreadsheet archive.");
  const directory = Buffer.concat(central), tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50); tail.writeUInt16LE(count, 8); tail.writeUInt16LE(count, 10);
  tail.writeUInt32LE(directory.length, 12); tail.writeUInt32LE(outputOffset, 16);
  return Buffer.concat([...locals, directory, tail]);
}

try {
  const { options, mime } = workerData;
  let bytes = Buffer.from(workerData.bytes), rows;
  if (mime === "text/csv") {
    const { parse } = require(workerData.csv);
    rows = parse(decodeCsvBytes(bytes), {
      relax_column_count: true, skip_empty_lines: !options.keepCsvEmptyLines,
      bom: !!options.bom, max_record_size: 1024 * 1024,
      on_record(record, context) {
        if (context.records > MAX_ROWS || record.length > MAX_COLS) limit();
        return record;
      }
    });
  } else {
    const XLSX = require(workerData.xlsx);
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (zip) bytes = boundedZip(bytes);
    else if (!(bytes.subarray(0, 8).equals(Buffer.from("d0cf11e0a1b11ae1", "hex")) ||
        (bytes[0] === 9 && [0, 2, 4, 8].includes(bytes[1])))) fail("Expected an XLS or XLSX workbook.");
    const book = XLSX.read(bytes, { type: "buffer", sheetRows: MAX_ROWS + 1 });
    if (!book.SheetNames.length) fail("The workbook has no worksheets.");
    if (book.SheetNames.length > 32) limit();
    let cells = 0;
    for (const name of book.SheetNames) {
      const sheet = book.Sheets[name];
      const range = sheet["!fullref"] || sheet["!ref"];
      if (range) {
        const r = XLSX.utils.decode_range(range);
        if (r.e.r >= MAX_ROWS || r.e.c >= MAX_COLS) limit();
        cells += (r.e.r + 1) * (r.e.c + 1);
        if (cells > MAX_CELLS) limit();
      }
    }
    const sheet = book.Sheets[book.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1, ...(options.preview ? { defval: "", blankrows: false } : {}),
      ...(options.fill ? { defval: "" } : {}),
      ...(options.text ? { raw: false, defval: "", blankrows: false } : {})
    });
    if (options.mapping || options.identityColumns || options.identityHeader) {
      const width = rows.reduce((n, row) => Math.max(n, row.length), 0);
      const retained = Array.from({ length: width }, (_, i) => i)
        .filter(c => rows.some(row => row[c] != null && row[c] !== ""));
      const columns = Object.entries(options.mapping || {}).filter(([, field]) => field === "ssn")
        .map(([column]) => retained[Number(column.replace("col_", ""))]);
      columns.push(...(options.identityColumns || []));
      if (options.identityHeader) {
        const norm = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
        const header = rows.find(row => norm(row[0]) === options.identityHeader.firstColumn);
        if (header) header.forEach((value, c) => {
          if (options.identityHeader.names.includes(norm(value))) columns.push(c);
        });
      }
      // Read cell text directly: holes in sparse rows must also get their
      // formatted identifier, without converting numeric hours or dates.
      const origin = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]).s.r : 0;
      for (let r = 0; r < rows.length; r++) for (const c of columns) {
        if (c === undefined) continue;
        const cell = sheet[XLSX.utils.encode_cell({ r: r + origin, c })];
        if (cell) rows[r][c] = XLSX.utils.format_cell(cell);
      }
    }
  }
  let cells = 0, chars = 0;
  if (rows.length > MAX_ROWS) limit();
  for (const row of rows) {
    if (row.length > MAX_COLS || (cells += row.length) > MAX_CELLS) limit();
    for (const value of row) if (typeof value === "string") {
      if (value.length > 65536 || (chars += value.length) > 8 * 1024 * 1024) limit();
    }
  }
  // Bound the structured-clone result retained by the application.
  if (JSON.stringify(rows).length > 16 * 1024 * 1024) limit();
  parentPort.postMessage({ rows });
} catch (error) {
  // Never echo workbook contents or library diagnostics containing identifiers.
  const message = error instanceof Error && (
    error.message.startsWith("Spreadsheet exceeds") ||
    error.message.startsWith("Expected an XLS") ||
    error.message === "The workbook has no worksheets."
  ) ? error.message : "Could not safely parse the spreadsheet. Check the format or split the file.";
  parentPort.postMessage({ error: message });
}
`;
