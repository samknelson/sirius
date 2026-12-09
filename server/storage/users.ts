import { createNoopValidator } from './utils/validation';
import { getClient, runInTransaction } from './transaction-context';
import { users, roles, userRoles, rolePermissions, entityMetadata, pluginConfigsDashboard, pluginConfigsQuicksearch, type User, type InsertUser, type UpsertUser, type Role, type InsertRole, type UserRole, type RolePermission, type AssignRole, type AssignPermission } from "@shared/schema";
import { initializePermissions, permissionRegistry, type PermissionDefinition } from "@shared/permissions";
import { eq, and, sql, inArray, ilike, exists, count, arrayContains } from "drizzle-orm";
import { esigs } from "@shared/schema";
import { defineLoggingConfig } from "./middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  isStorageReadCacheActive,
  uncachedRead,
  type StorageReadCacheConfig,
} from "./middleware/read-cache";
import { contactStorage, type ContactStorage } from "./contacts";
import { defineStorage, getStorage } from "./registry";
import { createUserContactSyncService } from "../services/user-contact-sync";
import { createSessionStorage } from "./system/sessions";
import { sessionProviderType } from "../auth/account-authority";
import { AmbiguousUserEmailError, normalizeUserEmail } from "@shared/utils/user-email";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator<InsertUser, User>();

/**
 * Thrown by `deleteRole` when the role is still referenced by a dashboard
 * plugin configuration's `roles` array. The array column cannot carry an FK,
 * so this error is the storage-layer equivalent of the old FK RESTRICT.
 */
export class RoleInUseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoleInUseError";
  }
}

/**
 * Thrown by `deleteUserAccount` when the user still owns records the FK graph
 * refuses to cascade (esigs is `onDelete: 'restrict'` — signed documents are
 * legal records and must never vanish with the account).
 */
export class UserInUseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserInUseError";
  }
}

export interface UserStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  hasOtherUserWithEmail(email: string, userId: string): Promise<boolean>;
  upsertUser(user: UpsertUser): Promise<User>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, user: Partial<InsertUser>): Promise<User | undefined>;
  updateUserLastLogin(id: string): Promise<User | undefined>;
  deleteUser(id: string): Promise<boolean>;
  deleteUserAccount(id: string): Promise<boolean>;
  getAllUsers(): Promise<User[]>;
  /**
   * Every user with their roles, and when the account was created as the
   * record's history tells it (`createdDate`, null when nothing recorded it).
   * The accounts themselves no longer carry that date.
   */
  getAllUsersWithRoles(): Promise<(User & { roles: Role[]; createdDate: Date | null })[]>;
  searchUsers(query: string, roleIds?: string[], limit?: number): Promise<(User & { roles: Role[] })[]>;
  userHasAnyRole(userId: string, roleIds: string[]): Promise<boolean>;
  hasAnyUsers(): Promise<boolean>;
  countUsers(): Promise<number>;
  countUsersLoggedInSince(since: Date): Promise<number>;
  updateUserData(id: string, data: Record<string, unknown>): Promise<User | undefined>;
  getUserData(id: string): Promise<Record<string, unknown> | null>;
  
  // Role operations
  getAllRoles(): Promise<Role[]>;
  getRole(id: string): Promise<Role | undefined>;
  getRoleByName(name: string): Promise<Role | undefined>;
  createRole(role: InsertRole): Promise<Role>;
  updateRole(id: string, role: Partial<InsertRole>): Promise<Role | undefined>;
  deleteRole(id: string): Promise<boolean>;
  updateRoleSequence(id: string, sequence: number): Promise<Role | undefined>;
  
  // Permission operations (using registry)
  getAllPermissions(): Promise<PermissionDefinition[]>;
  getPermissionByKey(key: string): Promise<PermissionDefinition | undefined>;
  permissionExists(key: string): boolean;
  
  // User-Role assignment operations
  assignRoleToUser(assignment: AssignRole): Promise<UserRole>;
  unassignRoleFromUser(userId: string, roleId: string): Promise<boolean>;
  getUserRoles(userId: string): Promise<Role[]>;
  getUsersWithRole(roleId: string): Promise<User[]>;
  
  // Role-Permission assignment operations
  assignPermissionToRole(assignment: AssignPermission): Promise<RolePermission>;
  assignPermissionsToRoleBulk(roleId: string, permissionKeys: string[]): Promise<RolePermission[]>;
  unassignPermissionFromRole(roleId: string, permissionKey: string): Promise<boolean>;
  getRolePermissions(roleId: string): Promise<PermissionDefinition[]>;
  getRolesWithPermission(permissionKey: string): Promise<Role[]>;
  getAllRolePermissions(): Promise<(RolePermission & { role: Role })[]>;
  
  // Authorization helpers
  /**
   * A user's distinct permission keys, across all of their roles. The one
   * read both `getUserPermissions` and `userHasPermission` resolve from, and
   * the one declared cacheable for a request.
   */
  getUserPermissionKeys(userId: string): Promise<string[]>;
  getUserPermissions(userId: string): Promise<PermissionDefinition[]>;
  userHasPermission(userId: string, permissionKey: string): Promise<boolean>;
  getUsersWithAnyPermission(permissionKeys: string[]): Promise<User[]>;
  getUsersWithAnyPermissionInRole(roleId: string, permissionKeys: string[]): Promise<User[]>;
  getUsersByIds(ids: string[]): Promise<User[]>;
}

