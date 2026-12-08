import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureRequestContext,
  captureRequestIpContext,
  withRequestUserPermissions,
} from "../../server/middleware/request-context";

const state = vi.hoisted(() => ({
  permissionsByUser: new Map<string, string[]>(),
  queryCountByUser: new Map<string, number>(),
  totalPermissionQueries: 0,
  failNextQuery: false,
  inTransaction: false,
}));

function makeFakeClient() {
  return {
    select: (fields?: Record<string, unknown>) => ({
      from: () => {
        const isCount = fields && "count" in fields;
        if (isCount) {
          return {
            where: async () => [{ count: 0 }],
          };
        }
        return {
          where: async () => [],
          innerJoin: () => ({
            innerJoin: () => ({
              where: async (condition: unknown) => {
                state.totalPermissionQueries += 1;
                if (state.failNextQuery) {
                  state.failNextQuery = false;
                  throw new Error("transient db failure");
                }
                // Drizzle `eq(userRoles.userId, userId)` or `and(eq(...), eq(...))`
                const userId = extractUserId(condition);
                state.queryCountByUser.set(
                  userId,
                  (state.queryCountByUser.get(userId) ?? 0) + 1,
                );
                const keys = state.permissionsByUser.get(userId) ?? [];
                return keys.map((permissionKey) => ({ permissionKey }));
              },
            }),
          }),
        };
      },
    }),
    insert: () => ({
      values: (vals: unknown) => ({
        returning: async () => (Array.isArray(vals) ? vals : [vals]),
      }),
    }),
    delete: () => ({
      where: () => ({
        returning: async () => [{ deleted: true }],
      }),
    }),
    execute: async () => ({ rows: [] }),
  };
}

function extractUserId(condition: unknown): string {
  const seen = new Set<unknown>();
  const strings: string[] = [];
  function walk(node: unknown) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    const rec = node as Record<string, unknown>;
    if ("value" in rec && typeof rec.value === "string") {
      strings.push(rec.value);
    }
    if (Array.isArray(rec.queryChunks)) {
      for (const chunk of rec.queryChunks) walk(chunk);
    }
  }
  walk(condition);
  return strings[0] ?? "unknown";
}

vi.mock("../../server/storage/transaction-context", () => ({
  getClient: () => makeFakeClient(),
  isInTransaction: () => state.inTransaction,
  runInTransaction: async <T>(fn: () => Promise<T>) => {
    const prev = state.inTransaction;
    state.inTransaction = true;
    try {
      return await fn();
    } finally {
      state.inTransaction = prev;
    }
  },
}));

vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
  storageLogger: { info: vi.fn() },
}));

import { createUserStorage } from "../../server/storage/users";

