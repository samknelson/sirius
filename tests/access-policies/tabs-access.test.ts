import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppWriteFenceMiddleware } from "../../server/middleware/app-write-fence";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn((_req: any, _res: any, next: any) => next()),
  buildContext: vi.fn(),
  checkAccess: vi.fn(),
  getComponentChecker: vi.fn(),
  getAccessStorage: vi.fn(),
  getTabsForEntity: vi.fn(),
  isEntityContextAvailable: vi.fn(),
  alterRun: vi.fn((_hook: unknown, value: unknown) => Promise.resolve(value)),
  acquireFence: vi.fn(),
}));

vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAuth: mocks.requireAuth,
  requireAccess: () => (_req: any, _res: any, next: any) => next(),
  buildContext: mocks.buildContext,
  checkAccess: mocks.checkAccess,
  getComponentChecker: mocks.getComponentChecker,
  getAccessStorage: mocks.getAccessStorage,
}));

vi.mock("@shared/tabRegistry", () => ({
  getTabsForEntity: mocks.getTabsForEntity,
}));

vi.mock("../../server/modules/entity-contexts", () => ({
  isEntityContextAvailable: mocks.isEntityContextAvailable,
}));

vi.mock("../../server/storage", () => ({
  storage: {
    employerContacts: { get: vi.fn() },
    ledger: { ea: { get: vi.fn() } },
  },
}));

vi.mock("@shared/alter", () => ({
  alterHooks: {
    declare: (definition: unknown) => definition,
    run: mocks.alterRun,
    declareSync: (definition: unknown) => definition,
    runSync: (_hook: unknown, value: unknown) => value,
  },
}));

import { registerAccessPolicyRoutes } from "../../server/modules/access-policies";

describe("tab access route under write fence", () => {
  let server: ReturnType<express.Express["listen"]>;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(createAppWriteFenceMiddleware(() => mocks.acquireFence()));
    app.use(express.json());
    registerAccessPolicyRoutes(app);

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockImplementation((_req: any, _res: any, next: any) => next());
    mocks.acquireFence.mockResolvedValue({ release: vi.fn().mockResolvedValue(undefined) });
    mocks.buildContext.mockResolvedValue({ user: { id: "user-1" } });
    mocks.getComponentChecker.mockReturnValue(async () => true);
    mocks.getAccessStorage.mockReturnValue({
      hasPermission: vi.fn().mockResolvedValue(true),
    });
    mocks.checkAccess.mockResolvedValue({ granted: true });
    mocks.isEntityContextAvailable.mockResolvedValue(true);
    mocks.alterRun.mockImplementation((_hook: unknown, value: unknown) => Promise.resolve(value));
    mocks.getTabsForEntity.mockReturnValue([
      { id: "details", label: "Details", hrefTemplate: "/workers/{id}" },
      {
        id: "files",
        label: "Files",
        hrefTemplate: "/workers/{id}/files",
        entityContext: { framework: "files", contextId: "worker" },
      },
      {
        id: "notes",
        label: "Notes",
        hrefTemplate: "/workers/{id}/notes",
        entityContext: { framework: "notes", contextId: "worker" },
      },
    ]);
  });

  it("serves GET /api/access/tabs with private no-store headers while the write fence is active", async () => {
    // Simulate an active exclusive sync write fence (shared acquire returns undefined)
    mocks.acquireFence.mockResolvedValue(undefined);
    mocks.isEntityContextAvailable.mockImplementation(async (ctx: { framework: string }) => ctx.framework === "files");

    const getRes = await fetch(`${baseUrl}/api/access/tabs?entityType=worker&entityId=w-123`);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("cache-control")).toBe("private, no-store");
    expect(getRes.headers.get("vary")).toMatch(/\bCookie\b/i);

    const body = await getRes.json();
    expect(body).toEqual({
      tabs: [
        { tabId: "details", granted: true, visible: true },
        { tabId: "files", granted: true, visible: true },
        { tabId: "notes", granted: false, visible: false, reason: "Area not enabled: notes/worker" },
      ],
    });

    // Mutating / non-GET requests remain blocked by the write fence with 503
    const postRes = await fetch(`${baseUrl}/api/access/tabs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType: "worker", entityId: "w-123" }),
    });
    expect(postRes.status).toBe(503);
    expect(await postRes.json()).toMatchObject({ code: "S1_SYNC_WRITE_FENCE" });
  });

  it("keeps POST /api/access/tabs working for backwards compatibility when fence is open", async () => {
    const res = await fetch(`${baseUrl}/api/access/tabs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType: "worker", entityId: "w-123" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tabs.map((t: any) => t.tabId)).toEqual(["details", "files", "notes"]);
  });

  it("rejects missing, blank, or repeated query params with 400 and private no-store headers", async () => {
    for (const query of [
      "",
      "?entityType=worker",
      "?entityId=w-123",
      "?entityType=worker&entityId=%20",
      "?entityType=worker&entityType=employer&entityId=w-123",
    ]) {
      const res = await fetch(`${baseUrl}/api/access/tabs${query}`);
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("vary")).toMatch(/\bCookie\b/i);
    }
  });

  it("returns private no-store headers on 403 entity access denials", async () => {
    mocks.checkAccess.mockResolvedValue({ granted: false, reason: "Denied" });

    const res = await fetch(`${baseUrl}/api/access/tabs?entityType=worker&entityId=w-123`);
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toMatch(/\bCookie\b/i);
  });
});
