import { sql } from "drizzle-orm";
import { foreignKey, jsonb, pgTable, text, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { contacts } from "@shared/schema";

export const optionsTrustProviderType = pgTable("options_trust_provider_type", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  data: jsonb("data"),
});

export const trustProviders = pgTable("trust_providers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  data: jsonb("data"),
});

export const trustProviderContacts = pgTable("trust_provider_contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  providerId: varchar("provider_id").notNull().references(() => trustProviders.id, { onDelete: 'cascade' }),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  contactTypeId: varchar("contact_type_id"),
  // Relationship-specific job position, same semantics as employer_contacts.position.
  position: text("position"),
}, (table) => [
  foreignKey({
    name: "trust_provider_contacts_contact_type_id_options_trust_provider_",
    columns: [table.contactTypeId],
    foreignColumns: [optionsTrustProviderType.id],
  }).onDelete("set null"),
]);

export const insertTrustProviderContactSchema = createInsertSchema(trustProviderContacts).omit({ id: true });
export const insertTrustProviderSchema = createInsertSchema(trustProviders).omit({ id: true });
export const insertTrustProviderTypeSchema = createInsertSchema(optionsTrustProviderType).omit({ id: true });

export type InsertTrustProviderContact = z.infer<typeof insertTrustProviderContactSchema>;
export type TrustProviderContact = typeof trustProviderContacts.$inferSelect;
export type InsertTrustProvider = z.infer<typeof insertTrustProviderSchema>;
export type TrustProvider = typeof trustProviders.$inferSelect;
export type InsertTrustProviderType = z.infer<typeof insertTrustProviderTypeSchema>;
export type TrustProviderType = typeof optionsTrustProviderType.$inferSelect;