export function createUserStorage(contactsStorage?: ContactStorage): UserStorage {
  const contactSync = contactsStorage ? createUserContactSyncService(contactsStorage) : null;

  // `self` is the object this factory returns, and the read-cache middleware
  // replaces its declared methods in place. Calling a cacheable read through
  // `self` is therefore how the authorization helpers below share one
  // permission-key / role read per request without knowing a cache exists.
  const self: UserStorage = {
    // User operations
    async getUser(id: string): Promise<User | undefined> {
      const client = getClient();
      const [user] = await client.select().from(users).where(eq(users.id, id));
      return user || undefined;
    },

    async getUserByEmail(email: string): Promise<User | undefined> {
      const normalized = normalizeUserEmail(email);
      if (!normalized) return undefined;
      const client = getClient();
      const matches = await client.select().from(users).where(
        sql`lower(nullif(btrim(${users.email}), ''::text)) = lower(${normalized})`,
      );
      if (matches.length > 1) throw new AmbiguousUserEmailError(matches.map(user => user.id).sort());
      return matches[0];
    },

    async hasOtherUserWithEmail(email: string, userId: string): Promise<boolean> {
      if (!normalizeUserEmail(email)) return false;
      const [other] = await getClient().select({ id: users.id }).from(users).where(and(
        sql`lower(nullif(btrim(${users.email}), ''::text)) = lower(${normalizeUserEmail(email)})`,
        sql`${users.id} <> ${userId}`,
      )).limit(1);
      return !!other;
    },

    async upsertUser(userData: UpsertUser): Promise<User> {
      validate.validateOrThrow(userData);
      userData = { ...userData, email: normalizeUserEmail(userData.email) };
      const client = getClient();
      const [user] = await client
        .insert(users)
        .values(userData)
        .onConflictDoUpdate({
          target: users.id,
          set: {
            email: userData.email,
            firstName: userData.firstName,
            lastName: userData.lastName,
            profileImageUrl: userData.profileImageUrl,
          },
        })
        .returning();
      
      if (contactSync) {
        await contactSync.ensureContactForUser(user);
      }
      
      return user;
    },

    async createUser(insertUser: InsertUser): Promise<User> {
      validate.validateOrThrow(insertUser);
      insertUser = { ...insertUser, email: normalizeUserEmail(insertUser.email) };
      const client = getClient();
      const [user] = await client
        .insert(users)
        .values(insertUser)
        .returning();
      
      if (contactSync) {
        await contactSync.ensureContactForUser(user);
      }
      
      return user;
    },

    async updateUser(id: string, userUpdate: Partial<InsertUser>): Promise<User | undefined> {
      validate.validateOrThrow(userUpdate);
      if (userUpdate.email !== undefined) {
        userUpdate = { ...userUpdate, email: normalizeUserEmail(userUpdate.email) };
      }
      if (userUpdate.isActive !== undefined && typeof userUpdate.isActive !== "boolean") {
        throw new TypeError("isActive must be a boolean");
      }
      return runInTransaction(async () => {
        const client = getClient();
        const previousUser = await client.select().from(users).where(eq(users.id, id)).then(r => r[0]);
        const previousEmail = previousUser?.email;

        const [user] = await client
          .update(users)
          .set({
            ...userUpdate,
            // Never accept a caller-supplied generation, including runtime
            // payloads that bypass TypeScript / the public insert schema.
            sessionVersion: userUpdate.isActive === false
              ? sql`${users.sessionVersion} + 1` : sql`${users.sessionVersion}`,
          })
          .where(eq(users.id, id))
          .returning();

        if (user && userUpdate.isActive === false) {
          const defaultProvider = await sessionProviderType();
          // Lock matching rows while the account lock is held. Resolve legacy
          // subjects through provider identities, never compare sub to user id.
          const revoked = await client.execute(sql`
            SELECT sid FROM sessions s
            WHERE s.sess #>> '{passport,user,dbUser,id}' = ${id}
               OR s.sess ->> 'masqueradeUserId' = ${id}
               OR s.sess ->> 'originalUserId' = ${id}
               OR (
                 s.sess #>> '{passport,user,dbUser,id}' IS NULL
                 AND EXISTS (
                   SELECT 1 FROM auth_identities a
                   WHERE a.user_id = ${id}
                     AND a.external_id = s.sess #>> '{passport,user,claims,sub}'
                     AND a.provider_type::text = COALESCE(s.sess #>> '{passport,user,providerType}', ${defaultProvider})
                 )
               )
            ORDER BY sid FOR UPDATE
          `);
          const sessionStorage = createSessionStorage();
          for (const row of revoked.rows as { sid: string }[]) {
            await sessionStorage.deleteSession(row.sid, "account deactivated");
          }
        }

        if (user && contactSync) {
          await contactSync.ensureContactForUser(user, previousEmail);
        }

        return user || undefined;
      });
    },

    async updateUserLastLogin(id: string): Promise<User | undefined> {
      const client = getClient();
      const [user] = await client
        .update(users)
        .set({ lastLogin: new Date() })
        .where(eq(users.id, id))
        .returning();
      return user || undefined;
    },

    async deleteUser(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(users).where(eq(users.id, id)).returning();
      return result.length > 0;
    },

    /**
     * Hard-delete a user account and everything that references it, in one
     * transaction. FK rules handle most tables (CASCADE for identities,
     * user_roles, cascading user-owned records, in-app messages, component-owned user links, wizard feed mappings;
     * SET NULL for opt-ins, component-owned assignees, snapshot authors).
     * Active sessions for the user are revoked; winston audit logs keep the
     * bare user id.
     * Throws UserInUseError when e-signature records exist (FK RESTRICT).
     */
    async deleteUserAccount(id: string): Promise<boolean> {
      return runInTransaction(async () => {
        const client = getClient();
        const [{ count: esigCount }] = await client
          .select({ count: count() })
          .from(esigs)
          .where(eq(esigs.userId, id));
        if (Number(esigCount) > 0) {
          throw new UserInUseError(
            `This user has ${esigCount} e-signature record(s), which are retained as signed documents and block deletion. The account can be deactivated instead.`,
          );
        }
        // Revoke every live session belonging to this user. Sessions cache the
        // resolved internal account at passport.user.dbUser.id; claims.sub is
        // the external provider subject and only coincidentally matches the
        // internal id, so it is matched merely as a defensive fallback for
        // legacy sessions that predate the cached dbUser.
        await client.execute(
          sql`DELETE FROM sessions
              WHERE sess #>> '{passport,user,dbUser,id}' = ${id}
                 OR sess #>> '{passport,user,claims,sub}' = ${id}`,
        );
        const result = await client.delete(users).where(eq(users.id, id)).returning();
        return result.length > 0;
      });
    },

    async getAllUsers(): Promise<User[]> {
      const client = getClient();
      return client.select().from(users);
    },

    async getAllUsersWithRoles(): Promise<(User & { roles: Role[]; createdDate: Date | null })[]> {
      const client = getClient();
      const allUsers = await client.select().from(users);
      
      const userRoleData = await client
        .select({
          userId: userRoles.userId,
          roleId: roles.id,
          roleName: roles.name,
          roleDescription: roles.description,
          roleSequence: roles.sequence,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id));
      
      const rolesByUser = userRoleData.reduce((acc, row) => {
        if (!acc[row.userId]) {
          acc[row.userId] = [];
        }
        acc[row.userId].push({
          id: row.roleId,
          name: row.roleName,
          description: row.roleDescription,
          sequence: row.roleSequence,
        });
        return acc;
      }, {} as Record<string, Role[]>);

      // When each account came into being, from the record's history — the
      // accounts themselves no longer carry the date. Null for an account
      // nothing has recorded, which the caller has to be able to show.
      const createdRows = await client
        .select({ entityId: entityMetadata.entityId, createdDate: entityMetadata.createdDate })
        .from(entityMetadata)
        .where(eq(entityMetadata.contextId, "users"));
      const createdByUser = new Map(
        createdRows.map((row) => [row.entityId, row.createdDate]),
      );

      return allUsers.map(user => ({
        ...user,
        roles: rolesByUser[user.id] || [],
        createdDate: createdByUser.get(user.id) ?? null,
      }));
    },

    async searchUsers(
      query: string,
      roleIds?: string[],
      limit = 20,
    ): Promise<(User & { roles: Role[] })[]> {
      const client = getClient();
      const q = query.toLowerCase();

      const conditions = [];
      if (q) {
        // Escape LIKE wildcards so the query matches the literal substring,
        // mirroring the previous in-memory String.includes() behavior. An
        // empty query skips this and returns the first batch (prefill mode).
        const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
        conditions.push(ilike(users.email, `%${escaped}%`));
      }
      // OR semantics across role IDs: the user must hold at least one of them.
      // An empty/absent roleIds list means no role restriction (any user).
      if (roleIds && roleIds.length > 0) {
        conditions.push(
          exists(
            client
              .select({ one: sql`1` })
              .from(userRoles)
              .where(
                and(
                  eq(userRoles.userId, users.id),
                  inArray(userRoles.roleId, roleIds),
                ),
              ),
          ),
        );
      }

      // Filter + cap in the database; order by email for a deterministic batch
      // (email is NOT NULL + unique, so this is a stable total order).
      const matchedUsers = await client
        .select()
        .from(users)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(users.email)
        .limit(Math.max(1, limit));

      if (matchedUsers.length === 0) return [];

      // Hydrate roles only for the (≤ limit) matched users.
      const userIds = matchedUsers.map((u) => u.id);
      const roleRows = await client
        .select({
          userId: userRoles.userId,
          roleId: roles.id,
          roleName: roles.name,
          roleDescription: roles.description,
          roleSequence: roles.sequence,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(inArray(userRoles.userId, userIds));

      const rolesByUser = roleRows.reduce((acc, row) => {
        if (!acc[row.userId]) acc[row.userId] = [];
        acc[row.userId].push({
          id: row.roleId,
          name: row.roleName,
          description: row.roleDescription,
          sequence: row.roleSequence,
        });
        return acc;
      }, {} as Record<string, Role[]>);

      return matchedUsers.map((user) => ({
        ...user,
        roles: rolesByUser[user.id] || [],
      }));
    },

    async userHasAnyRole(userId: string, roleIds: string[]): Promise<boolean> {
      if (roleIds.length === 0) return false;
      if (isStorageReadCacheActive()) {
        const assignedRoles = await self.getUserRoles(userId);
        const targetIds = new Set(roleIds);
        return assignedRoles.some(role => targetIds.has(role.id));
      }
      const client = getClient();
      const [row] = await client
        .select({ roleId: userRoles.roleId })
        .from(userRoles)
        .where(and(eq(userRoles.userId, userId), inArray(userRoles.roleId, roleIds)));
      return !!row;
    },

    async hasAnyUsers(): Promise<boolean> {
      const client = getClient();
      const [result] = await client.select({ count: sql<number>`count(*)` }).from(users);
      return (result?.count ?? 0) > 0;
    },

    async countUsers(): Promise<number> {
      const client = getClient();
      const [result] = await client
        .select({ count: count() })
        .from(users)
        .where(eq(users.isActive, true));
      return Number(result?.count ?? 0);
    },

    async countUsersLoggedInSince(since: Date): Promise<number> {
      const client = getClient();
      const [result] = await client
        .select({ count: count() })
        .from(users)
        .where(sql`${users.lastLogin} >= ${since}`);
      return Number(result?.count ?? 0);
    },

    async updateUserData(id: string, data: Record<string, unknown>): Promise<User | undefined> {
      const client = getClient();
      const [user] = await client
        .update(users)
        .set({ data })
        .where(eq(users.id, id))
        .returning();
      return user || undefined;
    },

    async getUserData(id: string): Promise<Record<string, unknown> | null> {
      const client = getClient();
      const [user] = await client.select({ data: users.data }).from(users).where(eq(users.id, id));
      return (user?.data as Record<string, unknown>) || null;
    },

    // Role operations
    async getAllRoles(): Promise<Role[]> {
      const client = getClient();
      return client.select().from(roles).orderBy(roles.sequence, roles.name);
    },

    async getRole(id: string): Promise<Role | undefined> {
      const client = getClient();
      const [role] = await client.select().from(roles).where(eq(roles.id, id));
      return role || undefined;
    },

    async getRoleByName(name: string): Promise<Role | undefined> {
      const client = getClient();
      const [role] = await client.select().from(roles).where(eq(roles.name, name));
      return role || undefined;
    },

    async createRole(insertRole: InsertRole): Promise<Role> {
      const client = getClient();
      const [role] = await client
        .insert(roles)
        .values(insertRole)
        .returning();
      return role;
    },

    async updateRole(id: string, roleUpdate: Partial<InsertRole>): Promise<Role | undefined> {
      const client = getClient();
      const [role] = await client
        .update(roles)
        .set(roleUpdate)
        .where(eq(roles.id, id))
        .returning();
      return role || undefined;
    },

    async deleteRole(id: string): Promise<boolean> {
      const client = getClient();
      // The dashboard and quicksearch subsidiaries store roles as a varchar[]
      // (no FK possible), so the old FK RESTRICT protection is enforced here
      // instead: refuse to delete a role either kind's config still references.
      // Losing the reference silently would not just hide a widget — for
      // quicksearch the roles array IS the access decision, so an orphaned
      // config would become unreachable rather than merely mis-scoped.
      const [{ count: dashboardRefs }] = await client
        .select({ count: count() })
        .from(pluginConfigsDashboard)
        .where(arrayContains(pluginConfigsDashboard.roles, [id]));
      if (Number(dashboardRefs) > 0) {
        throw new RoleInUseError(
          `Role is still used by ${dashboardRefs} dashboard configuration(s). Remove it from those configurations before deleting.`,
        );
      }
      const [{ count: quicksearchRefs }] = await client
        .select({ count: count() })
        .from(pluginConfigsQuicksearch)
        .where(arrayContains(pluginConfigsQuicksearch.roles, [id]));
      if (Number(quicksearchRefs) > 0) {
        throw new RoleInUseError(
          `Role is still used by ${quicksearchRefs} quicksearch configuration(s). Remove it from those configurations before deleting.`,
        );
      }
      // user_roles and role_permissions rows cascade automatically via FK.
      const result = await client.delete(roles).where(eq(roles.id, id)).returning();
      return result.length > 0;
    },

    async updateRoleSequence(id: string, sequence: number): Promise<Role | undefined> {
      const client = getClient();
      const [role] = await client
        .update(roles)
        .set({ sequence })
        .where(eq(roles.id, id))
        .returning();
      return role || undefined;
    },

    // Permission operations (using registry). Core permissions are initialized
    // here as a defensive boundary for callers that read the catalog before
    // the full application bootstrap has completed. Component permissions are
    // still added by the shared bootstrap after its component cache is ready.
    async getAllPermissions(): Promise<PermissionDefinition[]> {
      initializePermissions();
      return permissionRegistry.getAll();
    },

    async getPermissionByKey(key: string): Promise<PermissionDefinition | undefined> {
      initializePermissions();
      return permissionRegistry.getByKey(key);
    },

    permissionExists(key: string): boolean {
      initializePermissions();
      return permissionRegistry.exists(key);
    },

    // User-Role assignment operations
    async assignRoleToUser(assignment: AssignRole): Promise<UserRole> {
      const client = getClient();
      const [userRole] = await client
        .insert(userRoles)
        .values(assignment)
        .returning();
      return userRole;
    },

    async unassignRoleFromUser(userId: string, roleId: string): Promise<boolean> {
      const client = getClient();
      const result = await client
        .delete(userRoles)
        .where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, roleId)))
        .returning();
      return result.length > 0;
    },

    async getUserRoles(userId: string): Promise<Role[]> {
      const client = getClient();
      return client
        .select({
          id: roles.id,
          name: roles.name,
          description: roles.description,
          sequence: roles.sequence,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(eq(userRoles.userId, userId))
        .orderBy(roles.sequence, roles.name);
    },

    async getUsersWithRole(roleId: string): Promise<User[]> {
      const client = getClient();
      const result = await client
        .select({
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          lastName: users.lastName,
          profileImageUrl: users.profileImageUrl,
          accountStatus: users.accountStatus,
          isActive: users.isActive,
          sessionVersion: users.sessionVersion,
          lastLogin: users.lastLogin,
          timezone: users.timezone,
          data: users.data,
        })
        .from(userRoles)
        .innerJoin(users, eq(userRoles.userId, users.id))
        .where(eq(userRoles.roleId, roleId));
      return result;
    },

    // Role-Permission assignment operations
    async assignPermissionToRole(assignment: AssignPermission): Promise<RolePermission> {
      const client = getClient();
      initializePermissions();
      if (!permissionRegistry.exists(assignment.permissionKey)) {
        throw new Error(`Permission '${assignment.permissionKey}' does not exist in the registry`);
      }
      
      const [rolePermission] = await client
        .insert(rolePermissions)
        .values(assignment)
        .returning();
      return rolePermission;
    },

    async assignPermissionsToRoleBulk(roleId: string, permissionKeys: string[]): Promise<RolePermission[]> {
      const client = getClient();
      initializePermissions();
      if (permissionKeys.length === 0) {
        return [];
      }

      const uniqueKeys = Array.from(new Set(permissionKeys));

      const invalidKeys = uniqueKeys.filter(key => !permissionRegistry.exists(key));
      if (invalidKeys.length > 0) {
        throw new Error(`Permissions do not exist in the registry: ${invalidKeys.join(', ')}`);
      }

      const existing = await client
        .select({ permissionKey: rolePermissions.permissionKey })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, roleId));
      
      const existingKeys = new Set(existing.map(e => e.permissionKey));
      const newKeys = uniqueKeys.filter(key => !existingKeys.has(key));

      if (newKeys.length === 0) {
        return [];
      }

      const values = newKeys.map(permissionKey => ({
        roleId,
        permissionKey,
      }));

      const result = await client
        .insert(rolePermissions)
        .values(values)
        .returning();
      return result;
    },

    async unassignPermissionFromRole(roleId: string, permissionKey: string): Promise<boolean> {
      const client = getClient();
      const result = await client
        .delete(rolePermissions)
        .where(and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.permissionKey, permissionKey)))
        .returning();
      return result.length > 0;
    },

    async getRolePermissions(roleId: string): Promise<PermissionDefinition[]> {
      const client = getClient();
      initializePermissions();
      const result = await client
        .select({
          permissionKey: rolePermissions.permissionKey,
        })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, roleId));
      
      return result
        .map(row => permissionRegistry.getByKey(row.permissionKey))
        .filter((permission): permission is PermissionDefinition => permission !== undefined);
    },

    async getRolesWithPermission(permissionKey: string): Promise<Role[]> {
      const client = getClient();
      const result = await client
        .select({
          id: roles.id,
          name: roles.name,
          description: roles.description,
          sequence: roles.sequence,
        })
        .from(rolePermissions)
        .innerJoin(roles, eq(rolePermissions.roleId, roles.id))
        .where(eq(rolePermissions.permissionKey, permissionKey))
        .orderBy(roles.sequence, roles.name);
      return result;
    },

    async getAllRolePermissions(): Promise<(RolePermission & { role: Role })[]> {
      const client = getClient();
      const result = await client
        .select({
          roleId: rolePermissions.roleId,
          permissionKey: rolePermissions.permissionKey,
          assignedAt: rolePermissions.assignedAt,
          role: {
            id: roles.id,
            name: roles.name,
            description: roles.description,
            sequence: roles.sequence,
          }
        })
        .from(rolePermissions)
        .innerJoin(roles, eq(rolePermissions.roleId, roles.id))
        .orderBy(roles.sequence, roles.name);
      
      return result.map(row => ({
        roleId: row.roleId,
        permissionKey: row.permissionKey,
        assignedAt: row.assignedAt,
        role: row.role
      }));
    },

    // Authorization helpers
    async getUserPermissionKeys(userId: string): Promise<string[]> {
      const client = getClient();
      const result = await client
        .select({
          permissionKey: rolePermissions.permissionKey,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
        .where(eq(userRoles.userId, userId));
      // A permission reachable through two roles is still one permission.
      return Array.from(new Set(result.map(row => row.permissionKey)));
    },

    async getUserPermissions(userId: string): Promise<PermissionDefinition[]> {
      initializePermissions();
      const keys = await self.getUserPermissionKeys(userId);
      return keys
        .map(key => permissionRegistry.getByKey(key))
        .filter((permission): permission is PermissionDefinition => permission !== undefined);
    },

    async userHasPermission(userId: string, permissionKey: string): Promise<boolean> {
      // With a read cache open, the whole key set is the cheaper read: the
      // request is almost always going to ask about another permission too.
      // Without one, stay with the single-permission query.
      if (isStorageReadCacheActive()) {
        const keys = await self.getUserPermissionKeys(userId);
        return keys.includes(permissionKey);
      }
      const client = getClient();
      const result = await client
        .select({ permissionKey: rolePermissions.permissionKey })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
        .where(and(eq(userRoles.userId, userId), eq(rolePermissions.permissionKey, permissionKey)));
      return result.length > 0;
    },

    async getUsersWithAnyPermission(permissionKeys: string[]): Promise<User[]> {
      const client = getClient();
      if (permissionKeys.length === 0) {
        return [];
      }
      const result = await client
        .selectDistinct({
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          lastName: users.lastName,
          profileImageUrl: users.profileImageUrl,
          accountStatus: users.accountStatus,
          isActive: users.isActive,
          sessionVersion: users.sessionVersion,
          lastLogin: users.lastLogin,
          timezone: users.timezone,
          data: users.data,
        })
        .from(users)
        .innerJoin(userRoles, eq(users.id, userRoles.userId))
        .innerJoin(rolePermissions, eq(userRoles.roleId, rolePermissions.roleId))
        .where(and(
          eq(users.isActive, true),
          inArray(rolePermissions.permissionKey, permissionKeys)
        ))
        .orderBy(users.lastName, users.firstName);
      return result;
    },

    /**
     * Active users who BOTH hold the given role AND carry one of the given
     * permissions (through any of their roles). Backs role-first recipient
     * pickers: the role is a candidate filter only, eligibility (staff/admin)
     * stays enforced by the permission join.
     */
    async getUsersWithAnyPermissionInRole(roleId: string, permissionKeys: string[]): Promise<User[]> {
      const client = getClient();
      if (permissionKeys.length === 0) return [];
      // Users holding one of the permissions through ANY of their roles —
      // the permission need not come from the filtering role itself.
      const permittedUserIds = client
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .innerJoin(rolePermissions, eq(userRoles.roleId, rolePermissions.roleId))
        .where(inArray(rolePermissions.permissionKey, permissionKeys));
      const result = await client
        .selectDistinct({
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          lastName: users.lastName,
          profileImageUrl: users.profileImageUrl,
          accountStatus: users.accountStatus,
          isActive: users.isActive,
          lastLogin: users.lastLogin,
          data: users.data,
          timezone: users.timezone,
          sessionVersion: users.sessionVersion,
        })
        .from(users)
        .innerJoin(userRoles, eq(users.id, userRoles.userId))
        .where(and(
          eq(users.isActive, true),
          eq(userRoles.roleId, roleId),
          inArray(users.id, permittedUserIds),
        ))
        .orderBy(users.lastName, users.firstName);
      return result;
    },

    /** Users by exact ids (any status): resolving saved selections for display. */
    async getUsersByIds(ids: string[]): Promise<User[]> {
      const client = getClient();
      const unique = Array.from(new Set(ids)).filter(Boolean);
      if (unique.length === 0) return [];
      return client.select().from(users).where(inArray(users.id, unique));
    },
  };

  return self;
}

