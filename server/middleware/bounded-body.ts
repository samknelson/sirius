import express, { type Request, type RequestHandler, type Response } from "express";
import { ParserBudget } from "./parser-budget";
import { captureCallbackBody } from "../services/comm/callback-handlers/verification";

const KiB = 1024;
const MiB = 1024 * KiB;
const ordinaryBudget = new ParserBudget({
  active: 16, perKey: 16, attempts: 600, totalAttempts: 1200,
  keys: 4096, weight: 16 * 100 * KiB * 4,
});
const protocolBudget = new ParserBudget({
  active: 8, perKey: 8, attempts: 600, totalAttempts: 1200,
  keys: 4096, weight: 8 * MiB * 4,
});
const largeBudget = new ParserBudget({
  active: 2, perKey: 1, attempts: 20, totalAttempts: 60,
  keys: 4096, weight: 2 * 50 * MiB * 4,
});

export function requestHasBody(req: Request): boolean {
  return req.headers["transfer-encoding"] !== undefined ||
    Number(req.headers["content-length"] ?? 0) > 0;
}

/** Refusals never drain an untrusted stream to recover a keep-alive connection. */
export function refuseRequestBody(req: Request, res: Response, status: number, message: string): void {
  req.unpipe();
  req.pause();
  res.setHeader("Connection", "close");
  res.once("finish", () => req.destroy());
  res.status(status).json({ message });
}

function captureSignedBytes(req: Request, res: Response, bytes: Buffer): void {
  captureCallbackBody(req, res, bytes);
  if (req.method === "POST" && /^\/api\/ledger\/payment-gateways\/[^/]+\/webhook\/?$/i.test(req.path)) {
    (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(bytes);
  }
}

/**
 * Keep Express's existing JSON/form decoders, but admit and monitor work first.
 * No content coding is accepted: wire bytes equal expanded bytes, and there is
 * no anonymous decompression job. Never remove inflate:false on either parser.
 */
export function createBoundedBodyParser(options: {
  limit: number;
  timeoutMs?: number;
  budget?: ParserBudget;
  authenticated?: boolean;
  allowForm?: boolean;
  /** Only the mounted SAML ACS: preserve its existing handoff error redirect. */
  forwardParseErrors?: boolean;
}): RequestHandler {
  const { limit, timeoutMs = 15_000, budget = ordinaryBudget } = options;
  const json = express.json({
    limit, inflate: false,
    verify: (req, res, bytes) => captureSignedBytes(req as Request, res as Response, bytes),
  });
  const form = express.urlencoded({
    extended: false, limit, inflate: false, parameterLimit: 256,
  });
  return (req, res, next) => {
    if (!requestHasBody(req)) {
      // Preserve Express's previous empty-body shape for bodyless actions.
      req.body ??= {};
      return next();
    }
    const user = req.user as { dbUser?: { id?: string }; claims?: { sub?: string }; id?: string } | undefined;
    const identity = user?.dbUser?.id ?? user?.claims?.sub ?? user?.id;
    if (options.authenticated && !identity) {
      return refuseRequestBody(req, res, 401, "Authentication required");
    }
    if ((req.get("Content-Encoding") ?? "identity").toLowerCase() !== "identity") {
      return refuseRequestBody(req, res, 415, "Compressed request bodies are not supported");
    }
    const parser = req.is("application/json") ? json :
      options.allowForm && req.is("application/x-www-form-urlencoded") ? form : undefined;
    if (!parser) return refuseRequestBody(req, res, 415, "Unsupported request body type");
    if (Number(req.headers["content-length"]) > limit) {
      return refuseRequestBody(req, res, 413, "Request body exceeds the size limit");
    }
    // Never use req.ip / forwarded headers for anonymous admission. A proxy
    // can collapse many clients into this key; aggregate caps remain deliberate.
    const key = options.authenticated ? `user:${identity}` : `peer:${req.socket.remoteAddress ?? "unknown"}`;
    // Covers input buffer, decoded string, object, and signed-byte copy. This is
    // a reservation, not an exact measurement of V8's object allocation.
    const release = budget.acquire(key, limit * 4);
    if (!release) {
      res.setHeader("Retry-After", "60");
      return refuseRequestBody(req, res, 429, "Request body capacity or rate limit reached. Retry after one minute.");
    }
    // Hold through the handler: req.body remains live after parsing finishes.
    res.once("close", release);
    let stopped = false;
    let received = 0;
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", onData);
      req.off("aborted", aborted);
      req.off("error", aborted);
      res.off("close", aborted);
    };
    const stop = (status: number, message: string) => {
      if (stopped) return;
      stopped = true;
      cleanup();
      refuseRequestBody(req, res, status, message);
    };
    const onData = (chunk: Buffer) => {
      received += chunk.length;
      if (received > limit) stop(413, "Request body exceeds the size limit");
    };
    const aborted = () => {
      stopped = true;
      cleanup();
      release();
    };
    const timer = setTimeout(() => stop(408, "Request body timed out"), timeoutMs);
    timer.unref();
    req.once("aborted", aborted);
    req.once("error", aborted);
    res.once("close", aborted);
    req.on("data", onData);
    parser(req, res, error => {
      cleanup();
      if (stopped) return;
      if (error) {
        // Parser errors can carry the private body in .body/message/stack.
        // Never relay the original error to any downstream logger.
        const status = error.status === 413 ? 413 : error.status === 415 ? 415 : 400;
        if (options.forwardParseErrors) {
          next(Object.assign(new Error("Invalid request body"), { status }));
          return;
        }
        stop(status, status === 413 ? "Request body exceeds parser limits" : "Invalid request body");
        return;
      }
      next();
    });
  };
}

