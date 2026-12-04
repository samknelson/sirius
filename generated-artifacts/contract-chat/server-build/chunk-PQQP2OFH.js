import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// components/freeman/shared/schema/sitespecific/freeman/schema.ts
import { pgTable, text, varchar, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
var sitespecificFreemanCrewleads, insertFreemanCrewleadSchema;
var init_schema = __esm({
  "components/freeman/shared/schema/sitespecific/freeman/schema.ts"() {
    sitespecificFreemanCrewleads = pgTable("sitespecific_freeman_crewleads", {
      id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
      siriusId: varchar("sirius_id").unique().notNull(),
      name: text("name").notNull(),
      data: jsonb("data")
    });
    insertFreemanCrewleadSchema = createInsertSchema(sitespecificFreemanCrewleads).omit({
      id: true
    });
  }
});

export {
  sitespecificFreemanCrewleads,
  insertFreemanCrewleadSchema,
  init_schema
};
