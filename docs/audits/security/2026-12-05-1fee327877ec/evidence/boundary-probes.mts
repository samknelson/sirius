/**
 * Disposable assessment harness, retained for reproducibility, not a CI suite.
 * Actual route/middleware/policy modules; synthetic storage; loopback only.
 * Run: node --import tsx <this file>
 */
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import express from "express";
import { alterHooks } from "../../../../../shared/alter";
import { registerWorkerExportRoute } from "../../../../../server/modules/workers/export";
import { createBrowserRequestProtection } from "../../../../../server/middleware/browser-request-protection";
import { contentHash, fileResponsePolicy } from "../../../../../server/services/files/serving-policy";
import { isPublicVendorAddress, validateVendorUrl } from "../../../../../server/services/webclient/vendor-http";
import workerViewPolicy from "../../../../../shared/access-policies/worker/view";
import { stripWorkerData } from "../../../../../server/storage/workers/row-projection";

const result: Record<string, unknown> = {
  sourceRevision: "1fee327877ec22238945f018540f6d4ac02eb7b6",
  safety: "Synthetic invalid tax identifier; no DB, credentials, vendor calls or real identities. Tiny local requests only.",
  node: process.version,
};
const start = async (app: express.Express) => {
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return { server, port: address.port };
};
const stop = (server: http.Server) => new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
const request = (port: number, method: string, path: string, body?: Buffer) => new Promise<{ status: number; text: string }>((resolve, reject) => {
  const req = http.request({ host: "127.0.0.1", port, method, path,
    headers: body ? { "Content-Type": "application/json", "Content-Length": body.length } : {} }, res => {
    const chunks: Buffer[] = [];
    res.on("data", chunk => chunks.push(chunk));
    res.on("end", () => resolve({ status: res.statusCode!, text: Buffer.concat(chunks).toString() }));
  });
  req.on("error", reject);
  req.end(body);
});

alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
const app = express();
const requestedPermissions: string[] = [];
const executedPermissions: string[] = [];
const auth: any = (_req: unknown, _res: unknown, next: () => void) => next();
let calls = 0;
registerWorkerExportRoute(app, auth, permission => {
  requestedPermissions.push(permission);
  return (_req, res, next) => {
    executedPermissions.push(permission);
    return permission === "staff" ? next() : res.sendStatus(403);
  };
}, {
  workers: {
    getWorkersForExportBatch: async () => ({ rows: calls++ === 0 ? [{
      id: "synthetic-worker", given: "=1+1", middle: null, family: "Audit Fixture",
      ssn: "000000042", denorm_employer_ids: [], denorm_ms_ids: [],
    }] : [], nextCursor: null }),
  } as any,
  workerIds: { getShowOnListsIdTypes: async () => [], getWorkerIdsForListByWorkerIds: async () => [] } as any,
  employers: { getByIds: async () => [] } as any,
  getMemberStatusOptions: async () => [],
});
const exportServer = await start(app);
try {
  const response = await request(exportServer.port, "GET", "/api/workers/export");
  assert.equal(response.status, 200);
  assert.ok(response.text.includes("000-00-0042"));
  assert.ok(response.text.includes("=1+1"));
  result.workerExport = {
    status: response.status,
    staffOnlyRequestIncludedFullSyntheticSsn: true,
    formulaCellNotNeutralized: true,
    registeredPermissionGates: requestedPermissions,
    executedPermissionGates: executedPermissions,
    note: "The synthetic tax number is intentionally invalid. No real record was read.",
  };
} finally { await stop(exportServer.server); }

const readOnlyGrant = await workerViewPolicy.evaluate({
  hasPermission: async (permission: string) => permission === "workers.view",
} as any);
assert.equal(readOnlyGrant.granted, true);
const projected = stripWorkerData({ ssn: "000000042", data: { synthetic: true } });
assert.equal(projected.ssn, "000000042");
assert.equal("data" in projected, false);
result.workerDetails = {
  workersViewWithoutStaffGranted: readOnlyGrant.granted,
  storageProjectionRetainsFullSyntheticSsn: true,
  note: "Actual policy and pure storage projection; GET detail serialization traced in source, not booted against a database.",
};