/** Exact method/shape bypasses only; the route must mount its parser after authz. */
export function isDeferredLargeBody(req: Pick<Request, "method" | "path">): boolean {
  const path = req.path.toLowerCase().replace(/\/$/, "");
  return (req.method === "POST" && /^\/api\/options\/[^/]+\/import\/(preview|apply)$/.test(path)) ||
    (req.method === "PATCH" && /^\/api\/wizards\/[^/]+$/.test(path)) ||
    (req.method === "POST" && /^\/api\/wizards\/[^/]+\/dispatch\/[^/]+\/(submit|run)$/.test(path)) ||
    (req.method === "POST" && /^\/api\/sftp\/client-destinations\/[^/]+\/test\/upload$/.test(path));
}

/** Mount after the route's authentication AND body-independent authorization. */
export function createLargeJsonBodyParser(): RequestHandler {
  return createBoundedBodyParser({
    limit: 50 * MiB, timeoutMs: 120_000, budget: largeBudget, authenticated: true,
  });
}

export function createGlobalBodyParser(samlCallbackPath: () => string | undefined): RequestHandler {
  const ordinary = createBoundedBodyParser({ limit: 100 * KiB });
  const protocol = createBoundedBodyParser({ limit: MiB, budget: protocolBudget, allowForm: true });
  const saml = createBoundedBodyParser({
    limit: MiB, budget: protocolBudget, allowForm: true, forwardParseErrors: true,
  });
  return (req, res, next) => {
    if (!requestHasBody(req)) {
      req.body ??= {};
      return next();
    }
    if ((req.get("Content-Encoding") ?? "identity").toLowerCase() !== "identity") {
      return refuseRequestBody(req, res, 415, "Compressed request bodies are not supported");
    }
    // Multipart retains its separate post-authorization admission and deadline.
    if (req.is("multipart/form-data") || isDeferredLargeBody(req)) return next();
    const path = req.path.toLowerCase().replace(/\/$/, "");
    const callback = samlCallbackPath()?.toLowerCase().replace(/\/$/, "");
    if (req.method === "POST" && callback && path === callback) return saml(req, res, next);
    const isProtocol = req.method === "POST" && (
      /^\/api\/comm\/statuscallback\/[^/]+$/.test(path) ||
      /^\/api\/ledger\/payment-gateways\/[^/]+\/webhook$/.test(path)
    );
    return (isProtocol ? protocol : ordinary)(req, res, next);
  };
}
