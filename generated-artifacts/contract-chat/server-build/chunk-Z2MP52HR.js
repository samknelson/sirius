import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/schema/system/sftp-client-schema.ts
import { pgTable, varchar, boolean, text, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
var sftpClientDestinations, insertSftpClientDestinationSchema, baseConnectionFields, sftpConnectionSchema, ftpConnectionSchema, connectionDataSchema, PROTOCOL_DEFAULTS;
var init_sftp_client_schema = __esm({
  "shared/schema/system/sftp-client-schema.ts"() {
    sftpClientDestinations = pgTable("sftp_client_destinations", {
      id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
      siriusId: varchar("sirius_id").unique(),
      name: varchar("name").notNull(),
      active: boolean("active").notNull().default(true),
      description: text("description"),
      data: jsonb("data")
    });
    insertSftpClientDestinationSchema = createInsertSchema(sftpClientDestinations).omit({
      id: true
    });
    baseConnectionFields = {
      host: z.string().min(1, "Host is required"),
      port: z.number().int().min(1).max(65535),
      username: z.string().optional().default(""),
      homeDir: z.string().optional().default("")
    };
    sftpConnectionSchema = z.object({
      ...baseConnectionFields,
      protocol: z.literal("sftp"),
      password: z.string().optional().default(""),
      privateKey: z.string().optional().default(""),
      publicKey: z.string().optional().default(""),
      passphrase: z.string().optional().default("")
    });
    ftpConnectionSchema = z.object({
      ...baseConnectionFields,
      protocol: z.literal("ftp"),
      password: z.string().optional().default(""),
      tlsMode: z.enum(["none", "implicit", "explicit"]).optional().default("none")
    });
    connectionDataSchema = z.discriminatedUnion("protocol", [
      sftpConnectionSchema,
      ftpConnectionSchema
    ]);
    PROTOCOL_DEFAULTS = {
      sftp: { port: 22, label: "SFTP" },
      ftp: { port: 21, label: "FTP" }
    };
  }
});

export {
  sftpClientDestinations,
  insertSftpClientDestinationSchema,
  sftpConnectionSchema,
  ftpConnectionSchema,
  connectionDataSchema,
  PROTOCOL_DEFAULTS,
  init_sftp_client_schema
};
