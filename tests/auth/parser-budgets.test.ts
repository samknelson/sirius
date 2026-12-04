import express from "express";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type multer from "multer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBoundedUpload } from "../../server/middleware/bounded-upload";
import { ParserBudget } from "../../server/middleware/parser-budget";
import { uploadLimitsHelp } from "../../server/help/system/upload-limits";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "@shared/utils/html";

const servers: Server[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.closeAllConnections();
    server.close(() => resolve());
  })));
});
const makeBudget = (overrides = {}) => new ParserBudget({
  active: 4, perKey: 2, attempts: 20, totalAttempts: 120, keys: 8, ...overrides,
});
async function harness(timeout = 1000, budget = makeBudget()) {
  const app = express();
  const filter = vi.fn<NonNullable<multer.Options["fileFilter"]>>((_req, _file, cb) => cb(null, true));
  app.use((req, _res, next) => {
    if (req.headers.authorization === "synthetic-user") req.user = { claims: { sub: "synthetic-user" } };
    next();
  });
  app.post("/", createBoundedUpload(16, { fileFilter: filter }, budget, timeout).single("file"),
    (req, res) => res.json({ size: req.file?.size, fields: req.body }));
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, filter, server };
}
function form(bytes = 4) {
  const body = new FormData();
  body.set("file", new Blob(["a".repeat(bytes)]), "synthetic.txt");
  return body;
}
const headers = { Authorization: "synthetic-user" };

describe("bounded multipart parsing on an isolated ephemeral listener", () => {
  it("refuses anonymous input before invoking the file parser, but accepts a signed-in upload", async () => {
    const { url, filter } = await harness();
    expect((await fetch(url, { method: "POST", body: form() })).status).toBe(401);
    expect(filter).not.toHaveBeenCalled();
    const response = await fetch(url, { method: "POST", headers, body: form() });
    expect(response.status).toBe(200);
    expect((await response.json()).size).toBe(4);
  });
  it.each(["file", "files", "fields", "fieldSize", "fieldName"])("bounds %s and returns a client error", async kind => {
    const { url } = await harness();
    const body = form(kind === "file" ? 17 : 4);
    if (kind === "files") body.append("file", new Blob(["b"]), "second.txt");
    if (kind === "fields") for (let i = 0; i < 17; i++) body.set(`f${i}`, "x");
    if (kind === "fieldSize") body.set("field", "a".repeat(65537));
    if (kind === "fieldName") body.set("a".repeat(101), "x");
    expect((await fetch(url, { method: "POST", headers, body })).status).toBe(413);
  });
  it("accepts the documented maximum of sixteen text fields and one file", async () => {
    const { url } = await harness();
    const body = form();
    for (let i = 0; i < 16; i++) body.set(`f${i}`, "x");
    expect((await fetch(url, { method: "POST", headers, body })).status).toBe(200);
  });
  it("rejects an oversized declared aggregate before reading the body", async () => {
    const { url, filter } = await harness();
    const status = await new Promise<number>(resolve => {
      const req = request(url, {
        method: "POST", headers: { ...headers, "Content-Type": "multipart/form-data; boundary=x", "Content-Length": 2_000_000 },
      }, res => { res.resume(); resolve(res.statusCode!); });
      req.flushHeaders();
    });
    expect(status).toBe(413);
    expect(filter).not.toHaveBeenCalled();
  });
  it("also bounds aggregate bytes without Content-Length before any multipart boundary", async () => {
    const { url, filter } = await harness();
    const status = await new Promise<number>(resolve => {
      const req = request(url, {
        method: "POST", headers: {
          ...headers, "Content-Type": "multipart/form-data; boundary=x", "Transfer-Encoding": "chunked",
        },
      }, res => { res.resume(); resolve(res.statusCode!); });
      // One isolated ~1.2 MiB synthetic preamble; no large files or shared listener.
      req.on("error", () => {});
      req.end(Buffer.alloc(18 * 65536, 0x20));
    });
    expect(status).toBe(413);
    expect(filter).not.toHaveBeenCalled();
  });
  it("releases admission after a client abandons a partial upload", async () => {
    const { url, server } = await harness(1000, makeBudget({ active: 1 }));
    let abandon!: () => void;
    const aborted = new Promise<void>(resolve => {
      server.once("request", req => {
        req.once("aborted", resolve);
        abandon();
      });
    });
    const req = request(url, {
      method: "POST", headers: { ...headers, "Content-Type": "multipart/form-data; boundary=x" },
    });
    req.on("error", () => {});
    abandon = () => req.destroy();
    req.write("--x\r\n");
    await aborted;
    expect((await fetch(url, { method: "POST", headers, body: form() })).status).toBe(200);
  });
  it("times out a stalled chunked upload and releases admission", async () => {
    const budget = makeBudget({ active: 1 });
    const { url } = await harness(30, budget);
    const status = await new Promise<number>(resolve => {
      const req = request(url, {
        method: "POST", headers: { ...headers, "Content-Type": "multipart/form-data; boundary=x" },
      }, res => { res.resume(); resolve(res.statusCode!); });
      req.write("--x\r\n"); // Deliberately no end: only one tiny synthetic stalled request.
    });
    expect(status).toBe(408);
    expect((await fetch(url, { method: "POST", headers, body: form() })).status).toBe(200);
  });
  it("returns retry guidance without parsing when admission is full", async () => {
    const budget = makeBudget({ active: 1 });
    const release = budget.acquire("other")!;
    const { url, filter } = await harness(1000, budget);
    const response = await fetch(url, { method: "POST", headers, body: form() });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(filter).not.toHaveBeenCalled();
    release();
  });
});

describe("bounded admission bookkeeping", () => {
  it("enforces per-account concurrency, aggregate reservation, rates, and idempotent release", () => {
    const budget = makeBudget({ perKey: 1, weight: 10, attempts: 2 });
    const release = budget.acquire("one", 6)!;
    expect(budget.acquire("one", 1)).toBeUndefined();
    expect(budget.acquire("two", 5)).toBeUndefined();
    release(); release();
    budget.acquire("one", 6)!();
    expect(budget.acquire("one", 1)).toBeUndefined();
    expect(budget.acquire("two", 10)).toBeTypeOf("function");
  });
  it("caps distinct identities and global starts, and recovers after the rate window", () => {
    vi.useFakeTimers();
    const budget = makeBudget({ keys: 1, totalAttempts: 2 });
    budget.acquire("one")!();
    expect(budget.acquire("two")).toBeUndefined();
    budget.acquire("one")!();
    expect(budget.acquire("one")).toBeUndefined();
    vi.advanceTimersByTime(60_001);
    expect(budget.acquire("two")).toBeTypeOf("function");
  });
});

it("scopes and sanitizes the built-in upload guidance", () => {
  for (const path of ["/wizards/example", "/workers/example/files", "/admin/file-browser/private"]) {
    expect(uploadLimitsHelp.paths.some(pattern => likePatternMatches(pattern, path))).toBe(true);
  }
  for (const path of ["/config/users", "/workers/example/notes", "/wizards-other/example"]) {
    expect(uploadLimitsHelp.paths.some(pattern => likePatternMatches(pattern, path))).toBe(false);
  }
  expect(sanitizeHtml(uploadLimitsHelp.details!, "rich-document")).toContain("wait one minute and retry");
});
