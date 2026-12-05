import express from "express";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type multer from "multer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBoundedUpload } from "../../server/middleware/bounded-upload";
import { ParserBudget } from "../../server/middleware/parser-budget";
import { createBoundedBodyParser, createGlobalBodyParser, isDeferredLargeBody } from "../../server/middleware/bounded-body";
import { gzipSync } from "node:zlib";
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

async function bodyHarness(options: Partial<Parameters<typeof createBoundedBodyParser>[0]> = {}) {
  const app = express();
  const reached = vi.fn();
  app.use((req, _res, next) => {
    if (req.headers.authorization === "synthetic-user") req.user = { claims: { sub: "synthetic-user" } };
    next();
  });
  app.use(createBoundedBodyParser({
    limit: 32, budget: makeBudget(), timeoutMs: 1000, ...options,
  }));
  app.use((req, res) => {
    reached();
    if (req.path === "/hold") return; // Response deliberately kept open by fixture.
    res.json({
      body: req.body,
      raw: (req as typeof req & { rawCallbackBody?: Buffer; rawBody?: Buffer }).rawCallbackBody?.toString() ??
        (req as typeof req & { rawBody?: Buffer }).rawBody?.toString(),
    });
  });
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, reached, server };
}

function wireStatus(url: string, body: string | Buffer | undefined, extra: Record<string, string> = {}) {
  return new Promise<number>((resolve, reject) => {
    const req = request(url, { method: "POST", headers: { "Content-Type": "application/json", ...extra } },
      res => { res.resume(); resolve(res.statusCode!); });
    req.on("error", reject);
    if (body === undefined) req.flushHeaders();
    else req.end(body);
  });
}

