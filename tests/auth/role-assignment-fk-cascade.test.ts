import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../server/storage/db";
import { createUserStorage } from "../../server/storage/users";
import { runInTransaction } from "../../server/storage/transaction-context";
import { rolePermissions, roles, userRoles, users } from "../../shared/schema";

const createdUserIds: string[] = [];
const createdRoleIds: string[] = [];

afterAll(async () => {
  if (createdRoleIds.length > 0) {
    await db.delete(roles).where(inArray(roles.id, createdRoleIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

describe("role and user assignment ON DELETE CASCADE", () => {
  const userStorage = createUserStorage();

  it("cascades user_roles and role_permissions when a role is deleted and keeps uncached role checks consistent", async () => {
    const suffix = randomUUID();
    const user = await userStorage.createUser({
      email: `role-cascade-${suffix}@example.test`,
      firstName: "Cascade",
      lastName: "Tester",
    });
    createdUserIds.push(user.id);

    const role = await userStorage.createRole({
      name: `Cascade Test Role ${suffix}`,
      description: "Temporary role for FK cascade test",
      sequence: 999,
    });
    createdRoleIds.push(role.id);

    await userStorage.assignRoleToUser({ userId: user.id, roleId: role.id });
    await userStorage.assignPermissionToRole({
      roleId: role.id,
      permissionKey: "workers.view",
    });

    expect(await userStorage.userHasAnyRole(user.id, [role.id])).toBe(true);
    expect((await userStorage.getUserRoles(user.id)).map((r) => r.id)).toContain(role.id);

    const deleted = await userStorage.deleteRole(role.id);
    expect(deleted).toBe(true);

    // Direct table inspection confirms both join tables cascaded.
    const remainingUserRoles = await db
      .select()
      .from(userRoles)
      .where(eq(userRoles.roleId, role.id));
    const remainingRolePermissions = await db
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, role.id));
    expect(remainingUserRoles).toEqual([]);
    expect(remainingRolePermissions).toEqual([]);

    // Uncached role checks agree with joined getUserRoles both outside and inside transactions.
    expect(await userStorage.userHasAnyRole(user.id, [role.id])).toBe(false);
    expect((await userStorage.getUserRoles(user.id)).map((r) => r.id)).not.toContain(role.id);
    await runInTransaction(async () => {
      expect(await userStorage.userHasAnyRole(user.id, [role.id])).toBe(false);
      expect((await userStorage.getUserRoles(user.id)).map((r) => r.id)).not.toContain(role.id);
    });
  });

  it("cascades user_roles when a user is deleted via deleteUser or deleteUserAccount", async () => {
    const suffix = randomUUID();
    const role = await userStorage.createRole({
      name: `User Cascade Role ${suffix}`,
      description: "Temporary role for user delete cascade test",
      sequence: 998,
    });
    createdRoleIds.push(role.id);

    const userA = await userStorage.createUser({
      email: `user-delete-${suffix}@example.test`,
      firstName: "Delete",
      lastName: "Direct",
    });
    createdUserIds.push(userA.id);
    await userStorage.assignRoleToUser({ userId: userA.id, roleId: role.id });

    expect(await userStorage.deleteUser(userA.id)).toBe(true);
    expect(
      await db.select().from(userRoles).where(eq(userRoles.userId, userA.id)),
    ).toEqual([]);

    const userB = await userStorage.createUser({
      email: `user-account-delete-${suffix}@example.test`,
      firstName: "Delete",
      lastName: "Account",
    });
    createdUserIds.push(userB.id);
    await userStorage.assignRoleToUser({ userId: userB.id, roleId: role.id });

    expect(await userStorage.deleteUserAccount(userB.id)).toBe(true);
    expect(
      await db.select().from(userRoles).where(eq(userRoles.userId, userB.id)),
    ).toEqual([]);
  });
});
