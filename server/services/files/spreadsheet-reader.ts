import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { spreadsheetWorkerSource } from "./spreadsheet-worker-source";

export const SPREADSHEET_MAX_BYTES = 16 * 1024 * 1024;
export const SPREADSHEET_TIMEOUT_MS = 10_000;
const MAX_PARSERS = 2;
let activeParsers = 0;

export interface SpreadsheetReadOptions {
  /** Preview removes empty rows and fills missing cells. */
  preview?: boolean;
  fill?: boolean;
  /** All displayed cell text (site-specific identifier-only imports). */
  text?: boolean;
  /** Legacy col_N -> fieldId mapping, applied before empty-column removal. */
  mapping?: Record<string, string>;
  identityColumns?: number[];
  identityHeader?: { firstColumn: string; names: string[] };
  bom?: boolean;
  keepCsvEmptyLines?: boolean;
}

/**
 * One admission boundary for uploaded CSV/XLS/XLSX, including revalidation.
 * Like file inspection, reject saturation instead of queueing private buffers.
 * V8 heap/stack, compressed input, actual ZIP expansion, grid work, output,
 * concurrency and wall time are separately bounded. No storage/auth decisions
 * belong here: callers still resolve attachment ownership before reading.
 */
export async function readSpreadsheetRows(
  bytes: Buffer, mime: string | null | undefined, options: SpreadsheetReadOptions = {},
): Promise<any[][]> {
  if (mime !== "text/csv" && mime !== "application/vnd.ms-excel" &&
      mime !== "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
    throw new Error("Only CSV, XLS and XLSX files are supported.");
  }
  if (bytes.length > SPREADSHEET_MAX_BYTES) throw new Error("Spreadsheet exceeds 16 MiB. Split the file into smaller imports.");
  if (activeParsers >= MAX_PARSERS) throw new Error("Spreadsheet parsing is busy. Wait and retry.");
  activeParsers++;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const require = createRequire(import.meta.url);
    worker = new Worker(spreadsheetWorkerSource, {
      eval: true, execArgv: [],
      workerData: { bytes, mime, options, xlsx: require.resolve("xlsx"), csv: require.resolve("csv-parse/sync") },
      resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
    });
    const current = worker;
    return await new Promise<any[][]>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Spreadsheet parsing timed out. Split the file into smaller imports.")), SPREADSHEET_TIMEOUT_MS);
      current.once("message", result => {
        if (result.error) reject(new Error(result.error));
        else resolve(result.rows);
      });
      current.once("error", () => reject(new Error("Spreadsheet parser exceeded its resources or failed. Split the file and retry.")));
      current.once("exit", () => reject(new Error("Spreadsheet parser stopped before completing.")));
    });
  } finally {
    clearTimeout(timer);
    await worker?.terminate();
    activeParsers--;
  }
}
