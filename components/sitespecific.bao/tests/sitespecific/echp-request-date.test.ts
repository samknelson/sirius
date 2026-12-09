import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";

const effectiveDate = vi.hoisted(() => vi.fn().mockResolvedValue({
  asOf: { year: 2026, month: 2, day: 4 }, asOfApplied: true,
}));
vi.mock("../../../../server/services/request-effective-date", () => ({ resolveAsOf: effectiveDate }));
vi.mock("../../../../server/storage", () => ({
  storage: { workerTrustElections: { getActiveViewByWorker: async () => null } },
}));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} }, createUnifiedOptionsStorage: () => ({}) , createUnifiedOptionsStorageImpl: () => ({}) }));
vi.mock("../../../../server/modules/components", () => ({
  requireComponent: () => (_req: any, _res: any, next: () => void) => next(),
}));
vi.mock("../../server/plugins/trust/eligibility/plugins/sitespecific-bao-buildup", () => ({ fetchBuildupStatus: vi.fn() }));
vi.mock("../../server/plugins/ledger/charge/plugins/sitespecific-bao-echp", () => ({
  loadEchpSettings: vi.fn(), isEchpEnabledForPolicy: vi.fn(), resolveEchpQuote: vi.fn(),
}));
import { registerBaoEchpRoutes } from "../../server/modules/sitespecific/bao/echp";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  const next = (_req: any, _res: any, proceed: () => void) => proceed();
  registerBaoEchpRoutes(app, next, () => next, () => next);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve, reject) => {
  server.close(error => error ? reject(error) : resolve());
  server.closeAllConnections();
}));

describe("ECHP consumes the host-validated request date", () => {
  it.each(["GET", "POST"])("uses the same evaluation date for %s", async method => {
    const endpoint = method === "GET" ? "eligibility" : "purchase";
    const response = await fetch(`${base}/api/sitespecific/bao/echp/worker/fixture/${endpoint}?asOf=untrusted`, { method });
    expect(response.status).toBe(method === "GET" ? 200 : 409);
    expect(await response.json()).toMatchObject({
      asOf: { year: 2026, month: 2, day: 4 }, asOfApplied: true, code: "no_active_election",
    });
    expect(effectiveDate).toHaveBeenCalledWith(expect.objectContaining({ query: { asOf: "untrusted" } }));
  });
});
