// Isolated task evidence, not part of the permanent/default test suite.
import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enabled: true, installed: true, schema: true,
  refresh: vi.fn(), schemaCheck: vi.fn(),
}));
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../server/services/component/cache", () => ({
  loadComponentCache: mocks.refresh,
  isComponentEnabledSync: () => mocks.installed && mocks.enabled,
}));
vi.mock("../../server/services/component/lifecycle", () => ({}));
vi.mock("../../server/services/component/permissions", () => ({}));
vi.mock("../../server/services/component/state", () => ({}));
vi.mock("../../server/services/access-policy-evaluator", () => ({}));
vi.mock("../../server/storage/utils", () => ({ tableExists: mocks.schemaCheck }));

import { registerBargainingUnitsRoutes } from "../../server/modules/bargaining-units";
import { workerRecordHelp } from "../../server/help/system/worker-records";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "../../shared/utils/html";

const rates = { "account-original": [{ name: "Standard", rate: 27.35 }] };
let unit: any;
let storage: any;
let server: Server;
let origin: string;
const rateActions = [
  ["GET", "/rates"], ["POST", "/rates/account-original"],
  ["PUT", "/rates/account-original/0"], ["DELETE", "/rates/account-original/0"],
  ["DELETE", "/rates/account-original"],
] as const;

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.enabled = mocks.installed = mocks.schema = true;
  mocks.refresh.mockResolvedValue({});
  mocks.schemaCheck.mockImplementation(async () => mocks.schema);
  unit = { id: "unit", name: "Original", siriusId: "original", data: { icon: "Star", accountRates: structuredClone(rates) } };
  storage = {
    bargainingUnits: {
      getAllBargainingUnits: vi.fn(async () => [unit]),
      getBargainingUnitById: vi.fn(async () => unit),
      getBargainingUnitBySiriusId: vi.fn(async () => undefined),
      createBargainingUnit: vi.fn(async (value: any) => ({ id: "new", ...value })),
      updateBargainingUnit: vi.fn(async (_id: string, value: any) => (unit = { ...unit, ...value })),
      deleteBargainingUnit: vi.fn(async () => true),
      getAccountRates: vi.fn(async () => structuredClone(rates)),
      setAccountRate: vi.fn(async () => unit),
      updateAccountRate: vi.fn(async () => unit),
      removeAccountRateEntry: vi.fn(async () => unit),
      removeAccountRate: vi.fn(async () => unit),
    },
    ledger: { accounts: { get: vi.fn(async () => ({ id: "account-original" })) } },
  };
  const app = express();
  app.use(express.json());
  registerBargainingUnitsRoutes(app,
    (req, res, next) => { if (req.headers["x-auth"] === "no") res.sendStatus(401); else next(); },
    policy => (req, res, next) => {
      expect(policy).toBe("admin");
      if (req.headers["x-admin"] === "no") res.sendStatus(403); else next();
    }, storage);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  origin = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

