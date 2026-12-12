import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerHelpRoutes } from "../../../../server/modules/helps";
import { systemHelpEntriesHook } from "../../../../server/help/system";
import { alterHooks } from "@shared/alter";
import { baoCobraHelp, baoCobraWorkerHelp } from "../../server/help/system/bao-cobra";
import { likePatternMatches } from "../../../../server/help/path-match";

if (!alterHooks.isClosed()) {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.bao-cobra-help-routes",
    component: "sitespecific.bao",
    priority: 10,
    metadata: {},
    description: "Register BAO COBRA guides for route tests",
    alter: (entries) => [...entries, baoCobraHelp, baoCobraWorkerHelp],
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
}

let server: http.Server;
let base: string;
const localHelp = { id: "local", paths: ["/cobra/cases", "/workers/%/sitespecific/bao/cobra"], summary: "Local procedure", details: "<p>Keep this local guidance.</p>", data: null };
const local = {
  getAll: vi.fn(async () => [localHelp]),
  findMatchingForPath: vi.fn(async (path: string) =>
    localHelp.paths.some((p) => likePatternMatches(p, path)) ? [localHelp] : []),
  create: vi.fn(), update: vi.fn(), delete: vi.fn(),
};
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerHelpRoutes(app,
    (req, res, next) => req.headers["x-test-user"] ? next() : void res.sendStatus(401),
    () => (_req, res) => { res.sendStatus(403); },
    { helps: local } as any,
    {
      resolveEffectiveAudience: async (req) =>
        (req.headers["x-test-audience"] as any) || "staff",
    },
  );
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
const asStaff = { "x-test-user": "fixture-user", "x-test-audience": "staff" };
const asWorker = { "x-test-user": "fixture-worker", "x-test-audience": "worker" };

describe("COBRA guidance through the authenticated help framework", () => {
  it("requires authentication and filters inventory by audience while preserving local help", async () => {
    expect((await fetch(`${base}/api/helps`)).status).toBe(401);
    const staffEntries = await (await fetch(`${base}/api/helps`, { headers: asStaff })).json();
    expect(staffEntries).toContainEqual(expect.objectContaining({ id: baoCobraHelp.id, source: "system" }));
    expect(staffEntries).toContainEqual({ ...localHelp, source: "config" });

    const workerEntries = await (await fetch(`${base}/api/helps`, { headers: asWorker })).json();
    expect(workerEntries).toContainEqual(expect.objectContaining({ id: baoCobraWorkerHelp.id, source: "system" }));
    expect(workerEntries.some((e: any) => e.id === baoCobraHelp.id)).toBe(false);
  });

  it("resolves distinct staff vs worker COBRA guides and preserves local procedures as supplements", async () => {
    const path = encodeURIComponent("/workers/fixture/sitespecific/bao/cobra");
    const staffResolved = await (await fetch(`${base}/api/helps/lookup?path=${path}`, { headers: asStaff })).json();
    expect(staffResolved.guide.id).toBe(baoCobraHelp.id);
    expect(staffResolved.guide.details).toContain("<h3>Case status is not monthly coverage</h3>");
    expect(staffResolved.localSupplements).toHaveLength(1);
    expect(staffResolved.localSupplements[0].id).toBe(localHelp.id);

    const workerResolved = await (await fetch(`${base}/api/helps/lookup?path=${path}`, { headers: asWorker })).json();
    expect(workerResolved.guide.id).toBe(baoCobraWorkerHelp.id);
    expect(workerResolved.guide.details).toContain("Elect COBRA Coverage");
    expect(workerResolved.localSupplements).toHaveLength(1);

    const unrelated = await (await fetch(`${base}/api/helps/lookup?path=/workers/fixture/hours`, { headers: asStaff })).json();
    expect(unrelated.guide?.id).not.toBe(baoCobraHelp.id);
    expect(local.create).not.toHaveBeenCalled();
    expect(local.update).not.toHaveBeenCalled();
    expect(local.delete).not.toHaveBeenCalled();
  });
});
