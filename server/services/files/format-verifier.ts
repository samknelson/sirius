import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";

// No untrusted decoder runs on the application event loop. Admission is
// non-queued: saturation fails closed to download instead of retaining buffers.
export const FILE_INSPECTION_TIMEOUT_MS = 3000;
const MAX_INSPECTION_BYTES = 50 * 1024 * 1024;
const MAX_INSPECTORS = 2;
let activeInspectors = 0;

/**
 * Worker code is plain JS so the same boundary works under tsx and the bundled
 * production ESM entry. Resolve the installed package, not a source .ts worker.
 * PNG deliberately does NOT use pdf-lib/UPNG: its metadata parser has unbounded
 * terminator searches. Parse chunks with explicit bounds and use node:zlib's
 * hard output limit instead. Never decompress ancillary text/profile chunks.
 */
const workerSource = String.raw`
const { parentPort, workerData } = require("node:worker_threads");
const { inflateSync } = require("node:zlib");
function verifyPng(b) {
  let offset = 8, chunks = 0, header, ended = false, idatEnded = false;
  const compressed = [];
  while (offset + 12 <= b.length) {
    if (++chunks > 10000) return false;
    const length = b.readUInt32BE(offset);
    if (length > b.length - offset - 12) return false;
    const type = b.toString("ascii", offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return false;
    const data = b.subarray(offset + 8, offset + 8 + length);
    if (!header && type !== "IHDR") return false;
    if (type === "IHDR") {
      if (header || length !== 13) return false;
      header = data;
      if (data[10] !== 0 || data[11] !== 0 || data[12] > 1) return false;
    } else if (type === "IDAT") {
      if (idatEnded) return false;
      compressed.push(data);
    } else {
      if (compressed.length) idatEnded = true;
      if (type === "IEND") {
        if (length !== 0 || offset + 12 !== b.length) return false;
        ended = true;
      } else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
        const keywordEnd = data.indexOf(0);
        if (keywordEnd < 1 || keywordEnd > 79) return false;
        if (type === "zTXt" && (keywordEnd + 2 >= length || data[keywordEnd + 1] !== 0)) return false;
        if (type === "iTXt") {
          if (keywordEnd + 3 >= length || data[keywordEnd + 1] > 1 || data[keywordEnd + 2] !== 0) return false;
          const languageEnd = data.indexOf(0, keywordEnd + 3);
          if (languageEnd < 0 || data.indexOf(0, languageEnd + 1) < 0) return false;
        }
      } else if (type[0] === type[0].toUpperCase() && type !== "PLTE") return false;
    }
    offset += length + 12;
    if (ended) break;
  }
  if (!ended || !header || !compressed.length) return false;
  const width = header.readUInt32BE(0), height = header.readUInt32BE(4);
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16000000) return false;
  const depth = header[8], color = header[9];
  const channels = {0:1,2:3,3:1,4:2,6:4}[color];
  const allowed = {0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}[color];
  if (!allowed || !allowed.includes(depth)) return false;
  const passes = header[12] === 0 ? [[0,0,1,1]] :
    [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]];
  const rows = [];
  let expected = 0;
  for (const [x,y,dx,dy] of passes) {
    const w = Math.max(0, Math.ceil((width-x)/dx)), h = Math.max(0, Math.ceil((height-y)/dy));
    if (!w || !h) continue;
    const stride = 1 + Math.ceil(w * channels * depth / 8);
    expected += stride * h;
    if (expected > 64 * 1024 * 1024) return false;
    rows.push([stride,h]);
  }
  const raw = inflateSync(Buffer.concat(compressed), { maxOutputLength: expected });
  if (raw.length !== expected) return false;
  let row = 0;
  for (const [stride,h] of rows) for (let y=0;y<h;y++,row+=stride) if (raw[row] > 4) return false;
  return true;
}
(async () => {
  try {
    const bytes = Buffer.from(workerData.bytes);
    let valid = false;
    if (workerData.mime === "image/png") valid = verifyPng(bytes);
    else {
      const { PDFDocument } = require(workerData.pdfLib);
      if (workerData.mime === "image/jpeg") {
        const doc = await PDFDocument.create();
        const image = await doc.embedJpg(Uint8Array.from(bytes));
        valid = image.width > 0 && image.height > 0;
      } else {
        const doc = await PDFDocument.load(bytes, { ignoreEncryption:true, updateMetadata:false, throwOnInvalidObject:true });
        valid = doc.getPageCount() > 0;
      }
    }
    parentPort.postMessage(valid);
  } catch { parentPort.postMessage(false); }
})();
`;

/** Time, V8 heap, input size, inflate-output size and concurrent work are bounded. */
export async function verifyFormat(bytes: Buffer, mime: string): Promise<boolean> {
  if (bytes.length > MAX_INSPECTION_BYTES || activeInspectors >= MAX_INSPECTORS) return false;
  activeInspectors++;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    worker = new Worker(workerSource, {
      eval: true,
      workerData: { bytes: Uint8Array.from(bytes), mime, pdfLib: createRequire(import.meta.url).resolve("pdf-lib") },
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
      // Do not inherit tsx loaders, inspector flags or app worker preload hooks.
      execArgv: [],
    });
    const current = worker;
    return await new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), FILE_INSPECTION_TIMEOUT_MS);
      current.once("message", (valid) => resolve(valid === true));
      current.once("error", () => resolve(false));
      current.once("exit", () => resolve(false));
    });
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    await worker?.terminate();
    activeInspectors--;
  }
}