async function request(method: string, suffix: string, body?: unknown, headers = {}) {
  return fetch(`${origin}/api/bargaining-units${suffix}`, {
    method, headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

it.each(["disabled-retained", "absent-retained", "missing-schema"] as const)(
  "refuses all five rate actions before storage access: %s", async state => {
    if (state === "disabled-retained") mocks.enabled = false;
    if (state === "absent-retained") mocks.installed = false;
    if (state === "missing-schema") mocks.schema = false;
    for (const [method, suffix] of rateActions) {
      const response = await request(method, `/unit${suffix}`, method === "GET" ? undefined : { name: "Changed", rate: 1 });
      expect(response.status).toBe(state === "missing-schema" ? 503 : 403);
      expect(await response.json()).toMatchObject({
        componentId: "ledger",
        error: state === "missing-schema" ? "component_schema_unavailable" : "component_disabled",
      });
    }
    for (const spy of Object.values(storage.bargainingUnits)) expect(spy).not.toHaveBeenCalled();
    expect(storage.ledger.accounts.get).not.toHaveBeenCalled();
    if (state !== "missing-schema") expect(mocks.schemaCheck).not.toHaveBeenCalled();
    expect(unit.data.accountRates).toEqual(rates);
  },
);

it("retains enabled rate behavior, exact values, account validation and administrator authority", async () => {
  for (const [method, suffix] of rateActions) {
    const response = await request(method, `/unit${suffix}`, method === "GET" ? undefined : { name: "Standard", rate: 27.35 });
    expect(response.status).toBe(200);
    if (method === "GET") expect(await response.json()).toEqual(rates);
  }
  expect(mocks.schemaCheck).toHaveBeenCalledWith("ledger_accounts");
  expect(storage.ledger.accounts.get).toHaveBeenCalledExactlyOnceWith("account-original");
  expect(storage.bargainingUnits.setAccountRate).toHaveBeenCalledWith("unit", "account-original", "Standard", 27.35);
  expect(storage.bargainingUnits.updateAccountRate).toHaveBeenCalledWith("unit", "account-original", 0, "Standard", 27.35);
  storage.ledger.accounts.get.mockResolvedValue(undefined);
  expect((await request("POST", "/unit/rates/missing", { name: "Standard", rate: 27.35 })).status).toBe(404);
  expect((await request("GET", "/unit/rates", undefined, { "x-auth": "no" })).status).toBe(401);
  expect((await request("GET", "/unit/rates", undefined, { "x-admin": "no" })).status).toBe(403);
});

it.each(["disabled", "missing-schema"])("keeps ordinary management usable and rates private/preserved: %s", async state => {
  mocks.enabled = state !== "disabled";
  mocks.schema = state !== "missing-schema";
  for (const path of ["", "/unit"]) {
    const response = await request("GET", path);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(JSON.stringify(result)).not.toContain("accountRates");
    expect(JSON.stringify(result)).toContain("Star");
  }
  for (const method of ["PUT", "PATCH"]) {
    for (const data of [{ icon: "Heart" }, null]) {
      const response = await request(method, "/unit", { name: "Renamed", data });
      expect(response.status).toBe(200);
      expect(unit.name).toBe("Renamed");
      expect(unit.data.accountRates).toEqual(rates);
      expect(await response.json()).not.toHaveProperty("data.accountRates");
    }
  }
  for (const method of ["POST", "PUT", "PATCH"]) {
    const response = await request(method, method === "POST" ? "" : "/unit", {
      name: "Attempt", siriusId: "attempt", data: { accountRates: {} },
    });
    expect(response.status).toBe(400);
    expect(unit.data.accountRates).toEqual(rates);
  }
  expect((await request("POST", "", { name: "New", siriusId: "new" })).status).toBe(201);
  expect((await request("DELETE", "/unit")).status).toBe(204);
  expect(mocks.schemaCheck).not.toHaveBeenCalled();
});

it("fails closed when component state cannot be read", async () => {
  mocks.refresh.mockRejectedValue(new Error("unavailable"));
  expect((await request("GET", "/unit/rates")).status).toBe(500);
  expect(storage.bargainingUnits.getAccountRates).not.toHaveBeenCalled();
});

it("matches only the rate editor's help path and preserves supported HTML", () => {
  const help = workerRecordHelp.find(entry => entry.id === "system:bargaining-unit-account-rates")!;
  expect(help).toBeDefined();
  expect(new Set(workerRecordHelp.map(entry => entry.id)).size).toBe(workerRecordHelp.length);
  expect(likePatternMatches(help.paths[0], "/bargaining-units/example/edit")).toBe(true);
  for (const path of ["/bargaining-units", "/bargaining-units/example", "/bargaining-units/example/delete", "/bargaining-units/example/edit/", "/workers/example"]) {
    expect(likePatternMatches(help.paths[0], path)).toBe(false);
  }
  const clean = sanitizeHtml(help.details!, "rich-document");
  for (const tag of ["<h3>", "<p>", "<ol>", "<li>", "<strong>"]) expect(clean).toContain(tag);
  expect(clean).toContain("Saved rates and account identities remain unchanged");
});
