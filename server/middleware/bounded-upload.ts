import multer from "multer";
import type { RequestHandler } from "express";
import { ParserBudget } from "./parser-budget";

const MiB = 1024 * 1024;
// Reservation includes parser buffering/copy overhead; held through the handler,
// not just through Multer, because storage still holds the in-memory file.
const uploads = new ParserBudget({
  active: 4, perKey: 2, attempts: 20, totalAttempts: 120,
  keys: 4096, weight: 1200 * MiB,
});
const FIELD_BYTES = 64 * 1024;
const FIELDS = 16;

/** Mount AFTER authentication and any authorization independent of form fields. */
export function createBoundedUpload(
  fileSize: number,
  options: Pick<multer.Options, "fileFilter"> = {},
  budget = uploads,
  timeoutMs = fileSize > 100 * MiB ? 10 * 60_000 : 2 * 60_000,
): { single: (name: string) => RequestHandler } {
  const parser = multer({
    storage: multer.memoryStorage(),
    ...options,
    limits: {
      fileSize, files: 1, fields: FIELDS, parts: FIELDS + 1,
      fieldSize: FIELD_BYTES, fieldNameSize: 100, headerPairs: 64,
    },
  });
  // Covers one file, bounded text fields and multipart framing, including chunked bodies.
  const maxBytes = fileSize + FIELDS * FIELD_BYTES + 64 * 1024;
  return {
    single: name => (req, res, next) => {
      const user = req.user as { dbUser?: { id?: string }; claims?: { sub?: string }; id?: string } | undefined;
      const key = user?.dbUser?.id ?? user?.claims?.sub ?? user?.id;
      if (!key) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }
      const refuse = (status: number, message: string) => {
        // Do not drain an attacker-controlled body or reuse this connection.
        res.setHeader("Connection", "close");
        res.once("finish", () => req.destroy());
        res.status(status).json({ message });
      };
      const length = Number(req.headers["content-length"]);
      if (Number.isFinite(length) && length > maxBytes) {
        refuse(413, "Upload exceeds the total request size limit");
        return;
      }
      const release = budget.acquire(key, maxBytes * 2);
      if (!release) {
        res.setHeader("Retry-After", "60");
        refuse(429, "Upload capacity or rate limit reached. Retry after one minute.");
        return;
      }
      res.once("close", release);
      let stopped = false;
      let received = 0;
      const stop = (status: number, message: string) => {
        if (stopped) return;
        stopped = true;
        cleanup();
        req.unpipe();
        refuse(status, message);
      };
      const onData = (chunk: Buffer) => {
        received += chunk.length;
        if (received > maxBytes) stop(413, "Upload exceeds the total request size limit");
      };
      const timer = setTimeout(() => stop(408, "Upload timed out"), timeoutMs);
      timer.unref();
      const cleanup = () => {
        clearTimeout(timer);
        req.off("data", onData);
        req.off("aborted", aborted);
        res.off("close", aborted);
      };
      const aborted = () => {
        stopped = true;
        cleanup();
        release();
      };
      req.once("aborted", aborted);
      res.once("close", aborted);
      req.on("data", onData);
      parser.single(name)(req, res, error => {
        cleanup();
        if (stopped) return;
        if (error) {
          stopped = true;
          refuse(error instanceof multer.MulterError && error.code.startsWith("LIMIT_") ? 413 : 400,
            error instanceof multer.MulterError ? "Upload exceeds multipart limits" : "Invalid multipart upload");
          return;
        }
        next();
      });
    },
  };
}
