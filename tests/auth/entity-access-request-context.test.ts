import express from "express";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureRequestContext,
  captureRequestIpContext,
  getRequestContext,
  type RequestContext,
} from "../../server/middleware/request-context";
import { SUPPRESS_NOTIFICATIONS_HEADER } from "../../shared/notification-headers";

const observed = vi.hoisted(() => ({
  contexts: [] as Array<{ op: string; ctx: RequestContext | undefined }>,
  effectiveUser: {
    dbUser: { id: "u-effective", email: "effective@example.com", isActive: true },
    originalUser: { id: "u-original", email: "original@example.com", isActive: true },
  },
}));

vi.mock("../../server/modules/masquerade", () => ({
  getEffectiveUser: vi.fn(async () => observed.effectiveUser),
}));

vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAuth: (_req: any, _res: any, next: any) => next(),
  requireAccess: () => (_req: any, _res: any, next: any) => {
    observed.contexts.push({ op: "requireAccess", ctx: getRequestContext() });
    next();
  },
  buildContext: vi.fn(async () => ({ user: observed.effectiveUser.dbUser })),
  checkAccess: vi.fn(async () => {
    observed.contexts.push({ op: "checkAccess", ctx: getRequestContext() });
    return { granted: true, reason: "ok" };
  }),
  evaluatePolicy: vi.fn(),
  evaluatePolicyBatch: vi.fn(async (_user: any, _policy: string, entityIds: string[]) => {
    observed.contexts.push({ op: "evaluatePolicyBatch", ctx: getRequestContext() });
    return new Map(entityIds.map((id) => [id, { granted: true, reason: "ok" }]));
  }),
  getAccessCacheStats: vi.fn(() => {
    observed.contexts.push({ op: "getAccessCacheStats", ctx: getRequestContext() });
    return { size: 0, hits: 0, misses: 0 };
  }),
  invalidateAccessCache: vi.fn(() => 0),
  clearAccessCache: vi.fn(),
}));

vi.mock("../../server/modules/components", () => ({
  isComponentEnabled: vi.fn(async () => true),
}));

vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { registerEntityAccessModule } from "../../server/modules/entity-access";

describe("entity-access request context", () => {
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(captureRequestIpContext);
    app.use((req, _res, next) => {
      (req as any).user = {
        claims: { sub: "sub-1" },
        dbUser: observed.effectiveUser.originalUser,
      };
      (req as any).session = { masqueradeUserId: observed.effectiveUser.dbUser.id };
      next();
    });
    app.use(captureRequestContext);
    registerEntityAccessModule(app, {
      users: {
        getUserPermissions: vi.fn(async () => []),
        userHasPermission: vi.fn(async () => true),
        getUser: vi.fn(async () => observed.effectiveUser.dbUser),
      },
    });

    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(
    () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  );

  beforeEach(() => {
    observed.contexts.length = 0;
  });

  it("mounts captureRequestContext before registerEntityAccessModule in server/app-init.ts", () => {
    const source = readFileSync("server/app-init.ts", "utf8");
    const captureIdx = source.indexOf("app.use(captureRequestContext)");
    const registerIdx = source.indexOf("registerEntityAccessModule(app, storage)");
    expect(captureIdx).toBeGreaterThan(-1);
    expect(registerIdx).toBeGreaterThan(-1);
    expect(captureIdx).toBeLessThan(registerIdx);
  });

  it("populates effective actor and request-context headers on /api/access/check", async () => {
    const res = await fetch(`${origin}/api/access/check?policy=worker.view&entityId=w1`, {
      headers: { [SUPPRESS_NOTIFICATIONS_HEADER]: "true" },
    });
    expect(res.status).toBe(200);
    expect(observed.contexts).toHaveLength(1);
    expect(observed.contexts[0]).toMatchObject({
      op: "checkAccess",
      ctx: {
        userId: "u-effective",
        userEmail: "effective@example.com",
        originalUserId: "u-original",
        originalUserEmail: "original@example.com",
        suppressNotifications: true,
      },
    });
  });

  it("populates effective actor on /api/access/check-batch", async () => {
    const res = await fetch(`${origin}/api/access/check-batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ policy: "worker.view", entityIds: ["w1", "w2"] }),
    });
    expect(res.status).toBe(200);
    expect(observed.contexts).toHaveLength(1);
    expect(observed.contexts[0]).toMatchObject({
      op: "evaluatePolicyBatch",
      ctx: {
        userId: "u-effective",
        userEmail: "effective@example.com",
        originalUserId: "u-original",
        originalUserEmail: "original@example.com",
      },
    });
  });

  it("populates effective actor on /api/access/cache/stats", async () => {
    const res = await fetch(`${origin}/api/access/cache/stats`);
    expect(res.status).toBe(200);
    expect(observed.contexts.map((entry) => entry.op)).toEqual([
      "requireAccess",
      "getAccessCacheStats",
    ]);
    for (const entry of observed.contexts) {
      expect(entry.ctx).toMatchObject({
        userId: "u-effective",
        userEmail: "effective@example.com",
        originalUserId: "u-original",
        originalUserEmail: "original@example.com",
      });
    }
  });
});
