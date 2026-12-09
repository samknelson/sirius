import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";

registerMigration({
  version: 1234,
  name: "role_assignment_fk_cascade",
  description: "Clean up orphaned role assignments and add ON DELETE CASCADE foreign keys on user_roles and role_permissions",
  async up() {
    await db.transaction(async (tx) => {
      // Remove any pre-existing orphaned rows before adding FK constraints.
      await tx.execute(sql`
        DELETE FROM user_roles ur
        WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = ur.user_id)
           OR NOT EXISTS (SELECT 1 FROM roles r WHERE r.id = ur.role_id)
      `);
      await tx.execute(sql`
        DELETE FROM role_permissions rp
        WHERE NOT EXISTS (SELECT 1 FROM roles r WHERE r.id = rp.role_id)
      `);

      await tx.execute(sql`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'user_roles'::regclass
              AND conname = 'user_roles_user_id_users_id_fk'
          ) THEN
            ALTER TABLE user_roles
              ADD CONSTRAINT user_roles_user_id_users_id_fk
              FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'user_roles'::regclass
              AND conname = 'user_roles_role_id_roles_id_fk'
          ) THEN
            ALTER TABLE user_roles
              ADD CONSTRAINT user_roles_role_id_roles_id_fk
              FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'role_permissions'::regclass
              AND conname = 'role_permissions_role_id_roles_id_fk'
          ) THEN
            ALTER TABLE role_permissions
              ADD CONSTRAINT role_permissions_role_id_roles_id_fk
              FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE;
          END IF;
        END $$;
      `);

      await tx.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_user_roles_role_id
          ON user_roles (role_id)
      `);
    });
  },
});