/**
 * Which user reads are memoized for the lifetime of one request.
 *
 * THE THREE CACHED READS are the identity reads an authenticated request asks
 * for over and over: the account itself (effective-user resolution, dashboard
 * target-user checks, access policies and the storage audit hooks each want
 * it), the user's roles, and the user's permission keys. Everything else is
 * either a search whose arguments rarely repeat within one request, or a
 * registry lookup that never touches the database.
 *
 * WHAT IS NOT LISTED IS A WRITE. The mechanism's conservative default means a
 * method this declaration forgets clears the module's cached reads instead of
 * serving stale ones — so the reads above are listed explicitly, and the
 * writes that can name exactly whom they affect are listed to keep one user's
 * change from discarding every other user's reads.
 */
export const userReadCacheConfig: StorageReadCacheConfig<UserStorage> = {
  module: 'users',
  methods: {
    // The cached reads.
    getUser: cachedRead(),
    getUserRoles: cachedRead(),
    getUserPermissionKeys: cachedRead(),
    getAllRoles: cachedRead(),

    // Reads that pass through untouched: they neither cache nor invalidate.
    getUserByEmail: uncachedRead(),
    hasOtherUserWithEmail: uncachedRead(),
    getAllUsers: uncachedRead(),
    getAllUsersWithRoles: uncachedRead(),
    searchUsers: uncachedRead(),
    userHasAnyRole: uncachedRead(),
    hasAnyUsers: uncachedRead(),
    countUsers: uncachedRead(),
    countUsersLoggedInSince: uncachedRead(),
    getUserData: uncachedRead(),
    getRole: uncachedRead(),
    getRoleByName: uncachedRead(),
    getAllPermissions: uncachedRead(),
    getPermissionByKey: uncachedRead(),
    permissionExists: uncachedRead(),
    getUsersWithRole: uncachedRead(),
    getRolePermissions: uncachedRead(),
    getRolesWithPermission: uncachedRead(),
    getAllRolePermissions: uncachedRead(),
    getUserPermissions: uncachedRead(),
    userHasPermission: uncachedRead(),
    getUsersWithAnyPermission: uncachedRead(),
    getUsersWithAnyPermissionInRole: uncachedRead(),
    getUsersByIds: uncachedRead(),

    // Writes that affect one account.
    updateUser: invalidatingWrite([{ read: 'getUser', key: args => args[0] }]),
    updateUserLastLogin: invalidatingWrite([{ read: 'getUser', key: args => args[0] }]),
    updateUserData: invalidatingWrite([{ read: 'getUser', key: args => args[0] }]),
    deleteUser: invalidatingWrite([
      { read: 'getUser', key: args => args[0] },
      { read: 'getUserRoles', key: args => args[0] },
      { read: 'getUserPermissionKeys', key: args => args[0] },
    ]),
    deleteUserAccount: invalidatingWrite([
      { read: 'getUser', key: args => args[0] },
      { read: 'getUserRoles', key: args => args[0] },
      { read: 'getUserPermissionKeys', key: args => args[0] },
    ]),
    assignRoleToUser: invalidatingWrite([
      { read: 'getUserRoles', key: args => args[0]?.userId },
      { read: 'getUserPermissionKeys', key: args => args[0]?.userId },
    ]),
    unassignRoleFromUser: invalidatingWrite([
      { read: 'getUserRoles', key: args => args[0] },
      { read: 'getUserPermissionKeys', key: args => args[0] },
    ]),

    // Writes to a role or its permissions: whose reads they affect depends on
    // who holds the role, so they drop that read for every user.
    createRole: invalidatingWrite([{ read: 'getAllRoles' }]),
    updateRole: invalidatingWrite([{ read: 'getUserRoles' }, { read: 'getAllRoles' }]),
    updateRoleSequence: invalidatingWrite([{ read: 'getUserRoles' }, { read: 'getAllRoles' }]),
    deleteRole: invalidatingWrite([
      { read: 'getUserRoles' },
      { read: 'getUserPermissionKeys' },
      { read: 'getAllRoles' },
    ]),
    assignPermissionToRole: invalidatingWrite([{ read: 'getUserPermissionKeys' }]),
    assignPermissionsToRoleBulk: invalidatingWrite([{ read: 'getUserPermissionKeys' }]),
    unassignPermissionFromRole: invalidatingWrite([{ read: 'getUserPermissionKeys' }]),
  },
};

