import {
  isLocalWsTestRequest
} from "./chunk-KZRZ2KMW.js";
import {
  bootStatus,
  markBootFailed,
  markBootReady,
  markBootReportOnly,
  serveStatic
} from "./chunk-XAWCC6CU.js";
import {
  classifySystemServicePath,
  getSystemServiceRoleEntries
} from "./chunk-MLQQ26XA.js";
import {
  getBootIdentity,
  init_boot_identity
} from "./chunk-I4TRMMGS.js";
import {
  formatBringUpReport,
  init_bringup_report
} from "./chunk-2UOXFU6C.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  escapeHtml,
  init_escape
} from "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/production-entry.ts
import express from "express";
import { createServer } from "http";
import { existsSync, readdirSync, statSync } from "fs";
import { resolve, join } from "path";

// server/services/boot-status-http.ts
init_boot_identity();
init_bringup_report();
init_env_registry();
init_escape();
var BOOT_STATUS_PATHS = [
  "/health",
  "/boot-status",
  "/api/health",
  "/api/boot-status",
  "/api/ws/health",
  "/api/ws/boot-status"
];
function statusPathRole(path) {
  return classifySystemServicePath(path);
}
var PHASE_TITLE = {
  starting: "Application is starting",
  ready: "Application is ready",
  "init-failed": "Application initialization FAILED",
  "report-only": "Report-only boot \u2014 application not started"
};
var PHASE_MESSAGE = {
  starting: "Initialization is still running. This state can change on its own \u2014 retry shortly.",
  ready: "Initialization finished; the application is serving requests.",
  "init-failed": "Initialization failed and this process will NOT recover. Waiting will not help; the deployment needs a fix and a redeploy.",
  "report-only": "The boot stopped on purpose because BRINGUP_REPORT_ONLY=1 is set. Nothing was written and the application was never started. Waiting will not help; remove the variable and redeploy to boot normally."
};
function exposeBootErrors() {
  return getEnvironmentVariable("EXPOSE_BOOT_ERRORS") === "1";
}
function bootStatusPayload(path, serviceRoles = []) {
  const { bootId, startedAt } = getBootIdentity();
  const exposed = exposeBootErrors();
  const payload = {
    status: bootStatus.phase,
    message: PHASE_MESSAGE[bootStatus.phase],
    blockedOn: bootStatus.blockedOn,
    driftCheck: bootStatus.driftCheck,
    bootId,
    startedAt,
    serviceRoles,
    ...path ? { path } : {},
    details: exposed ? "exposed" : "withheld"
  };
  if (!exposed) {
    if (bootStatus.initError) {
      payload.message += " Details are in the server logs (set EXPOSE_BOOT_ERRORS=1 to read them here).";
    }
    return payload;
  }
  if (bootStatus.initError) {
    payload.error = bootStatus.initError.message;
    payload.stack = bootStatus.initError.stack;
  }
  payload.bringUpReport = formatBringUpReport();
  return payload;
}
function renderBootStatusPage(path, serviceRoles = []) {
  const p = bootStatusPayload(path, serviceRoles);
  const failed = p.status === "init-failed";
  const rows = [
    ["state", p.status],
    ["blocked on", p.blockedOn],
    ["drift check", p.driftCheck],
    ["boot id", p.bootId],
    ["started at", p.startedAt],
    ["service roles", p.serviceRoles.join(", ") || "(not resolved)"]
  ];
  if (p.path) rows.push(["answered at", p.path]);
  const detail = exposeBootErrors() ? `${p.error ? `<h2>Error</h2><p><strong>${escapeHtml(p.error)}</strong></p><pre>${escapeHtml(p.stack || "(no stack)")}</pre>` : ""}<h2>Schema bring-up report</h2><pre>${escapeHtml(p.bringUpReport || "")}</pre>` : `<p><small>Error text, stack and the bring-up report are withheld here. Set
         EXPOSE_BOOT_ERRORS=1 (non-production only) to show them.</small></p>`;
  return `<!DOCTYPE html>
<html>
  <head>
    <title>${escapeHtml(PHASE_TITLE[p.status])}</title>
    ${p.status === "starting" ? '<meta http-equiv="refresh" content="2">' : ""}
    <style>
      body { font-family: system-ui, sans-serif; margin: 2rem; background: #fff; color: #111; }
      h1 { color: ${failed ? "#b00020" : "#111"}; }
      table { border-collapse: collapse; margin: 1rem 0; }
      th, td { text-align: left; padding: 0.25rem 1rem 0.25rem 0; vertical-align: top; }
      th { color: #555; font-weight: 500; }
      code, pre { font-family: ui-monospace, monospace; }
      pre { background: #f5f5f5; padding: 1rem; border-radius: 6px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(PHASE_TITLE[p.status])}</h1>
    <p>${escapeHtml(p.message)}</p>
    <table>
      ${rows.map(
    ([k, v]) => `<tr><th>${escapeHtml(k)}</th><td><code>${escapeHtml(v)}</code></td></tr>`
  ).join("\n      ")}
    </table>
    ${detail}
    <p><small>Status addresses: ${BOOT_STATUS_PATHS.map(
    (a) => `<code>${escapeHtml(a)}</code>`
  ).join(", ")} \u2014 the <code>/api/\u2026</code> spellings answer from the API service.</small></p>
  </body>
</html>`;
}
function wantsHtml(req) {
  const isWebServicePath = req.path === "/api/ws" || req.path.startsWith("/api/ws/");
  return !isWebServicePath && (req.headers.accept || "").includes("text/html");
}
function sendBootStatus(req, res, statusCode, serviceRoles = []) {
  const path = (req.originalUrl || req.path).split("?")[0];
  if (wantsHtml(req)) {
    res.status(statusCode).set({ "Content-Type": "text/html" }).send(renderBootStatusPage(path, serviceRoles));
    return;
  }
  res.status(statusCode).json(bootStatusPayload(path, serviceRoles));
}
function registerBootStatusRoutes(app2, roles2) {
  for (const path of BOOT_STATUS_PATHS) {
    if (!roles2 || roles2.has(statusPathRole(path))) {
      app2.get(path, (req, res) => sendBootStatus(req, res, 200, roles2?.ids));
    }
  }
}
function bootStatusGate(req, res, next, serviceRoles = []) {
  if (bootStatus.phase === "ready") {
    next();
    return;
  }
  sendBootStatus(req, res, req.path === "/" ? 200 : 503, serviceRoles);
}