describe("bounded JSON and form parsing with tiny synthetic limits", () => {
  it("defers an exact large-input route until its authorization gate accepts the caller", async () => {
    const app = express();
    const authorized = vi.fn();
    app.use(createGlobalBodyParser(() => undefined));
    app.post("/api/options/:type/import/apply", (req, res, next) => {
      if (req.get("Authorization") !== "synthetic-user") return res.sendStatus(401);
      req.user = { claims: { sub: "synthetic-user" } };
      authorized();
      next();
    }, createBoundedBodyParser({ limit: 32, authenticated: true, budget: makeBudget() }),
    (_req, res) => res.sendStatus(204));
    const server = createServer(app);
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/API/OPTIONS/example/IMPORT/APPLY/`;
    expect(await wireStatus(url, "{")).toBe(401); // Not a pre-auth JSON syntax error.
    expect(authorized).not.toHaveBeenCalled();
    expect(await wireStatus(url, "{}", headers)).toBe(204);
    expect(authorized).toHaveBeenCalledOnce();
    expect(await wireStatus(url, JSON.stringify({ x: "a".repeat(25) }), headers)).toBe(413);
  });

  it("preserves the prior empty object shape on bodyless requests", async () => {
    const { url } = await bodyHarness();
    expect(await (await fetch(url)).json()).toEqual({ body: {} });
  });

  it("accepts the exact byte ceiling, but refuses declared and chunked overages before handlers", async () => {
    const { url, reached } = await bodyHarness();
    const exact = JSON.stringify({ x: "a".repeat(24) }); // 32 bytes
    expect(Buffer.byteLength(exact)).toBe(32);
    expect(await wireStatus(url, exact)).toBe(200);
    reached.mockClear();
    expect(await wireStatus(url, undefined, { "Content-Length": "33" })).toBe(413);
    expect(await wireStatus(url, exact + " ", { "Transfer-Encoding": "chunked" })).toBe(413);
    expect(reached).not.toHaveBeenCalled();
  });

  it.each(["gzip", "deflate", "br", "gzip, identity"])("rejects %s before any expansion", async coding => {
    const { url, reached } = await bodyHarness();
    expect(await wireStatus(url, gzipSync('{"x":"synthetic"}'), { "Content-Encoding": coding })).toBe(415);
    expect(reached).not.toHaveBeenCalled();
  });

  it("rejects unsupported types and malformed JSON locally, and releases capacity", async () => {
    const { url, reached } = await bodyHarness({ budget: makeBudget({ active: 1 }) });
    expect(await wireStatus(url, "{}", { "Content-Type": "text/plain" })).toBe(415);
    expect(await wireStatus(url, "{")).toBe(400);
    expect(reached).not.toHaveBeenCalled();
    expect(await wireStatus(url, "{}")).toBe(200);
  });

  it("requires an actual authenticated identity for large admission, not a cookie or forwarded identity", async () => {
    const { url, reached } = await bodyHarness({ authenticated: true });
    expect(await wireStatus(url, "{", { Cookie: "admin=true", "X-Forwarded-For": "trusted-user" })).toBe(401);
    expect(reached).not.toHaveBeenCalled();
    expect(await wireStatus(url, "{}", headers)).toBe(200);
  });

  it("returns retry guidance without decoding when capacity is reserved", async () => {
    const budget = makeBudget({ active: 1 });
    const release = budget.acquire("reserved")!;
    const { url, reached } = await bodyHarness({ budget });
    const response = await fetch(url, { method: "POST", body: "{", headers: { "Content-Type": "application/json" } });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(reached).not.toHaveBeenCalled();
    release();
    expect(await wireStatus(url, "{}")).toBe(200);
  });

  it("times out a stalled stream and releases the reservation", async () => {
    const { url, reached } = await bodyHarness({ timeoutMs: 20, budget: makeBudget({ active: 1 }) });
    expect(await wireStatus(url, undefined, { "Transfer-Encoding": "chunked" })).toBe(408);
    expect(reached).not.toHaveBeenCalled();
    expect(await wireStatus(url, "{}")).toBe(200);
  });

  it("holds capacity after parsing until the response closes, including client abort", async () => {
    const { url, reached, server } = await bodyHarness({ budget: makeBudget({ active: 1 }) });
    const held = new Promise<void>(resolve => reached.mockImplementationOnce(resolve));
    let closed!: () => void;
    const done = new Promise<void>(resolve => { closed = resolve; });
    server.once("request", (_req, res) => res.once("close", closed));
    const req = request(url + "/hold", { method: "POST", headers: { "Content-Type": "application/json" } });
    req.on("error", () => {});
    req.end("{}");
    await held;
    expect(await wireStatus(url, "{}")).toBe(429);
    req.destroy();
    await done;
    expect(await wireStatus(url, "{}")).toBe(200);
  });

  it("releases a reservation if the client abandons an incomplete body", async () => {
    const { url, server, reached } = await bodyHarness({ budget: makeBudget({ active: 1 }) });
    const done = new Promise<void>(resolve => {
      server.once("request", req => { req.once("aborted", resolve); client.destroy(); });
    });
    const client = request(url, { method: "POST", headers: { "Content-Type": "application/json" } });
    client.on("error", () => {});
    client.write("{");
    await done;
    expect(reached).not.toHaveBeenCalled();
    expect(await wireStatus(url, "{}")).toBe(200);
  });

  it.each(["/api/comm/statuscallback/example", "/api/ledger/payment-gateways/example/webhook"])(
    "preserves signed bytes rather than reserializing %s", async path => {
      const { url } = await bodyHarness();
      const raw = '{ "x" : "\\u0061" }\n';
      const response = await fetch(url + path, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: raw,
      });
      expect(await response.json()).toEqual({ body: { x: "a" }, raw });
    });

  it("preserves SAML form decoding and bounds both form bytes and parameter count", async () => {
    const { url } = await bodyHarness({ allowForm: true });
    const formHeaders = { "Content-Type": "application/x-www-form-urlencoded" };
    const response = await fetch(url, { method: "POST", headers: formHeaders, body: "SAMLResponse=a%2Bb%3D" });
    expect(await response.json()).toEqual({ body: { SAMLResponse: "a+b=" } });
    expect(await wireStatus(url, "SAMLResponse=" + "a".repeat(32), formHeaders)).toBe(413);
    const roomy = await bodyHarness({ allowForm: true, limit: 2048 });
    expect(await wireStatus(roomy.url, Array.from({ length: 257 }, (_, i) => `p${i}=`).join("&"), formHeaders)).toBe(413);
  });

  it("keeps large-body bypasses exact in method and route shape", () => {
    expect(isDeferredLargeBody({ method: "POST", path: "/API/OPTIONS/example/IMPORT/APPLY/" })).toBe(true);
    for (const [method, path] of [
      ["PUT", "/api/options/example/import/apply"], ["POST", "/api/options/example/import/apply/extra"],
      ["POST", "/api/wizards/example"], ["PATCH", "/api/wizards/example/extra"],
      ["POST", "/api/wizards/example/dispatch/step/submit/extra"],
    ]) expect(isDeferredLargeBody({ method, path })).toBe(false);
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
