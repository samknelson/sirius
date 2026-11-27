import { sql } from "drizzle-orm";
import { pgTable, varchar, text, timestamp, foreignKey, unique, index } from "drizzle-orm/pg-core";
import { employers } from "../../../../shared/schema";
export const wizardWorkLocationMappings = pgTable("wizard_work_location_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  employerId: varchar("employer_id").notNull(),
  sourceLocation: text("source_location").notNull(),
  targetEmployerId: varchar("target_employer_id").notNull(),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`now()`).notNull(),
}, (table) => [
  foreignKey({
    name: "wizard_work_location_mappings_employer_id_fkey",
    columns: [table.employerId],
    foreignColumns: [employers.id],
  }).onDelete("cascade"),
  foreignKey({
    name: "wizard_work_location_mappings_target_employer_id_fkey",
    columns: [table.targetEmployerId],
    foreignColumns: [employers.id],
  }).onDelete("cascade"),
  unique("idx_wizard_wlm_employer_source").on(table.employerId, table.sourceLocation),
  index("idx_wizard_wlm_employer").on(table.employerId),
]);

export type WizardWorkLocationMapping = typeof wizardWorkLocationMappings.$inferSelect;
export type InsertWizardWorkLocationMapping = typeof wizardWorkLocationMappings.$inferInsert;