describe("per-request user permission memoization", () => {
  const userStorage = createUserStorage();
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    const app = express();
    app.use(captureRequestIpContext);

    // Route mounted before captureRequestContext (like /api/access/check)
    app.get("/pre-context/:userId", async (req, res) => {
      const { userId } = req.params;
      const [a, b, all] = await Promise.all([
        userStorage.userHasPermission(userId, "admin"),
        userStorage.userHasPermission(userId, "staff"),
        userStorage.getUserPermissions(userId),
      ]);
      res.json({ admin: a, staff: b, keys: all.map((p) => p.key) });
    });

    app.use(captureRequestContext);

    // Multi-check route simulating /api/menu + policy checks
    app.get("/multi-check/:userId", async (req, res) => {
      const { userId } = req.params;
      const checks = await Promise.all([
        userStorage.userHasPermission(userId, "admin"),
        userStorage.userHasPermission(userId, "staff"),
        userStorage.userHasPermission(userId, "workers.view"),
        userStorage.getUserPermissions(userId),
      ]);
      const sequential = await userStorage.userHasPermission(userId, "employers.view");
      const again = await userStorage.getUserPermissions(userId);
      res.json({
        admin: checks[0],
        staff: checks[1],
        workersView: checks[2],
        employersView: sequential,
        count: again.length,
      });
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
    state.permissionsByUser.clear();
    state.queryCountByUser.clear();
    state.totalPermissionQueries = 0;
    state.failNextQuery = false;
    state.inTransaction = false;
  });

  it("coalesces concurrent and sequential userHasPermission/getUserPermissions calls to one query per HTTP request", async () => {
    state.permissionsByUser.set("u1", ["admin", "staff"]);

    const res = await fetch(`${origin}/multi-check/u1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      admin: true,
      staff: true,
      workersView: false,
      employersView: false,
      count: 2,
    });
    expect(state.totalPermissionQueries).toBe(1);
    expect(state.queryCountByUser.get("u1")).toBe(1);
  });

  it("memoizes routes mounted after captureRequestIpContext even before captureRequestContext", async () => {
    state.permissionsByUser.set("u-pre", ["staff"]);

    const res = await fetch(`${origin}/pre-context/u-pre`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      admin: false,
      staff: true,
      keys: ["staff"],
    });
    expect(state.totalPermissionQueries).toBe(1);
  });

  it("reflects revocations immediately on the next HTTP request (no cross-request cache)", async () => {
    state.permissionsByUser.set("u1", ["admin", "staff"]);

    const first = await fetch(`${origin}/multi-check/u1`);
    expect((await first.json()).admin).toBe(true);
    expect(state.totalPermissionQueries).toBe(1);

    // Revoke admin between requests
    state.permissionsByUser.set("u1", ["staff"]);

    const second = await fetch(`${origin}/multi-check/u1`);
    expect((await second.json()).admin).toBe(false);
    expect(state.totalPermissionQueries).toBe(2);
  });

  it("invalidates only the target user on user-role mutations within the same request", async () => {
    state.permissionsByUser.set("u1", ["staff"]);
    state.permissionsByUser.set("u2", ["admin"]);

    await withRequestUserPermissions(async () => {
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(await userStorage.userHasPermission("u2", "admin")).toBe(true);
      expect(state.totalPermissionQueries).toBe(2);

      // Assign role to u1 -> invalidates u1 only
      state.permissionsByUser.set("u1", ["staff", "admin"]);
      await userStorage.assignRoleToUser({ userId: "u1", roleId: "role-admin" });

      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      expect(await userStorage.userHasPermission("u2", "admin")).toBe(true);
      expect(state.queryCountByUser.get("u1")).toBe(2);
      expect(state.queryCountByUser.get("u2")).toBe(1);

      // Unassign role from u1 -> invalidates u1 again
      state.permissionsByUser.set("u1", ["staff"]);
      await userStorage.unassignRoleFromUser("u1", "role-admin");

      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(state.queryCountByUser.get("u1")).toBe(3);
      expect(state.queryCountByUser.get("u2")).toBe(1);
    });
  });

  it("invalidates all cached users on role-wide mutations (role permissions / role delete)", async () => {
    state.permissionsByUser.set("u1", ["staff"]);
    state.permissionsByUser.set("u2", ["staff"]);

    await withRequestUserPermissions(async () => {
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(await userStorage.userHasPermission("u2", "admin")).toBe(false);
      expect(state.totalPermissionQueries).toBe(2);

      state.permissionsByUser.set("u1", ["staff", "admin"]);
      state.permissionsByUser.set("u2", ["staff", "admin"]);
      await userStorage.assignPermissionToRole({ roleId: "r1", permissionKey: "admin" });

      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      expect(await userStorage.userHasPermission("u2", "admin")).toBe(true);
      expect(state.totalPermissionQueries).toBe(4);

      state.permissionsByUser.set("u1", ["staff"]);
      await userStorage.unassignPermissionFromRole("r1", "admin");
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(state.totalPermissionQueries).toBe(5);

      await userStorage.assignPermissionsToRoleBulk("r1", ["admin"]);
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(state.totalPermissionQueries).toBe(6);

      await userStorage.deleteRole("r1");
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(false);
      expect(state.totalPermissionQueries).toBe(7);
    });
  });

  it("evicts rejected queries so retries within the same request can succeed", async () => {
    state.permissionsByUser.set("u1", ["admin"]);
    state.failNextQuery = true;

    await withRequestUserPermissions(async () => {
      await expect(userStorage.userHasPermission("u1", "admin")).rejects.toThrow("transient db failure");
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      expect(state.totalPermissionQueries).toBe(2);
    });
  });

  it("bypasses the request cache inside an open transaction", async () => {
    state.permissionsByUser.set("u1", ["staff"]);

    await withRequestUserPermissions(async () => {
      state.inTransaction = true;
      expect(await userStorage.userHasPermission("u1", "staff")).toBe(true);
      state.permissionsByUser.set("u1", ["staff", "admin"]);
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      state.inTransaction = false;

      // Post-transaction read should not reuse uncommitted tx state
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      expect(await userStorage.userHasPermission("u1", "staff")).toBe(true);
      expect(state.totalPermissionQueries).toBe(3);
    });
  });
});
