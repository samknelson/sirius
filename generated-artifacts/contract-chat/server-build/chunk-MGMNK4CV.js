import {
  dispatchJobs,
  init_schema,
  init_schema11 as init_schema2,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/schema/sitespecific/t631/interviews-schema.ts
import { pgTable, pgEnum, varchar, jsonb, unique, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
var sitespecificT631JobInterviewStatus, sitespecificT631JobInterviews, insertSitespecificT631JobInterviewSchema;
var init_interviews_schema = __esm({
  "shared/schema/sitespecific/t631/interviews-schema.ts"() {
    init_schema2();
    init_schema();
    sitespecificT631JobInterviewStatus = pgEnum(
      "sitespecific_t631_job_interview_status",
      ["offered", "accepted", "declined", "passed", "failed"]
    );
    sitespecificT631JobInterviews = pgTable("sitespecific_t631_job_interviews", {
      id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
      workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      jobId: varchar("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      status: sitespecificT631JobInterviewStatus("status").notNull(),
      data: jsonb("data")
    }, (table) => [
      unique("st631_job_interviews_job_worker_unique").on(table.jobId, table.workerId),
      index("idx_st631_job_interviews_worker_id").on(table.workerId)
    ]);
    insertSitespecificT631JobInterviewSchema = createInsertSchema(sitespecificT631JobInterviews).omit({
      id: true
    });
  }
});

export {
  sitespecificT631JobInterviewStatus,
  sitespecificT631JobInterviews,
  insertSitespecificT631JobInterviewSchema,
  init_interviews_schema
};
