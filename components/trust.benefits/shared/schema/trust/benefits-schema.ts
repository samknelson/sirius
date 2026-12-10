import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, unique, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { employers, workers } from "@shared/schema";
import { trustProviders } from "../../../../trust.providers/shared/schema/trust/providers-schema";

export const optionsTrustBenefitType = pgTable("options_trust_benefit_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  siriusId: varchar("sirius_id", { length: 255 }).unique(),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
});

export const optionsColor = pgTable("options_color", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  color: varchar("color").notNull(),
  description: text("description"),
  sequence: integer("sequence").notNull().default(0),
  data: jsonb("data"),
}, (table) => [
  unique("options_color_color_unique").on(table.color),
  check("options_color_color_format_check", sql`${table.color} ~ '^#[0-9A-Fa-f]{6}$'`),
]);

export const trustBenefits = pgTable("trust_benefits", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siriusId: varchar("sirius_id").unique(),
  name: text("name").notNull(),
  benefitType: varchar("benefit_type").references(() => optionsTrustBenefitType.id, { onDelete: 'set null' }),
  colorOptionId: varchar("color_option_id").references(() => optionsColor.id, { onDelete: "restrict" }),
  showOnWorkerList: boolean("show_on_worker_list").default(true).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  description: text("description"),
  /**
   * Optional link to the trust provider that underwrites this benefit.
   * Used by provider premium accounting to identify the provider account
   * to which premiums should be posted.
   */
  providerId: varchar("provider_id").references(() => trustProviders.id, { onDelete: 'set null' }),
});

export const trustWmb = pgTable("trust_wmb", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  employerId: varchar("employer_id").notNull().references(() => employers.id, { onDelete: 'cascade' }),
  benefitId: varchar("benefit_id").notNull().references(() => trustBenefits.id, { onDelete: 'cascade' }),
  // Optional worker.relations owns this soft reference. Its conditional
  // database FK remains in historical core migration 1116.
  sourceRelationId: varchar("source_relation_id"),
}, (table) => ({
  // Keep table-column order and the original constraint name. PostgreSQL's
  // reflected order differs, but the drift gate compares the column sets.
  uniqueWorkerEmployerBenefitMonthYear: unique("trust_wmb_worker_id_employer_id_benefit_id_month_year_unique").on(table.month, table.year, table.workerId, table.employerId, table.benefitId),
  coverageReadiness: index("trust_wmb_benefit_calendar_worker_idx").on(table.benefitId, table.year, table.month, table.workerId),
}));

export const insertTrustBenefitSchema = createInsertSchema(trustBenefits).omit({ id: true });
export const insertTrustWmbSchema = createInsertSchema(trustWmb).omit({ id: true });
export const insertTrustBenefitTypeSchema = createInsertSchema(optionsTrustBenefitType).omit({ id: true });
export const insertOptionsColorSchema = createInsertSchema(optionsColor).omit({ id: true });
export type InsertOptionsColor = z.infer<typeof insertOptionsColorSchema>;
export type OptionsColor = typeof optionsColor.$inferSelect;

export type InsertTrustBenefit = z.infer<typeof insertTrustBenefitSchema>;
export type TrustBenefit = typeof trustBenefits.$inferSelect;
export type TrustBenefitWithColor = TrustBenefit & {
  color: string | null;
  colorOptionName?: string | null;
  benefitTypeName?: string | null;
  benefitTypeIcon?: string | null;
  benefitTypeSequence?: number | null;
  benefitTypeData?: undefined;
  benefitTypeShowOnEnrollmentWizards?: boolean | undefined;
  benefitTypeOnlyOne?: boolean | undefined;
};
export type InsertTrustWmb = z.infer<typeof insertTrustWmbSchema>;
export type TrustWmb = typeof trustWmb.$inferSelect;
export type InsertTrustBenefitType = z.infer<typeof insertTrustBenefitTypeSchema>;
export type TrustBenefitType = typeof optionsTrustBenefitType.$inferSelect;