// server/production-entry.ts
init_env_registry();

// server/services/service-roles.ts
init_env_registry();
function resolveServiceRoles() {
  const raw = getEnvironmentVariable("SERVICE_ROLE");
  const available = getSystemServiceRoleEntries();
  const known = new Set(available.map((role) => role.id));
  const ids = raw === void 0 ? available.map((role) => role.id) : raw.split(",").map((member, index) => {
    const id = member.trim();
    if (!id) {
      throw new Error(
        `Invalid SERVICE_ROLE: member ${index + 1} is empty. Use a comma-separated list of ${available.map((role) => role.id).join(", ")}.`
      );
    }
    if (!known.has(id)) {
      throw new Error(
        `Invalid SERVICE_ROLE: "${id}" is not a recognized role. Allowed roles: ${available.map((role) => role.id).join(", ")}.`
      );
    }
    return id;
  });
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) {
    throw new Error(
      `Invalid SERVICE_ROLE: duplicate role${duplicates.length === 1 ? "" : "s"} ${Array.from(new Set(duplicates)).map((id) => `"${id}"`).join(", ")}.`
    );
  }
  const selected = new Set(ids);
  return {
    ids,
    has: (role) => selected.has(role)
  };
}
function classifyRequestTraffic(path) {
  return classifySystemServicePath(path);
}
function installServiceRoleOwnershipGuard(app2, roles2) {
  const guard = (req, res, next) => {
    const requiredRole = classifyRequestTraffic(req.path);
    if (roles2.has(requiredRole)) return next();
    if (requiredRole === "api-ws" && roles2.has("api-user") && isLocalWsTestRequest(req)) {
      return next();
    }
    res.status(503).json({
      error: "Service Unavailable",
      code: "SERVICE_ROLE_NOT_ASSIGNED",
      message: `This container does not serve ${requiredRole} traffic.`,
      requiredRole,
      serviceRoles: roles2.ids
    });
  };
  app2.use(guard);
}

// server/production-entry.ts
function assertBuildIsFresh() {
  if (getEnvironmentVariable("REPLIT_DEPLOYMENT") === "1") return;
  if (getEnvironmentVariable("SKIP_DIST_FRESHNESS_CHECK") === "1") return;
  try {
    const projectRoot = resolve(import.meta.dirname, "..");
    const sourceDirs = ["server", "shared", "components"].map((directory) => join(projectRoot, directory));
    const selfPath = new URL(import.meta.url).pathname;
    if (!existsSync(sourceDirs[0]) || !existsSync(selfPath)) return;
    const buildMtime = statSync(selfPath).mtimeMs;
    let newestSourceMtime = 0;
    let newestSourcePath = "";
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          const m = statSync(full).mtimeMs;
          if (m > newestSourceMtime) {
            newestSourceMtime = m;
            newestSourcePath = full;
          }
        }
      }
    };
    for (const sourceDir of sourceDirs) if (existsSync(sourceDir)) walk(sourceDir);
    if (newestSourceMtime > buildMtime + 1e3) {
      console.error(
        `[stale-build] dist/ is older than application source \u2014 refusing to start.
  build mtime:  ${new Date(buildMtime).toISOString()} (${selfPath})
  source mtime: ${new Date(newestSourceMtime).toISOString()} (${newestSourcePath})
Run \`npm run build\` before \`npm run start\`, or use \`npm run dev\` for source-mode development.`
      );
      process.exit(1);
    }
  } catch (err) {
    console.warn(`[stale-build] freshness check skipped: ${err.message}`);
  }
}
assertBuildIsFresh();
var app = express();
var server = createServer(app);
var roles = resolveServiceRoles();
registerBootStatusRoutes(app, roles);
installServiceRoleOwnershipGuard(app, roles);
app.use("/", (req, res, next) => bootStatusGate(req, res, next, roles.ids));
var port = parseInt(getEnvironmentVariable("PORT") || "5000", 10);
server.listen({
  port,
  host: "0.0.0.0",
  reusePort: true
}, async () => {
  console.log(`Server listening on port ${port}, loading application...`);
  try {
    if (roles.has("api-user") || roles.has("api-ws")) {
      const { assembleDatabaseUrl } = await import("./assemble-database-url-F7P566II.js");
      assembleDatabaseUrl();
      const { startApp } = await import("./app-init.js");
      await startApp(app, server, roles, () => {
        markBootReady();
        console.log(`Application fully initialized and ready (roles: ${roles.ids.join(", ")})`);
      });
    } else {
      serveStatic(app);
      markBootReady();
      console.log(`Static application ready (roles: ${roles.ids.join(", ")})`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "BringUpReportOnlyStop") {
      markBootReportOnly(error);
      console.log(error.message);
      return;
    }
    console.error("Failed to initialize application:", error);
    markBootFailed(error instanceof Error ? error : new Error(String(error)));
  }
});
