import { createHash } from "node:crypto";
import type { Response } from "express";
import { buildContentDisposition } from "../../utils/content-disposition";
import { rasterImageType } from "./raster-image";
import { verifyFormat } from "./format-verifier";

export interface InlineApproval {
  /** False means unapproved, not an explicit veto of automatic eligibility. */
  trusted?: boolean;
  trustedContentHash?: string | null;
}

export function contentHash(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export interface VerifiedContent {
  hash: string;
  mime: string;
  automaticallyEligible: boolean;
  supportedInline: boolean;
}

/**
 * The complete automatic allowlist is PNG, JPEG and structurally readable PDF.
 * Inspect the SAME buffer that is sent, on every read (including legacy rows).
 * Neither the filename nor claimed/provider MIME, roles or public access enter
 * this decision. This is format verification, not malware detection.
 */
export async function inspectContent(bytes: Buffer): Promise<VerifiedContent> {
  const result = (mime: string, automaticallyEligible = false, supportedInline = true): VerifiedContent =>
    ({ hash: contentHash(bytes), mime, automaticallyEligible, supportedInline });
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const pdf = /^%PDF-1\.[0-9]/.test(bytes.toString("ascii", 0, 8)) ||
    bytes.toString("ascii", 0, 8) === "%PDF-2.0";
  if (png || jpeg || pdf) {
    try {
      if (pdf) {
        // Do not reinterpret an arbitrary prefix as a PDF. Encrypted documents
        // can still be opened by the browser's isolated native PDF viewer.
        if (!bytes.subarray(-1024).includes(Buffer.from("%%EOF"))) throw new Error("Incomplete PDF");
      } else {
        rasterImageType(bytes); // Bound dimensions before decoding/allocating.
      }
      const mime = png ? "image/png" : jpeg ? "image/jpeg" : "application/pdf";
      if (!(await verifyFormat(bytes, mime))) throw new Error("Format verification refused");
      return result(mime, true);
    } catch {
      return result("application/octet-stream", false, false);
    }
  }
  // Approved active documents get their verified format, but NEVER script or
  // same-origin privileges. Unknown/binary formats remain attachments even
  // when approved. Prefix recognition here grants no automatic eligibility.
  const start = bytes.toString("utf8", 0, 65536).replace(/^\uFEFF/, "").trimStart();
  const root = start.replace(/^<\?xml[\s\S]*?\?>\s*/i, "").replace(/^(?:<!--[\s\S]*?-->\s*)*/, "");
  if (/^<svg(?:\s|>)/i.test(root)) return result("image/svg+xml");
  if (/^(?:<!doctype\s+html\b|<html(?:\s|>)|<head(?:\s|>)|<body(?:\s|>))/i.test(root)) return result("text/html");
  if (/^<\?xml\b/i.test(start)) return result("application/xml");
  return result("application/octet-stream", false, false);
}

/**
 * Effective inline trust = content-bound explicit approval OR automatic
 * eligibility. Not permission to read, public visibility, freedom from malware,
 * or permission to execute with application authority.
 */
export function isTrusted(approval: InlineApproval, content: VerifiedContent): boolean {
  return content.automaticallyEligible ||
    (approval.trusted === true && approval.trustedContentHash === content.hash);
}

// No allow-scripts, allow-same-origin, forms, popups or top navigation. Applied
// independently of approval, to attachments AND inline responses.
export const FILE_RESPONSE_CSP = "sandbox; default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

export async function fileResponsePolicy(approval: InlineApproval, bytes: Buffer, fileName: string, download = false) {
  const content = await inspectContent(bytes);
  const trusted = isTrusted(approval, content);
  const inline = trusted && content.supportedInline && !download;
  return {
    trusted,
    content,
    headers: {
      "Content-Type": trusted && content.supportedInline ? content.mime : "application/octet-stream",
      "Content-Disposition": buildContentDisposition(inline ? "inline" : "attachment", fileName),
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": FILE_RESPONSE_CSP,
      "Referrer-Policy": "no-referrer",
      // Prevent stored responses from retaining approval after revocation or
      // overwrites. Stable public image URLs do not require cacheable replies.
      "Cache-Control": "no-store",
    },
  };
}

export async function sendFileResponse(res: Response, approval: InlineApproval, bytes: Buffer, fileName: string, download = false) {
  const policy = await fileResponsePolicy(approval, bytes, fileName, download);
  res.set(policy.headers);
  return res.send(bytes);
}

/** Client links never escape the controlled response-policy route. */
export function fileDeliveryUrl(id: string, download = false): string {
  return `/api/files/${encodeURIComponent(id)}/download${download ? "?download=1" : ""}`;
}