/**
 * Logging configuration for user storage operations
 * 
 * Logs all user, role, and permission management operations with full argument capture and change tracking.
 */
export const userLoggingConfig = defineLoggingConfig<UserStorage>({
  module: 'users',
  table: 'users',
  methods: {
    createUser: {
      getEntityId: (args) => args[0]?.email || 'new user',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (_args, result) => result?.id, // User ID is the host
    },
    updateUser: {
      getHostEntityId: (args) => args[0], // User ID is the host
      before: async (args, storage) => storage.getUser(args[0]),
      getDescription: async (args, result, beforeState, afterState) => {
        const user = afterState || beforeState;
        if (!user) return `Updated user ${args[0]}`;
        const userName = user.firstName && user.lastName
          ? `${user.firstName} ${user.lastName}`
          : user.email;
        
        // Calculate what changed
        const changes: string[] = [];
        if (beforeState && afterState) {
          const allKeys = Array.from(new Set([...Object.keys(beforeState), ...Object.keys(afterState)]));
          for (const key of allKeys) {
            if (JSON.stringify(beforeState[key]) !== JSON.stringify(afterState[key])) {
              changes.push(key);
            }
          }
        }
        
        if (changes.length === 0) {
          return `Updated user "${userName}" (no changes detected)`;
        }
        
        return `Updated user "${userName}" (changed: ${changes.join(', ')})`;
      }
    },
    deleteUser: {
      getHostEntityId: (args, _result, beforeState) => beforeState?.id || args[0],
      before: async (args, storage) => storage.getUser(args[0]),
      getDescription: async (args, result, beforeState) => {
        const user = beforeState;
        if (!user) return `Deleted user ${args[0]}`;
        const userName = user.firstName && user.lastName
          ? `${user.firstName} ${user.lastName}`
          : user.email;
        return `Deleted user "${userName}"`;
      }
    },
    createRole: {
      enabled: true,
      table: 'roles',
      getEntityId: (args) => args[0]?.name || 'new role',
      metadataEntityId: (_args, result) => result?.id,
      after: async (args, result, storage) => {
        return result; // Capture created role
      }
    },
    updateRole: {
      enabled: true,
      table: 'roles',
      getEntityId: (args) => args[0], // Role ID
      before: async (args, storage) => {
        return await storage.getRole(args[0]); // Current state
      },
      after: async (args, result, storage) => {
        return result; // New state (diff auto-calculated)
      }
    },
    deleteUserAccount: {
      enabled: true,
      getEntityId: (args) => args[0], // User ID
      getHostEntityId: (args) => args[0], // Show in the deleted user's log history
      before: async (args, storage) => {
        return await storage.getUser(args[0]); // Capture what's being deleted
      },
      getDescription: async (args, result, beforeState) => {
        const u = beforeState as User | undefined;
        const who = u ? (u.email || `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.id) : args[0];
        return `Permanently deleted user account ${who}`;
      }
    },
    deleteRole: {
      enabled: true,
      table: 'roles',
      getEntityId: (args) => args[0], // Role ID
      before: async (args, storage) => {
        return await storage.getRole(args[0]); // Capture what's being deleted
      }
    },
    updateRoleSequence: {
      enabled: true,
      table: 'roles',
      getEntityId: (args) => args[0], // Role ID
      before: async (args, storage) => {
        return await storage.getRole(args[0]); // Current state
      },
      after: async (args, result, storage) => {
        return result; // New state (diff auto-calculated)
      }
    },
    assignRoleToUser: {
      enabled: true,
      table: 'user_roles',
      hostTable: 'users',
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
      getEntityId: (args) => args[0]?.userId || 'user',
      getHostEntityId: (args, result) => result?.userId || args[0]?.userId, // User ID is the host
      after: async (args, result, storage) => {
        return result; // Capture role assignment
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const assignment = args[0];
        const user = await storage.getUser(assignment.userId);
        const role = await storage.getRole(assignment.roleId);
        const userName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email : 'Unknown user';
        const roleName = role?.name || 'Unknown role';
        return `Assigned "${roleName}" to ${userName}`;
      }
    },
    unassignRoleFromUser: {
      enabled: true,
      table: 'user_roles',
      hostTable: 'users',
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
      getEntityId: (args) => args[0], // User ID
      getHostEntityId: (args) => args[0], // User ID is the host
      before: async (args, storage) => {
        // Capture the roles before removal
        const roles = await storage.getUserRoles(args[0]);
        return { userId: args[0], roleId: args[1], roles };
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const userId = args[0];
        const roleId = args[1];
        const user = await storage.getUser(userId);
        const role = await storage.getRole(roleId);
        const userName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email : 'Unknown user';
        const roleName = role?.name || 'Unknown role';
        return `Unassigned "${roleName}" from ${userName}`;
      }
    },
    assignPermissionToRole: {
      enabled: true,
      table: 'role_permissions',
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
      getEntityId: (args) => args[0]?.roleId || 'role',
      after: async (args, result, storage) => {
        return result; // Capture permission assignment
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const assignment = args[0];
        const role = await storage.getRole(assignment.roleId);
        const roleName = role?.name || 'Unknown role';
        return `Assigned permission "${assignment.permissionKey}" to role "${roleName}"`;
      }
    },
    unassignPermissionFromRole: {
      enabled: true,
      table: 'role_permissions',
      // The log's entity is the parent, not the row written here.
      metadataEntityId: () => undefined,
      getEntityId: (args) => args[0], // Role ID
      before: async (args, storage) => {
        // Capture the permissions before removal
        const permissions = await storage.getRolePermissions(args[0]);
        return { roleId: args[0], permissionKey: args[1], permissions };
      },
      getDescription: async (args, result, beforeState, afterState, storage) => {
        const roleId = args[0];
        const permissionKey = args[1];
        const role = await storage.getRole(roleId);
        const roleName = role?.name || 'Unknown role';
        return `Unassigned permission "${permissionKey}" from role "${roleName}"`;
      }
    }
  }
});

export const userStorage = defineStorage({
  name: "users",
  readCache: userReadCacheConfig,
  logging: userLoggingConfig,
  build: () => createUserStorage(getStorage(contactStorage)),
});
