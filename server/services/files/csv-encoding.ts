/**
 * Decode CSV bytes into a JS string with BOM detection and Windows-1252 fallback.
 *
 * Order:
 * 1. Explicit UTF-8 BOM (EF BB BF) -> strip BOM, strict UTF-8 (fallback windows-1252).
 * 2. Explicit UTF-16LE BOM (FF FE) -> strip BOM, UTF-16LE.
 * 3. Explicit UTF-16BE BOM (FE FF) -> strip BOM, UTF-16BE.
 * 4. No BOM -> strict UTF-8 (`fatal: true`), fallback `windows-1252` (superset of ISO-8859-1).
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const body = bytes.subarray(3);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      return new TextDecoder("windows-1252").decode(body);
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Plain-JS copy of `decodeCsvBytes` for the `eval: true` spreadsheet worker,
 * avoiding any TS loader or bundler helper dependencies inside the worker thread.
 */
export const decodeCsvBytesWorkerSource = String.raw`
function decodeCsvBytes(bytes) {
  if (bytes.length === 0) return "";
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const body = bytes.subarray(3);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      return new TextDecoder("windows-1252").decode(body);
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
`;
