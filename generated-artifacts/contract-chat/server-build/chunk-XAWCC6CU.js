import {
  classifySystemServicePath
} from "./chunk-MLQQ26XA.js";

// server/services/boot-status.ts
var bootStatus = {
  driftCheck: "not-run",
  blockedOn: "none",
  bringUpConcurrency: "not-run",
  phase: "starting",
  initError: null
};
function markBootReady() {
  bootStatus.phase = "ready";
}
function markBootFailed(error) {
  bootStatus.phase = "init-failed";
  bootStatus.initError = error;
}
function markBootReportOnly(error) {
  bootStatus.phase = "report-only";
  bootStatus.initError = error;
}

// server/utils/redact-url-query.ts
var SENSITIVE_QUERY_KEYS = /* @__PURE__ */ new Set(["token"]);
var REDACTED = "(redacted)";
function redactSensitiveUrlQuery(rawUrl) {
  try {
    const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl);
    const parsed = new URL(rawUrl, "http://request.local");
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, REDACTED);
      }
    }
    return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return rawUrl.replace(
      /([?&]token=)[^&#]*/gi,
      `$1${encodeURIComponent(REDACTED)}`
    );
  }
}

// server/vite.ts
import express from "express";
import fs from "fs";
import path from "path";
import { nanoid } from "nanoid";
function installUnmatchedApiHandler(app) {
  app.use((req, res, next) => {
    if (classifySystemServicePath(req.path) === "static") return next();
    res.status(404).json({
      error: "Not Found",
      code: "API_NOT_FOUND",
      message: "API endpoint not found"
    });
  });
}
function log(message, source = "express") {
  const formattedTime = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}
function serveStatic(app) {
  const distPath = path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  installUnmatchedApiHandler(app);
  app.use(express.static(distPath));
  const indexHtml = path.resolve(distPath, "index.html");
  app.use("*", (req, res) => {
    if (res.headersSent) {
      return;
    }
    res.sendFile(indexHtml, (err) => {
      if (!err) return;
      const code = err.code;
      log(
        `index.html send failed: ${req.method} ${redactSensitiveUrlQuery(req.originalUrl)} headersSent=${res.headersSent} code=${code ?? "unknown"}`,
        "static"
      );
      if (res.headersSent) {
        try {
          res.end();
        } catch {
        }
      } else {
        res.status(err.status ?? 500).end();
      }
    });
  });
}

export {
  bootStatus,
  markBootReady,
  markBootFailed,
  markBootReportOnly,
  redactSensitiveUrlQuery,
  serveStatic
};
