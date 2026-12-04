import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// components/freeman/shared/schema/sitespecific/freeman/edls-migrate-schema.ts
import { pgTable, varchar, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
var sitespecificFreemanEdlsMigrate, insertFreemanEdlsMigrateSchema;
var init_edls_migrate_schema = __esm({
  "components/freeman/shared/schema/sitespecific/freeman/edls-migrate-schema.ts"() {
    sitespecificFreemanEdlsMigrate = pgTable("sitespecific_freeman_edls_migrate", {
      id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
      /** The legacy system's node id. One staged row per legacy node. */
      nid: varchar("nid").notNull().unique("sitespecific_freeman_edls_migrate_nid_unique"),
      /** The legacy node type, e.g. "sirius_edls_sheet". */
      type: varchar("type").notNull(),
      /** The legacy node row and its field rows, as fetched. */
      data: jsonb("data").notNull().default(sql`'{}'::jsonb`)
    });
    insertFreemanEdlsMigrateSchema = createInsertSchema(
      sitespecificFreemanEdlsMigrate
    ).omit({ id: true });
  }
});

export {
  sitespecificFreemanEdlsMigrate,
  insertFreemanEdlsMigrateSchema,
  init_edls_migrate_schema
};
