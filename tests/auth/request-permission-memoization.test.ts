import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureRequestContext,
  captureRequestIpContext,
  openStorageReadCacheScope,
} from "../../server/middleware/request-context";
import type { Role } from "../../shared/schema";

const state = vi.hoisted(() => ({
  permissionsByUser: new Map<string, string[]>(),
  rolesByUser: new Map<string, Role[]>(),
  queryCountByUser: new Map<string, number>(),
  roleQueryCountByUser: new Map<string, number>(),
  totalPermissionQueries: 0,
  totalRoleQueries: 0,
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
        const isDirectHasRole = fields && "roleId" in fields && !("id" in fields);
        if (isDirectHasRole) {
          return {
            where: async (condition: unknown) => {
              state.totalRoleQueries += 1;
              if (state.failNextQuery) {
                state.failNextQuery = false;
                throw new Error("transient db failure");
              }
              const strings = extractStrings(condition);
              const userId = strings[0] ?? "unknown";
              const targetRoleIds = new Set(strings.slice(1));
              state.roleQueryCountByUser.set(
                userId,
                (state.roleQueryCountByUser.get(userId) ?? 0) + 1,
              );
              const assigned = state.rolesByUser.get(userId) ?? [];
              const match = assigned.find((r) => targetRoleIds.has(r.id));
              return match ? [{ roleId: match.id }] : [];
            },
          };
        }
        return {
          where: async () => [],
          innerJoin: () => ({
            where: (condition: unknown) => ({
              orderBy: async () => {
                state.totalRoleQueries += 1;
                if (state.failNextQuery) {
                  state.failNextQuery = false;
                  throw new Error("transient db failure");
                }
                const userId = extractUserId(condition);
                state.roleQueryCountByUser.set(
                  userId,
                  (state.roleQueryCountByUser.get(userId) ?? 0) + 1,
                );
                return (state.rolesByUser.get(userId) ?? []).map((r) => ({ ...r }));
              },
            }),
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
    update: () => ({
      set: (vals: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => [
            { id: "r1", name: "Updated", description: null, sequence: 1, ...vals },
          ],
        }),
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

function extractStrings(condition: unknown): string[] {
  const seen = new Set<unknown>();
  const strings: string[] = [];
  function walk(node: unknown) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if ("value" in rec && "encoder" in rec) {
      if (typeof rec.value === "string") {
        strings.push(rec.value);
      } else if (Array.isArray(rec.value)) {
        for (const item of rec.value) {
          if (typeof item === "string") strings.push(item);
        }
      }
    }
    if (Array.isArray(rec.queryChunks)) {
      for (const chunk of rec.queryChunks) walk(chunk);
    }
  }
  walk(condition);
  return strings;
}

function extractUserId(condition: unknown): string {
  return extractStrings(condition)[0] ?? "unknown";
}

vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({
  getClient: () => makeFakeClient(),
  isInTransaction: () => state.inTransaction,
  onAfterCommit: (callback: () => void) => callback(),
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

import { createUserStorage, userReadCacheConfig } from "../../server/storage/users";
import { withStorageReadCache } from "../../server/storage/middleware/read-cache";

describe("per-request user permission memoization", () => {
  const userStorage = withStorageReadCache(createUserStorage(), userReadCacheConfig);
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    const app = express();
    app.use(captureRequestIpContext);

    // Route mounted before captureRequestContext (e.g. auth-provider routes)
    app.get("/pre-context/:userId", async (req, res) => {
      const { userId } = req.params;
      const [a, b, all] = await Promise.all([
        userStorage.userHasPermission(userId, "admin"),
        userStorage.userHasPermission(userId, "staff"),
        userStorage.getUserPermissions(userId),
      ]);
      res.json({ admin: a, staff: b, keys: all.map((p) => p.key) });
    });

    app.get("/pre-context-roles/:userId", async (req, res) => {
      const { userId } = req.params;
      const [hasAdmin, hasStaff, roles] = await Promise.all([
        userStorage.userHasAnyRole(userId, ["r-admin"]),
        userStorage.userHasAnyRole(userId, ["r-staff"]),
        userStorage.getUserRoles(userId),
      ]);
      res.json({ hasAdmin, hasStaff, roleIds: roles.map((r) => r.id) });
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

    // Multi-role route simulating dashboard / account handlers
    app.get("/multi-roles/:userId", async (req, res) => {
      const { userId } = req.params;
      const [rolesA, hasAdmin, hasWorker] = await Promise.all([
        userStorage.getUserRoles(userId),
        userStorage.userHasAnyRole(userId, ["r-admin"]),
        userStorage.userHasAnyRole(userId, ["r-worker", "r-other"]),
      ]);
      const hasNone = await userStorage.userHasAnyRole(userId, []);
      const rolesB = await userStorage.getUserRoles(userId);
      res.json({
        roleIds: rolesA.map((r) => r.id),
        hasAdmin,
        hasWorker,
        hasNone,
        count: rolesB.length,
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
    state.rolesByUser.clear();
    state.queryCountByUser.clear();
    state.roleQueryCountByUser.clear();
    state.totalPermissionQueries = 0;
    state.totalRoleQueries = 0;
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

    await openStorageReadCacheScope(async () => {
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

    await openStorageReadCacheScope(async () => {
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

    await openStorageReadCacheScope(async () => {
      await expect(userStorage.userHasPermission("u1", "admin")).rejects.toThrow("transient db failure");
      expect(await userStorage.userHasPermission("u1", "admin")).toBe(true);
      expect(state.totalPermissionQueries).toBe(2);
    });
  });

  it("bypasses the request cache inside an open transaction", async () => {
    state.permissionsByUser.set("u1", ["staff"]);

    await openStorageReadCacheScope(async () => {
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

  describe("per-request user role memoization", () => {
    const adminRole: Role = { id: "r-admin", name: "Admin", description: null, sequence: 1 };
    const staffRole: Role = { id: "r-staff", name: "Staff", description: null, sequence: 2 };
    const workerRole: Role = { id: "r-worker", name: "Worker", description: null, sequence: 3 };

    it("coalesces concurrent and sequential getUserRoles/userHasAnyRole calls to one query per HTTP request", async () => {
      state.rolesByUser.set("u1", [adminRole, staffRole]);

      const res = await fetch(`${origin}/multi-roles/u1`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        roleIds: ["r-admin", "r-staff"],
        hasAdmin: true,
        hasWorker: false,
        hasNone: false,
        count: 2,
      });
      expect(state.totalRoleQueries).toBe(1);
      expect(state.roleQueryCountByUser.get("u1")).toBe(1);
    });

    it("memoizes role lookups on routes mounted after captureRequestIpContext before captureRequestContext", async () => {
      state.rolesByUser.set("u-pre", [staffRole]);

      const res = await fetch(`${origin}/pre-context-roles/u-pre`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        hasAdmin: false,
        hasStaff: true,
        roleIds: ["r-staff"],
      });
      expect(state.totalRoleQueries).toBe(1);
    });

    it("reflects role changes immediately on the next HTTP request (no cross-request cache)", async () => {
      state.rolesByUser.set("u1", [adminRole]);

      const first = await fetch(`${origin}/multi-roles/u1`);
      expect((await first.json()).hasAdmin).toBe(true);
      expect(state.totalRoleQueries).toBe(1);

      state.rolesByUser.set("u1", [workerRole]);

      const second = await fetch(`${origin}/multi-roles/u1`);
      const body = await second.json();
      expect(body.hasAdmin).toBe(false);
      expect(body.hasWorker).toBe(true);
      expect(state.totalRoleQueries).toBe(2);
    });

    it("invalidates only the target user on role assignment, unassignment, and user deletion", async () => {
      state.rolesByUser.set("u1", [staffRole]);
      state.rolesByUser.set("u2", [adminRole]);

      await openStorageReadCacheScope(async () => {
        expect(await userStorage.userHasAnyRole("u1", ["r-admin"])).toBe(false);
        expect(await userStorage.userHasAnyRole("u2", ["r-admin"])).toBe(true);
        expect(state.totalRoleQueries).toBe(2);

        state.rolesByUser.set("u1", [staffRole, adminRole]);
        await userStorage.assignRoleToUser({ userId: "u1", roleId: "r-admin" });

        expect(await userStorage.userHasAnyRole("u1", ["r-admin"])).toBe(true);
        expect(await userStorage.userHasAnyRole("u2", ["r-admin"])).toBe(true);
        expect(state.roleQueryCountByUser.get("u1")).toBe(2);
        expect(state.roleQueryCountByUser.get("u2")).toBe(1);

        state.rolesByUser.set("u1", [staffRole]);
        await userStorage.unassignRoleFromUser("u1", "r-admin");

        expect(await userStorage.userHasAnyRole("u1", ["r-admin"])).toBe(false);
        expect(state.roleQueryCountByUser.get("u1")).toBe(3);
        expect(state.roleQueryCountByUser.get("u2")).toBe(1);

        state.rolesByUser.set("u1", []);
        await userStorage.deleteUser("u1");

        expect(await userStorage.getUserRoles("u1")).toEqual([]);
        expect(state.roleQueryCountByUser.get("u1")).toBe(4);
        expect(state.roleQueryCountByUser.get("u2")).toBe(1);

        await userStorage.deleteUserAccount("u1");
        expect(await userStorage.getUserRoles("u1")).toEqual([]);
        expect(state.roleQueryCountByUser.get("u1")).toBe(5);
        expect(state.roleQueryCountByUser.get("u2")).toBe(1);
      });
    });

    it("invalidates all cached users on role update, sequence update, and role deletion", async () => {
      state.rolesByUser.set("u1", [staffRole]);
      state.rolesByUser.set("u2", [adminRole]);

      await openStorageReadCacheScope(async () => {
        expect((await userStorage.getUserRoles("u1"))[0].name).toBe("Staff");
        expect((await userStorage.getUserRoles("u2"))[0].name).toBe("Admin");
        expect(state.totalRoleQueries).toBe(2);

        state.rolesByUser.set("u1", [{ ...staffRole, name: "Senior Staff" }]);
        await userStorage.updateRole("r-staff", { name: "Senior Staff" });

        expect((await userStorage.getUserRoles("u1"))[0].name).toBe("Senior Staff");
        expect((await userStorage.getUserRoles("u2"))[0].name).toBe("Admin");
        expect(state.totalRoleQueries).toBe(4);

        await userStorage.updateRoleSequence("r-staff", 10);
        expect(await userStorage.getUserRoles("u1")).toHaveLength(1);
        expect(state.totalRoleQueries).toBe(5);

        state.rolesByUser.set("u1", []);
        await userStorage.deleteRole("r-staff");
        expect(await userStorage.getUserRoles("u1")).toEqual([]);
        expect(state.totalRoleQueries).toBe(6);
      });
    });

    it("returns defensive copies so caller mutations do not corrupt cached roles", async () => {
      state.rolesByUser.set("u1", [adminRole]);

      await openStorageReadCacheScope(async () => {
        const first = await userStorage.getUserRoles("u1");
        first[0].name = "Mutated";
        first.push(workerRole);

        const second = await userStorage.getUserRoles("u1");
        expect(second).toEqual([adminRole]);
        expect(state.totalRoleQueries).toBe(1);
      });
    });

    it("evicts rejected role queries so retries within the same request can succeed", async () => {
      state.rolesByUser.set("u1", [adminRole]);
      state.failNextQuery = true;

      await openStorageReadCacheScope(async () => {
        await expect(userStorage.getUserRoles("u1")).rejects.toThrow("transient db failure");
        expect(await userStorage.getUserRoles("u1")).toEqual([adminRole]);
        expect(state.totalRoleQueries).toBe(2);
      });
    });

    it("bypasses the request role cache inside an open transaction", async () => {
      state.rolesByUser.set("u1", [staffRole]);

      await openStorageReadCacheScope(async () => {
        state.inTransaction = true;
        expect(await userStorage.userHasAnyRole("u1", ["r-staff"])).toBe(true);
        state.rolesByUser.set("u1", [staffRole, adminRole]);
        expect(await userStorage.userHasAnyRole("u1", ["r-admin"])).toBe(true);
        state.inTransaction = false;

        expect(await userStorage.userHasAnyRole("u1", ["r-admin"])).toBe(true);
        expect(await userStorage.getUserRoles("u1")).toEqual([staffRole, adminRole]);
        expect(state.totalRoleQueries).toBe(3);
      });
    });
  });
});