const parserApp = express();
parserApp.use(createBrowserRequestProtection(() => undefined));
// Assert the small harness reproduces the literal source configuration/order.
const assembly = readFileSync("server/app-init.ts", "utf8");
assert.match(assembly, /app\.use\(express\.json\(\{\s*limit:\s*'50mb'/);
parserApp.use(express.json({ limit: "50mb" }));
parserApp.get("/protected", (req, res) => res.status(401).json({ parsedBeforeAuth: req.body?.audit === "synthetic" }));
let signatureHandlerReached = false;
parserApp.post("/api/ledger/payment-gateways/synthetic/webhook", (_req, res) => {
  signatureHandlerReached = true;
  res.sendStatus(204);
});
const parserServer = await start(parserApp);
try {
  const response = await request(parserServer.port, "GET", "/protected", Buffer.from('{"audit":"synthetic"}'));
  assert.equal(response.status, 401);
  assert.equal(JSON.parse(response.text).parsedBeforeAuth, true);
  result.anonymousParser = { method: "GET", originHeader: false, parsedBeforeAuth: true, finalStatus: 401, configuredCeiling: "50mb",
    note: "Only 21 bytes were sent. No capacity/load test; risk magnitude follows source limits and ordering." };
  const webhook = await request(parserServer.port, "POST", "/api/ledger/payment-gateways/synthetic/webhook", Buffer.from("{}"));
  assert.equal(webhook.status, 403);
  assert.equal(signatureHandlerReached, false);
  result.paymentWebhookAdmission = { missingOriginStatus: webhook.status, signatureHandlerReached,
    note: "Real origin middleware, synthetic terminal handler; provider-signature validation was not called." };
} finally { await stop(parserServer.server); }

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>synthetic</text></svg>');
const approved = await fileResponsePolicy({ trusted: true, trustedContentHash: contentHash(svg) }, svg, "audit.svg");
assert.ok(approved.headers["Content-Disposition"].startsWith("inline"));
assert.ok(approved.headers["Content-Security-Policy"].startsWith("sandbox;"));
assert.ok(!approved.headers["Content-Security-Policy"].includes("allow-scripts"));
assert.ok(!approved.headers["Content-Security-Policy"].includes("allow-same-origin"));
const stale = await fileResponsePolicy({ trusted: true, trustedContentHash: "not-the-hash" }, svg, "audit.svg");
assert.ok(stale.headers["Content-Disposition"].startsWith("attachment"));
result.fileInline = { approvedSvgRemainsSandboxed: true, staleContentApprovalFallsBackToAttachment: true };

for (const address of ["127.0.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1"]) assert.equal(isPublicVendorAddress(address), false);
assert.throws(() => validateVendorUrl("audit", "http://example.invalid", { allowedHosts: ["example.invalid"], allowPrivateAddresses: false }));
result.vendorTransport = { loopbackMetadataMappedAddressesRejected: true, plainHttpRejected: true, networkCalls: 0 };

const require = createRequire(import.meta.url);
const { SAML } = require("@node-saml/node-saml");
const options = { callbackUrl: "https://audit.invalid/callback", issuer: "audit",
  idpCert: "synthetic-unused-certificate", entryPoint: "https://idp.invalid/sso",
  wantAuthnResponseSigned: false, wantAssertionsSigned: true };
const saml = new SAML(options);
await saml.validateInResponseTo("synthetic-unissued-request-id");
const strict = new SAML({ ...options, validateInResponseTo: "always" });
await assert.rejects(strict.validateInResponseTo("synthetic-unissued-request-id"));
result.saml = { defaultCorrelation: saml.options.validateInResponseTo,
  defaultAcceptedUnissuedRequestId: true, strictModeRejectedUnissuedRequestId: true,
  note: "SDK correlation configuration probe only; no signed assertion or end-to-end replay was generated." };
const AdmZip = require("adm-zip");
const smallZip = new AdmZip();
smallZip.addFile("synthetic.pdf", Buffer.alloc(65536, 65));
const zipBytes = smallZip.toBuffer();
const inflated = new AdmZip(zipBytes).getEntry("synthetic.pdf").getData();
assert.equal(inflated.length, 65536);
result.archiveExpansion = { compressedBytes: zipBytes.length, expandedBytes: inflated.length,
  note: "Small actual AdmZip getData illustration only; no archive bomb, file persistence or full wizard exploit was executed." };
writeFileSync(new URL("./boundary-probe-results.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
