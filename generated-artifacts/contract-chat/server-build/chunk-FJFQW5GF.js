import {
  init_delivery_fields,
  isSafeRelativePath
} from "./chunk-YNIAVKDD.js";
import {
  PROTOCOL_DEFAULTS,
  connectionDataSchema,
  ftpConnectionSchema,
  init_sftp_client_schema,
  insertSftpClientDestinationSchema,
  sftpClientDestinations,
  sftpConnectionSchema
} from "./chunk-Z2MP52HR.js";
import {
  formatSSN,
  init_ssn,
  parseSSN,
  validateSSN
} from "./chunk-6SNW5URQ.js";
import {
  init_schema,
  insertFreemanCrewleadSchema,
  sitespecificFreemanCrewleads
} from "./chunk-PQQP2OFH.js";
import {
  init_edls_migrate_schema,
  insertFreemanEdlsMigrateSchema,
  sitespecificFreemanEdlsMigrate
} from "./chunk-H7IBZGHH.js";
import {
  __esm,
  __export
} from "./chunk-R4ZCV5SP.js";

// shared/utils/date.ts
function formatDurationMs(ms) {
  const totalMinutes = Math.max(0, Math.floor(ms / 6e4));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor(totalMinutes % (60 * 24) / 60);
  const mins = totalMinutes % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return parts.join(" ");
}
function formatDurationBetween(start, end) {
  const s = typeof start === "string" ? new Date(start) : start;
  const e = end == null ? /* @__PURE__ */ new Date() : typeof end === "string" ? new Date(end) : end;
  const ms = e.getTime() - s.getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  return formatDurationMs(ms);
}
function isValidYmd(value) {
  return typeof value === "string" && YMD_REGEX.test(value);
}
function toYmd(value) {
  if (value === null || value === void 0) return null;
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : dateToYmd(value);
  }
  const head = value.slice(0, 10);
  if (isValidYmd(head)) return head;
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : dateToYmd(parsed);
}
function parseYmdParts(ymd) {
  const [year, month, day] = ymd.split("-").map(Number);
  return { year, month, day };
}
function getTodayYmd() {
  const now = /* @__PURE__ */ new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function getDayOfWeekFromYmd(year, month, day) {
  const m = month < 3 ? month + 12 : month;
  const y = month < 3 ? year - 1 : year;
  const k = y % 100;
  const j = Math.floor(y / 100);
  const h = (day + Math.floor(13 * (m + 1) / 5) + k + Math.floor(k / 4) + Math.floor(j / 4) - 2 * j) % 7;
  return (h + 6) % 7;
}
function formatYmd(ymd, formatStr = "long") {
  if (!isValidYmd(ymd)) return ymd;
  const [year, month, day] = ymd.split("-").map(Number);
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ];
  const monthsShort = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ];
  const weekdaysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayOfWeek = getDayOfWeekFromYmd(year, month, day);
  switch (formatStr) {
    case "short":
      return `${monthsShort[month - 1]} ${day}, ${year}`;
    case "weekday-long":
      return `${weekdaysShort[dayOfWeek]}, ${months[month - 1]} ${day}, ${year}`;
    case "weekday-short":
      return `${weekdaysShort[dayOfWeek]}, ${monthsShort[month - 1]} ${day}, ${year}`;
    case "full-weekday-short-month":
      return `${weekdays[dayOfWeek]}, ${monthsShort[month - 1]} ${day}, ${year}`;
    case "long":
    default:
      return `${months[month - 1]} ${day}, ${year}`;
  }
}
function compareYmd(a, b) {
  return a.localeCompare(b);
}
function isYmdBefore(a, b) {
  return compareYmd(a, b) < 0;
}
function isYmdAfter(a, b) {
  return compareYmd(a, b) > 0;
}
function ymdToLocalDate(ymd) {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function ymdToDateForPicker(ymd) {
  return ymdToLocalDate(ymd);
}
function addDaysYmd(ymd, days) {
  const [year, month, day] = ymd.split("-").map(Number);
  const d = new Date(year, month - 1, day + days);
  return dateToYmd(d);
}
function dateToYmd(date15) {
  return `${date15.getFullYear()}-${String(date15.getMonth() + 1).padStart(2, "0")}-${String(date15.getDate()).padStart(2, "0")}`;
}
function normalizeToDateOnly(date15) {
  if (date15 == null) return null;
  const d = typeof date15 === "string" ? new Date(date15) : new Date(date15);
  d.setHours(0, 0, 0, 0);
  return d;
}
function getTodayDateOnly() {
  const today = /* @__PURE__ */ new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}
var YMD_REGEX;
var init_date = __esm({
  "shared/utils/date.ts"() {
    "use strict";
    YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  }
});

// shared/schema/system/processes-schema.ts
import { sql } from "drizzle-orm";
import { pgTable, uuid, text, jsonb, timestamp, index } from "drizzle-orm/pg-core";
var processes;
var init_processes_schema = __esm({
  "shared/schema/system/processes-schema.ts"() {
    "use strict";
    processes = pgTable("processes", {
      id: uuid("id").primaryKey(),
      name: text("name"),
      roles: text("roles").array().notNull(),
      data: jsonb("data").$type().notNull().default({}),
      startedTs: timestamp("started_ts", { withTimezone: true }).notNull(),
      updatedTs: timestamp("updated_ts", { withTimezone: true }).notNull(),
      endedTs: timestamp("ended_ts", { withTimezone: true })
    }, (t) => [
      index("processes_active_start_idx").on(t.startedTs, t.id).where(sql`${t.endedTs} IS NULL`),
      index("processes_expiry_idx").on(sql`COALESCE(${t.endedTs}, ${t.updatedTs})`)
    ]);
  }
});

// shared/schema/system/semaphores-schema.ts
import { sql as sql2 } from "drizzle-orm";
import { pgTable as pgTable2, text as text2, uuid as uuid2, timestamp as timestamp2, check } from "drizzle-orm/pg-core";
var semaphores;
var init_semaphores_schema = __esm({
  "shared/schema/system/semaphores-schema.ts"() {
    "use strict";
    semaphores = pgTable2("semaphores", {
      key: text2("key").primaryKey(),
      ownerProcessId: uuid2("owner_process_id"),
      ownershipToken: uuid2("ownership_token"),
      expiresAt: timestamp2("expires_at", { withTimezone: true })
    }, (t) => [
      check("semaphores_ownership_complete", sql2`
    (${t.ownerProcessId} IS NULL AND ${t.ownershipToken} IS NULL AND ${t.expiresAt} IS NULL)
    OR (${t.ownerProcessId} IS NOT NULL AND ${t.ownershipToken} IS NOT NULL AND ${t.expiresAt} IS NOT NULL)
  `)
    ]);
  }
});

// shared/schema/dispatch/fore-schema.ts
import { pgTable as pgTable3, varchar, jsonb as jsonb2, unique } from "drizzle-orm/pg-core";
import { sql as sql3 } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
var dispatchJobFore, insertDispatchJobForeSchema;
var init_fore_schema = __esm({
  "shared/schema/dispatch/fore-schema.ts"() {
    init_schema22();
    init_schema23();
    dispatchJobFore = pgTable3("dispatch_job_fore", {
      id: varchar("id").primaryKey().default(sql3`gen_random_uuid()`),
      jobId: varchar("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      data: jsonb2("data")
    }, (table) => [
      unique("dispatch_job_fore_job_id_worker_id_unique").on(table.jobId, table.workerId)
    ]);
    insertDispatchJobForeSchema = createInsertSchema(dispatchJobFore).omit({
      id: true
    });
  }
});

// shared/schema/facility/schema.ts
import { pgTable as pgTable4, text as text3, varchar as varchar2, jsonb as jsonb3 } from "drizzle-orm/pg-core";
import { sql as sql4 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema2 } from "drizzle-zod";
import { z } from "zod";
var facilities, insertFacilitySchema;
var init_schema2 = __esm({
  "shared/schema/facility/schema.ts"() {
    "use strict";
    init_schema22();
    facilities = pgTable4("facilities", {
      id: varchar2("id").primaryKey().default(sql4`gen_random_uuid()`),
      name: text3("name").notNull(),
      siriusId: text3("sirius_id").unique(),
      contactId: varchar2("contact_id").notNull().references(() => contacts.id, { onDelete: "restrict" }),
      data: jsonb3("data")
    });
    insertFacilitySchema = createInsertSchema2(facilities).omit({
      id: true
    }).extend({
      siriusId: z.string().nullish(),
      data: z.any().nullish()
    });
  }
});

// shared/schema/dispatch/facility-schema.ts
import { pgTable as pgTable5, varchar as varchar3, jsonb as jsonb4, unique as unique2 } from "drizzle-orm/pg-core";
import { sql as sql5 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema3 } from "drizzle-zod";
var dispatchJobFacility, insertDispatchJobFacilitySchema;
var init_facility_schema = __esm({
  "shared/schema/dispatch/facility-schema.ts"() {
    "use strict";
    init_schema2();
    init_schema23();
    dispatchJobFacility = pgTable5("dispatch_job_facility", {
      id: varchar3("id").primaryKey().default(sql5`gen_random_uuid()`),
      jobId: varchar3("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      facilityId: varchar3("facility_id").notNull().references(() => facilities.id, { onDelete: "cascade" }),
      data: jsonb4("data")
    }, (table) => [
      unique2("dispatch_job_facility_job_id_facility_id_unique").on(table.jobId, table.facilityId)
    ]);
    insertDispatchJobFacilitySchema = createInsertSchema3(dispatchJobFacility).omit({
      id: true
    });
  }
});

// shared/schema/dispatch/bullpen-schema.ts
import { pgTable as pgTable6, varchar as varchar4, jsonb as jsonb5, unique as unique3 } from "drizzle-orm/pg-core";
import { sql as sql6 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema4 } from "drizzle-zod";
var dispatchJobEvent, insertDispatchJobEventSchema;
var init_bullpen_schema = __esm({
  "shared/schema/dispatch/bullpen-schema.ts"() {
    "use strict";
    init_schema22();
    init_schema23();
    dispatchJobEvent = pgTable6("dispatch_job_event", {
      id: varchar4("id").primaryKey().default(sql6`gen_random_uuid()`),
      denormId: varchar4("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      jobId: varchar4("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      eventId: varchar4("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
      data: jsonb5("data")
    }, (table) => [
      unique3("dispatch_job_event_job_id_unique").on(table.jobId)
    ]);
    insertDispatchJobEventSchema = createInsertSchema4(dispatchJobEvent).omit({
      id: true
    });
  }
});

// shared/schema/dispatch/department-schema.ts
import { pgTable as pgTable7, varchar as varchar5, jsonb as jsonb6, unique as unique4, foreignKey } from "drizzle-orm/pg-core";
import { sql as sql7 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema5 } from "drizzle-zod";
import { z as z2 } from "zod";
var workerDispatchDepartmentPreferenceEnum, workerDispatchDepartment, insertWorkerDispatchDepartmentSchema, dispatchJobDepartment, insertDispatchJobDepartmentSchema;
var init_department_schema = __esm({
  "shared/schema/dispatch/department-schema.ts"() {
    "use strict";
    init_schema22();
    init_schema23();
    workerDispatchDepartmentPreferenceEnum = ["include", "exclude"];
    workerDispatchDepartment = pgTable7("worker_dispatch_department", {
      id: varchar5("id").primaryKey().default(sql7`gen_random_uuid()`),
      workerId: varchar5("worker_id").notNull(),
      departmentId: varchar5("department_id").notNull(),
      preference: varchar5("preference").notNull(),
      data: jsonb6("data")
    }, (table) => [
      foreignKey({
        name: "worker_dispatch_department_worker_id_fk",
        columns: [table.workerId],
        foreignColumns: [workers.id]
      }).onDelete("cascade"),
      foreignKey({
        name: "worker_dispatch_department_department_id_fk",
        columns: [table.departmentId],
        foreignColumns: [optionsDepartment.id]
      }).onDelete("cascade"),
      unique4("worker_dispatch_department_worker_id_department_id_unique").on(table.workerId, table.departmentId)
    ]);
    insertWorkerDispatchDepartmentSchema = createInsertSchema5(workerDispatchDepartment).omit({
      id: true
    }).extend({
      preference: z2.enum(workerDispatchDepartmentPreferenceEnum)
    });
    dispatchJobDepartment = pgTable7("dispatch_job_department", {
      id: varchar5("id").primaryKey().default(sql7`gen_random_uuid()`),
      jobId: varchar5("job_id").notNull(),
      departmentId: varchar5("department_id").notNull(),
      data: jsonb6("data")
    }, (table) => [
      foreignKey({
        name: "dispatch_job_department_job_id_fk",
        columns: [table.jobId],
        foreignColumns: [dispatchJobs.id]
      }).onDelete("cascade"),
      foreignKey({
        name: "dispatch_job_department_department_id_fk",
        columns: [table.departmentId],
        foreignColumns: [optionsDepartment.id]
      }).onDelete("cascade"),
      unique4("dispatch_job_department_job_id_unique").on(table.jobId)
    ]);
    insertDispatchJobDepartmentSchema = createInsertSchema5(dispatchJobDepartment).omit({
      id: true
    });
  }
});

// shared/schema/dispatch/dnc-schema.ts
import { pgTable as pgTable8, text as text4, varchar as varchar6, jsonb as jsonb7, unique as unique5 } from "drizzle-orm/pg-core";
import { sql as sql8 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema6 } from "drizzle-zod";
import { z as z3 } from "zod";
var dispatchWorkerDncTypeEnum, workerDispatchDnc, insertWorkerDispatchDncSchema;
var init_dnc_schema = __esm({
  "shared/schema/dispatch/dnc-schema.ts"() {
    "use strict";
    init_schema22();
    dispatchWorkerDncTypeEnum = ["employer", "worker"];
    workerDispatchDnc = pgTable8("worker_dispatch_dnc", {
      id: varchar6("id").primaryKey().default(sql8`gen_random_uuid()`),
      workerId: varchar6("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar6("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      type: varchar6("type").notNull(),
      data: jsonb7("data"),
      message: text4("message")
    }, (table) => ({
      workerEmployerTypeUnique: unique5().on(table.workerId, table.employerId, table.type)
    }));
    insertWorkerDispatchDncSchema = createInsertSchema6(workerDispatchDnc).omit({
      id: true
    }).extend({
      type: z3.enum(dispatchWorkerDncTypeEnum)
    });
  }
});

// shared/schema/dispatch/hfe-schema.ts
import { pgTable as pgTable9, varchar as varchar7, date, unique as unique6 } from "drizzle-orm/pg-core";
import { sql as sql9 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema7 } from "drizzle-zod";
import { z as z4 } from "zod";
var workerDispatchHfe, insertWorkerDispatchHfeSchema;
var init_hfe_schema = __esm({
  "shared/schema/dispatch/hfe-schema.ts"() {
    "use strict";
    init_schema22();
    workerDispatchHfe = pgTable9("worker_dispatch_hfe", {
      id: varchar7("id").primaryKey().default(sql9`gen_random_uuid()`),
      workerId: varchar7("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar7("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      holdUntil: date("hold_until").notNull()
    }, (table) => [
      unique6("worker_dispatch_hfe_worker_employer_unique").on(table.workerId, table.employerId)
    ]);
    insertWorkerDispatchHfeSchema = createInsertSchema7(workerDispatchHfe).omit({
      id: true
    }).extend({
      holdUntil: z4.string().min(1, "Hold until date is required").refine((val) => {
        const date15 = new Date(val);
        const today = /* @__PURE__ */ new Date();
        today.setHours(0, 0, 0, 0);
        return date15 > today;
      }, { message: "Hold until date must be in the future" })
    });
  }
});

// shared/schema/dispatch/asi-schema.ts
import { pgTable as pgTable10, varchar as varchar8, boolean, jsonb as jsonb8 } from "drizzle-orm/pg-core";
import { sql as sql10 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema8 } from "drizzle-zod";
var workerDispatchAsi, insertWorkerDispatchAsiSchema;
var init_asi_schema = __esm({
  "shared/schema/dispatch/asi-schema.ts"() {
    "use strict";
    init_schema22();
    workerDispatchAsi = pgTable10("worker_dispatch_asi", {
      id: varchar8("id").primaryKey().default(sql10`gen_random_uuid()`),
      workerId: varchar8("worker_id").notNull().unique().references(() => workers.id, { onDelete: "cascade" }),
      asi: boolean("asi").notNull(),
      data: jsonb8("data")
    });
    insertWorkerDispatchAsiSchema = createInsertSchema8(workerDispatchAsi).omit({
      id: true
    });
  }
});

// shared/schema/dispatch/eba-schema.ts
import { pgTable as pgTable11, varchar as varchar9, date as date2, jsonb as jsonb9, unique as unique7 } from "drizzle-orm/pg-core";
import { sql as sql11 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema9 } from "drizzle-zod";
var workerDispatchEba, insertWorkerDispatchEbaSchema;
var init_eba_schema = __esm({
  "shared/schema/dispatch/eba-schema.ts"() {
    "use strict";
    init_schema22();
    workerDispatchEba = pgTable11("worker_dispatch_eba", {
      id: varchar9("id").primaryKey().default(sql11`gen_random_uuid()`),
      workerId: varchar9("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      ymd: date2("ymd").notNull(),
      data: jsonb9("data")
    }, (table) => [
      unique7("worker_dispatch_eba_worker_ymd_unique").on(table.workerId, table.ymd)
    ]);
    insertWorkerDispatchEbaSchema = createInsertSchema9(workerDispatchEba).omit({
      id: true
    });
  }
});

// shared/schema/dispatch/job-group-schema.ts
import { pgTable as pgTable12, text as text5, varchar as varchar10, jsonb as jsonb10, date as date3 } from "drizzle-orm/pg-core";
import { sql as sql12 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema10 } from "drizzle-zod";
import { z as z5 } from "zod";
var dispatchJobGroups, insertDispatchJobGroupSchema;
var init_job_group_schema = __esm({
  "shared/schema/dispatch/job-group-schema.ts"() {
    "use strict";
    dispatchJobGroups = pgTable12("dispatch_job_group", {
      id: varchar10("id").primaryKey().default(sql12`gen_random_uuid()`),
      name: text5("name").notNull(),
      startYmd: date3("start_ymd").notNull(),
      endYmd: date3("end_ymd").notNull(),
      data: jsonb10("data"),
      siriusId: text5("sirius_id").unique()
    });
    insertDispatchJobGroupSchema = createInsertSchema10(dispatchJobGroups).omit({
      id: true
    }).extend({
      startYmd: z5.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD format"),
      endYmd: z5.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD format"),
      siriusId: z5.string().nullish()
    });
  }
});

// shared/schema/dispatch/eligibility-config.ts
import { z as z6 } from "zod";
var eligibilityPluginConfigSchema, jobTypeEligibilitySchema, jobTypePrimarySettingEnum, jobTypeBullpenEnum;
var init_eligibility_config = __esm({
  "shared/schema/dispatch/eligibility-config.ts"() {
    "use strict";
    eligibilityPluginConfigSchema = z6.object({
      pluginId: z6.string(),
      enabled: z6.boolean().default(true),
      config: z6.record(z6.unknown()).default({})
    });
    jobTypeEligibilitySchema = z6.object({
      eligibility: z6.array(eligibilityPluginConfigSchema).default([])
    });
    jobTypePrimarySettingEnum = ["primary", "both", "secondary"];
    jobTypeBullpenEnum = ["none", "host", "shared"];
  }
});

// shared/schema/webservices/schema.ts
import { sql as sql13 } from "drizzle-orm";
import { pgTable as pgTable13, pgEnum, text as text6, varchar as varchar11, boolean as boolean2, timestamp as timestamp3, integer, date as date4, index as index2, uniqueIndex, unique as unique8, jsonb as jsonb11 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema11 } from "drizzle-zod";
import { z as z7 } from "zod";
var wsClientStatusEnum, wsClients, insertWsClientSchema, wsClientGrants, insertWsClientGrantSchema, wsClientCredentials, insertWsClientCredentialSchema, wsClientIpRules, insertWsClientIpRuleSchema, wsStats, insertWsStatsSchema;
var init_schema3 = __esm({
  "shared/schema/webservices/schema.ts"() {
    "use strict";
    init_schema22();
    init_date();
    wsClientStatusEnum = pgEnum("ws_client_status", [
      "active",
      "suspended",
      "revoked"
    ]);
    wsClients = pgTable13("ws_clients", {
      id: varchar11("id").primaryKey().default(sql13`gen_random_uuid()`),
      name: varchar11("name", { length: 100 }).notNull(),
      description: text6("description"),
      status: wsClientStatusEnum("status").default("active").notNull(),
      ipAllowlistEnabled: boolean2("ip_allowlist_enabled").default(false).notNull(),
      data: jsonb11("data").$type().notNull().default(sql13`'{}'::jsonb`)
    }, (table) => ({
      statusIdx: index2("ws_clients_status_idx").on(table.status)
    }));
    insertWsClientSchema = createInsertSchema11(wsClients, {
      name: z7.string().min(1).max(100),
      description: z7.string().optional().nullable(),
      data: z7.record(z7.unknown()).optional()
    }).omit({
      id: true
    });
    wsClientGrants = pgTable13("ws_client_grants", {
      id: varchar11("id").primaryKey().default(sql13`gen_random_uuid()`),
      clientId: varchar11("client_id").notNull().references(() => wsClients.id, { onDelete: "cascade" }),
      configId: varchar11("config_id").notNull().references(() => pluginConfigs.id, { onDelete: "cascade" })
    }, (table) => ({
      clientIdIdx: index2("ws_client_grants_client_id_idx").on(table.clientId),
      configIdIdx: index2("ws_client_grants_config_id_idx").on(table.configId),
      // Named UNIQUE CONSTRAINT (not a unique index) so the startup drift gate
      // sees the same object the migration creates.
      clientConfigUnique: unique8("ws_client_grants_client_config_unique").on(table.clientId, table.configId)
    }));
    insertWsClientGrantSchema = createInsertSchema11(wsClientGrants, {
      clientId: z7.string().min(1),
      configId: z7.string().min(1)
    }).omit({
      id: true
    });
    wsClientCredentials = pgTable13("ws_client_credentials", {
      id: varchar11("id").primaryKey().default(sql13`gen_random_uuid()`),
      clientId: varchar11("client_id").notNull().references(() => wsClients.id, { onDelete: "cascade" }),
      clientKey: varchar11("client_key", { length: 64 }).notNull().unique(),
      secretHash: varchar11("secret_hash", { length: 255 }).notNull(),
      label: varchar11("label", { length: 100 }),
      isActive: boolean2("is_active").default(true).notNull(),
      expiresAt: timestamp3("expires_at"),
      lastUsedAt: timestamp3("last_used_at")
    }, (table) => ({
      clientIdIdx: index2("ws_client_credentials_client_id_idx").on(table.clientId),
      clientKeyIdx: uniqueIndex("ws_client_credentials_client_key_idx").on(table.clientKey),
      isActiveIdx: index2("ws_client_credentials_is_active_idx").on(table.isActive)
    }));
    insertWsClientCredentialSchema = createInsertSchema11(wsClientCredentials, {
      clientId: z7.string().min(1),
      clientKey: z7.string().min(1).max(64),
      secretHash: z7.string().min(1).max(255),
      label: z7.string().max(100).optional().nullable()
    }).omit({
      id: true,
      lastUsedAt: true
    });
    wsClientIpRules = pgTable13("ws_client_ip_rules", {
      id: varchar11("id").primaryKey().default(sql13`gen_random_uuid()`),
      clientId: varchar11("client_id").notNull().references(() => wsClients.id, { onDelete: "cascade" }),
      ipAddress: varchar11("ip_address", { length: 45 }).notNull(),
      description: text6("description"),
      isActive: boolean2("is_active").default(true).notNull()
    }, (table) => ({
      clientIdIdx: index2("ws_client_ip_rules_client_id_idx").on(table.clientId),
      clientIpIdx: uniqueIndex("ws_client_ip_rules_client_ip_idx").on(table.clientId, table.ipAddress)
    }));
    insertWsClientIpRuleSchema = createInsertSchema11(wsClientIpRules, {
      clientId: z7.string().min(1),
      ipAddress: z7.string().min(1).max(45),
      description: z7.string().optional().nullable()
    }).omit({
      id: true
    });
    wsStats = pgTable13("ws_stats", {
      id: varchar11("id").primaryKey().default(sql13`gen_random_uuid()`),
      pluginId: varchar11("plugin_id", { length: 64 }).notNull(),
      clientId: varchar11("client_id").notNull().references(() => wsClients.id, { onDelete: "cascade" }),
      operation: varchar11("operation", { length: 64 }).notNull(),
      ymd: date4("ymd").notNull(),
      calls: integer("calls").notNull().default(0)
    }, (table) => ({
      // Named UNIQUE CONSTRAINT (not a unique index) so the startup drift gate
      // sees the same object the migration creates. It is also the conflict target
      // of the insert-or-increment, which is what stops concurrent calls losing
      // counts. No further indexes: the row count is bounded by clients times
      // operations times days, so a filtered read scans a small table.
      dimensionsUnique: unique8("ws_stats_plugin_client_operation_ymd_uniq").on(
        table.pluginId,
        table.clientId,
        table.operation,
        table.ymd
      )
    }));
    insertWsStatsSchema = createInsertSchema11(wsStats, {
      pluginId: z7.string().min(1).max(64),
      clientId: z7.string().min(1),
      operation: z7.string().min(1).max(64),
      ymd: z7.string().refine(isValidYmd, { message: "Expected a YYYY-MM-DD day" }),
      calls: z7.number().int().min(0)
    }).omit({
      id: true
    });
  }
});

// shared/schema/webclient/schema.ts
import { sql as sql14 } from "drizzle-orm";
import { pgTable as pgTable14, pgEnum as pgEnum2, text as text7, varchar as varchar12, jsonb as jsonb12, timestamp as timestamp4, integer as integer2, date as date5, index as index3, unique as unique9, foreignKey as foreignKey2 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema12 } from "drizzle-zod";
import { z as z8 } from "zod";
var wcCacheOutcomeEnum, wcCache, wcStats, insertWcStatsSchema, insertWcCacheSchema;
var init_schema4 = __esm({
  "shared/schema/webclient/schema.ts"() {
    "use strict";
    init_schema22();
    init_date();
    wcCacheOutcomeEnum = pgEnum2("wc_cache_outcome", ["success", "failure"]);
    wcCache = pgTable14("wc_cache", {
      id: varchar12("id").primaryKey().default(sql14`gen_random_uuid()`),
      service: varchar12("service", { length: 64 }).notNull(),
      configurationId: varchar12("configuration_id"),
      requestType: varchar12("request_type", { length: 64 }).notNull(),
      requestKey: text7("request_key").notNull(),
      requestKeyHash: varchar12("request_key_hash", { length: 64 }).notNull(),
      outcome: wcCacheOutcomeEnum("outcome").notNull(),
      response: jsonb12("response"),
      fetchedAt: timestamp4("fetched_at").notNull(),
      createdAt: timestamp4("created_at").default(sql14`now()`).notNull()
    }, (table) => ({
      // Named UNIQUE CONSTRAINT (not a unique index) so the startup drift gate
      // sees the same object the migration creates.
      requestUnique: unique9("wc_cache_type_key_hash_uniq").on(
        table.requestType,
        table.requestKeyHash
      ),
      configurationFk: foreignKey2({
        name: "wc_cache_configuration_id_fkey",
        columns: [table.configurationId],
        foreignColumns: [pluginConfigsWcVendors.id]
      }).onDelete("set null"),
      // The sweep's access pattern: everything of one request type older than a
      // cutoff. The unique constraint's index already serves point lookups.
      sweepIdx: index3("wc_cache_sweep_idx").on(table.requestType, table.fetchedAt)
    }));
    wcStats = pgTable14("wc_stats", {
      id: varchar12("id").primaryKey().default(sql14`gen_random_uuid()`),
      service: varchar12("service", { length: 64 }).notNull(),
      requestType: varchar12("request_type", { length: 64 }).notNull(),
      configurationId: varchar12("configuration_id"),
      ymd: date5("ymd").notNull(),
      calls: integer2("calls").notNull().default(0)
    }, (table) => ({
      // Named UNIQUE CONSTRAINT (not a unique index) so the startup drift gate
      // sees the same object the migration creates. It is also the conflict target
      // of the insert-or-increment, which is what stops concurrent calls losing
      // counts.
      ymdUnique: unique9("wc_stats_service_type_configuration_ymd_uniq").on(
        table.service,
        table.requestType,
        table.configurationId,
        table.ymd
      ).nullsNotDistinct(),
      configurationFk: foreignKey2({
        name: "wc_stats_configuration_id_fkey",
        columns: [table.configurationId],
        foreignColumns: [pluginConfigsWcVendors.id]
      }).onDelete("set null")
    }));
    insertWcStatsSchema = createInsertSchema12(wcStats, {
      service: z8.string().min(1).max(64),
      requestType: z8.string().min(1).max(64),
      ymd: z8.string().refine(isValidYmd, { message: "Expected a YYYY-MM-DD day" }),
      calls: z8.number().int().min(0)
    }).omit({
      id: true
    });
    insertWcCacheSchema = createInsertSchema12(wcCache, {
      service: z8.string().min(1).max(64),
      requestType: z8.string().min(1).max(64),
      requestKey: z8.string().min(1),
      requestKeyHash: z8.string().length(64)
    }).omit({
      id: true,
      createdAt: true
    });
  }
});

// shared/schema/cardcheck/schema.ts
import { pgTable as pgTable15, text as text8, timestamp as timestamp5, varchar as varchar13, jsonb as jsonb13, doublePrecision, pgEnum as pgEnum3 } from "drizzle-orm/pg-core";
import { sql as sql15 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema13 } from "drizzle-zod";
var cardcheckDefinitions, cardcheckStatusEnum, cardchecks, insertCardcheckDefinitionSchema, insertCardcheckSchema;
var init_schema5 = __esm({
  "shared/schema/cardcheck/schema.ts"() {
    "use strict";
    init_schema22();
    cardcheckDefinitions = pgTable15("cardcheck_definitions", {
      id: varchar13("id").primaryKey().default(sql15`gen_random_uuid()`),
      siriusId: varchar13("sirius_id").notNull().unique(),
      name: text8("name").notNull(),
      description: text8("description"),
      body: text8("body"),
      data: jsonb13("data")
    });
    cardcheckStatusEnum = pgEnum3("cardcheck_status", ["pending", "signed", "revoked"]);
    cardchecks = pgTable15("cardchecks", {
      id: varchar13("id").primaryKey().default(sql15`gen_random_uuid()`),
      workerId: varchar13("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      cardcheckDefinitionId: varchar13("cardcheck_definition_id").notNull().references(() => cardcheckDefinitions.id, { onDelete: "restrict" }),
      status: cardcheckStatusEnum("status").notNull().default("pending"),
      signedDate: timestamp5("signed_date"),
      rate: doublePrecision("rate"),
      data: jsonb13("data"),
      esigId: varchar13("esig_id").references(() => esigs.id, { onDelete: "set null" }),
      bargainingUnitId: varchar13("bargaining_unit_id").references(() => bargainingUnits.id, { onDelete: "set null" }),
      externalId: varchar13("external_id")
    });
    insertCardcheckDefinitionSchema = createInsertSchema13(cardcheckDefinitions).omit({
      id: true
    });
    insertCardcheckSchema = createInsertSchema13(cardchecks).omit({
      id: true
    });
  }
});

// shared/schema/worker/steward/schema.ts
import { foreignKey as foreignKey3, pgTable as pgTable16, varchar as varchar14, jsonb as jsonb14, unique as unique10 } from "drizzle-orm/pg-core";
import { sql as sql16 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema14 } from "drizzle-zod";
var workerStewardAssignments, insertWorkerStewardAssignmentSchema;
var init_schema6 = __esm({
  "shared/schema/worker/steward/schema.ts"() {
    "use strict";
    init_schema22();
    workerStewardAssignments = pgTable16("worker_steward_assignments", {
      id: varchar14("id").primaryKey().default(sql16`gen_random_uuid()`),
      workerId: varchar14("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar14("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      bargainingUnitId: varchar14("bargaining_unit_id").notNull(),
      data: jsonb14("data")
    }, (table) => ({
      // Explicit name, on purpose: the auto-generated name
      // "worker_steward_assignments_worker_id_employer_id_bargaining_unit_id_unique"
      // exceeds Postgres's 63-char identifier limit, so the live DB stores it
      // truncated. drizzle-kit push compares by full (untruncated) name and
      // false-positives an "add constraint" on every db-push preview run unless
      // the declared name matches what Postgres actually kept.
      uniqueWorkerEmployerBargainingUnit: unique10("worker_steward_assignments_worker_id_employer_id_bargaining_uni").on(table.workerId, table.employerId, table.bargainingUnitId),
      fkBargainingUnitId: foreignKey3({
        name: "worker_steward_assignments_bargaining_unit_id_bargaining_units_",
        columns: [table.bargainingUnitId],
        foreignColumns: [bargainingUnits.id]
      }).onDelete("cascade")
    }));
    insertWorkerStewardAssignmentSchema = createInsertSchema14(workerStewardAssignments).omit({
      id: true
    });
  }
});

// shared/schema/sitespecific/btu/schema.ts
import { foreignKey as foreignKey4, pgTable as pgTable17, text as text9, timestamp as timestamp6, varchar as varchar15, jsonb as jsonb15, unique as unique11 } from "drizzle-orm/pg-core";
import { sql as sql17 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema15 } from "drizzle-zod";
import { z as z9 } from "zod";
var sitespecificBtuCsg, insertBtuCsgSchema, btuTerritories, insertBtuTerritorySchema, sitespecificBtuEmployerMap, insertBtuEmployerMapSchema, btuTerritoryReps, insertBtuTerritoryRepSchema, btuTerritoryWorkers, insertBtuTerritoryWorkerSchema, sitespecificBtuSchoolTypes, insertBtuSchoolTypeSchema, sitespecificBtuRegions, insertBtuRegionSchema, sitespecificBtuSchoolAttributes, btuScheduleItemSchema, insertBtuSchoolAttributesSchema;
var init_schema7 = __esm({
  "shared/schema/sitespecific/btu/schema.ts"() {
    "use strict";
    init_schema22();
    sitespecificBtuCsg = pgTable17("sitespecific_btu_csg", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      workerId: varchar15("worker_id").references(() => workers.id, { onDelete: "set null" }),
      bpsId: text9("bps_id"),
      firstName: text9("first_name"),
      lastName: text9("last_name"),
      phone: text9("phone"),
      nonBpsEmail: text9("non_bps_email"),
      school: text9("school"),
      principalHeadmaster: text9("principal_headmaster"),
      role: text9("role"),
      typeOfClass: text9("type_of_class"),
      course: text9("course"),
      section: text9("section"),
      numberOfStudents: text9("number_of_students"),
      comments: text9("comments"),
      status: text9("status").default("pending").notNull(),
      adminNotes: text9("admin_notes"),
      createdAt: timestamp6("created_at").defaultNow().notNull(),
      updatedAt: timestamp6("updated_at").defaultNow().notNull()
    });
    insertBtuCsgSchema = createInsertSchema15(sitespecificBtuCsg).omit({
      id: true,
      createdAt: true,
      updatedAt: true
    });
    btuTerritories = pgTable17("btu_territories", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      siriusId: varchar15("sirius_id").unique().notNull(),
      name: text9("name").notNull(),
      data: jsonb15("data")
    });
    insertBtuTerritorySchema = createInsertSchema15(btuTerritories).omit({
      id: true
    });
    sitespecificBtuEmployerMap = pgTable17("sitespecific_btu_employer_map", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      departmentId: varchar15("department_id"),
      departmentTitle: varchar15("department_title"),
      locationId: varchar15("location_id"),
      locationTitle: varchar15("location_title"),
      jobCode: varchar15("job_code"),
      jobTitle: varchar15("job_title"),
      employerName: varchar15("employer_name"),
      secondaryEmployerName: varchar15("secondary_employer_name"),
      bargainingUnitId: varchar15("bargaining_unit_id"),
      employmentStatusId: varchar15("employment_status_id"),
      territoryId: varchar15("territory_id")
    }, (table) => [
      foreignKey4({
        name: "sitespecific_btu_employer_map_bargaining_unit_id_bargaining_uni",
        columns: [table.bargainingUnitId],
        foreignColumns: [bargainingUnits.id]
      }).onDelete("set null"),
      foreignKey4({
        name: "sitespecific_btu_employer_map_employment_status_id_options_empl",
        columns: [table.employmentStatusId],
        foreignColumns: [optionsEmploymentStatus.id]
      }).onDelete("set null"),
      foreignKey4({
        name: "sitespecific_btu_employer_map_territory_id_btu_territories_id_f",
        columns: [table.territoryId],
        foreignColumns: [btuTerritories.id]
      }).onDelete("set null")
    ]);
    insertBtuEmployerMapSchema = createInsertSchema15(sitespecificBtuEmployerMap).omit({
      id: true
    });
    btuTerritoryReps = pgTable17("btu_territory_reps", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      territoryId: varchar15("territory_id").notNull().references(() => btuTerritories.id, { onDelete: "cascade" }),
      contactId: varchar15("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      data: jsonb15("data")
    }, (table) => [
      unique11("btu_territory_reps_territory_contact_unique").on(table.territoryId, table.contactId)
    ]);
    insertBtuTerritoryRepSchema = createInsertSchema15(btuTerritoryReps).omit({
      id: true
    });
    btuTerritoryWorkers = pgTable17("btu_territory_workers", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      territoryId: varchar15("territory_id").notNull().references(() => btuTerritories.id, { onDelete: "cascade" }),
      workerId: varchar15("worker_id").notNull().unique().references(() => workers.id, { onDelete: "cascade" })
    });
    insertBtuTerritoryWorkerSchema = createInsertSchema15(btuTerritoryWorkers).omit({
      id: true
    });
    sitespecificBtuSchoolTypes = pgTable17("sitespecific_btu_school_types", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      siriusId: varchar15("sirius_id").unique().notNull(),
      name: text9("name").notNull(),
      description: text9("description"),
      data: jsonb15("data")
    });
    insertBtuSchoolTypeSchema = createInsertSchema15(sitespecificBtuSchoolTypes).omit({
      id: true
    });
    sitespecificBtuRegions = pgTable17("sitespecific_btu_regions", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      siriusId: varchar15("sirius_id").unique().notNull(),
      name: text9("name").notNull(),
      ssContactId: varchar15("ss_contact_id").references(() => contacts.id, { onDelete: "set null" }),
      asContactId: varchar15("as_contact_id").references(() => contacts.id, { onDelete: "set null" }),
      olContactId: varchar15("ol_contact_id").references(() => contacts.id, { onDelete: "set null" }),
      data: jsonb15("data")
    });
    insertBtuRegionSchema = createInsertSchema15(sitespecificBtuRegions).omit({
      id: true
    });
    sitespecificBtuSchoolAttributes = pgTable17("sitespecific_btu_school_attributes", {
      id: varchar15("id").primaryKey().default(sql17`gen_random_uuid()`),
      siriusId: varchar15("sirius_id").unique().notNull(),
      employerId: varchar15("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      schoolTypeIds: text9("school_type_ids").array(),
      schedules: jsonb15("schedules"),
      regionId: varchar15("region_id"),
      gradeStart: varchar15("grade_start", { length: 10 }),
      gradeEnd: varchar15("grade_end", { length: 10 })
    }, (table) => [
      foreignKey4({
        name: "sitespecific_btu_school_attributes_region_id_sitespecific_btu_r",
        columns: [table.regionId],
        foreignColumns: [sitespecificBtuRegions.id]
      }).onDelete("set null")
    ]);
    btuScheduleItemSchema = z9.object({
      label: z9.string(),
      startTime: z9.string(),
      endTime: z9.string(),
      note: z9.string().nullable().optional()
    });
    insertBtuSchoolAttributesSchema = createInsertSchema15(sitespecificBtuSchoolAttributes).omit({
      id: true
    }).extend({
      schoolTypeIds: z9.array(z9.string()).nullable().optional(),
      schedules: z9.array(btuScheduleItemSchema).nullable().optional(),
      regionId: z9.string().nullable().optional(),
      gradeStart: z9.string().nullable().optional(),
      gradeEnd: z9.string().nullable().optional()
    });
  }
});

// shared/schema/bulk/schema.ts
import { pgTable as pgTable18, varchar as varchar16, text as text10, timestamp as timestamp7, jsonb as jsonb16, boolean as boolean3, pgEnum as pgEnum4, unique as unique12 } from "drizzle-orm/pg-core";
import { sql as sql18 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema16 } from "drizzle-zod";
import { z as z10 } from "zod";
var bulkMediumEnum, bulkMessageStatusEnum, bulkMessages, bulkMessageDataSchema, insertBulkMessageSchema, bulkMessagesEmail, insertBulkMessagesEmailSchema, bulkMessagesSms, insertBulkMessagesSmsSchema, bulkMessagesPostal, insertBulkMessagesPostalSchema, bulkMessagesInapp, insertBulkMessagesInappSchema, bulkParticipantStatusEnum, bulkParticipants, insertBulkParticipantSchema;
var init_schema8 = __esm({
  "shared/schema/bulk/schema.ts"() {
    "use strict";
    init_schema22();
    init_delivery_fields();
    bulkMediumEnum = pgEnum4("bulk_medium", ["sms", "email", "inapp", "postal"]);
    bulkMessageStatusEnum = pgEnum4("bulk_message_status", ["draft", "queued", "sent"]);
    bulkMessages = pgTable18("bulk_messages", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      medium: text10("medium").array().notNull(),
      name: varchar16("name").notNull(),
      status: bulkMessageStatusEnum("status").notNull().default("draft"),
      sendDate: timestamp7("send_date"),
      data: jsonb16("data")
    });
    bulkMessageDataSchema = z10.object({
      tagIds: z10.array(z10.string()).optional(),
      offline: z10.boolean().optional()
    }).passthrough();
    insertBulkMessageSchema = createInsertSchema16(bulkMessages).omit({
      id: true
    }).extend({
      medium: z10.array(z10.enum(["sms", "email", "inapp", "postal"])).min(1).transform((arr) => [...new Set(arr)]),
      data: bulkMessageDataSchema.nullish()
    });
    bulkMessagesEmail = pgTable18("bulk_messages_email", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      bulkId: varchar16("bulk_id").notNull().references(() => bulkMessages.id, { onDelete: "cascade" }),
      fromAddress: text10("from_address"),
      fromName: varchar16("from_name"),
      replyTo: text10("reply_to"),
      subject: text10("subject"),
      // No plain-text column: the plain-text alternative part of an email is
      // DERIVED from the HTML body at send (see `deriveEmailPlainText`), per
      // recipient, so it is never authored and never stored.
      bodyHtml: text10("body_html"),
      data: jsonb16("data")
    });
    insertBulkMessagesEmailSchema = createInsertSchema16(bulkMessagesEmail).omit({
      id: true
    });
    bulkMessagesSms = pgTable18("bulk_messages_sms", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      bulkId: varchar16("bulk_id").notNull().references(() => bulkMessages.id, { onDelete: "cascade" }),
      body: text10("body"),
      data: jsonb16("data")
    });
    insertBulkMessagesSmsSchema = createInsertSchema16(bulkMessagesSms).omit({
      id: true
    });
    bulkMessagesPostal = pgTable18("bulk_messages_postal", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      bulkId: varchar16("bulk_id").notNull().references(() => bulkMessages.id, { onDelete: "cascade" }),
      fromName: varchar16("from_name"),
      fromCompany: varchar16("from_company"),
      fromAddressLine1: text10("from_address_line1"),
      fromAddressLine2: text10("from_address_line2"),
      fromCity: text10("from_city"),
      fromState: text10("from_state"),
      fromZip: text10("from_zip"),
      fromCountry: text10("from_country").default("US"),
      description: text10("description"),
      fileUrl: text10("file_url"),
      templateId: varchar16("template_id"),
      mergeVariables: jsonb16("merge_variables"),
      color: boolean3("color").default(false).notNull(),
      doubleSided: boolean3("double_sided").default(false).notNull(),
      mailType: varchar16("mail_type").default("usps_first_class").notNull(),
      data: jsonb16("data")
    });
    insertBulkMessagesPostalSchema = createInsertSchema16(bulkMessagesPostal).omit({
      id: true
    });
    bulkMessagesInapp = pgTable18("bulk_messages_inapp", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      bulkId: varchar16("bulk_id").notNull().references(() => bulkMessages.id, { onDelete: "cascade" }),
      title: varchar16("title", { length: 100 }),
      body: varchar16("body", { length: 500 }),
      linkUrl: varchar16("link_url", { length: 2048 }),
      linkLabel: varchar16("link_label", { length: 50 }),
      data: jsonb16("data")
    });
    insertBulkMessagesInappSchema = createInsertSchema16(bulkMessagesInapp).omit({
      id: true
    }).extend({
      // The same rule the event notifier enforces on its in-app link, for
      // the same reason: one bell opens both, and it hands the address to
      // the browser. A token may follow the leading "/" but may not
      // replace it — what the token RENDERS to is checked again at send,
      // where an unsafe link is dropped.
      linkUrl: z10.string().max(2048).refine((value) => value.trim() === "" || isSafeRelativePath(value.trim()), {
        message: 'Link URL must be a relative path starting with "/" (not "//" or an absolute URL)'
      }).nullable().optional()
    });
    bulkParticipantStatusEnum = pgEnum4("bulk_participant_status", ["pending", "send_failed", "see_comm"]);
    bulkParticipants = pgTable18("bulk_participants", {
      id: varchar16("id").primaryKey().default(sql18`gen_random_uuid()`),
      messageId: varchar16("message_id").notNull().references(() => bulkMessages.id, { onDelete: "cascade" }),
      contactId: varchar16("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      medium: varchar16("medium").notNull(),
      commId: varchar16("comm_id").references(() => comm.id, { onDelete: "set null" }),
      status: bulkParticipantStatusEnum("status").notNull().default("pending"),
      message: text10("message"),
      data: jsonb16("data")
    }, (table) => [
      unique12("bulk_participants_msg_contact_medium").on(table.messageId, table.contactId, table.medium)
    ]);
    insertBulkParticipantSchema = createInsertSchema16(bulkParticipants).omit({
      id: true
    });
  }
});

// shared/schema/employer/company-schema.ts
import { pgTable as pgTable19, text as text11, varchar as varchar17, jsonb as jsonb17 } from "drizzle-orm/pg-core";
import { sql as sql19 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema17 } from "drizzle-zod";
var companies, employerCompanies, insertCompanySchema, insertEmployerCompanySchema;
var init_company_schema = __esm({
  "shared/schema/employer/company-schema.ts"() {
    "use strict";
    init_schema22();
    companies = pgTable19("companies", {
      id: varchar17("id").primaryKey().default(sql19`gen_random_uuid()`),
      name: text11("name").notNull(),
      siriusId: text11("sirius_id").unique().notNull(),
      description: text11("description"),
      data: jsonb17("data")
    });
    employerCompanies = pgTable19("employer_companies", {
      id: varchar17("id").primaryKey().default(sql19`gen_random_uuid()`),
      employerId: varchar17("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }).unique(),
      companyId: varchar17("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
      data: jsonb17("data")
    });
    insertCompanySchema = createInsertSchema17(companies).omit({
      id: true
    });
    insertEmployerCompanySchema = createInsertSchema17(employerCompanies).omit({
      id: true
    });
  }
});

// shared/schema/ledger/payment-batch/schema.ts
import { foreignKey as foreignKey5, pgTable as pgTable20, varchar as varchar18, text as text12, jsonb as jsonb18, numeric, integer as integer3 } from "drizzle-orm/pg-core";
import { sql as sql20 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema18 } from "drizzle-zod";
var ledgerPaymentBatches, insertLedgerPaymentBatchSchema, ledgerPaymentBatchAssignments, insertLedgerPaymentBatchAssignmentSchema;
var init_schema9 = __esm({
  "shared/schema/ledger/payment-batch/schema.ts"() {
    "use strict";
    init_schema22();
    ledgerPaymentBatches = pgTable20("ledger_payment_batches", {
      id: varchar18("id").primaryKey().default(sql20`gen_random_uuid()`),
      name: text12("name").notNull(),
      accountId: varchar18("account_id").notNull().references(() => ledgerAccounts.id, { onDelete: "restrict" }),
      batchTotal: numeric("batch_total", { precision: 12, scale: 2 }),
      expectedPaymentCount: integer3("expected_payment_count"),
      attachmentFileId: varchar18("attachment_file_id").references(() => files.id, { onDelete: "set null" }),
      data: jsonb18("data")
    });
    insertLedgerPaymentBatchSchema = createInsertSchema18(ledgerPaymentBatches).omit({
      id: true
    });
    ledgerPaymentBatchAssignments = pgTable20("ledger_payment_batch_assignments", {
      id: varchar18("id").primaryKey().default(sql20`gen_random_uuid()`),
      batchId: varchar18("batch_id").notNull(),
      paymentId: varchar18("payment_id").notNull().unique(),
      data: jsonb18("data")
    }, (table) => [
      foreignKey5({
        name: "ledger_payment_batch_assignments_batch_id_ledger_payment_batche",
        columns: [table.batchId],
        foreignColumns: [ledgerPaymentBatches.id]
      }).onDelete("cascade"),
      foreignKey5({
        name: "ledger_payment_batch_assignments_payment_id_ledger_payments_id_",
        columns: [table.paymentId],
        foreignColumns: [ledgerPayments.id]
      }).onDelete("restrict")
    ]);
    insertLedgerPaymentBatchAssignmentSchema = createInsertSchema18(ledgerPaymentBatchAssignments).omit({
      id: true
    });
  }
});

// shared/schema/system/session-history-schema.ts
import { sql as sql21 } from "drizzle-orm";
import { pgTable as pgTable21, varchar as varchar19, timestamp as timestamp8, jsonb as jsonb19, uuid as uuid3 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema19 } from "drizzle-zod";
var sessionHistory, insertSessionHistorySchema;
var init_session_history_schema = __esm({
  "shared/schema/system/session-history-schema.ts"() {
    "use strict";
    init_schema22();
    sessionHistory = pgTable21("session_history", {
      id: varchar19("id").primaryKey().default(sql21`gen_random_uuid()`),
      // History survives logout/expiry; sid is deliberately not a live-session FK.
      sid: varchar19("sid").notNull(),
      // Only user-associated observations are retained; user deletion cascades.
      userId: varchar19("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
      ip: varchar19("ip", { length: 45 }),
      // Verified browser-profile label only; neither a credential nor a device FK.
      deviceId: uuid3("device_id"),
      timestamp: timestamp8("timestamp").notNull().default(sql21`now()`),
      data: jsonb19("data")
    });
    insertSessionHistorySchema = createInsertSchema19(sessionHistory).omit({
      id: true
    });
  }
});

// shared/schema/trust/provider-edi-schema.ts
import { foreignKey as foreignKey6, pgTable as pgTable22, varchar as varchar20 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema20 } from "drizzle-zod";
var pluginConfigsTrustProviderEdi, insertPluginConfigTrustProviderEdiSchema;
var init_provider_edi_schema = __esm({
  "shared/schema/trust/provider-edi-schema.ts"() {
    "use strict";
    init_sftp_client_schema();
    init_schema22();
    pluginConfigsTrustProviderEdi = pgTable22("plugin_configs_trust_provider_edi", {
      id: varchar20("id").primaryKey(),
      providerId: varchar20("provider_id"),
      sftpClientId: varchar20("sftp_client_id")
    }, (table) => [
      foreignKey6({
        name: "plugin_configs_trust_provider_edi_id_fk",
        columns: [table.id],
        foreignColumns: [pluginConfigs.id]
      }).onDelete("cascade"),
      foreignKey6({
        name: "plugin_configs_trust_provider_edi_provider_id_fk",
        columns: [table.providerId],
        foreignColumns: [trustProviders.id]
      }).onDelete("cascade"),
      foreignKey6({
        name: "plugin_configs_trust_provider_edi_sftp_client_id_fk",
        columns: [table.sftpClientId],
        foreignColumns: [sftpClientDestinations.id]
      }).onDelete("restrict")
    ]);
    insertPluginConfigTrustProviderEdiSchema = createInsertSchema20(pluginConfigsTrustProviderEdi);
  }
});

// shared/schema/sitespecific/btu/political-schema.ts
import { foreignKey as foreignKey7, pgTable as pgTable23, text as text13, timestamp as timestamp9, varchar as varchar21, jsonb as jsonb20, unique as unique14 } from "drizzle-orm/pg-core";
import { sql as sql22 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema21 } from "drizzle-zod";
var sitespecificBtuPoliticalOfficials, insertBtuPoliticalOfficialSchema, sitespecificBtuPoliticalWorkerReps, insertBtuPoliticalWorkerRepSchema, sitespecificBtuPoliticalDistrictCache, insertBtuPoliticalDistrictCacheSchema;
var init_political_schema = __esm({
  "shared/schema/sitespecific/btu/political-schema.ts"() {
    "use strict";
    init_schema22();
    sitespecificBtuPoliticalOfficials = pgTable23("sitespecific_btu_political_officials", {
      id: varchar21("id").primaryKey().default(sql22`gen_random_uuid()`),
      name: text13("name").notNull(),
      officeName: text13("office_name").notNull(),
      level: text13("level").notNull(),
      division: text13("division"),
      party: text13("party"),
      phones: text13("phones").array(),
      emails: text13("emails").array(),
      photoUrl: text13("photo_url"),
      urls: text13("urls").array(),
      channels: jsonb20("channels"),
      ocdDivisionId: text13("ocd_division_id"),
      data: jsonb20("data"),
      createdAt: timestamp9("created_at").defaultNow().notNull(),
      updatedAt: timestamp9("updated_at").defaultNow().notNull()
    }, (table) => [
      unique14("btu_political_officials_name_office_division_unique").on(table.name, table.officeName, table.ocdDivisionId)
    ]);
    insertBtuPoliticalOfficialSchema = createInsertSchema21(sitespecificBtuPoliticalOfficials).omit({
      id: true,
      createdAt: true,
      updatedAt: true
    });
    sitespecificBtuPoliticalWorkerReps = pgTable23("sitespecific_btu_political_worker_reps", {
      id: varchar21("id").primaryKey().default(sql22`gen_random_uuid()`),
      workerId: varchar21("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      officialId: varchar21("official_id").notNull(),
      address: text13("address"),
      lastLookedUpAt: timestamp9("last_looked_up_at").defaultNow().notNull(),
      createdAt: timestamp9("created_at").defaultNow().notNull()
    }, (table) => [
      unique14("btu_political_worker_reps_worker_official_unique").on(table.workerId, table.officialId),
      foreignKey7({
        name: "sitespecific_btu_political_worker_reps_official_id_sitespecific",
        columns: [table.officialId],
        foreignColumns: [sitespecificBtuPoliticalOfficials.id]
      }).onDelete("cascade")
    ]);
    insertBtuPoliticalWorkerRepSchema = createInsertSchema21(sitespecificBtuPoliticalWorkerReps).omit({
      id: true,
      createdAt: true
    });
    sitespecificBtuPoliticalDistrictCache = pgTable23("sitespecific_btu_political_district_cache", {
      id: varchar21("id").primaryKey().default(sql22`gen_random_uuid()`),
      districtKey: text13("district_key").notNull().unique("btu_political_district_cache_key_unique"),
      state: text13("state").notNull(),
      cd: text13("cd"),
      sldu: text13("sldu"),
      sldl: text13("sldl"),
      officialIds: text13("official_ids").array().notNull(),
      lookedUpAt: timestamp9("looked_up_at").defaultNow().notNull(),
      createdAt: timestamp9("created_at").defaultNow().notNull()
    });
    insertBtuPoliticalDistrictCacheSchema = createInsertSchema21(sitespecificBtuPoliticalDistrictCache).omit({
      id: true,
      createdAt: true
    });
  }
});

// shared/schema/sitespecific/gbhet-pension/schema.ts
import { foreignKey as foreignKey8, pgTable as pgTable24, text as text14, varchar as varchar22, jsonb as jsonb21, integer as integer4, numeric as numeric2, unique as unique15, boolean as boolean4 } from "drizzle-orm/pg-core";
import { sql as sql23 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema22 } from "drizzle-zod";
import { z as z11 } from "zod";
var gbhetPensionBenefitSchedules, insertGbhetPensionBenefitScheduleSchema, pensionPlanTypeEnum, gbhetPensionAccrualTiers, insertGbhetPensionAccrualTierSchema, gbhetPensionEmployerPlans, insertGbhetPensionEmployerPlanSchema, gbhetPensionAnnualSummary, insertGbhetPensionAnnualSummarySchema, accrualMethodEnum, gbhetPensionPlanYears, insertGbhetPensionPlanYearSchema, vdbElectionTypeEnum, gbhetPensionAiFactors, insertGbhetPensionAiFactorSchema, gbhetPensionPayoutFactors, insertGbhetPensionPayoutFactorSchema, gbhetPensionEarlyRetirementFactors, insertGbhetPensionEarlyRetirementFactorSchema, gbhetPensionInterestRates, insertGbhetPensionInterestRateSchema, gbhetPensionShareValues, insertGbhetPensionShareValueSchema;
var init_schema10 = __esm({
  "shared/schema/sitespecific/gbhet-pension/schema.ts"() {
    "use strict";
    init_schema22();
    gbhetPensionBenefitSchedules = pgTable24("gbhet_pension_benefit_schedules", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      year: integer4("year").notNull(),
      plan: varchar22("plan", { length: 1 }).notNull().default("A"),
      monthlyBenefitRate: numeric2("monthly_benefit_rate", { precision: 12, scale: 2 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_benefit_schedules_year_plan_unique").on(table.year, table.plan)
    ]);
    insertGbhetPensionBenefitScheduleSchema = createInsertSchema22(gbhetPensionBenefitSchedules).omit({
      id: true
    });
    pensionPlanTypeEnum = z11.enum(["A", "B"]);
    gbhetPensionAccrualTiers = pgTable24("gbhet_pension_accrual_tiers", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      year: integer4("year").notNull(),
      minHours: numeric2("min_hours", { precision: 10, scale: 2 }).notNull(),
      accrualPct: numeric2("accrual_pct", { precision: 10, scale: 4 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_accrual_tiers_year_hours_unique").on(table.year, table.minHours)
    ]);
    insertGbhetPensionAccrualTierSchema = createInsertSchema22(gbhetPensionAccrualTiers).omit({
      id: true
    });
    gbhetPensionEmployerPlans = pgTable24("gbhet_pension_employer_plans", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      employerId: varchar22("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      plan: varchar22("plan", { length: 1 }).notNull().default("A"),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_employer_plans_employer_unique").on(table.employerId)
    ]);
    insertGbhetPensionEmployerPlanSchema = createInsertSchema22(gbhetPensionEmployerPlans).omit({
      id: true
    }).extend({
      plan: pensionPlanTypeEnum
    });
    gbhetPensionAnnualSummary = pgTable24("gbhet_pension_annual_summary", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      workerId: varchar22("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      year: integer4("year").notNull(),
      totalPensionHours: numeric2("total_pension_hours", { precision: 10, scale: 2 }).notNull().default("0"),
      classificationId: varchar22("classification_id"),
      isSpecialDesignation: boolean4("is_special_designation").notNull().default(false),
      tierId: varchar22("tier_id"),
      accrualPct: numeric2("accrual_pct", { precision: 6, scale: 4 }),
      monthlyBenefitRate: numeric2("monthly_benefit_rate", { precision: 12, scale: 2 }),
      annualAccrual: numeric2("annual_accrual", { precision: 12, scale: 2 }),
      qualified: boolean4("qualified").notNull().default(false),
      qualificationThresholdHours: numeric2("qualification_threshold_hours", { precision: 10, scale: 2 }).notNull().default("500"),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_annual_summary_worker_year_unique").on(table.workerId, table.year),
      foreignKey8({
        name: "gbhet_pension_annual_summary_classification_id_options_classifi",
        columns: [table.classificationId],
        foreignColumns: [optionsClassifications.id]
      }).onDelete("set null"),
      foreignKey8({
        name: "gbhet_pension_annual_summary_tier_id_gbhet_pension_accrual_tier",
        columns: [table.tierId],
        foreignColumns: [gbhetPensionAccrualTiers.id]
      }).onDelete("set null")
    ]);
    insertGbhetPensionAnnualSummarySchema = createInsertSchema22(gbhetPensionAnnualSummary).omit({
      id: true
    });
    accrualMethodEnum = z11.enum(["tiered", "contribution_pct"]);
    gbhetPensionPlanYears = pgTable24("gbhet_pension_plan_years", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      year: integer4("year").notNull(),
      accrualMethod: varchar22("accrual_method", { length: 20 }).notNull(),
      contributionPct: numeric2("contribution_pct", { precision: 6, scale: 4 }),
      specialDesignationContributionPct: numeric2("special_designation_contribution_pct", { precision: 6, scale: 4 }),
      qualificationThresholdHours: numeric2("qualification_threshold_hours", { precision: 10, scale: 2 }).notNull().default("500"),
      specialDesignationMonthlyHours: numeric2("special_designation_monthly_hours", { precision: 10, scale: 2 }).notNull().default("135"),
      shareValue: numeric2("share_value", { precision: 12, scale: 6 }),
      notes: text14("notes"),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_plan_years_year_unique").on(table.year)
    ]);
    insertGbhetPensionPlanYearSchema = createInsertSchema22(gbhetPensionPlanYears).omit({
      id: true
    }).extend({
      accrualMethod: accrualMethodEnum,
      contributionPct: z11.string().nullable().optional(),
      specialDesignationContributionPct: z11.string().nullable().optional(),
      qualificationThresholdHours: z11.string().optional(),
      specialDesignationMonthlyHours: z11.string().optional(),
      shareValue: z11.string().nullable().optional()
    });
    vdbElectionTypeEnum = z11.enum(["mandatory", "lump", "lumpearly", "life", "5cc", "50js", "75js", "100js"]);
    gbhetPensionAiFactors = pgTable24("gbhet_pension_ai_factors", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      age: integer4("age").notNull(),
      factor: numeric2("factor", { precision: 20, scale: 6 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_ai_factors_age_unique").on(table.age)
    ]);
    insertGbhetPensionAiFactorSchema = createInsertSchema22(gbhetPensionAiFactors).omit({
      id: true
    });
    gbhetPensionPayoutFactors = pgTable24("gbhet_pension_payout_factors", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      electionType: varchar22("election_type", { length: 20 }).notNull(),
      subscriberAge: integer4("subscriber_age").notNull(),
      beneficiaryAge: integer4("beneficiary_age"),
      factorYear: integer4("factor_year").notNull().default(0),
      factor: numeric2("factor", { precision: 12, scale: 6 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_payout_factors_type_ages_year_unique").on(table.electionType, table.subscriberAge, table.beneficiaryAge, table.factorYear)
    ]);
    insertGbhetPensionPayoutFactorSchema = createInsertSchema22(gbhetPensionPayoutFactors).omit({
      id: true
    });
    gbhetPensionEarlyRetirementFactors = pgTable24("gbhet_pension_early_retirement_factors", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      reason: varchar22("reason", { length: 50 }).notNull(),
      monthlyFactor: numeric2("monthly_factor", { precision: 12, scale: 8 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_early_retirement_factors_reason_unique").on(table.reason)
    ]);
    insertGbhetPensionEarlyRetirementFactorSchema = createInsertSchema22(gbhetPensionEarlyRetirementFactors).omit({
      id: true
    });
    gbhetPensionInterestRates = pgTable24("gbhet_pension_interest_rates", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      year: integer4("year").notNull(),
      rate: numeric2("rate", { precision: 12, scale: 8 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_interest_rates_year_unique").on(table.year)
    ]);
    insertGbhetPensionInterestRateSchema = createInsertSchema22(gbhetPensionInterestRates).omit({
      id: true
    });
    gbhetPensionShareValues = pgTable24("gbhet_pension_share_values", {
      id: varchar22("id").primaryKey().default(sql23`gen_random_uuid()`),
      effectiveDate: varchar22("effective_date", { length: 10 }).notNull(),
      shareValue: numeric2("share_value", { precision: 12, scale: 6 }).notNull(),
      data: jsonb21("data")
    }, (table) => [
      unique15("gbhet_pension_share_values_date_unique").on(table.effectiveDate)
    ]);
    insertGbhetPensionShareValueSchema = createInsertSchema22(gbhetPensionShareValues).omit({
      id: true
    });
  }
});

// shared/schema/sitespecific/bao/schema.ts
import { pgTable as pgTable25, varchar as varchar23, jsonb as jsonb22, date as date6, foreignKey as foreignKey9 } from "drizzle-orm/pg-core";
import { sql as sql24 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema23 } from "drizzle-zod";
import { z as z12 } from "zod";
import { parsePhoneNumber } from "libphonenumber-js";
var sitespecificBaoEmployerImmediateEligibility, insertBaoEmployerImmediateEligibilitySchema, ymdOrDate, createBaoEmployerImmediateEligibilityRequestSchema, updateBaoEmployerImmediateEligibilityRequestSchema, BAO_BENEFICIARY_PERCENT_EPSILON, optionalTrimmedString, optionalSsn, optionalPhone, baoBeneficiarySchema, baoBeneficiaryListSchema, baoEchpBreakpointSchema, baoEchpChargeSettingsSchema, DEFAULT_BAO_ECHP_BREAKPOINTS;
var init_schema11 = __esm({
  "shared/schema/sitespecific/bao/schema.ts"() {
    "use strict";
    init_schema22();
    init_ssn();
    init_date();
    sitespecificBaoEmployerImmediateEligibility = pgTable25(
      "sitespecific_bao_employer_immediate_eligibility",
      {
        id: varchar23("id").primaryKey().default(sql24`gen_random_uuid()`),
        employerId: varchar23("employer_id").notNull().unique("sitespecific_bao_employer_immediate_eligibility_employer_id_uni"),
        startYmd: date6("start_ymd").notNull(),
        endYmd: date6("end_ymd").notNull(),
        data: jsonb22("data")
      },
      (table) => [
        // Explicit name for the same 63-char truncation reason as the unique
        // constraint above: the auto-generated FK name exceeds the limit, so
        // drizzle-kit push would drop/re-add it on every run.
        foreignKey9({
          name: "sitespecific_bao_employer_immediate_eligibility_employer_id_emp",
          columns: [table.employerId],
          foreignColumns: [employers.id]
        }).onDelete("cascade")
      ]
    );
    insertBaoEmployerImmediateEligibilitySchema = createInsertSchema23(
      sitespecificBaoEmployerImmediateEligibility
    ).omit({
      id: true
    });
    ymdOrDate = z12.union([z12.string(), z12.coerce.date()]).transform((v) => toYmd(v) ?? String(v));
    createBaoEmployerImmediateEligibilityRequestSchema = z12.object({
      employerId: z12.string().min(1, "An employer is required"),
      startYmd: ymdOrDate,
      endYmd: ymdOrDate,
      data: z12.unknown().nullable().optional()
    }).strict().superRefine((val, ctx) => {
      if (val.endYmd <= val.startYmd) {
        ctx.addIssue({
          code: z12.ZodIssueCode.custom,
          path: ["endYmd"],
          message: "endYmd must be strictly after startYmd"
        });
      }
    });
    updateBaoEmployerImmediateEligibilityRequestSchema = z12.object({
      employerId: z12.string().min(1, "An employer is required").optional(),
      startYmd: ymdOrDate.optional(),
      endYmd: ymdOrDate.optional(),
      data: z12.unknown().nullable().optional()
    }).strict().superRefine((val, ctx) => {
      if (val.startYmd && val.endYmd && val.endYmd <= val.startYmd) {
        ctx.addIssue({
          code: z12.ZodIssueCode.custom,
          path: ["endYmd"],
          message: "endYmd must be strictly after startYmd"
        });
      }
    });
    BAO_BENEFICIARY_PERCENT_EPSILON = 0.01;
    optionalTrimmedString = z12.preprocess((val) => {
      if (typeof val !== "string") return val;
      const trimmed = val.trim();
      return trimmed.length === 0 ? void 0 : trimmed;
    }, z12.string().optional());
    optionalSsn = z12.preprocess(
      (val) => {
        if (typeof val !== "string") return val;
        const trimmed = val.trim();
        return trimmed.length === 0 ? void 0 : trimmed;
      },
      z12.string().optional().refine(
        (val) => val === void 0 || validateSSN(val).valid,
        { message: "Invalid SSN" }
      )
    );
    optionalPhone = z12.preprocess(
      (val) => {
        if (typeof val !== "string") return val;
        const trimmed = val.trim();
        return trimmed.length === 0 ? void 0 : trimmed;
      },
      z12.string().optional().refine(
        (val) => {
          if (val === void 0) return true;
          try {
            const parsed = parsePhoneNumber(val, "US");
            return !!parsed && parsed.isValid();
          } catch {
            return false;
          }
        },
        { message: "Invalid phone number" }
      )
    );
    baoBeneficiarySchema = z12.object({
      name: z12.string().trim().min(1, "Name is required"),
      ssn: optionalSsn,
      phone: optionalPhone,
      address: optionalTrimmedString,
      relationship: optionalTrimmedString,
      percent: z12.number({ invalid_type_error: "Percent is required" }).min(0, "Percent must be at least 0").max(100, "Percent must be at most 100")
    });
    baoBeneficiaryListSchema = z12.array(baoBeneficiarySchema).superRefine((list, ctx) => {
      if (list.length === 0) return;
      const total = list.reduce((sum, b) => sum + (b.percent ?? 0), 0);
      if (Math.abs(total - 100) > BAO_BENEFICIARY_PERCENT_EPSILON) {
        ctx.addIssue({
          code: z12.ZodIssueCode.custom,
          message: `Beneficiary percentages must sum to 100 (currently ${total}).`
        });
      }
    });
    baoEchpBreakpointSchema = z12.object({
      /** Applies when hours worked is strictly less than this value. */
      maxHoursWorked: z12.number().positive(),
      /** Dollar price for the breakpoint. */
      price: z12.number().nonnegative()
    });
    baoEchpChargeSettingsSchema = z12.object({
      policyIds: z12.array(z12.string()).default([]),
      breakpoints: z12.array(baoEchpBreakpointSchema).min(1, "Add at least one breakpoint")
    });
    DEFAULT_BAO_ECHP_BREAKPOINTS = [
      { maxHoursWorked: 40, price: 750 },
      { maxHoursWorked: 44, price: 540 },
      { maxHoursWorked: 49, price: 515 },
      { maxHoursWorked: 54, price: 490 },
      { maxHoursWorked: 59, price: 465 },
      { maxHoursWorked: 64, price: 440 },
      { maxHoursWorked: 69, price: 415 },
      { maxHoursWorked: 74, price: 390 },
      { maxHoursWorked: 79, price: 365 },
      { maxHoursWorked: 84, price: 340 },
      { maxHoursWorked: 89, price: 315 },
      { maxHoursWorked: 94, price: 290 },
      { maxHoursWorked: 100, price: 265 }
    ];
  }
});

// shared/generated/package-schema.ts
var init_package_schema = __esm({
  "shared/generated/package-schema.ts"() {
    "use strict";
    init_schema();
    init_edls_migrate_schema();
  }
});

// shared/schema/grievance/schema.ts
import { foreignKey as foreignKey10, pgTable as pgTable26, varchar as varchar24, text as text15, jsonb as jsonb23, boolean as boolean5, integer as integer5, date as date7, timestamp as timestamp10, uniqueIndex as uniqueIndex2, check as check2 } from "drizzle-orm/pg-core";
import { sql as sql25 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema24 } from "drizzle-zod";
import { z as z13 } from "zod";
function readTimelineAdjustment(data) {
  if (!data || typeof data !== "object") return null;
  const raw = data[TIMELINE_ADJUSTMENT_DATA_KEY];
  if (raw === void 0 || raw === null) return null;
  const parsed = grievanceTimelineAdjustmentSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
var optionsGrievanceStatus, insertOptionsGrievanceStatusSchema, optionsGrievanceCategory, insertOptionsGrievanceCategorySchema, optionsGrievanceSteps, insertOptionsGrievanceStepsSchema, optionsGrievanceComplaints, insertOptionsGrievanceComplaintSchema, optionsGrievanceRemedies, insertOptionsGrievanceRemedySchema, optionsGrievanceRoles, insertOptionsGrievanceRoleSchema, GRIEVANCE_CARDINALITIES, grievances, insertGrievanceSchema, grievanceStatusHistory, insertGrievanceStatusHistorySchema, grievanceTimelineAdjustmentSchema, TIMELINE_ADJUSTMENT_DATA_KEY, grievanceWorkers, insertGrievanceWorkerSchema, grievanceEmployers, insertGrievanceEmployerSchema, grievanceUsers, insertGrievanceUserSchema, grievanceComplaints, insertGrievanceComplaintSchema, grievanceRemedies, insertGrievanceRemedySchema, grievanceStepsDenorm, insertGrievanceStepsDenormSchema, GRIEVANCE_TIMELINE_DAY_TYPES, grievanceTimelineTemplates, insertGrievanceTimelineTemplateSchema, grievanceTimelineTemplateSteps, insertGrievanceTimelineTemplateStepSchema, grievanceNameDenorm, insertGrievanceNameDenormSchema;
var init_schema12 = __esm({
  "shared/schema/grievance/schema.ts"() {
    init_schema22();
    optionsGrievanceStatus = pgTable26("options_grievance_status", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      name: varchar24("name", { length: 255 }).notNull().unique(),
      description: text15("description"),
      siriusId: varchar24("sirius_id").unique(),
      open: boolean5("open").default(true).notNull(),
      sequence: integer5("sequence").notNull().default(0),
      data: jsonb23("data")
    });
    insertOptionsGrievanceStatusSchema = createInsertSchema24(
      optionsGrievanceStatus
    ).omit({
      id: true
    });
    optionsGrievanceCategory = pgTable26("options_grievance_category", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      name: varchar24("name", { length: 255 }).notNull().unique(),
      description: text15("description"),
      data: jsonb23("data")
    });
    insertOptionsGrievanceCategorySchema = createInsertSchema24(
      optionsGrievanceCategory
    ).omit({
      id: true
    });
    optionsGrievanceSteps = pgTable26("options_grievance_steps", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      // Explicit "_key" constraint names on this table (and complaints/remedies/
      // roles below), on purpose: these tables were originally created via raw
      // SQL, so the live DB carries Postgres-default "<table>_<col>_key" names
      // instead of drizzle's "<table>_<col>_unique". drizzle-kit push compares by
      // name and false-positives an "add constraint" on every db-push preview run
      // unless the declared names match the DB.
      name: varchar24("name", { length: 255 }).notNull().unique("options_grievance_steps_name_key"),
      description: text15("description"),
      siriusId: varchar24("sirius_id").unique("options_grievance_steps_sirius_id_key"),
      sequence: integer5("sequence").notNull().default(0),
      actor: varchar24("actor").notNull(),
      data: jsonb23("data")
    });
    insertOptionsGrievanceStepsSchema = createInsertSchema24(
      optionsGrievanceSteps
    ).omit({
      id: true
    });
    optionsGrievanceComplaints = pgTable26("options_grievance_complaints", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      // Explicit "_key" names — see optionsGrievanceSteps comment above.
      name: varchar24("name", { length: 255 }).notNull().unique("options_grievance_complaints_name_key"),
      description: text15("description"),
      siriusId: varchar24("sirius_id").unique("options_grievance_complaints_sirius_id_key"),
      sequence: integer5("sequence").notNull().default(0),
      data: jsonb23("data")
    });
    insertOptionsGrievanceComplaintSchema = createInsertSchema24(
      optionsGrievanceComplaints
    ).omit({
      id: true
    });
    optionsGrievanceRemedies = pgTable26("options_grievance_remedies", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      // Explicit "_key" names — see optionsGrievanceSteps comment above.
      name: varchar24("name", { length: 255 }).notNull().unique("options_grievance_remedies_name_key"),
      description: text15("description"),
      siriusId: varchar24("sirius_id").unique("options_grievance_remedies_sirius_id_key"),
      sequence: integer5("sequence").notNull().default(0),
      data: jsonb23("data")
    });
    insertOptionsGrievanceRemedySchema = createInsertSchema24(
      optionsGrievanceRemedies
    ).omit({
      id: true
    });
    optionsGrievanceRoles = pgTable26("options_grievance_roles", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      // Explicit "_key" names — see optionsGrievanceSteps comment above.
      name: varchar24("name", { length: 255 }).notNull().unique("options_grievance_roles_name_key"),
      description: text15("description"),
      siriusId: varchar24("sirius_id").unique("options_grievance_roles_sirius_id_key"),
      sequence: integer5("sequence").notNull().default(0),
      data: jsonb23("data")
    });
    insertOptionsGrievanceRoleSchema = createInsertSchema24(
      optionsGrievanceRoles
    ).omit({
      id: true
    });
    GRIEVANCE_CARDINALITIES = [
      "individual",
      "multiple",
      "multiple-with-lead",
      "class"
    ];
    grievances = pgTable26("grievances", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      siriusId: varchar24("sirius_id").notNull().unique(),
      classDescription: text15("class_description"),
      cardinality: varchar24("cardinality").notNull().default("individual"),
      categoryId: varchar24("category_id").notNull().references(() => optionsGrievanceCategory.id, { onDelete: "restrict" }),
      data: jsonb23("data"),
      timelineTemplateId: varchar24("timeline_template_id"),
      bargainingUnitId: varchar24("bargaining_unit_id").references(
        () => bargainingUnits.id,
        { onDelete: "set null" }
      ),
      employerContactId: varchar24("employer_contact_id").references(
        () => contacts.id,
        { onDelete: "set null" }
      )
    }, (table) => [
      foreignKey10({
        name: "grievances_timeline_template_id_grievance_timeline_templates_id",
        columns: [table.timelineTemplateId],
        foreignColumns: [grievanceTimelineTemplates.id]
      }).onDelete("set null")
    ]);
    insertGrievanceSchema = createInsertSchema24(grievances).omit({
      id: true
    }).extend({
      siriusId: z13.string().trim().min(1).nullish()
    });
    grievanceStatusHistory = pgTable26(
      "grievance_status_history",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
        statusId: varchar24("status_id").notNull(),
        date: timestamp10("date").notNull(),
        isCurrent: boolean5("is_current").notNull().default(false),
        data: jsonb23("data")
      },
      (table) => ({
        oneCurrentPerGrievance: uniqueIndex2(
          "grievance_status_history_one_current_per_grievance"
        ).on(table.grievanceId).where(sql25`${table.isCurrent} = true`),
        grievanceDateUnique: uniqueIndex2(
          "grievance_status_history_grievance_date_unique"
        ).on(table.grievanceId, table.date),
        dateNotInFuture: check2(
          "grievance_status_history_date_not_future",
          sql25`${table.date} <= now()`
        ),
        fkStatusId: foreignKey10({
          name: "grievance_status_history_status_id_options_grievance_status_id_",
          columns: [table.statusId],
          foreignColumns: [optionsGrievanceStatus.id]
        }).onDelete("restrict")
      })
    );
    insertGrievanceStatusHistorySchema = createInsertSchema24(
      grievanceStatusHistory
    ).omit({
      id: true,
      isCurrent: true
    });
    grievanceTimelineAdjustmentSchema = z13.discriminatedUnion("kind", [
      z13.object({
        kind: z13.literal("relative"),
        days: z13.number().int("Days must be a whole number").refine((d) => d !== 0, "Days cannot be zero"),
        note: z13.string().max(500).optional()
      }),
      z13.object({
        kind: z13.literal("explicit"),
        date: z13.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
        note: z13.string().max(500).optional()
      })
    ]);
    TIMELINE_ADJUSTMENT_DATA_KEY = "timelineAdjustment";
    grievanceWorkers = pgTable26(
      "grievance_workers",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        workerId: varchar24("worker_id").notNull().references(() => workers.id, { onDelete: "restrict" }),
        grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "restrict" }),
        primary: boolean5("primary").notNull().default(true),
        data: jsonb23("data")
      },
      (table) => ({
        workerGrievanceUnique: uniqueIndex2("grievance_workers_worker_grievance_unique").on(
          table.workerId,
          table.grievanceId
        ),
        onePrimaryPerGrievance: uniqueIndex2("grievance_workers_one_primary_per_grievance").on(table.grievanceId).where(sql25`"primary" = true`)
      })
    );
    insertGrievanceWorkerSchema = createInsertSchema24(grievanceWorkers).omit({
      id: true
    });
    grievanceEmployers = pgTable26(
      "grievance_employers",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        employerId: varchar24("employer_id").notNull().references(() => employers.id, { onDelete: "restrict" }),
        grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "restrict" }),
        data: jsonb23("data")
      },
      (table) => ({
        employerGrievanceUnique: uniqueIndex2("grievance_employers_employer_grievance_unique").on(
          table.employerId,
          table.grievanceId
        )
      })
    );
    insertGrievanceEmployerSchema = createInsertSchema24(grievanceEmployers).omit({
      id: true
    });
    grievanceUsers = pgTable26(
      "grievance_users",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
        userId: varchar24("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        roleId: varchar24("role_id").notNull().references(() => optionsGrievanceRoles.id, { onDelete: "restrict" }),
        data: jsonb23("data")
      },
      (table) => ({
        grievanceUserRoleUnique: uniqueIndex2("grievance_users_grievance_user_role_unique").on(
          table.grievanceId,
          table.userId,
          table.roleId
        )
      })
    );
    insertGrievanceUserSchema = createInsertSchema24(grievanceUsers).omit({
      id: true
    });
    grievanceComplaints = pgTable26("grievance_complaints", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
      complaintId: varchar24("complaint_id"),
      description: text15("description").notNull(),
      sequence: integer5("sequence").notNull().default(0)
    }, (table) => [
      foreignKey10({
        name: "grievance_complaints_complaint_id_options_grievance_complaints_",
        columns: [table.complaintId],
        foreignColumns: [optionsGrievanceComplaints.id]
      }).onDelete("set null")
    ]);
    insertGrievanceComplaintSchema = createInsertSchema24(
      grievanceComplaints
    ).omit({
      id: true
    });
    grievanceRemedies = pgTable26("grievance_remedies", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
      remedyId: varchar24("remedy_id").references(
        () => optionsGrievanceRemedies.id,
        { onDelete: "set null" }
      ),
      description: text15("description").notNull(),
      sequence: integer5("sequence").notNull().default(0)
    });
    insertGrievanceRemedySchema = createInsertSchema24(
      grievanceRemedies
    ).omit({
      id: true
    });
    grievanceStepsDenorm = pgTable26(
      "grievance_steps_denorm",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        denormId: varchar24("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
        grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
        stepId: varchar24("step_id").notNull().references(() => optionsGrievanceSteps.id, { onDelete: "cascade" }),
        startedYmd: date7("started_ymd"),
        dueYmd: date7("due_ymd"),
        completedYmd: date7("completed_ymd"),
        isCurrent: boolean5("is_current").notNull().default(false),
        data: jsonb23("data")
      },
      (table) => ({
        // At most one current step per grievance. `is_current` is not a reserved
        // word, so Postgres reflects the partial-index predicate unquoted; the
        // drift gate compares predicate strings literally, so the declared
        // predicate must read `is_current = true` to match what is reflected.
        oneCurrentPerGrievance: uniqueIndex2("grievance_steps_denorm_one_current_per_grievance").on(table.grievanceId).where(sql25`is_current = true`)
      })
    );
    insertGrievanceStepsDenormSchema = createInsertSchema24(grievanceStepsDenorm).omit({
      id: true
    });
    GRIEVANCE_TIMELINE_DAY_TYPES = ["calendar", "business"];
    grievanceTimelineTemplates = pgTable26("grievance_timeline_templates", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      title: varchar24("title", { length: 255 }).notNull(),
      description: text15("description"),
      data: jsonb23("data")
    });
    insertGrievanceTimelineTemplateSchema = createInsertSchema24(
      grievanceTimelineTemplates
    ).omit({
      id: true
    });
    grievanceTimelineTemplateSteps = pgTable26(
      "grievance_timeline_template_steps",
      {
        id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
        templateId: varchar24("template_id").notNull(),
        fromStatuses: varchar24("from_statuses").array().notNull(),
        toStatuses: varchar24("to_statuses").array().notNull(),
        stepId: varchar24("step_id").notNull(),
        days: integer5("days").notNull(),
        dayType: varchar24("day_type").notNull(),
        sequence: integer5("sequence").notNull().default(0)
      },
      (table) => [
        foreignKey10({
          name: "grievance_timeline_template_steps_template_id_grievance_timelin",
          columns: [table.templateId],
          foreignColumns: [grievanceTimelineTemplates.id]
        }).onDelete("cascade"),
        foreignKey10({
          name: "grievance_timeline_template_steps_step_id_options_grievance_ste",
          columns: [table.stepId],
          foreignColumns: [optionsGrievanceSteps.id]
        }).onDelete("restrict")
      ]
    );
    insertGrievanceTimelineTemplateStepSchema = createInsertSchema24(
      grievanceTimelineTemplateSteps
    ).omit({
      id: true
    });
    grievanceNameDenorm = pgTable26("grievance_name_denorm", {
      id: varchar24("id").primaryKey().default(sql25`gen_random_uuid()`),
      denormId: varchar24("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      grievanceId: varchar24("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
      name: varchar24("name")
    }, (table) => [
      uniqueIndex2("grievance_name_denorm_grievance_uniq").on(table.grievanceId),
      uniqueIndex2("grievance_name_denorm_denorm_uniq").on(table.denormId)
    ]);
    insertGrievanceNameDenormSchema = createInsertSchema24(
      grievanceNameDenorm
    ).omit({
      id: true
    });
  }
});

// shared/schema/grievance/settlement-schema.ts
import { pgTable as pgTable27, varchar as varchar25, text as text16, jsonb as jsonb24, integer as integer6, numeric as numeric3 } from "drizzle-orm/pg-core";
import { sql as sql26 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema25 } from "drizzle-zod";
var optionsGrievanceSettlementType, insertOptionsGrievanceSettlementTypeSchema, grievanceSettlements, insertGrievanceSettlementSchema;
var init_settlement_schema = __esm({
  "shared/schema/grievance/settlement-schema.ts"() {
    init_schema12();
    optionsGrievanceSettlementType = pgTable27(
      "options_grievance_settlement_type",
      {
        id: varchar25("id").primaryKey().default(sql26`gen_random_uuid()`),
        name: varchar25("name", { length: 255 }).notNull().unique(),
        description: text16("description"),
        siriusId: varchar25("sirius_id").unique(),
        sequence: integer6("sequence").notNull().default(0),
        data: jsonb24("data")
      }
    );
    insertOptionsGrievanceSettlementTypeSchema = createInsertSchema25(
      optionsGrievanceSettlementType
    ).omit({
      id: true
    });
    grievanceSettlements = pgTable27("grievance_settlements", {
      id: varchar25("id").primaryKey().default(sql26`gen_random_uuid()`),
      siriusId: varchar25("sirius_id").unique(),
      grievanceId: varchar25("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
      typeIds: text16("type_ids").array(),
      description: text16("description"),
      amount: numeric3("amount", { precision: 10, scale: 2 }),
      data: jsonb24("data")
    });
    insertGrievanceSettlementSchema = createInsertSchema25(
      grievanceSettlements
    ).omit({
      id: true
    });
  }
});

// shared/schema/contract/schema.ts
import { pgTable as pgTable28, varchar as varchar26, text as text17, jsonb as jsonb25, boolean as boolean6, integer as integer7 } from "drizzle-orm/pg-core";
import { sql as sql27 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema26 } from "drizzle-zod";
var contracts, insertContractSchema, contractArticles, insertContractArticleSchema, contractSections, insertContractSectionSchema;
var init_schema13 = __esm({
  "shared/schema/contract/schema.ts"() {
    "use strict";
    contracts = pgTable28("contracts", {
      id: varchar26("id").primaryKey().default(sql27`gen_random_uuid()`),
      name: varchar26("name").notNull(),
      stubSections: boolean6("stub_sections").notNull().default(false),
      data: jsonb25("data")
    });
    insertContractSchema = createInsertSchema26(contracts).omit({
      id: true
    });
    contractArticles = pgTable28("contract_articles", {
      id: varchar26("id").primaryKey().default(sql27`gen_random_uuid()`),
      sequence: integer7("sequence").notNull().default(0),
      contractId: varchar26("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
      articleNumber: varchar26("article_number"),
      name: varchar26("name").notNull(),
      data: jsonb25("data")
    });
    insertContractArticleSchema = createInsertSchema26(contractArticles).omit({
      id: true
    });
    contractSections = pgTable28("contract_sections", {
      id: varchar26("id").primaryKey().default(sql27`gen_random_uuid()`),
      sequence: integer7("sequence").notNull().default(0),
      articleId: varchar26("article_id").notNull().references(() => contractArticles.id, { onDelete: "cascade" }),
      sectionNumber: varchar26("section_number"),
      name: varchar26("name").notNull(),
      body: text17("body"),
      isStub: boolean6("is_stub").notNull().default(false),
      data: jsonb25("data")
    });
    insertContractSectionSchema = createInsertSchema26(contractSections).omit({
      id: true
    });
  }
});

// shared/schema/grievance/contract-schema.ts
import { pgTable as pgTable29, varchar as varchar27, jsonb as jsonb26, integer as integer8 } from "drizzle-orm/pg-core";
import { sql as sql28 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema27 } from "drizzle-zod";
var grievanceContractSections, insertGrievanceContractSectionSchema, grievanceContracts, insertGrievanceContractSchema;
var init_contract_schema = __esm({
  "shared/schema/grievance/contract-schema.ts"() {
    "use strict";
    init_schema12();
    init_schema13();
    grievanceContractSections = pgTable29("grievance_contract_sections", {
      id: varchar27("id").primaryKey().default(sql28`gen_random_uuid()`),
      grievanceId: varchar27("grievance_id").notNull().references(() => grievances.id, { onDelete: "cascade" }),
      sectionId: varchar27("section_id").notNull().references(() => contractSections.id, { onDelete: "restrict" }),
      sequence: integer8("sequence").notNull().default(0),
      data: jsonb26("data")
    });
    insertGrievanceContractSectionSchema = createInsertSchema27(
      grievanceContractSections
    ).omit({
      id: true
    });
    grievanceContracts = pgTable29("grievance_contracts", {
      id: varchar27("id").primaryKey().default(sql28`gen_random_uuid()`),
      grievanceId: varchar27("grievance_id").notNull().unique().references(() => grievances.id, { onDelete: "cascade" }),
      contractId: varchar27("contract_id").notNull().references(() => contracts.id, { onDelete: "restrict" }),
      data: jsonb26("data")
    });
    insertGrievanceContractSchema = createInsertSchema27(
      grievanceContracts
    ).omit({
      id: true
    });
  }
});

// shared/schema/worker/skills/schema.ts
import { pgTable as pgTable30, varchar as varchar28, text as text18, jsonb as jsonb27, unique as unique17 } from "drizzle-orm/pg-core";
import { sql as sql29 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema28 } from "drizzle-zod";
var optionsSkills, insertOptionsSkillsSchema, workerSkills, insertWorkerSkillsSchema;
var init_schema14 = __esm({
  "shared/schema/worker/skills/schema.ts"() {
    "use strict";
    init_schema22();
    optionsSkills = pgTable30("options_skills", {
      id: varchar28("id").primaryKey().default(sql29`gen_random_uuid()`),
      name: varchar28("name", { length: 255 }).notNull(),
      description: text18("description"),
      data: jsonb27("data")
    });
    insertOptionsSkillsSchema = createInsertSchema28(optionsSkills).omit({
      id: true
    });
    workerSkills = pgTable30("worker_skills", {
      id: varchar28("id").primaryKey().default(sql29`gen_random_uuid()`),
      workerId: varchar28("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      skillId: varchar28("skill_id").notNull().references(() => optionsSkills.id, { onDelete: "cascade" }),
      data: jsonb27("data")
    }, (table) => ({
      uniqueWorkerSkill: unique17().on(table.workerId, table.skillId)
    }));
    insertWorkerSkillsSchema = createInsertSchema28(workerSkills).omit({
      id: true
    });
  }
});

// shared/schema/worker/badges/schema.ts
import { sql as sql30 } from "drizzle-orm";
import { pgTable as pgTable31, varchar as varchar29, text as text19, jsonb as jsonb28, boolean as boolean7, timestamp as timestamp11, unique as unique18, foreignKey as foreignKey11 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema29 } from "drizzle-zod";
import { z as z14 } from "zod";
var optionsWorkerBadgeTypes, optionalText, insertOptionsWorkerBadgeTypeSchema, workerBadgesDenorm, insertWorkerBadgeDenormSchema;
var init_schema15 = __esm({
  "shared/schema/worker/badges/schema.ts"() {
    "use strict";
    init_schema22();
    optionsWorkerBadgeTypes = pgTable31("options_worker_badge_types", {
      id: varchar29("id").primaryKey().default(sql30`gen_random_uuid()`),
      icon: varchar29("icon"),
      name: varchar29("name", { length: 255 }).notNull(),
      siriusId: varchar29("sirius_id").unique("options_worker_badge_types_sirius_id_unique"),
      description: text19("description"),
      data: jsonb28("data")
    });
    optionalText = z14.string().trim().nullish().transform((value) => value || null).optional();
    insertOptionsWorkerBadgeTypeSchema = createInsertSchema29(optionsWorkerBadgeTypes, {
      name: z14.string().trim().min(1).max(255),
      icon: optionalText,
      siriusId: optionalText,
      description: optionalText
    }).omit({ id: true });
    workerBadgesDenorm = pgTable31("worker_badges_denorm", {
      id: varchar29("id").primaryKey().default(sql30`gen_random_uuid()`),
      workerId: varchar29("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      badgeTypeId: varchar29("badge_type_id").notNull(),
      denormId: varchar29("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      active: boolean7("active"),
      grantedTimestamp: timestamp11("granted_timestamp"),
      revokedTimestamp: timestamp11("revoked_timestamp"),
      data: jsonb28("data")
    }, (table) => [
      // The automatic Drizzle name exceeds Postgres's 63-character limit.
      // Use the short name Postgres also chooses for the migration's inline FK.
      foreignKey11({
        name: "worker_badges_denorm_badge_type_id_fkey",
        columns: [table.badgeTypeId],
        foreignColumns: [optionsWorkerBadgeTypes.id]
      }).onDelete("cascade"),
      unique18("worker_badges_denorm_worker_badge_type_unique").on(table.workerId, table.badgeTypeId),
      unique18("worker_badges_denorm_denorm_id_unique").on(table.denormId)
    ]);
    insertWorkerBadgeDenormSchema = createInsertSchema29(workerBadgesDenorm).omit({ id: true });
  }
});

// shared/schema/worker/certifications/schema.ts
import { foreignKey as foreignKey12, pgTable as pgTable32, varchar as varchar30, jsonb as jsonb29, unique as unique19, date as date8, pgEnum as pgEnum5, boolean as boolean8 } from "drizzle-orm/pg-core";
import { sql as sql31 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema30 } from "drizzle-zod";
var optionsCertifications, insertOptionsCertificationsSchema, workerCertificationStatusEnum, workerCertifications, insertWorkerCertificationSchema;
var init_schema16 = __esm({
  "shared/schema/worker/certifications/schema.ts"() {
    "use strict";
    init_schema22();
    optionsCertifications = pgTable32("options_certifications", {
      id: varchar30("id").primaryKey().default(sql31`gen_random_uuid()`),
      name: varchar30("name", { length: 255 }).notNull(),
      siriusId: varchar30("sirius_id", { length: 100 }),
      data: jsonb29("data")
    }, (table) => ({
      uniqueSiriusId: unique19().on(table.siriusId)
    }));
    insertOptionsCertificationsSchema = createInsertSchema30(optionsCertifications).omit({
      id: true
    });
    workerCertificationStatusEnum = pgEnum5("worker_certification_status", [
      "pending",
      "granted",
      "revoked",
      "expired"
    ]);
    workerCertifications = pgTable32("worker_certifications", {
      id: varchar30("id").primaryKey().default(sql31`gen_random_uuid()`),
      workerId: varchar30("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      certificationId: varchar30("certification_id").notNull(),
      startDate: date8("start_date"),
      endDate: date8("end_date"),
      status: workerCertificationStatusEnum("status").notNull().default("pending"),
      denormActive: boolean8("denorm_active").notNull().default(false),
      data: jsonb29("data")
    }, (table) => [
      foreignKey12({
        name: "worker_certifications_certification_id_options_certifications_i",
        columns: [table.certificationId],
        foreignColumns: [optionsCertifications.id]
      }).onDelete("cascade")
    ]);
    insertWorkerCertificationSchema = createInsertSchema30(workerCertifications).omit({
      id: true,
      denormActive: true
    });
  }
});

// shared/schema/worker/ratings/schema.ts
import { pgTable as pgTable33, varchar as varchar31, jsonb as jsonb30, integer as integer9, unique as unique20 } from "drizzle-orm/pg-core";
import { sql as sql32 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema31 } from "drizzle-zod";
var optionsWorkerRatings, insertOptionsWorkerRatingsSchema, workerRatings, insertWorkerRatingsSchema;
var init_schema17 = __esm({
  "shared/schema/worker/ratings/schema.ts"() {
    "use strict";
    init_schema22();
    optionsWorkerRatings = pgTable33("options_worker_ratings", {
      id: varchar31("id").primaryKey().default(sql32`gen_random_uuid()`),
      name: varchar31("name", { length: 255 }).notNull(),
      parent: varchar31("parent").references(() => optionsWorkerRatings.id, { onDelete: "set null" }),
      siriusId: varchar31("sirius_id").unique(),
      data: jsonb30("data")
    });
    insertOptionsWorkerRatingsSchema = createInsertSchema31(optionsWorkerRatings).omit({
      id: true
    });
    workerRatings = pgTable33("worker_ratings", {
      id: varchar31("id").primaryKey().default(sql32`gen_random_uuid()`),
      workerId: varchar31("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      ratingId: varchar31("rating_id").notNull().references(() => optionsWorkerRatings.id, { onDelete: "cascade" }),
      value: integer9("value").notNull()
    }, (table) => ({
      workerRatingUnique: unique20("worker_rating_unique").on(table.workerId, table.ratingId)
    }));
    insertWorkerRatingsSchema = createInsertSchema31(workerRatings).omit({
      id: true
    });
  }
});

// shared/schema/worker/tos/schema.ts
import { pgTable as pgTable34, varchar as varchar32, text as text20, jsonb as jsonb31, timestamp as timestamp12, uniqueIndex as uniqueIndex3 } from "drizzle-orm/pg-core";
import { sql as sql33 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema32 } from "drizzle-zod";
var workerTos, insertWorkerTosSchema;
var init_schema18 = __esm({
  "shared/schema/worker/tos/schema.ts"() {
    "use strict";
    init_schema22();
    workerTos = pgTable34("worker_tos", {
      id: varchar32("id").primaryKey().default(sql33`gen_random_uuid()`),
      workerId: varchar32("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      siriusId: varchar32("sirius_id", { length: 255 }).unique(),
      startDate: timestamp12("start_date").notNull(),
      endDate: timestamp12("end_date"),
      description: text20("description"),
      data: jsonb31("data")
    }, (table) => ({
      oneActivePerWorker: uniqueIndex3("worker_tos_one_active_per_worker_idx").on(table.workerId).where(sql33`${table.endDate} IS NULL`)
    }));
    insertWorkerTosSchema = createInsertSchema32(workerTos).omit({
      id: true
    });
  }
});

// shared/schema/worker/aat/schema.ts
import { pgTable as pgTable35, varchar as varchar33, unique as unique21 } from "drizzle-orm/pg-core";
import { sql as sql34 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema33 } from "drizzle-zod";
import { z as z15 } from "zod";
var workerAat, insertWorkerAatSchema;
var init_schema19 = __esm({
  "shared/schema/worker/aat/schema.ts"() {
    "use strict";
    init_schema22();
    workerAat = pgTable35("worker_aat", {
      id: varchar33("id").primaryKey().default(sql34`gen_random_uuid()`),
      workerId: varchar33("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      accessCode: varchar33("access_code"),
      accessUuid: varchar33("access_uuid")
    }, (table) => ({
      workerAatWorkerIdUnique: unique21("worker_aat_worker_id_unique").on(table.workerId),
      workerAatAccessUuidUnique: unique21("worker_aat_access_uuid_unique").on(table.accessUuid)
    }));
    insertWorkerAatSchema = createInsertSchema33(workerAat).omit({ id: true }).extend({
      accessCode: z15.string().trim().nullish().transform((v) => v ? v : null).optional(),
      accessUuid: z15.string().trim().nullish().transform((v) => v ? v : null).optional()
    });
  }
});

// shared/schema/worker/relations/schema.ts
import { foreignKey as foreignKey13, pgTable as pgTable36, varchar as varchar34, text as text21, jsonb as jsonb32, date as date9, unique as unique22 } from "drizzle-orm/pg-core";
import { sql as sql35 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema34 } from "drizzle-zod";
var optionsWorkerRelationType, insertOptionsWorkerRelationTypeSchema, workerRelations, insertWorkerRelationSchema;
var init_schema20 = __esm({
  "shared/schema/worker/relations/schema.ts"() {
    "use strict";
    init_schema22();
    optionsWorkerRelationType = pgTable36("options_worker_relation_type", {
      id: varchar34("id").primaryKey().default(sql35`gen_random_uuid()`),
      siriusId: varchar34("sirius_id", { length: 255 }),
      name: varchar34("name", { length: 255 }).notNull(),
      description: text21("description"),
      data: jsonb32("data")
    }, (table) => ({
      siriusIdUnique: unique22("options_worker_relation_type_sirius_id_unique").on(table.siriusId)
    }));
    insertOptionsWorkerRelationTypeSchema = createInsertSchema34(optionsWorkerRelationType).omit({
      id: true
    });
    workerRelations = pgTable36("worker_relations", {
      id: varchar34("id").primaryKey().default(sql35`gen_random_uuid()`),
      worker1: varchar34("worker_1").notNull().references(() => workers.id, { onDelete: "cascade" }),
      worker2: varchar34("worker_2").notNull().references(() => workers.id, { onDelete: "cascade" }),
      relationType: varchar34("relation_type").notNull(),
      startYmd: date9("start_ymd"),
      endYmd: date9("end_ymd"),
      data: jsonb32("data")
    }, (table) => [
      foreignKey13({
        name: "worker_relations_relation_type_options_worker_relation_type_id_",
        columns: [table.relationType],
        foreignColumns: [optionsWorkerRelationType.id]
      })
    ]);
    insertWorkerRelationSchema = createInsertSchema34(workerRelations).omit({
      id: true
    });
  }
});

// shared/schema/trust/elections-schema.ts
import { pgTable as pgTable37, varchar as varchar35, jsonb as jsonb33, date as date10 } from "drizzle-orm/pg-core";
import { sql as sql36 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema35 } from "drizzle-zod";
import { z as z16 } from "zod";
var workerTrustElections, insertWorkerTrustElectionSchema, ymdOrDate2, createWorkerTrustElectionRequestSchema, updateWorkerTrustElectionRequestSchema;
var init_elections_schema = __esm({
  "shared/schema/trust/elections-schema.ts"() {
    "use strict";
    init_schema22();
    init_date();
    workerTrustElections = pgTable37("worker_trust_elections", {
      id: varchar35("id").primaryKey().default(sql36`gen_random_uuid()`),
      workerId: varchar35("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar35("employer_id").notNull().references(() => employers.id, { onDelete: "restrict" }),
      benefitIds: varchar35("benefit_ids").array(),
      policyId: varchar35("policy_id").notNull().references(() => policies.id, { onDelete: "restrict" }),
      startYmd: date10("start_ymd").notNull(),
      endYmd: date10("end_ymd"),
      relationshipIds: varchar35("relationship_ids").array(),
      data: jsonb33("data")
    });
    insertWorkerTrustElectionSchema = createInsertSchema35(workerTrustElections).omit({
      id: true
    });
    ymdOrDate2 = z16.union([z16.string(), z16.coerce.date()]).transform((v) => toYmd(v) ?? String(v));
    createWorkerTrustElectionRequestSchema = z16.object({
      employerId: z16.string().min(1),
      policyId: z16.string().min(1),
      startYmd: ymdOrDate2,
      endYmd: ymdOrDate2.nullable().optional(),
      benefitIds: z16.array(z16.string()).nullable().optional(),
      relationshipIds: z16.array(z16.string()).nullable().optional(),
      data: z16.unknown().optional()
    }).superRefine((val, ctx) => {
      if (val.startYmd > getTodayYmd()) {
        ctx.addIssue({ code: z16.ZodIssueCode.custom, path: ["startYmd"], message: "startYmd cannot be in the future" });
      }
      if (val.endYmd && val.endYmd <= val.startYmd) {
        ctx.addIssue({ code: z16.ZodIssueCode.custom, path: ["endYmd"], message: "endYmd must be strictly after startYmd" });
      }
    });
    updateWorkerTrustElectionRequestSchema = z16.object({
      employerId: z16.string().min(1).optional(),
      policyId: z16.string().min(1).optional(),
      startYmd: ymdOrDate2.optional(),
      endYmd: ymdOrDate2.nullable().optional(),
      benefitIds: z16.array(z16.string()).nullable().optional(),
      relationshipIds: z16.array(z16.string()).nullable().optional(),
      data: z16.unknown().optional()
    }).superRefine((val, ctx) => {
      if (val.startYmd && val.startYmd > getTodayYmd()) {
        ctx.addIssue({ code: z16.ZodIssueCode.custom, path: ["startYmd"], message: "startYmd cannot be in the future" });
      }
      if (val.endYmd && val.startYmd && val.endYmd <= val.startYmd) {
        ctx.addIssue({ code: z16.ZodIssueCode.custom, path: ["endYmd"], message: "endYmd must be strictly after startYmd" });
      }
    });
  }
});

// shared/schema/trust/eligibility-exemptions-schema.ts
import { foreignKey as foreignKey14, pgTable as pgTable38, varchar as varchar36, text as text22, jsonb as jsonb34, date as date11 } from "drizzle-orm/pg-core";
import { sql as sql37 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema36 } from "drizzle-zod";
import { z as z17 } from "zod";
var trustBenefitEligibilityExemptions, insertTrustBenefitEligibilityExemptionSchema, ymdOrDate3, createTrustBenefitEligibilityExemptionRequestSchema, updateTrustBenefitEligibilityExemptionRequestSchema;
var init_eligibility_exemptions_schema = __esm({
  "shared/schema/trust/eligibility-exemptions-schema.ts"() {
    "use strict";
    init_schema22();
    init_date();
    trustBenefitEligibilityExemptions = pgTable38("trust_benefit_eligibility_exemptions", {
      id: varchar36("id").primaryKey().default(sql37`gen_random_uuid()`),
      subscriberWorkerId: varchar36("subscriber_worker_id").notNull(),
      benefitId: varchar36("benefit_id").notNull(),
      eligibilityPlugins: varchar36("eligibility_plugins").array().notNull(),
      startYmd: date11("start_ymd").notNull(),
      endYmd: date11("end_ymd"),
      description: text22("description"),
      data: jsonb34("data")
    }, (table) => [
      foreignKey14({
        name: "trust_benefit_eligibility_exemptions_subscriber_worker_id_worke",
        columns: [table.subscriberWorkerId],
        foreignColumns: [workers.id]
      }).onDelete("cascade"),
      foreignKey14({
        name: "trust_benefit_eligibility_exemptions_benefit_id_trust_benefits_",
        columns: [table.benefitId],
        foreignColumns: [trustBenefits.id]
      }).onDelete("cascade")
    ]);
    insertTrustBenefitEligibilityExemptionSchema = createInsertSchema36(trustBenefitEligibilityExemptions).omit({
      id: true
    });
    ymdOrDate3 = z17.union([z17.string(), z17.coerce.date()]).transform((v) => toYmd(v) ?? String(v));
    createTrustBenefitEligibilityExemptionRequestSchema = z17.object({
      subscriberWorkerId: z17.string().min(1),
      benefitId: z17.string().min(1, "A benefit is required"),
      eligibilityPlugins: z17.array(z17.string()).min(1, "At least one eligibility check is required"),
      startYmd: ymdOrDate3,
      endYmd: ymdOrDate3.nullable().optional(),
      description: z17.string().nullable().optional()
    }).strict().superRefine((val, ctx) => {
      if (val.endYmd && val.endYmd <= val.startYmd) {
        ctx.addIssue({ code: z17.ZodIssueCode.custom, path: ["endYmd"], message: "endYmd must be strictly after startYmd" });
      }
    });
    updateTrustBenefitEligibilityExemptionRequestSchema = z17.object({
      benefitId: z17.string().min(1, "A benefit is required").optional(),
      eligibilityPlugins: z17.array(z17.string()).min(1, "At least one eligibility check is required").optional(),
      startYmd: ymdOrDate3.optional(),
      endYmd: ymdOrDate3.nullable().optional(),
      description: z17.string().nullable().optional()
    }).strict().superRefine((val, ctx) => {
      if (val.endYmd && val.startYmd && val.endYmd <= val.startYmd) {
        ctx.addIssue({ code: z17.ZodIssueCode.custom, path: ["endYmd"], message: "endYmd must be strictly after startYmd" });
      }
    });
  }
});

// shared/schema/edls/schema.ts
import { pgTable as pgTable39, varchar as varchar37, date as date12, integer as integer10, time, jsonb as jsonb35, unique as unique23, index as index4, text as text23, boolean as boolean9, timestamp as timestamp13 } from "drizzle-orm/pg-core";
import { sql as sql38 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema37 } from "drizzle-zod";
import { z as z18 } from "zod";
var edlsSheetStatusEnum, optionsEdlsShowStatus, insertEdlsShowStatusSchema, edlsSheets, insertEdlsSheetsSchema, edlsCrews, insertEdlsCrewsSchema, edlsAssignments, insertEdlsAssignmentsSchema, updateAssignmentExtraSchema, optionsEdlsTasks, insertEdlsTaskSchema, workerEdls, insertWorkerEdlsSchema;
var init_schema21 = __esm({
  "shared/schema/edls/schema.ts"() {
    init_schema22();
    init_job_group_schema();
    init_schema2();
    edlsSheetStatusEnum = ["draft", "request", "lock", "trash", "reserved"];
    optionsEdlsShowStatus = pgTable39("options_edls_show_status", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      name: text23("name").notNull(),
      siriusId: varchar37("sirius_id", { length: 255 }).unique("options_edls_show_status_sirius_id_unique"),
      sequence: integer10("sequence").notNull().default(0),
      data: jsonb35("data")
    });
    insertEdlsShowStatusSchema = createInsertSchema37(optionsEdlsShowStatus).omit({
      id: true
    });
    edlsSheets = pgTable39("edls_sheets", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      employerId: varchar37("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      departmentId: varchar37("department_id").notNull().references(() => optionsDepartment.id, { onDelete: "cascade" }),
      title: varchar37("title", { length: 255 }).notNull(),
      ymd: date12("ymd").notNull(),
      workerCount: integer10("worker_count").notNull().default(0),
      status: varchar37("status", { length: 50 }).notNull().default("draft"),
      supervisor: varchar37("supervisor").references(() => users.id, { onDelete: "set null" }),
      assignee: varchar37("assignee").references(() => users.id, { onDelete: "set null" }),
      jobGroupId: varchar37("job_group_id").references(() => dispatchJobGroups.id, { onDelete: "set null" }),
      facilityId: varchar37("facility_id").references(() => facilities.id, { onDelete: "set null" }),
      showStatusId: varchar37("show_status_id").references(() => optionsEdlsShowStatus.id, { onDelete: "set null" }),
      notes: text23("notes"),
      /**
       * CHANGE WATERMARK, not provenance — business data that happens to be a
       * timestamp, and a KEEP entry in `docs/provenance-columns.md` for that
       * reason. Behaviour reads it: the sheet list and the Freeman passport export
       * filter "changed since" on it, the passport export pages in its order, and
       * the EDLS worker SMS notifier uses each save's stamp as that save's
       * identity when it looks back through the sheet's snapshots.
       *
       * Refreshed by the storage layer on every create and update — from the
       * DATABASE clock, never `new Date()` — so no caller can forget it and no two
       * app hosts can order the same sheet's saves differently.
       *
       * WHO made the sheet and WHEN is a separate question, answered for every
       * logged table by `entity_metadata`; this column is not that answer and the
       * table no longer carries one of its own.
       */
      changed: timestamp13("changed").notNull().default(sql38`now()`),
      /**
       * Per-sheet opt-in for the worker-facing EDLS notifications. Off unless
       * somebody turns it on for this sheet — including every sheet that already
       * existed when the column was added — so a sheet reaching a notifier's
       * trigger status texts nobody by default. Written only by the dedicated
       * toggle endpoint, never by the general sheet create/update routes.
       */
      notificationsEnabled: boolean9("notifications_enabled").notNull().default(false),
      data: jsonb35("data")
    }, (table) => [
      index4("edls_sheets_ymd_idx").on(table.ymd)
    ]);
    insertEdlsSheetsSchema = createInsertSchema37(edlsSheets).omit({
      id: true,
      changed: true
    }).extend({
      assignee: z18.string().nullish(),
      jobGroupId: z18.string().nullish(),
      facilityId: z18.string().nullish(),
      showStatusId: z18.string().nullish()
    });
    edlsCrews = pgTable39("edls_crews", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      sheetId: varchar37("sheet_id").notNull().references(() => edlsSheets.id, { onDelete: "cascade" }),
      title: varchar37("title", { length: 255 }).notNull(),
      workerCount: integer10("worker_count").notNull(),
      location: varchar37("location", { length: 255 }),
      startTime: time("start_time").notNull(),
      endTime: time("end_time").notNull(),
      supervisor: varchar37("supervisor").references(() => users.id, { onDelete: "set null" }),
      taskId: varchar37("task_id").references(() => optionsEdlsTasks.id, { onDelete: "set null" }),
      sequence: integer10("sequence").notNull().default(0),
      data: jsonb35("data")
    }, (table) => [
      index4("edls_crews_sheet_id_idx").on(table.sheetId)
    ]);
    insertEdlsCrewsSchema = createInsertSchema37(edlsCrews).omit({
      id: true
    });
    edlsAssignments = pgTable39("edls_assignments", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      ymd: date12("ymd").notNull(),
      workerId: varchar37("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      crewId: varchar37("crew_id").references(() => edlsCrews.id, { onDelete: "restrict" }),
      // Fresh on each fill, null while cleared. Old sheet actions and in-flight
      // message receipts must not affect a later use of this durable row.
      generationId: varchar37("generation_id"),
      /**
       * RECEIPT for the message telling this worker about their assignment: it
       * means they have been told about the assignment AS IT STOOD when that
       * message went out. Set by whatever sent the message (today the EDLS sheet
       * worker SMS notifier), never from a request body.
       *
       * It is not merely provenance — it GATES SENDING. A worker holding one is
       * not texted again; any change to the assignment's values voids it, so the
       * sheet's next arrival at a trigger status texts exactly the workers whose
       * rows changed. A failed or undelivered message still counts as told: the
       * receipt records that the attempt was made, and a resend is forced by
       * editing the row, not by retrying automatically.
       *
       * Deleting the comm row clears the link rather than removing the
       * assignment, so purging the comm log never destroys scheduling data —
       * though it does hand the worker back to the next send, since the receipt
       * is gone with it.
       */
      commId: varchar37("comm_id").references(() => comm.id, { onDelete: "set null" }),
      /**
       * The WORKER'S OWN ANSWER to this assignment, given from the public
       * schedule page: null means they have not answered yet, true accepted,
       * false declined. Written only by its own storage operation
       * (`setAccepted`), never from a general update or a request body — nobody
       * answers on the worker's behalf, and staff cannot set, change, or clear
       * it.
       *
       * One answer only: the write is conditional on the row still being
       * unanswered, so a stale tab, a double tap, or a replayed request is
       * refused rather than overwriting the first answer.
       *
       * Answering is NOT a change to the assignment, so it leaves the receipt
       * (`commId`) alone — otherwise every acceptance would re-text the worker at
       * the sheet's next notifying transition. The reverse does apply: an edit to
       * the assignment's values voids the receipt AND clears the answer, because
       * the worker has neither been told about the assignment it just became nor
       * agreed to it, and is asked again.
       */
      accepted: boolean9("accepted"),
      data: jsonb35("data")
    }, (table) => [
      unique23("edls_assignments_ymd_worker_id_unique").on(table.ymd, table.workerId),
      index4("edls_assignments_worker_id_ymd_idx").on(table.workerId, table.ymd),
      index4("edls_assignments_crew_id_idx").on(table.crewId)
    ]);
    insertEdlsAssignmentsSchema = createInsertSchema37(edlsAssignments).omit({
      id: true,
      commId: true,
      accepted: true,
      generationId: true
    }).extend({
      // Retained cleared assignments may no longer belong to a crew, but new
      // assignments must always be created with their crew.
      crewId: z18.string()
    });
    updateAssignmentExtraSchema = z18.object({
      startTime: z18.string().nullable().optional(),
      note: z18.string().max(35).nullable().optional(),
      classificationId: z18.string().nullable().optional()
    });
    optionsEdlsTasks = pgTable39("options_edls_tasks", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      name: text23("name").notNull(),
      siriusId: varchar37("sirius_id", { length: 255 }),
      departmentId: varchar37("department_id").notNull().references(() => optionsDepartment.id, { onDelete: "cascade" }),
      data: jsonb35("data")
    });
    insertEdlsTaskSchema = createInsertSchema37(optionsEdlsTasks).omit({
      id: true
    });
    workerEdls = pgTable39("worker_edls", {
      id: varchar37("id").primaryKey().default(sql38`gen_random_uuid()`),
      workerId: varchar37("worker_id").notNull().unique().references(() => workers.id, { onDelete: "cascade" }),
      active: boolean9("active").notNull().default(true),
      data: jsonb35("data")
    });
    insertWorkerEdlsSchema = createInsertSchema37(workerEdls).omit({
      id: true
    });
  }
});

// shared/schema/trust/benefit-eligibility-schema.ts
import { sql as sql39 } from "drizzle-orm";
import { integer as integer11, jsonb as jsonb36, pgTable as pgTable40, unique as unique24, varchar as varchar38 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema38 } from "drizzle-zod";
var pluginConfigsBenefitEligibility, trustWmbEvents, insertTrustWmbEventSchema, insertPluginConfigBenefitEligibilitySchema;
var init_benefit_eligibility_schema = __esm({
  "shared/schema/trust/benefit-eligibility-schema.ts"() {
    "use strict";
    init_schema22();
    pluginConfigsBenefitEligibility = pgTable40("plugin_configs_benefit_eligibility", {
      id: varchar38("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      policy: varchar38("policy").references(() => policies.id, { onDelete: "cascade" }),
      benefit: varchar38("benefit").references(() => trustBenefits.id, { onDelete: "cascade" }),
      appliesTo: varchar38("applies_to")
    });
    trustWmbEvents = pgTable40("trust_wmb_events", {
      id: varchar38("id").primaryKey().default(sql39`gen_random_uuid()`),
      workerId: varchar38("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      year: integer11("year").notNull(),
      month: integer11("month").notNull(),
      benefitId: varchar38("benefit_id").notNull().references(() => trustBenefits.id, { onDelete: "cascade" }),
      eventType: varchar38("event_type").notNull(),
      data: jsonb36("data")
    }, (table) => ({
      // Declared in TABLE-column order with an explicit name (see the trust_wmb
      // constraint comment in shared/schema.ts): drizzle-kit push introspects
      // constraint columns in table order, so any other declared order
      // false-positives on db-push runs.
      uniqueWorkerYearMonthBenefitType: unique24("trust_wmb_events_worker_year_month_benefit_type_unique").on(
        table.workerId,
        table.year,
        table.month,
        table.benefitId,
        table.eventType
      )
    }));
    insertTrustWmbEventSchema = createInsertSchema38(trustWmbEvents).omit({ id: true });
    insertPluginConfigBenefitEligibilitySchema = createInsertSchema38(pluginConfigsBenefitEligibility);
  }
});

// shared/schema.ts
var schema_exports = {};
__export(schema_exports, {
  BAO_BENEFICIARY_PERCENT_EPSILON: () => BAO_BENEFICIARY_PERCENT_EPSILON,
  DEFAULT_BAO_ECHP_BREAKPOINTS: () => DEFAULT_BAO_ECHP_BREAKPOINTS,
  GRIEVANCE_CARDINALITIES: () => GRIEVANCE_CARDINALITIES,
  GRIEVANCE_TIMELINE_DAY_TYPES: () => GRIEVANCE_TIMELINE_DAY_TYPES,
  PROTOCOL_DEFAULTS: () => PROTOCOL_DEFAULTS,
  TIMELINE_ADJUSTMENT_DATA_KEY: () => TIMELINE_ADJUSTMENT_DATA_KEY,
  accrualMethodEnum: () => accrualMethodEnum,
  addressParseValidationSchema: () => addressParseValidationSchema,
  addressSuggestionSchema: () => addressSuggestionSchema,
  assignPermissionSchema: () => assignPermissionSchema,
  assignRoleSchema: () => assignRoleSchema,
  authIdentities: () => authIdentities,
  authIdentitiesRelations: () => authIdentitiesRelations,
  authProviderTypeEnum: () => authProviderTypeEnum,
  baoBeneficiaryListSchema: () => baoBeneficiaryListSchema,
  baoBeneficiarySchema: () => baoBeneficiarySchema,
  baoEchpBreakpointSchema: () => baoEchpBreakpointSchema,
  baoEchpChargeSettingsSchema: () => baoEchpChargeSettingsSchema,
  bargainingUnits: () => bargainingUnits,
  baseRateHistoryEntrySchema: () => baseRateHistoryEntrySchema,
  bookmarks: () => bookmarks,
  btuScheduleItemSchema: () => btuScheduleItemSchema,
  btuTerritories: () => btuTerritories,
  btuTerritoryReps: () => btuTerritoryReps,
  btuTerritoryWorkers: () => btuTerritoryWorkers,
  bulkMediumEnum: () => bulkMediumEnum,
  bulkMessageStatusEnum: () => bulkMessageStatusEnum,
  bulkMessages: () => bulkMessages,
  bulkMessagesEmail: () => bulkMessagesEmail,
  bulkMessagesInapp: () => bulkMessagesInapp,
  bulkMessagesPostal: () => bulkMessagesPostal,
  bulkMessagesSms: () => bulkMessagesSms,
  bulkParticipantStatusEnum: () => bulkParticipantStatusEnum,
  bulkParticipants: () => bulkParticipants,
  businessCalendarDataSchema: () => businessCalendarDataSchema,
  businessCalendarManualByday: () => businessCalendarManualByday,
  businessCalendarManualOpen: () => businessCalendarManualOpen,
  businessCalendarManualVacation: () => businessCalendarManualVacation,
  businessCalendarSources: () => businessCalendarSources,
  businessCalendars: () => businessCalendars,
  cardcheckDefinitions: () => cardcheckDefinitions,
  cardcheckStatusEnum: () => cardcheckStatusEnum,
  cardchecks: () => cardchecks,
  comm: () => comm,
  commEmail: () => commEmail,
  commEmailOptin: () => commEmailOptin,
  commInapp: () => commInapp,
  commPostal: () => commPostal,
  commPostalOptin: () => commPostalOptin,
  commSms: () => commSms,
  commSmsOptin: () => commSmsOptin,
  commTags: () => commTags,
  companies: () => companies,
  configurationRevisions: () => configurationRevisions,
  connectionDataSchema: () => connectionDataSchema,
  contactPostal: () => contactPostal,
  contacts: () => contacts,
  contractArticles: () => contractArticles,
  contractSections: () => contractSections,
  contracts: () => contracts,
  createBaoEmployerImmediateEligibilityRequestSchema: () => createBaoEmployerImmediateEligibilityRequestSchema,
  createRateHistorySchema: () => createRateHistorySchema,
  createTrustBenefitEligibilityExemptionRequestSchema: () => createTrustBenefitEligibilityExemptionRequestSchema,
  createUserSchema: () => createUserSchema,
  createWorkerTrustElectionRequestSchema: () => createWorkerTrustElectionRequestSchema,
  denorm: () => denorm,
  denormStatusEnum: () => denormStatusEnum,
  dispatchJobDepartment: () => dispatchJobDepartment,
  dispatchJobEmployerContacts: () => dispatchJobEmployerContacts,
  dispatchJobEvent: () => dispatchJobEvent,
  dispatchJobFacility: () => dispatchJobFacility,
  dispatchJobFore: () => dispatchJobFore,
  dispatchJobGroups: () => dispatchJobGroups,
  dispatchJobStatusEnum: () => dispatchJobStatusEnum,
  dispatchJobs: () => dispatchJobs,
  dispatchStatusEnum: () => dispatchStatusEnum,
  dispatchWorkerDncTypeEnum: () => dispatchWorkerDncTypeEnum,
  dispatches: () => dispatches,
  ebsDeliveryStatusEnum: () => ebsDeliveryStatusEnum,
  ebsDenorm: () => ebsDenorm,
  ebsStatus: () => ebsStatus,
  edlsAssignments: () => edlsAssignments,
  edlsCrews: () => edlsCrews,
  edlsSheetStatusEnum: () => edlsSheetStatusEnum,
  edlsSheets: () => edlsSheets,
  eligibilityPluginConfigSchema: () => eligibilityPluginConfigSchema,
  employerCompanies: () => employerCompanies,
  employerContacts: () => employerContacts,
  employerMonthlyPluginConfigSchema: () => employerMonthlyPluginConfigSchema,
  employerPolicyHistory: () => employerPolicyHistory,
  employers: () => employers,
  entityFiles: () => entityFiles,
  entityMetadata: () => entityMetadata,
  entityNotes: () => entityNotes,
  esigStatusEnum: () => esigStatusEnum,
  esigTypeEnum: () => esigTypeEnum,
  esigs: () => esigs,
  eventOccurrences: () => eventOccurrences,
  eventParticipants: () => eventParticipants,
  events: () => events,
  facilities: () => facilities,
  files: () => files,
  flood: () => flood,
  formatSSN: () => formatSSN2,
  ftpConnectionSchema: () => ftpConnectionSchema,
  gbhetPensionAccrualTiers: () => gbhetPensionAccrualTiers,
  gbhetPensionAiFactors: () => gbhetPensionAiFactors,
  gbhetPensionAnnualSummary: () => gbhetPensionAnnualSummary,
  gbhetPensionBenefitSchedules: () => gbhetPensionBenefitSchedules,
  gbhetPensionEarlyRetirementFactors: () => gbhetPensionEarlyRetirementFactors,
  gbhetPensionEmployerPlans: () => gbhetPensionEmployerPlans,
  gbhetPensionInterestRates: () => gbhetPensionInterestRates,
  gbhetPensionPayoutFactors: () => gbhetPensionPayoutFactors,
  gbhetPensionPlanYears: () => gbhetPensionPlanYears,
  gbhetPensionShareValues: () => gbhetPensionShareValues,
  generateDisplayName: () => generateDisplayName,
  grievanceComplaints: () => grievanceComplaints,
  grievanceContractSections: () => grievanceContractSections,
  grievanceContracts: () => grievanceContracts,
  grievanceEmployers: () => grievanceEmployers,
  grievanceNameDenorm: () => grievanceNameDenorm,
  grievanceRemedies: () => grievanceRemedies,
  grievanceSettlements: () => grievanceSettlements,
  grievanceStatusHistory: () => grievanceStatusHistory,
  grievanceStepsDenorm: () => grievanceStepsDenorm,
  grievanceTimelineAdjustmentSchema: () => grievanceTimelineAdjustmentSchema,
  grievanceTimelineTemplateSteps: () => grievanceTimelineTemplateSteps,
  grievanceTimelineTemplates: () => grievanceTimelineTemplates,
  grievanceUsers: () => grievanceUsers,
  grievanceWorkers: () => grievanceWorkers,
  grievances: () => grievances,
  helps: () => helps,
  insertBaoEmployerImmediateEligibilitySchema: () => insertBaoEmployerImmediateEligibilitySchema,
  insertBargainingUnitSchema: () => insertBargainingUnitSchema,
  insertBookmarkSchema: () => insertBookmarkSchema,
  insertBtuCsgSchema: () => insertBtuCsgSchema,
  insertBtuEmployerMapSchema: () => insertBtuEmployerMapSchema,
  insertBtuPoliticalDistrictCacheSchema: () => insertBtuPoliticalDistrictCacheSchema,
  insertBtuPoliticalOfficialSchema: () => insertBtuPoliticalOfficialSchema,
  insertBtuPoliticalWorkerRepSchema: () => insertBtuPoliticalWorkerRepSchema,
  insertBtuRegionSchema: () => insertBtuRegionSchema,
  insertBtuSchoolAttributesSchema: () => insertBtuSchoolAttributesSchema,
  insertBtuSchoolTypeSchema: () => insertBtuSchoolTypeSchema,
  insertBtuTerritoryRepSchema: () => insertBtuTerritoryRepSchema,
  insertBtuTerritorySchema: () => insertBtuTerritorySchema,
  insertBtuTerritoryWorkerSchema: () => insertBtuTerritoryWorkerSchema,
  insertBulkMessageSchema: () => insertBulkMessageSchema,
  insertBulkMessagesEmailSchema: () => insertBulkMessagesEmailSchema,
  insertBulkMessagesInappSchema: () => insertBulkMessagesInappSchema,
  insertBulkMessagesPostalSchema: () => insertBulkMessagesPostalSchema,
  insertBulkMessagesSmsSchema: () => insertBulkMessagesSmsSchema,
  insertBulkParticipantSchema: () => insertBulkParticipantSchema,
  insertBusinessCalendarManualBydaySchema: () => insertBusinessCalendarManualBydaySchema,
  insertBusinessCalendarManualOpenSchema: () => insertBusinessCalendarManualOpenSchema,
  insertBusinessCalendarManualVacationSchema: () => insertBusinessCalendarManualVacationSchema,
  insertBusinessCalendarSchema: () => insertBusinessCalendarSchema,
  insertCardcheckDefinitionSchema: () => insertCardcheckDefinitionSchema,
  insertCardcheckSchema: () => insertCardcheckSchema,
  insertClassificationSchema: () => insertClassificationSchema,
  insertCommEmailOptinSchema: () => insertCommEmailOptinSchema,
  insertCommEmailSchema: () => insertCommEmailSchema,
  insertCommInappSchema: () => insertCommInappSchema,
  insertCommPostalOptinSchema: () => insertCommPostalOptinSchema,
  insertCommPostalSchema: () => insertCommPostalSchema,
  insertCommSchema: () => insertCommSchema,
  insertCommSmsOptinSchema: () => insertCommSmsOptinSchema,
  insertCommSmsSchema: () => insertCommSmsSchema,
  insertCommTagLinkSchema: () => insertCommTagLinkSchema,
  insertCommTagSchema: () => insertCommTagSchema,
  insertCompanySchema: () => insertCompanySchema,
  insertContactPostalSchema: () => insertContactPostalSchema,
  insertContactSchema: () => insertContactSchema,
  insertContractArticleSchema: () => insertContractArticleSchema,
  insertContractSchema: () => insertContractSchema,
  insertContractSectionSchema: () => insertContractSectionSchema,
  insertDenormSchema: () => insertDenormSchema,
  insertDepartmentSchema: () => insertDepartmentSchema,
  insertDispatchJobDepartmentSchema: () => insertDispatchJobDepartmentSchema,
  insertDispatchJobEmployerContactSchema: () => insertDispatchJobEmployerContactSchema,
  insertDispatchJobEventSchema: () => insertDispatchJobEventSchema,
  insertDispatchJobFacilitySchema: () => insertDispatchJobFacilitySchema,
  insertDispatchJobForeSchema: () => insertDispatchJobForeSchema,
  insertDispatchJobGroupSchema: () => insertDispatchJobGroupSchema,
  insertDispatchJobSchema: () => insertDispatchJobSchema,
  insertDispatchJobTypeSchema: () => insertDispatchJobTypeSchema,
  insertDispatchSchema: () => insertDispatchSchema,
  insertEbsDenormSchema: () => insertEbsDenormSchema,
  insertEbsStatusSchema: () => insertEbsStatusSchema,
  insertEdlsAssignmentsSchema: () => insertEdlsAssignmentsSchema,
  insertEdlsCrewsSchema: () => insertEdlsCrewsSchema,
  insertEdlsSheetsSchema: () => insertEdlsSheetsSchema,
  insertEdlsShowStatusSchema: () => insertEdlsShowStatusSchema,
  insertEdlsTaskSchema: () => insertEdlsTaskSchema,
  insertEmployerCompanySchema: () => insertEmployerCompanySchema,
  insertEmployerContactSchema: () => insertEmployerContactSchema,
  insertEmployerContactTypeSchema: () => insertEmployerContactTypeSchema,
  insertEmployerPolicyHistorySchema: () => insertEmployerPolicyHistorySchema,
  insertEmployerSchema: () => insertEmployerSchema,
  insertEmployerTypeSchema: () => insertEmployerTypeSchema,
  insertEmploymentStatusSchema: () => insertEmploymentStatusSchema,
  insertEntityFileSchema: () => insertEntityFileSchema,
  insertEntityNoteSchema: () => insertEntityNoteSchema,
  insertEsigSchema: () => insertEsigSchema,
  insertEventOccurrenceSchema: () => insertEventOccurrenceSchema,
  insertEventParticipantSchema: () => insertEventParticipantSchema,
  insertEventSchema: () => insertEventSchema,
  insertEventTypeSchema: () => insertEventTypeSchema,
  insertFacilitySchema: () => insertFacilitySchema,
  insertFileSchema: () => insertFileSchema,
  insertFloodSchema: () => insertFloodSchema,
  insertFreemanCrewleadSchema: () => insertFreemanCrewleadSchema,
  insertFreemanEdlsMigrateSchema: () => insertFreemanEdlsMigrateSchema,
  insertGbhetPensionAccrualTierSchema: () => insertGbhetPensionAccrualTierSchema,
  insertGbhetPensionAiFactorSchema: () => insertGbhetPensionAiFactorSchema,
  insertGbhetPensionAnnualSummarySchema: () => insertGbhetPensionAnnualSummarySchema,
  insertGbhetPensionBenefitScheduleSchema: () => insertGbhetPensionBenefitScheduleSchema,
  insertGbhetPensionEarlyRetirementFactorSchema: () => insertGbhetPensionEarlyRetirementFactorSchema,
  insertGbhetPensionEmployerPlanSchema: () => insertGbhetPensionEmployerPlanSchema,
  insertGbhetPensionInterestRateSchema: () => insertGbhetPensionInterestRateSchema,
  insertGbhetPensionPayoutFactorSchema: () => insertGbhetPensionPayoutFactorSchema,
  insertGbhetPensionPlanYearSchema: () => insertGbhetPensionPlanYearSchema,
  insertGbhetPensionShareValueSchema: () => insertGbhetPensionShareValueSchema,
  insertGenderOptionSchema: () => insertGenderOptionSchema,
  insertGrievanceComplaintSchema: () => insertGrievanceComplaintSchema,
  insertGrievanceContractSchema: () => insertGrievanceContractSchema,
  insertGrievanceContractSectionSchema: () => insertGrievanceContractSectionSchema,
  insertGrievanceEmployerSchema: () => insertGrievanceEmployerSchema,
  insertGrievanceNameDenormSchema: () => insertGrievanceNameDenormSchema,
  insertGrievanceRemedySchema: () => insertGrievanceRemedySchema,
  insertGrievanceSchema: () => insertGrievanceSchema,
  insertGrievanceSettlementSchema: () => insertGrievanceSettlementSchema,
  insertGrievanceStatusHistorySchema: () => insertGrievanceStatusHistorySchema,
  insertGrievanceStepsDenormSchema: () => insertGrievanceStepsDenormSchema,
  insertGrievanceTimelineTemplateSchema: () => insertGrievanceTimelineTemplateSchema,
  insertGrievanceTimelineTemplateStepSchema: () => insertGrievanceTimelineTemplateStepSchema,
  insertGrievanceUserSchema: () => insertGrievanceUserSchema,
  insertGrievanceWorkerSchema: () => insertGrievanceWorkerSchema,
  insertHelpSchema: () => insertHelpSchema,
  insertJobRunSchema: () => insertJobRunSchema,
  insertLedgerAccountSchema: () => insertLedgerAccountSchema,
  insertLedgerEaSchema: () => insertLedgerEaSchema,
  insertLedgerGatewayCustomerSchema: () => insertLedgerGatewayCustomerSchema,
  insertLedgerPaymentBatchAssignmentSchema: () => insertLedgerPaymentBatchAssignmentSchema,
  insertLedgerPaymentBatchSchema: () => insertLedgerPaymentBatchSchema,
  insertLedgerPaymentMethodSchema: () => insertLedgerPaymentMethodSchema,
  insertLedgerPaymentSchema: () => insertLedgerPaymentSchema,
  insertLedgerPaymentTypeSchema: () => insertLedgerPaymentTypeSchema,
  insertLedgerSchema: () => insertLedgerSchema,
  insertOptionsCertificationsSchema: () => insertOptionsCertificationsSchema,
  insertOptionsGrievanceCategorySchema: () => insertOptionsGrievanceCategorySchema,
  insertOptionsGrievanceComplaintSchema: () => insertOptionsGrievanceComplaintSchema,
  insertOptionsGrievanceRemedySchema: () => insertOptionsGrievanceRemedySchema,
  insertOptionsGrievanceRoleSchema: () => insertOptionsGrievanceRoleSchema,
  insertOptionsGrievanceSettlementTypeSchema: () => insertOptionsGrievanceSettlementTypeSchema,
  insertOptionsGrievanceStatusSchema: () => insertOptionsGrievanceStatusSchema,
  insertOptionsGrievanceStepsSchema: () => insertOptionsGrievanceStepsSchema,
  insertOptionsSkillsSchema: () => insertOptionsSkillsSchema,
  insertOptionsWorkerBadgeTypeSchema: () => insertOptionsWorkerBadgeTypeSchema,
  insertOptionsWorkerRatingsSchema: () => insertOptionsWorkerRatingsSchema,
  insertOptionsWorkerRelationTypeSchema: () => insertOptionsWorkerRelationTypeSchema,
  insertPhoneNumberSchema: () => insertPhoneNumberSchema,
  insertPluginConfigBenefitEligibilitySchema: () => insertPluginConfigBenefitEligibilitySchema,
  insertPluginConfigChargeSchema: () => insertPluginConfigChargeSchema,
  insertPluginConfigCronSchema: () => insertPluginConfigCronSchema,
  insertPluginConfigDashboardSchema: () => insertPluginConfigDashboardSchema,
  insertPluginConfigDispatchSchema: () => insertPluginConfigDispatchSchema,
  insertPluginConfigEventNotifierSchema: () => insertPluginConfigEventNotifierSchema,
  insertPluginConfigQuicksearchSchema: () => insertPluginConfigQuicksearchSchema,
  insertPluginConfigSchema: () => insertPluginConfigSchema,
  insertPluginConfigTrustProviderEdiSchema: () => insertPluginConfigTrustProviderEdiSchema,
  insertPluginConfigWcVendorsSchema: () => insertPluginConfigWcVendorsSchema,
  insertPolicySchema: () => insertPolicySchema,
  insertRoleSchema: () => insertRoleSchema,
  insertSessionHistorySchema: () => insertSessionHistorySchema,
  insertSftpClientDestinationSchema: () => insertSftpClientDestinationSchema,
  insertSnapshotSchema: () => insertSnapshotSchema,
  insertTrustBenefitEligibilityExemptionSchema: () => insertTrustBenefitEligibilityExemptionSchema,
  insertTrustBenefitSchema: () => insertTrustBenefitSchema,
  insertTrustBenefitTypeSchema: () => insertTrustBenefitTypeSchema,
  insertTrustProviderContactSchema: () => insertTrustProviderContactSchema,
  insertTrustProviderSchema: () => insertTrustProviderSchema,
  insertTrustProviderTypeSchema: () => insertTrustProviderTypeSchema,
  insertTrustWmbEventSchema: () => insertTrustWmbEventSchema,
  insertTrustWmbScanQueueSchema: () => insertTrustWmbScanQueueSchema,
  insertTrustWmbScanStatusSchema: () => insertTrustWmbScanStatusSchema,
  insertTrustWmbSchema: () => insertTrustWmbSchema,
  insertUserSchema: () => insertUserSchema,
  insertVariableSchema: () => insertVariableSchema,
  insertWcCacheSchema: () => insertWcCacheSchema,
  insertWcStatsSchema: () => insertWcStatsSchema,
  insertWizardEmployerMonthlySchema: () => insertWizardEmployerMonthlySchema,
  insertWizardEmploymentStatusMappingSchema: () => insertWizardEmploymentStatusMappingSchema,
  insertWizardFeedMappingSchema: () => insertWizardFeedMappingSchema,
  insertWizardReportDataSchema: () => insertWizardReportDataSchema,
  insertWizardSchema: () => insertWizardSchema,
  insertWorkerAatSchema: () => insertWorkerAatSchema,
  insertWorkerBadgeDenormSchema: () => insertWorkerBadgeDenormSchema,
  insertWorkerBanSchema: () => insertWorkerBanSchema,
  insertWorkerCertificationSchema: () => insertWorkerCertificationSchema,
  insertWorkerDispatchAsiSchema: () => insertWorkerDispatchAsiSchema,
  insertWorkerDispatchDepartmentSchema: () => insertWorkerDispatchDepartmentSchema,
  insertWorkerDispatchDncSchema: () => insertWorkerDispatchDncSchema,
  insertWorkerDispatchEbaSchema: () => insertWorkerDispatchEbaSchema,
  insertWorkerDispatchEligDenormSchema: () => insertWorkerDispatchEligDenormSchema,
  insertWorkerDispatchHfeSchema: () => insertWorkerDispatchHfeSchema,
  insertWorkerDispatchStatusSchema: () => insertWorkerDispatchStatusSchema,
  insertWorkerEdlsSchema: () => insertWorkerEdlsSchema,
  insertWorkerEmploymentDenormSchema: () => insertWorkerEmploymentDenormSchema,
  insertWorkerHoursSchema: () => insertWorkerHoursSchema,
  insertWorkerIdSchema: () => insertWorkerIdSchema,
  insertWorkerIdTypeSchema: () => insertWorkerIdTypeSchema,
  insertWorkerMshDenormSchema: () => insertWorkerMshDenormSchema,
  insertWorkerMshSchema: () => insertWorkerMshSchema,
  insertWorkerRatingsSchema: () => insertWorkerRatingsSchema,
  insertWorkerRelationSchema: () => insertWorkerRelationSchema,
  insertWorkerSchema: () => insertWorkerSchema,
  insertWorkerSkillsSchema: () => insertWorkerSkillsSchema,
  insertWorkerStewardAssignmentSchema: () => insertWorkerStewardAssignmentSchema,
  insertWorkerTosSchema: () => insertWorkerTosSchema,
  insertWorkerTrustElectionSchema: () => insertWorkerTrustElectionSchema,
  insertWorkerWsSchema: () => insertWorkerWsSchema,
  insertWorkerWshDenormSchema: () => insertWorkerWshDenormSchema,
  insertWorkerWshSchema: () => insertWorkerWshSchema,
  insertWsClientCredentialSchema: () => insertWsClientCredentialSchema,
  insertWsClientGrantSchema: () => insertWsClientGrantSchema,
  insertWsClientIpRuleSchema: () => insertWsClientIpRuleSchema,
  insertWsClientSchema: () => insertWsClientSchema,
  insertWsStatsSchema: () => insertWsStatsSchema,
  jobRuns: () => jobRuns,
  jobTypeBullpenEnum: () => jobTypeBullpenEnum,
  jobTypeEligibilitySchema: () => jobTypeEligibilitySchema,
  jobTypePrimarySettingEnum: () => jobTypePrimarySettingEnum,
  ledger: () => ledger,
  ledgerAccountDataSchema: () => ledgerAccountDataSchema,
  ledgerAccounts: () => ledgerAccounts,
  ledgerEa: () => ledgerEa,
  ledgerGatewayCustomers: () => ledgerGatewayCustomers,
  ledgerPaymentBatchAssignments: () => ledgerPaymentBatchAssignments,
  ledgerPaymentBatches: () => ledgerPaymentBatches,
  ledgerPaymentMethods: () => ledgerPaymentMethods,
  ledgerPayments: () => ledgerPayments,
  letterTemplates: () => letterTemplates,
  optionsCertifications: () => optionsCertifications,
  optionsClassifications: () => optionsClassifications,
  optionsCommTags: () => optionsCommTags,
  optionsDepartment: () => optionsDepartment,
  optionsDispatchJobType: () => optionsDispatchJobType,
  optionsEdlsShowStatus: () => optionsEdlsShowStatus,
  optionsEdlsTasks: () => optionsEdlsTasks,
  optionsEmployerContactType: () => optionsEmployerContactType,
  optionsEmployerType: () => optionsEmployerType,
  optionsEmploymentStatus: () => optionsEmploymentStatus,
  optionsEventType: () => optionsEventType,
  optionsFileType: () => optionsFileType,
  optionsGender: () => optionsGender,
  optionsGrievanceCategory: () => optionsGrievanceCategory,
  optionsGrievanceComplaints: () => optionsGrievanceComplaints,
  optionsGrievanceRemedies: () => optionsGrievanceRemedies,
  optionsGrievanceRoles: () => optionsGrievanceRoles,
  optionsGrievanceSettlementType: () => optionsGrievanceSettlementType,
  optionsGrievanceStatus: () => optionsGrievanceStatus,
  optionsGrievanceSteps: () => optionsGrievanceSteps,
  optionsIndustry: () => optionsIndustry,
  optionsLedgerPaymentType: () => optionsLedgerPaymentType,
  optionsNoteType: () => optionsNoteType,
  optionsSkills: () => optionsSkills,
  optionsTrustBenefitType: () => optionsTrustBenefitType,
  optionsTrustProviderType: () => optionsTrustProviderType,
  optionsWorkerBadgeTypes: () => optionsWorkerBadgeTypes,
  optionsWorkerBanType: () => optionsWorkerBanType,
  optionsWorkerIdType: () => optionsWorkerIdType,
  optionsWorkerMs: () => optionsWorkerMs,
  optionsWorkerRatings: () => optionsWorkerRatings,
  optionsWorkerRelationType: () => optionsWorkerRelationType,
  optionsWorkerWs: () => optionsWorkerWs,
  parseAddressRequestSchema: () => parseAddressRequestSchema,
  parseAddressResponseSchema: () => parseAddressResponseSchema,
  parseSSN: () => parseSSN,
  pensionPlanTypeEnum: () => pensionPlanTypeEnum,
  phoneNumbers: () => phoneNumbers,
  pluginConfigs: () => pluginConfigs,
  pluginConfigsBenefitEligibility: () => pluginConfigsBenefitEligibility,
  pluginConfigsCharge: () => pluginConfigsCharge,
  pluginConfigsCron: () => pluginConfigsCron,
  pluginConfigsDashboard: () => pluginConfigsDashboard,
  pluginConfigsDispatch: () => pluginConfigsDispatch,
  pluginConfigsEventNotifier: () => pluginConfigsEventNotifier,
  pluginConfigsFlood: () => pluginConfigsFlood,
  pluginConfigsQuicksearch: () => pluginConfigsQuicksearch,
  pluginConfigsTrustProviderEdi: () => pluginConfigsTrustProviderEdi,
  pluginConfigsWcVendors: () => pluginConfigsWcVendors,
  policies: () => policies,
  processes: () => processes,
  readTimelineAdjustment: () => readTimelineAdjustment,
  rolePermissions: () => rolePermissions,
  roles: () => roles,
  semaphores: () => semaphores,
  sessionHistory: () => sessionHistory,
  sessions: () => sessions,
  sftpClientDestinations: () => sftpClientDestinations,
  sftpConnectionSchema: () => sftpConnectionSchema,
  sitespecificBaoEmployerImmediateEligibility: () => sitespecificBaoEmployerImmediateEligibility,
  sitespecificBtuCsg: () => sitespecificBtuCsg,
  sitespecificBtuEmployerMap: () => sitespecificBtuEmployerMap,
  sitespecificBtuPoliticalDistrictCache: () => sitespecificBtuPoliticalDistrictCache,
  sitespecificBtuPoliticalOfficials: () => sitespecificBtuPoliticalOfficials,
  sitespecificBtuPoliticalWorkerReps: () => sitespecificBtuPoliticalWorkerReps,
  sitespecificBtuRegions: () => sitespecificBtuRegions,
  sitespecificBtuSchoolAttributes: () => sitespecificBtuSchoolAttributes,
  sitespecificBtuSchoolTypes: () => sitespecificBtuSchoolTypes,
  sitespecificFreemanCrewleads: () => sitespecificFreemanCrewleads,
  sitespecificFreemanEdlsMigrate: () => sitespecificFreemanEdlsMigrate,
  snapshots: () => snapshots,
  structuredAddressSchema: () => structuredAddressSchema,
  trustBenefitEligibilityExemptions: () => trustBenefitEligibilityExemptions,
  trustBenefits: () => trustBenefits,
  trustProviderContacts: () => trustProviderContacts,
  trustProviders: () => trustProviders,
  trustWmb: () => trustWmb,
  trustWmbEvents: () => trustWmbEvents,
  trustWmbScanQueue: () => trustWmbScanQueue,
  trustWmbScanStatus: () => trustWmbScanStatus,
  unformatSSN: () => unformatSSN,
  updateAssignmentExtraSchema: () => updateAssignmentExtraSchema,
  updateBaoEmployerImmediateEligibilityRequestSchema: () => updateBaoEmployerImmediateEligibilityRequestSchema,
  updateEmploymentStatusSchema: () => updateEmploymentStatusSchema,
  updateTrustBenefitEligibilityExemptionRequestSchema: () => updateTrustBenefitEligibilityExemptionRequestSchema,
  updateWorkerTrustElectionRequestSchema: () => updateWorkerTrustElectionRequestSchema,
  updateWorkerWsSchema: () => updateWorkerWsSchema,
  upsertUserSchema: () => upsertUserSchema,
  userRoles: () => userRoles,
  users: () => users,
  validateSSN: () => validateSSN,
  variables: () => variables,
  vdbElectionTypeEnum: () => vdbElectionTypeEnum,
  wcCache: () => wcCache,
  wcCacheOutcomeEnum: () => wcCacheOutcomeEnum,
  wcStats: () => wcStats,
  winstonLogs: () => winstonLogs,
  wizardDataSchema: () => wizardDataSchema,
  wizardEmployerMonthly: () => wizardEmployerMonthly,
  wizardEmploymentStatusMappings: () => wizardEmploymentStatusMappings,
  wizardFeedMappings: () => wizardFeedMappings,
  wizardReportData: () => wizardReportData,
  wizardStepProgressSchema: () => wizardStepProgressSchema,
  wizardStepStatusSchema: () => wizardStepStatusSchema,
  wizards: () => wizards,
  workerAat: () => workerAat,
  workerBadgesDenorm: () => workerBadgesDenorm,
  workerBans: () => workerBans,
  workerCertificationStatusEnum: () => workerCertificationStatusEnum,
  workerCertifications: () => workerCertifications,
  workerDispatchAsi: () => workerDispatchAsi,
  workerDispatchDepartment: () => workerDispatchDepartment,
  workerDispatchDepartmentPreferenceEnum: () => workerDispatchDepartmentPreferenceEnum,
  workerDispatchDnc: () => workerDispatchDnc,
  workerDispatchEba: () => workerDispatchEba,
  workerDispatchEligDenorm: () => workerDispatchEligDenorm,
  workerDispatchHfe: () => workerDispatchHfe,
  workerDispatchStatus: () => workerDispatchStatus,
  workerDispatchStatusEnum: () => workerDispatchStatusEnum,
  workerEdls: () => workerEdls,
  workerEmploymentDenorm: () => workerEmploymentDenorm,
  workerHours: () => workerHours,
  workerIds: () => workerIds,
  workerMsh: () => workerMsh,
  workerMshDenorm: () => workerMshDenorm,
  workerRatings: () => workerRatings,
  workerRelations: () => workerRelations,
  workerSkills: () => workerSkills,
  workerStewardAssignments: () => workerStewardAssignments,
  workerTos: () => workerTos,
  workerTrustElections: () => workerTrustElections,
  workerWsh: () => workerWsh,
  workerWshDenorm: () => workerWshDenorm,
  workers: () => workers,
  wsClientCredentials: () => wsClientCredentials,
  wsClientGrants: () => wsClientGrants,
  wsClientIpRules: () => wsClientIpRules,
  wsClientStatusEnum: () => wsClientStatusEnum,
  wsClients: () => wsClients,
  wsStats: () => wsStats
});
import { sql as sql40, relations } from "drizzle-orm";
import { foreignKey as foreignKey15, pgTable as pgTable41, pgEnum as pgEnum6, text as text24, varchar as varchar39, boolean as boolean10, timestamp as timestamp14, date as date13, primaryKey, jsonb as jsonb37, doublePrecision as doublePrecision2, integer as integer12, unique as unique25, serial, bigserial, bigint, index as index5, uniqueIndex as uniqueIndex4, numeric as numeric4, check as check3 } from "drizzle-orm/pg-core";
import { createInsertSchema as createInsertSchema39 } from "drizzle-zod";
import { z as z19 } from "zod";
function generateDisplayName(components) {
  const parts = [];
  if (components.title) parts.push(components.title);
  if (components.given) parts.push(components.given);
  if (components.middle) parts.push(components.middle);
  if (components.family) parts.push(components.family);
  if (components.generational) parts.push(components.generational);
  let name = parts.join(" ");
  if (components.credentials) {
    name += `, ${components.credentials}`;
  }
  return name || "Unnamed Contact";
}
function formatSSN2(ssn) {
  if (!ssn) return "";
  try {
    const parsed = parseSSN(ssn);
    return formatSSN(parsed, "dashed");
  } catch {
    return ssn;
  }
}
function unformatSSN(ssn) {
  try {
    return parseSSN(ssn);
  } catch {
    return ssn.replace(/\D/g, "");
  }
}
var sessions, users, authProviderTypeEnum, authIdentities, authIdentitiesRelations, roles, userRoles, rolePermissions, contacts, workers, optionsWorkerBanType, optionsNoteType, optionsFileType, entityNotes, workerBans, employers, policies, bargainingUnits, employerPolicyHistory, employerContacts, workerHours, trustProviders, trustProviderContacts, trustBenefits, trustWmb, trustWmbScanStatus, trustWmbScanQueue, configurationRevisions, variables, optionsGender, optionsWorkerIdType, optionsTrustBenefitType, optionsLedgerPaymentType, optionsEmployerContactType, optionsEmployerType, optionsDepartment, optionsClassifications, optionsIndustry, optionsWorkerWs, optionsWorkerMs, optionsEmploymentStatus, optionsTrustProviderType, optionsCommTags, optionsEventType, events, eventOccurrences, eventParticipants, workerIds, workerWsh, workerMsh, contactPostal, phoneNumbers, bookmarks, ledgerPaymentMethods, ledgerGatewayCustomers, insertLedgerGatewayCustomerSchema, ledgerAccounts, ledgerPayments, ledgerEa, ledger, wizards, wizardEmployerMonthly, wizardFeedMappings, wizardEmploymentStatusMappings, wizardReportData, files, entityFiles, insertEntityFileSchema, entityMetadata, esigStatusEnum, esigTypeEnum, esigs, winstonLogs, insertUserSchema, upsertUserSchema, createUserSchema, insertRoleSchema, insertContactSchema, insertWorkerSchema, insertWorkerBanSchema, insertEntityNoteSchema, insertEmployerSchema, insertPolicySchema, insertBargainingUnitSchema, insertEmployerContactSchema, insertTrustProviderContactSchema, insertWorkerHoursSchema, insertTrustProviderSchema, insertTrustBenefitSchema, insertTrustWmbSchema, insertTrustWmbScanStatusSchema, insertTrustWmbScanQueueSchema, insertVariableSchema, insertContactPostalSchema, insertPhoneNumberSchema, insertBookmarkSchema, insertLedgerPaymentMethodSchema, ledgerAccountDataSchema, insertLedgerAccountSchema, insertLedgerPaymentSchema, insertLedgerEaSchema, insertLedgerSchema, insertWizardSchema, insertWizardEmployerMonthlySchema, insertWizardFeedMappingSchema, insertWizardEmploymentStatusMappingSchema, insertWizardReportDataSchema, insertGenderOptionSchema, insertWorkerIdTypeSchema, insertWorkerIdSchema, insertWorkerWshSchema, insertWorkerMshSchema, insertEmployerPolicyHistorySchema, insertTrustBenefitTypeSchema, insertLedgerPaymentTypeSchema, insertEmployerContactTypeSchema, insertEmployerTypeSchema, insertDepartmentSchema, insertClassificationSchema, insertTrustProviderTypeSchema, insertEventTypeSchema, insertCommTagSchema, insertWorkerWsSchema, updateWorkerWsSchema, insertEmploymentStatusSchema, updateEmploymentStatusSchema, assignRoleSchema, assignPermissionSchema, wizardStepProgressSchema, wizardStepStatusSchema, wizardDataSchema, insertFileSchema, insertEsigSchema, insertEventSchema, insertEventOccurrenceSchema, insertEventParticipantSchema, parseAddressRequestSchema, structuredAddressSchema, addressSuggestionSchema, addressParseValidationSchema, parseAddressResponseSchema, employerMonthlyPluginConfigSchema, pluginConfigs, insertPluginConfigSchema, pluginConfigsCharge, insertPluginConfigChargeSchema, pluginConfigsDashboard, insertPluginConfigDashboardSchema, pluginConfigsQuicksearch, insertPluginConfigQuicksearchSchema, pluginConfigsWcVendors, insertPluginConfigWcVendorsSchema, pluginConfigsEventNotifier, insertPluginConfigEventNotifierSchema, pluginConfigsFlood, pluginConfigsCron, insertPluginConfigCronSchema, denormStatusEnum, denorm, insertDenormSchema, workerMshDenorm, insertWorkerMshDenormSchema, workerWshDenorm, insertWorkerWshDenormSchema, workerEmploymentDenorm, insertWorkerEmploymentDenormSchema, ebsDenorm, insertEbsDenormSchema, ebsDeliveryStatusEnum, ebsStatus, insertEbsStatusSchema, baseRateHistoryEntrySchema, createRateHistorySchema, jobRuns, insertJobRunSchema, letterTemplates, comm, insertCommSchema, commSms, insertCommSmsSchema, commEmail, insertCommEmailSchema, commSmsOptin, ipAddressRegex, insertCommSmsOptinSchema, commEmailOptin, insertCommEmailOptinSchema, commPostal, insertCommPostalSchema, commPostalOptin, insertCommPostalOptinSchema, commInapp, insertCommInappSchema, commTags, insertCommTagLinkSchema, flood, insertFloodSchema, snapshots, insertSnapshotSchema, businessCalendarSources, businessCalendarDataSchema, businessCalendars, businessCalendarManualByday, businessCalendarManualVacation, businessCalendarManualOpen, ymdString, insertBusinessCalendarSchema, insertBusinessCalendarManualBydaySchema, insertBusinessCalendarManualVacationSchema, insertBusinessCalendarManualOpenSchema, helps, insertHelpSchema;
var init_schema22 = __esm({
  "shared/schema.ts"() {
    init_date();
    init_processes_schema();
    init_semaphores_schema();
    init_schema23();
    init_fore_schema();
    init_facility_schema();
    init_bullpen_schema();
    init_department_schema();
    init_dnc_schema();
    init_hfe_schema();
    init_asi_schema();
    init_eba_schema();
    init_job_group_schema();
    init_schema2();
    init_eligibility_config();
    init_schema3();
    init_schema4();
    init_schema5();
    init_schema6();
    init_schema7();
    init_schema8();
    init_company_schema();
    init_schema9();
    init_sftp_client_schema();
    init_session_history_schema();
    init_provider_edi_schema();
    init_political_schema();
    init_schema10();
    init_schema11();
    init_package_schema();
    init_schema12();
    init_settlement_schema();
    init_contract_schema();
    init_schema13();
    init_schema14();
    init_schema15();
    init_schema16();
    init_schema17();
    init_schema18();
    init_schema19();
    init_schema20();
    init_elections_schema();
    init_eligibility_exemptions_schema();
    init_schema21();
    init_ssn();
    init_ssn();
    init_benefit_eligibility_schema();
    sessions = pgTable41(
      "sessions",
      {
        sid: varchar39("sid").primaryKey(),
        sess: jsonb37("sess").notNull(),
        expire: timestamp14("expire").notNull()
      },
      (table) => [index5("IDX_session_expire").on(table.expire)]
    );
    users = pgTable41("users", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      email: varchar39("email").notNull(),
      firstName: varchar39("first_name"),
      lastName: varchar39("last_name"),
      profileImageUrl: varchar39("profile_image_url"),
      accountStatus: varchar39("account_status").default("pending").notNull(),
      isActive: boolean10("is_active").default(true).notNull(),
      /** Authentication revocation generation; only storage may advance it. */
      sessionVersion: integer12("session_version").default(0).notNull(),
      /**
       * When the account last signed in. Behaviour, not provenance: it is not a
       * record of the account being changed, and nothing else records it.
       *
       * The account's own creation and last-changed stamps are NOT here — they
       * live in `entity_metadata`, which also names the person responsible. See
       * docs/provenance-columns.md.
       */
      lastLogin: timestamp14("last_login"),
      /**
       * The person's own IANA time zone, or null when they have not chosen one.
       *
       * DISPLAY ONLY. Nothing stored anywhere is written in this zone — it decides
       * what a given viewer is shown and nothing else. Null does not mean "use the
       * system zone": it means "no explicit choice", which resolves to the
       * viewer's own runtime zone when site policy allows personal zones. See
       * resolveEffectiveTimeZone in shared/utils/timezone.ts, which is the only
       * place that decision is made.
       */
      timezone: varchar39("timezone"),
      data: jsonb37("data")
    }, (table) => [
      uniqueIndex4("users_email_normalized_unique").on(sql40`lower(nullif(btrim(${table.email}::text), ''::text))`)
    ]);
    authProviderTypeEnum = pgEnum6("auth_provider_type", [
      "replit",
      "okta",
      "saml",
      "oauth",
      "local",
      "clerk"
    ]);
    authIdentities = pgTable41(
      "auth_identities",
      {
        id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
        userId: varchar39("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        providerType: authProviderTypeEnum("provider_type").notNull(),
        externalId: varchar39("external_id").notNull(),
        email: varchar39("email"),
        displayName: varchar39("display_name"),
        profileImageUrl: varchar39("profile_image_url"),
        passwordHash: varchar39("password_hash"),
        refreshToken: text24("refresh_token"),
        metadata: jsonb37("metadata"),
        createdAt: timestamp14("created_at").default(sql40`now()`),
        updatedAt: timestamp14("updated_at").default(sql40`now()`),
        lastUsedAt: timestamp14("last_used_at")
      },
      (table) => [
        index5("idx_auth_identities_user").on(table.userId),
        uniqueIndex4("idx_auth_identities_provider_external_unique").on(
          table.providerType,
          table.externalId
        )
      ]
    );
    authIdentitiesRelations = relations(authIdentities, ({ one }) => ({
      user: one(users, {
        fields: [authIdentities.userId],
        references: [users.id]
      })
    }));
    roles = pgTable41("roles", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull().unique(),
      description: text24("description"),
      sequence: integer12("sequence").notNull().default(0)
    });
    userRoles = pgTable41("user_roles", {
      userId: varchar39("user_id").notNull(),
      roleId: varchar39("role_id").notNull(),
      assignedAt: timestamp14("assigned_at").default(sql40`now()`).notNull()
    }, (table) => ({
      pk: primaryKey({ columns: [table.userId, table.roleId] })
    }));
    rolePermissions = pgTable41("role_permissions", {
      roleId: varchar39("role_id").notNull(),
      permissionKey: text24("permission_key").notNull(),
      // Changed from permissionId to permissionKey
      assignedAt: timestamp14("assigned_at").default(sql40`now()`).notNull()
    }, (table) => ({
      pk: primaryKey({ columns: [table.roleId, table.permissionKey] })
    }));
    contacts = pgTable41("contacts", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      title: text24("title"),
      given: text24("given"),
      middle: text24("middle"),
      family: text24("family"),
      generational: text24("generational"),
      credentials: text24("credentials"),
      displayName: text24("display_name").notNull(),
      email: text24("email"),
      birthDate: date13("birth_date"),
      gender: varchar39("gender").references(() => optionsGender.id, { onDelete: "set null" }),
      genderNota: text24("gender_nota"),
      genderCalc: text24("gender_calc")
    }, (table) => [
      uniqueIndex4("contacts_email_normalized_unique").on(sql40`lower(nullif(btrim(${table.email}), ''::text))`)
    ]);
    workers = pgTable41("workers", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: serial("sirius_id").notNull().unique(),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      ssn: text24("ssn").unique(),
      bargainingUnitId: varchar39("bargaining_unit_id").references(() => bargainingUnits.id, { onDelete: "set null" }),
      data: jsonb37("data")
    });
    optionsWorkerBanType = pgTable41("options_worker_ban_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      siriusId: text24("sirius_id").unique(),
      data: jsonb37("data")
    });
    optionsNoteType = pgTable41("options_note_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      siriusId: text24("sirius_id").unique(),
      data: jsonb37("data")
    });
    optionsFileType = pgTable41("options_file_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      siriusId: text24("sirius_id").unique(),
      data: jsonb37("data")
    });
    entityNotes = pgTable41("entity_notes", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      contextId: varchar39("context_id").notNull(),
      entityId: varchar39("entity_id").notNull(),
      typeId: varchar39("type_id").notNull().references(() => optionsNoteType.id, { onDelete: "restrict" }),
      subject: text24("subject").notNull(),
      body: text24("body"),
      data: jsonb37("data"),
      timestamp: timestamp14("timestamp").default(sql40`now()`).notNull(),
      userId: varchar39("user_id").references(() => users.id, { onDelete: "set null" })
    }, (table) => [
      index5("idx_entity_notes_entity").on(table.contextId, table.entityId),
      index5("idx_entity_notes_type_id").on(table.typeId)
    ]);
    workerBans = pgTable41("worker_bans", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      type: varchar39("type"),
      startDate: timestamp14("start_date").notNull(),
      endDate: timestamp14("end_date"),
      denormActive: boolean10("denorm_active").default(true),
      message: text24("message"),
      data: jsonb37("data")
    });
    employers = pgTable41("employers", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").unique(),
      name: text24("name").notNull(),
      isActive: boolean10("is_active").default(true).notNull(),
      typeId: varchar39("type_id").references(() => optionsEmployerType.id, { onDelete: "set null" }),
      industryId: varchar39("industry_id").references(() => optionsIndustry.id, { onDelete: "set null" }),
      denormPolicyId: varchar39("denorm_policy_id").references(() => policies.id, { onDelete: "set null" }),
      businessCalendarId: varchar39("business_calendar_id")
    }, (table) => [
      foreignKey15({
        name: "employers_business_calendar_id_fkey",
        columns: [table.businessCalendarId],
        foreignColumns: [businessCalendars.id]
      }).onDelete("set null")
    ]);
    policies = pgTable41("policies", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").notNull().unique(),
      name: text24("name"),
      data: jsonb37("data")
    });
    bargainingUnits = pgTable41("bargaining_units", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").notNull().unique(),
      name: text24("name").notNull(),
      data: jsonb37("data")
    });
    employerPolicyHistory = pgTable41("employer_policy_history", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      date: date13("date").notNull(),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      policyId: varchar39("policy_id").notNull().references(() => policies.id, { onDelete: "cascade" }),
      data: jsonb37("data")
    });
    employerContacts = pgTable41("employer_contacts", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      contactTypeId: varchar39("contact_type_id")
    }, (table) => [
      foreignKey15({
        name: "employer_contacts_contact_type_id_options_employer_contact_type",
        columns: [table.contactTypeId],
        foreignColumns: [optionsEmployerContactType.id]
      }).onDelete("set null")
    ]);
    workerHours = pgTable41("worker_hours", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      year: integer12("year").notNull(),
      month: integer12("month").notNull(),
      day: integer12("day").notNull(),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      employmentStatusId: varchar39("employment_status_id").notNull(),
      hours: doublePrecision2("hours"),
      home: boolean10("home").default(false).notNull(),
      jobTitle: text24("job_title")
    }, (table) => ({
      // Declared in TABLE-column order with an explicit name (see trust_wmb's
      // constraint comment): drizzle-kit push introspects constraint columns in
      // table order, so any other declared order false-positives on db-push runs.
      uniqueWorkerEmployerYearMonthDay: unique25("worker_hours_worker_id_employer_id_year_month_day_unique").on(table.year, table.month, table.day, table.workerId, table.employerId),
      fkEmploymentStatusId: foreignKey15({
        name: "worker_hours_employment_status_id_options_employment_status_id_",
        columns: [table.employmentStatusId],
        foreignColumns: [optionsEmploymentStatus.id]
      }).onDelete("cascade")
    }));
    trustProviders = pgTable41("trust_providers", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      data: jsonb37("data")
    });
    trustProviderContacts = pgTable41("trust_provider_contacts", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      providerId: varchar39("provider_id").notNull().references(() => trustProviders.id, { onDelete: "cascade" }),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      contactTypeId: varchar39("contact_type_id")
    }, (table) => [
      foreignKey15({
        name: "trust_provider_contacts_contact_type_id_options_trust_provider_",
        columns: [table.contactTypeId],
        foreignColumns: [optionsTrustProviderType.id]
      }).onDelete("set null")
    ]);
    trustBenefits = pgTable41("trust_benefits", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").unique(),
      name: text24("name").notNull(),
      benefitType: varchar39("benefit_type").references(() => optionsTrustBenefitType.id, { onDelete: "set null" }),
      isActive: boolean10("is_active").default(true).notNull(),
      description: text24("description")
    });
    trustWmb = pgTable41("trust_wmb", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      month: integer12("month").notNull(),
      year: integer12("year").notNull(),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      benefitId: varchar39("benefit_id").notNull().references(() => trustBenefits.id, { onDelete: "cascade" })
    }, (table) => ({
      // Declared in TABLE-column order (month, year, worker, employer, benefit)
      // with an explicit name, on purpose. drizzle-kit push's diff is
      // column-order-sensitive, but its introspection returns constraint columns
      // in table order (its information_schema query has no ORDER BY on the
      // constraint ordinal). Declaring the constraint in any other order makes
      // every `ALLOW_DB_PUSH=1 npx tsx scripts/db-push.ts` run false-positive an
      // "add constraint" + interactive truncate prompt. The live DB constraint
      // remains (worker_id, employer_id, benefit_id, month, year) — the startup
      // drift gate compares column SETS (order-insensitive), so both orders are
      // accepted and no migration is needed. Do not "fix" this order back.
      uniqueWorkerEmployerBenefitMonthYear: unique25("trust_wmb_worker_id_employer_id_benefit_id_month_year_unique").on(table.month, table.year, table.workerId, table.employerId, table.benefitId)
    }));
    trustWmbScanStatus = pgTable41("trust_wmb_scan_status", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      month: integer12("month").notNull(),
      year: integer12("year").notNull(),
      status: varchar39("status").notNull().default("queued"),
      // queued, running, completed, failed, stale
      totalQueued: integer12("total_queued").notNull().default(0),
      processedSuccess: integer12("processed_success").notNull().default(0),
      processedFailed: integer12("processed_failed").notNull().default(0),
      benefitsStarted: integer12("benefits_started").notNull().default(0),
      benefitsContinued: integer12("benefits_continued").notNull().default(0),
      benefitsTerminated: integer12("benefits_terminated").notNull().default(0),
      queuedAt: timestamp14("queued_at").default(sql40`now()`).notNull(),
      startedAt: timestamp14("started_at"),
      completedAt: timestamp14("completed_at"),
      lastError: text24("last_error")
    }, (table) => ({
      uniqueMonthYear: unique25().on(table.month, table.year)
    }));
    trustWmbScanQueue = pgTable41("trust_wmb_scan_queue", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      statusId: varchar39("status_id").notNull().references(() => trustWmbScanStatus.id, { onDelete: "cascade" }),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      month: integer12("month").notNull(),
      year: integer12("year").notNull(),
      status: varchar39("status").notNull().default("pending"),
      // pending, processing, success, failed, invalidated, skipped
      triggerSource: varchar39("trigger_source").notNull().default("monthly_batch"),
      // monthly_batch, manual, worker_update
      resultSummary: jsonb37("result_summary"),
      scheduledFor: timestamp14("scheduled_for"),
      pickedAt: timestamp14("picked_at"),
      completedAt: timestamp14("completed_at"),
      attempts: integer12("attempts").notNull().default(0),
      lastError: text24("last_error")
    }, (table) => ({
      // Declared in TABLE-column order with an explicit name (see trust_wmb's
      // constraint comment): drizzle-kit push introspects constraint columns in
      // table order, so any other declared order false-positives on db-push runs.
      uniqueWorkerYearMonth: unique25("trust_wmb_scan_queue_worker_id_year_month_unique").on(table.workerId, table.month, table.year)
    }));
    configurationRevisions = pgTable41("configuration_revisions", {
      scope: text24("scope").primaryKey(),
      revision: bigint("revision", { mode: "bigint" }).notNull().default(sql40`0`)
    });
    variables = pgTable41("variables", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull().unique(),
      value: jsonb37("value").notNull()
    });
    optionsGender = pgTable41("options_gender", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      code: varchar39("code").notNull().unique(),
      nota: boolean10("nota").default(false).notNull(),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsWorkerIdType = pgTable41("options_worker_id_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      sequence: integer12("sequence").notNull().default(0),
      validator: text24("validator"),
      data: jsonb37("data")
    });
    optionsTrustBenefitType = pgTable41("options_trust_benefit_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsLedgerPaymentType = pgTable41("options_ledger_payment_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      currencyCode: varchar39("currency_code", { length: 10 }).notNull().default("USD"),
      category: varchar39("category", { length: 20 }).notNull().default("financial").$type(),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsEmployerContactType = pgTable41("options_employer_contact_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      data: jsonb37("data")
    });
    optionsEmployerType = pgTable41("options_employer_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsDepartment = pgTable41("options_department", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      data: jsonb37("data")
    });
    optionsClassifications = pgTable41("options_classifications", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      code: varchar39("code", { length: 255 }).unique(),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsIndustry = pgTable41("options_industries", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      code: varchar39("code", { length: 255 }).unique(),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      data: jsonb37("data")
    });
    optionsWorkerWs = pgTable41("options_worker_ws", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsWorkerMs = pgTable41("options_worker_ms", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      code: varchar39("code", { length: 255 }).unique(),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      description: text24("description"),
      industryId: varchar39("industry_id").notNull().references(() => optionsIndustry.id),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsEmploymentStatus = pgTable41("options_employment_status", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      code: varchar39("code").notNull(),
      employed: boolean10("employed").default(false).notNull(),
      description: text24("description"),
      sequence: integer12("sequence").notNull().default(0),
      data: jsonb37("data")
    });
    optionsTrustProviderType = pgTable41("options_trust_provider_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      data: jsonb37("data")
    });
    optionsCommTags = pgTable41("options_comm_tags", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: varchar39("name", { length: 255 }).notNull(),
      description: text24("description"),
      siriusId: varchar39("sirius_id", { length: 255 }).unique(),
      data: jsonb37("data")
    });
    optionsEventType = pgTable41("options_event_type", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").unique(),
      name: text24("name").notNull(),
      description: text24("description"),
      category: varchar39("category").notNull().default("public"),
      config: jsonb37("config"),
      data: jsonb37("data")
    });
    events = pgTable41("events", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      eventTypeId: varchar39("event_type_id").notNull().references(() => optionsEventType.id, { onDelete: "restrict" }),
      title: text24("title").notNull(),
      description: text24("description"),
      config: jsonb37("config"),
      data: jsonb37("data"),
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull()
    });
    eventOccurrences = pgTable41("event_occurrences", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      eventId: varchar39("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
      startAt: timestamp14("start_at").notNull(),
      endAt: timestamp14("end_at"),
      status: varchar39("status").notNull().default("active"),
      notes: text24("notes"),
      data: jsonb37("data"),
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull()
    });
    eventParticipants = pgTable41("event_participants", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      eventId: varchar39("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      role: varchar39("role").notNull(),
      status: varchar39("status"),
      data: jsonb37("data"),
      registeredAt: timestamp14("registered_at").defaultNow()
    });
    workerIds = pgTable41("worker_ids", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      typeId: varchar39("type_id").notNull().references(() => optionsWorkerIdType.id, { onDelete: "cascade" }),
      value: text24("value").notNull()
    }, (table) => ({
      uniqueTypeValue: unique25().on(table.typeId, table.value),
      uniqueWorkerType: unique25("worker_ids_worker_id_type_id_unique").on(table.workerId, table.typeId)
    }));
    workerWsh = pgTable41("worker_wsh", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      date: date13("date").notNull(),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      wsId: varchar39("ws_id").notNull().references(() => optionsWorkerWs.id, { onDelete: "cascade" }),
      data: jsonb37("data"),
      /**
       * When the entry was made — kept as BUSINESS DATA, not as provenance.
       *
       * Unlike `worker_msh` below, this table has no unique constraint on
       * (worker_id, date), so a worker can hold two work-status entries for the
       * same effective date — a same-day correction. Which of the two is the
       * worker's CURRENT work status is decided by this column: the entry made
       * last wins (`getCurrentWorkStatusId`, the HTA inactivity scan). That answer
       * feeds the `worker_ws` denorm and, through it, dispatch eligibility, so the
       * ordering key has to be something the mutation itself writes — provenance
       * is maintained best-effort and off the caller's transaction, and a lost
       * provenance row must never be able to flip a worker's current status.
       *
       * See `docs/provenance-columns.md` (KEEP table). Its twin on `worker_msh`
       * was retired in migration 1099.
       */
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull()
    });
    workerMsh = pgTable41("worker_msh", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      date: date13("date").notNull(),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      msId: varchar39("ms_id").notNull().references(() => optionsWorkerMs.id, { onDelete: "cascade" }),
      industryId: varchar39("industry_id").notNull().references(() => optionsIndustry.id, { onDelete: "cascade" }),
      data: jsonb37("data"),
      createdAt: timestamp14("created_at").default(sql40`now()`)
    }, (table) => ({
      // Declared in TABLE-column order with an explicit name (see trust_wmb's
      // constraint comment): drizzle-kit push introspects constraint columns in
      // table order, so any other declared order false-positives on db-push runs.
      uniqueWorkerIndustryDate: unique25("worker_msh_worker_id_industry_id_date_unique").on(table.date, table.workerId, table.industryId)
    }));
    contactPostal = pgTable41("contact_postal", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      friendlyName: text24("friendly_name"),
      street: text24("street").notNull(),
      city: text24("city").notNull(),
      state: text24("state").notNull(),
      postalCode: text24("postal_code").notNull(),
      country: text24("country").notNull(),
      isPrimary: boolean10("is_primary").default(false).notNull(),
      isActive: boolean10("is_active").default(true).notNull(),
      source: text24("source").$type().default("admin").notNull(),
      deliverabilityStatus: text24("deliverability_status").$type().default("unknown").notNull(),
      lastVerifiedAt: timestamp14("last_verified_at"),
      needsReview: boolean10("needs_review").default(false).notNull(),
      validationResponse: jsonb37("validation_response"),
      latitude: doublePrecision2("latitude"),
      longitude: doublePrecision2("longitude"),
      accuracy: text24("accuracy")
    }, (table) => ({
      chkSource: check3(
        "chk_source",
        sql40`${table.source} IN ('worker_self', 'employer_feed', 'admin', 'import', 'system')`
      ),
      chkDeliverabilityStatus: check3(
        "chk_deliverability_status",
        sql40`${table.deliverabilityStatus} IN ('unknown', 'verified', 'undeliverable', 'vacant', 'returned_mail')`
      ),
      idxContactId: index5("idx_contact_postal_contact_id").on(table.contactId),
      idxContactPrimary: index5("idx_contact_postal_contact_primary").on(table.contactId, table.isPrimary).where(sql40`${table.isActive} = true`),
      idxNeedsReview: index5("idx_contact_postal_needs_review").on(table.needsReview).where(sql40`${table.needsReview} = true`)
    }));
    phoneNumbers = pgTable41("contact_phone", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      friendlyName: text24("friendly_name"),
      phoneNumber: text24("phone_number").notNull(),
      isPrimary: boolean10("is_primary").default(false).notNull(),
      isActive: boolean10("is_active").default(true).notNull(),
      validationResponse: jsonb37("validation_response")
    });
    bookmarks = pgTable41("bookmarks", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      userId: varchar39("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
      entityType: text24("entity_type").notNull(),
      entityId: varchar39("entity_id").notNull()
    });
    ledgerPaymentMethods = pgTable41("ledger_paymentmethods", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      entityType: text24("entity_type").notNull(),
      entityId: varchar39("entity_id").notNull(),
      paymentMethod: text24("payment_method").notNull(),
      // Required link to the wc-vendors plugin config this method belongs to.
      // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
      // than the polymorphic plugin_configs id. NOT NULL — a payment method is
      // unusable without knowing its gateway. ON DELETE RESTRICT prevents deleting
      // a gateway config that still has payment methods attached.
      gatewayConfigId: varchar39("gateway_config_id").notNull(),
      // Generic, gateway-agnostic opaque settings blob.
      data: jsonb37("data").default(sql40`'{}'::jsonb`),
      isActive: boolean10("is_active").default(true).notNull(),
      isDefault: boolean10("is_default").default(false).notNull()
    }, (table) => [
      foreignKey15({
        name: "ledger_paymentmethods_gateway_config_id_fkey",
        columns: [table.gatewayConfigId],
        foreignColumns: [pluginConfigsWcVendors.id]
      }).onDelete("restrict")
    ]);
    ledgerGatewayCustomers = pgTable41("ledger_gateway_customers", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      entityType: text24("entity_type").notNull(),
      entityId: varchar39("entity_id").notNull(),
      // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
      // than the polymorphic plugin_configs base. ON DELETE RESTRICT mirrors the
      // payment-method link: a gateway config with customer mappings cannot be
      // deleted out from under them.
      gatewayConfigId: varchar39("gateway_config_id").notNull(),
      // Opaque provider customer reference (e.g. Stripe `cus_...`).
      customerRef: text24("customer_ref").notNull(),
      createdAt: timestamp14("created_at").default(sql40`now()`)
    }, (table) => ({
      entityGatewayUnique: unique25("ledger_gateway_customers_entity_gateway_unique").on(
        table.entityType,
        table.entityId,
        table.gatewayConfigId
      ),
      fkGatewayConfigId: foreignKey15({
        name: "ledger_gateway_customers_gateway_config_id_fkey",
        columns: [table.gatewayConfigId],
        foreignColumns: [pluginConfigsWcVendors.id]
      }).onDelete("restrict")
    }));
    insertLedgerGatewayCustomerSchema = createInsertSchema39(ledgerGatewayCustomers).omit({
      id: true,
      createdAt: true
    });
    ledgerAccounts = pgTable41("ledger_accounts", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      name: text24("name").notNull(),
      description: text24("description"),
      currencyCode: text24("currency_code").default("USD").notNull(),
      isActive: boolean10("is_active").default(true).notNull(),
      data: jsonb37("data"),
      // Optional external identifier, unique when present. NULLs don't collide
      // under Postgres UNIQUE semantics, so any number of accounts may have none.
      siriusId: varchar39("sirius_id").unique(),
      // Optional link to the wc-vendors plugin config this account uses. The
      // FK targets the wc-vendors subsidiary (a type-safe FK target) rather
      // than the polymorphic plugin_configs base, and is ON DELETE SET NULL so
      // deleting the gateway config simply unlinks the account.
      gatewayConfigId: varchar39("gateway_config_id")
    }, (table) => [
      foreignKey15({
        name: "ledger_accounts_gateway_config_id_fkey",
        columns: [table.gatewayConfigId],
        foreignColumns: [pluginConfigsWcVendors.id]
      }).onDelete("set null")
    ]);
    ledgerPayments = pgTable41("ledger_payments", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      status: text24("status").notNull().$type(),
      allocated: boolean10("allocated").notNull().default(false),
      amount: numeric4("amount", { precision: 10, scale: 2 }).notNull(),
      paymentType: varchar39("payment_type").notNull().references(() => optionsLedgerPaymentType.id),
      ledgerEaId: varchar39("ledger_ea_id").notNull().references(() => ledgerEa.id),
      details: jsonb37("details"),
      dateReceived: timestamp14("date_received"),
      dateCleared: timestamp14("date_cleared"),
      memo: text24("memo")
    });
    ledgerEa = pgTable41("ledger_ea", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      accountId: varchar39("account_id").notNull().references(() => ledgerAccounts.id),
      entityType: varchar39("entity_type").notNull(),
      entityId: varchar39("entity_id").notNull(),
      data: jsonb37("data")
    }, (table) => ({
      uniqueAccountEntity: unique25().on(table.accountId, table.entityId)
    }));
    ledger = pgTable41("ledger", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      chargePlugin: varchar39("charge_plugin").notNull(),
      chargePluginKey: varchar39("charge_plugin_key").notNull(),
      chargePluginConfigId: varchar39("charge_plugin_config_id"),
      amount: numeric4("amount", { precision: 10, scale: 2 }).notNull(),
      eaId: varchar39("ea_id").notNull().references(() => ledgerEa.id, { onDelete: "cascade" }),
      referenceType: varchar39("reference_type"),
      referenceId: varchar39("reference_id"),
      date: timestamp14("date"),
      memo: text24("memo"),
      data: jsonb37("data"),
      statementYmd: date13("statement_ymd").notNull()
    }, (table) => ({
      uniqueChargePluginKey: unique25().on(table.chargePlugin, table.chargePluginKey)
    }));
    wizards = pgTable41("wizards", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      date: timestamp14("date").default(sql40`now()`).notNull(),
      type: varchar39("type").notNull(),
      status: varchar39("status").notNull(),
      currentStep: varchar39("current_step"),
      entityId: varchar39("entity_id"),
      data: jsonb37("data")
    });
    wizardEmployerMonthly = pgTable41("wizard_employer_monthly", {
      wizardId: varchar39("wizard_id").primaryKey().references(() => wizards.id, { onDelete: "cascade" }),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      year: integer12("year").notNull(),
      month: integer12("month").notNull()
    }, (table) => [
      index5("idx_wizard_employer_monthly_period").on(table.year, table.month),
      index5("idx_wizard_employer_monthly_employer").on(table.employerId)
    ]);
    wizardFeedMappings = pgTable41("wizard_feed_mappings", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      userId: varchar39("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
      type: varchar39("type").notNull(),
      firstRowHash: varchar39("first_row_hash").notNull(),
      mapping: jsonb37("mapping").notNull()
    }, (table) => [
      index5("idx_wizard_feed_mappings_user_type_hash").on(table.userId, table.type, table.firstRowHash)
    ]);
    wizardEmploymentStatusMappings = pgTable41("wizard_employment_status_mappings", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      sourceStatus: text24("source_status").notNull(),
      targetStatusId: varchar39("target_status_id").notNull()
    }, (table) => [
      unique25("idx_wizard_esm_employer_source").on(table.employerId, table.sourceStatus),
      index5("idx_wizard_esm_employer").on(table.employerId),
      foreignKey15({
        name: "wizard_employment_status_mappings_target_status_id_options_empl",
        columns: [table.targetStatusId],
        foreignColumns: [optionsEmploymentStatus.id]
      }).onDelete("cascade")
    ]);
    wizardReportData = pgTable41("wizard_report_data", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      wizardId: varchar39("wizard_id").notNull().references(() => wizards.id, { onDelete: "cascade" }),
      pk: varchar39("pk").notNull(),
      data: jsonb37("data"),
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull()
    }, (table) => [
      index5("idx_wizard_report_data_wizard_id").on(table.wizardId),
      unique25("idx_wizard_report_data_wizard_id_pk").on(table.wizardId, table.pk)
    ]);
    files = pgTable41("files", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      fileName: varchar39("file_name").notNull(),
      storagePath: varchar39("storage_path").notNull(),
      mimeType: varchar39("mime_type"),
      size: integer12("size").notNull(),
      uploadedBy: varchar39("uploaded_by").notNull(),
      uploadedAt: timestamp14("uploaded_at").default(sql40`now()`).notNull(),
      entityType: varchar39("entity_type"),
      entityId: varchar39("entity_id"),
      // Which environment-defined filesystem (FILESYSTEMS env var) holds the
      // bytes. Pre-existing rows were backfilled to "legacy" by migration 1055.
      fileSystemId: varchar39("file_system_id").notNull(),
      // live | missing | pending_delete — maintained by the consistency sweep.
      status: varchar39("status").notNull().default("live"),
      metadata: jsonb37("metadata")
    }, (table) => [
      unique25("files_file_system_id_storage_path_unique").on(table.fileSystemId, table.storagePath)
    ]);
    entityFiles = pgTable41("entity_files", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      contextId: varchar39("context_id").notNull(),
      entityId: varchar39("entity_id").notNull(),
      fileId: varchar39("file_id").notNull(),
      typeId: varchar39("type_id"),
      name: varchar39("name", { length: 255 }).notNull(),
      data: jsonb37("data")
    }, (table) => [
      foreignKey15({
        name: "entity_files_file_id_files_id_fk",
        columns: [table.fileId],
        foreignColumns: [files.id]
      }).onDelete("cascade"),
      foreignKey15({
        name: "entity_files_type_id_options_file_type_id_fk",
        columns: [table.typeId],
        foreignColumns: [optionsFileType.id]
      }).onDelete("restrict"),
      unique25("entity_files_file_id_unique").on(table.fileId),
      index5("idx_entity_files_entity").on(table.contextId, table.entityId),
      index5("idx_entity_files_type_id").on(table.typeId)
    ]);
    insertEntityFileSchema = createInsertSchema39(entityFiles).omit({
      id: true
    });
    entityMetadata = pgTable41("entity_metadata", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      seq: bigserial("seq", { mode: "number" }).notNull(),
      /** Number of successful application writes to this history row. */
      rev: integer12("rev").notNull().default(1),
      /** Stable metadata context id whose registry declaration names the table. */
      contextId: varchar39("context_id", { length: 255 }).notNull(),
      entityId: varchar39("entity_id").notNull(),
      /** When the record was created, or when it was first observed. */
      createdDate: timestamp14("created_date"),
      /** Only set when the creation itself was observed; null for a record we met mid-life. */
      createdBy: varchar39("created_by"),
      modifiedDate: timestamp14("modified_date"),
      modifiedBy: varchar39("modified_by"),
      subrecordModifiedDate: timestamp14("subrecord_modified_date"),
      subrecordModifiedBy: varchar39("subrecord_modified_by")
    }, (table) => [
      foreignKey15({
        name: "entity_metadata_created_by_users_id_fk",
        columns: [table.createdBy],
        foreignColumns: [users.id]
      }).onDelete("set null"),
      foreignKey15({
        name: "entity_metadata_modified_by_users_id_fk",
        columns: [table.modifiedBy],
        foreignColumns: [users.id]
      }).onDelete("set null"),
      foreignKey15({
        name: "entity_metadata_sub_modified_by_users_id_fk",
        columns: [table.subrecordModifiedBy],
        foreignColumns: [users.id]
      }).onDelete("set null"),
      unique25("entity_metadata_seq_unique").on(table.seq),
      unique25("entity_metadata_entity_id_unique").on(table.entityId),
      index5("idx_entity_metadata_context_id").on(table.contextId)
    ]);
    esigStatusEnum = pgEnum6("esig_status", ["pending", "signed"]);
    esigTypeEnum = pgEnum6("esig_type", ["online", "offline", "upload"]);
    esigs = pgTable41("esigs", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      userId: varchar39("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
      status: esigStatusEnum("status").notNull().default("pending"),
      signedDate: timestamp14("signed_date"),
      type: esigTypeEnum("type").notNull(),
      docFileId: varchar39("doc_file_id").references(() => files.id, { onDelete: "set null" }),
      docRender: text24("doc_render"),
      docHash: text24("doc_hash"),
      esig: jsonb37("esig"),
      docType: text24("doc_type")
    });
    winstonLogs = pgTable41("winston_logs", {
      id: serial("id").primaryKey(),
      level: varchar39("level", { length: 20 }),
      message: text24("message"),
      timestamp: timestamp14("timestamp").default(sql40`now()`),
      source: varchar39("source", { length: 50 }),
      meta: jsonb37("meta"),
      module: varchar39("module", { length: 100 }),
      operation: varchar39("operation", { length: 100 }),
      entityId: varchar39("entity_id", { length: 255 }),
      hostEntityId: varchar39("host_entity_id", { length: 255 }),
      description: text24("description"),
      userId: varchar39("user_id", { length: 255 }),
      userEmail: varchar39("user_email", { length: 255 }),
      ipAddress: varchar39("ip_address", { length: 45 })
    }, (table) => [
      index5("idx_winston_logs_entity_id").on(table.entityId),
      index5("idx_winston_logs_host_entity_id").on(table.hostEntityId),
      index5("idx_winston_logs_module").on(table.module),
      index5("idx_winston_logs_operation").on(table.operation),
      index5("idx_winston_logs_user_id").on(table.userId)
    ]);
    insertUserSchema = createInsertSchema39(users, {
      email: z19.string().trim()
    }).omit({
      id: true,
      sessionVersion: true
    });
    upsertUserSchema = createInsertSchema39(users, {
      email: z19.string().trim()
    }).omit({
      lastLogin: true,
      isActive: true,
      sessionVersion: true
    });
    createUserSchema = z19.object({
      email: z19.string().trim().email("Valid email is required"),
      firstName: z19.string().optional().nullable(),
      lastName: z19.string().optional().nullable(),
      isActive: z19.boolean().default(true)
    });
    insertRoleSchema = createInsertSchema39(roles).omit({
      id: true
    });
    insertContactSchema = createInsertSchema39(contacts).omit({
      id: true
    });
    insertWorkerSchema = createInsertSchema39(workers).omit({
      id: true,
      contactId: true,
      // Contact will be managed automatically
      data: true
      // Generic JSON blob; written only through dedicated storage methods
    });
    insertWorkerBanSchema = createInsertSchema39(workerBans).omit({
      id: true,
      denormActive: true
      // Auto-calculated based on end_date
    }).extend({
      startDate: z19.coerce.date(),
      endDate: z19.coerce.date().optional().nullable(),
      // Stores the id of an options_worker_ban_type row (soft reference,
      // validated at the API layer against the configured ban types).
      type: z19.string().optional().nullable()
    });
    insertEntityNoteSchema = createInsertSchema39(entityNotes).omit({
      id: true,
      timestamp: true
    }).extend({
      body: z19.string().optional().nullable(),
      data: z19.record(z19.unknown()).optional().nullable(),
      userId: z19.string().optional().nullable()
    });
    insertEmployerSchema = createInsertSchema39(employers).omit({
      id: true
    });
    insertPolicySchema = createInsertSchema39(policies).omit({
      id: true
    });
    insertBargainingUnitSchema = createInsertSchema39(bargainingUnits).omit({
      id: true
    });
    insertEmployerContactSchema = createInsertSchema39(employerContacts).omit({
      id: true
    });
    insertTrustProviderContactSchema = createInsertSchema39(trustProviderContacts).omit({
      id: true
    });
    insertWorkerHoursSchema = createInsertSchema39(workerHours).omit({
      id: true
    }).refine((data) => {
      if (data.day < 1 || data.day > 31) {
        return false;
      }
      const daysInMonth = new Date(data.year, data.month, 0).getDate();
      return data.day <= daysInMonth;
    }, {
      message: "Invalid day for the specified month and year",
      path: ["day"]
    });
    insertTrustProviderSchema = createInsertSchema39(trustProviders).omit({
      id: true
    });
    insertTrustBenefitSchema = createInsertSchema39(trustBenefits).omit({
      id: true
    });
    insertTrustWmbSchema = createInsertSchema39(trustWmb).omit({
      id: true
    });
    insertTrustWmbScanStatusSchema = createInsertSchema39(trustWmbScanStatus).omit({
      id: true,
      queuedAt: true
    });
    insertTrustWmbScanQueueSchema = createInsertSchema39(trustWmbScanQueue).omit({
      id: true
    });
    insertVariableSchema = createInsertSchema39(variables).omit({
      id: true
    });
    insertContactPostalSchema = createInsertSchema39(contactPostal, {
      source: z19.enum(["worker_self", "employer_feed", "admin", "import", "system"]).optional(),
      deliverabilityStatus: z19.enum(["unknown", "verified", "undeliverable", "vacant", "returned_mail"]).optional()
    }).omit({
      id: true
    });
    insertPhoneNumberSchema = createInsertSchema39(phoneNumbers).omit({
      id: true
    });
    insertBookmarkSchema = createInsertSchema39(bookmarks).omit({
      id: true
    });
    insertLedgerPaymentMethodSchema = createInsertSchema39(ledgerPaymentMethods).omit({
      id: true
    });
    ledgerAccountDataSchema = z19.object({
      invoicesEnabled: z19.boolean().optional(),
      invoiceHeader: z19.string().optional(),
      invoiceFooter: z19.string().optional()
    }).strict();
    insertLedgerAccountSchema = createInsertSchema39(ledgerAccounts).omit({
      id: true
    }).extend({
      data: ledgerAccountDataSchema.optional().nullable(),
      // Blank means absent. An empty string is a real value to Postgres, so
      // without this the SECOND account saved with an empty Sirius ID box would
      // collide with the first under the unique constraint.
      siriusId: z19.string().trim().nullish().transform((v) => v ? v : null).optional()
    });
    insertLedgerPaymentSchema = createInsertSchema39(ledgerPayments).omit({
      id: true
    });
    insertLedgerEaSchema = createInsertSchema39(ledgerEa).omit({
      id: true
    });
    insertLedgerSchema = createInsertSchema39(ledger, {
      date: z19.coerce.date().nullish()
    }).omit({
      id: true
    }).extend({
      // statementYmd may be derived from `date` by the storage layer when omitted.
      statementYmd: z19.string().refine(isValidYmd, { message: "statementYmd must be YYYY-MM-DD" }).optional()
    });
    insertWizardSchema = createInsertSchema39(wizards).omit({
      id: true,
      date: true
    });
    insertWizardEmployerMonthlySchema = createInsertSchema39(wizardEmployerMonthly);
    insertWizardFeedMappingSchema = createInsertSchema39(wizardFeedMappings).omit({
      id: true
    });
    insertWizardEmploymentStatusMappingSchema = createInsertSchema39(wizardEmploymentStatusMappings).omit({
      id: true
    });
    insertWizardReportDataSchema = createInsertSchema39(wizardReportData).omit({
      id: true,
      createdAt: true
    });
    insertGenderOptionSchema = createInsertSchema39(optionsGender).omit({
      id: true
    });
    insertWorkerIdTypeSchema = createInsertSchema39(optionsWorkerIdType).omit({
      id: true
    });
    insertWorkerIdSchema = createInsertSchema39(workerIds).omit({
      id: true
    });
    insertWorkerWshSchema = createInsertSchema39(workerWsh).omit({
      id: true
    });
    insertWorkerMshSchema = createInsertSchema39(workerMsh).omit({
      id: true
    });
    insertEmployerPolicyHistorySchema = createInsertSchema39(employerPolicyHistory).omit({
      id: true
    });
    insertTrustBenefitTypeSchema = createInsertSchema39(optionsTrustBenefitType).omit({
      id: true
    });
    insertLedgerPaymentTypeSchema = createInsertSchema39(optionsLedgerPaymentType).omit({
      id: true
    });
    insertEmployerContactTypeSchema = createInsertSchema39(optionsEmployerContactType).omit({
      id: true
    });
    insertEmployerTypeSchema = createInsertSchema39(optionsEmployerType).omit({
      id: true
    });
    insertDepartmentSchema = createInsertSchema39(optionsDepartment).omit({
      id: true
    });
    insertClassificationSchema = createInsertSchema39(optionsClassifications).omit({
      id: true
    }).extend({
      name: z19.string().trim().min(1, "Name is required"),
      code: z19.string().trim().nullable().optional(),
      siriusId: z19.string().trim().nullable().optional(),
      data: z19.record(z19.unknown()).nullable().optional()
    });
    insertTrustProviderTypeSchema = createInsertSchema39(optionsTrustProviderType).omit({
      id: true
    });
    insertEventTypeSchema = createInsertSchema39(optionsEventType).omit({
      id: true
    });
    insertCommTagSchema = createInsertSchema39(optionsCommTags).omit({
      id: true
    });
    insertWorkerWsSchema = createInsertSchema39(optionsWorkerWs).omit({
      id: true
    }).extend({
      name: z19.string().trim().min(1, "Name is required"),
      description: z19.string().trim().nullable().or(z19.literal("")).transform((val) => val === "" ? null : val).optional(),
      sequence: z19.number().optional().default(0)
    });
    updateWorkerWsSchema = z19.object({
      name: z19.string().trim().min(1, "Name is required").optional(),
      description: z19.string().trim().nullable().or(z19.literal("")).transform((val) => val === "" ? null : val).optional(),
      sequence: z19.number().optional()
    }).strict();
    insertEmploymentStatusSchema = createInsertSchema39(optionsEmploymentStatus).omit({
      id: true
    }).extend({
      name: z19.string().trim().min(1, "Name is required"),
      code: z19.string().trim().min(1, "Code is required"),
      employed: z19.boolean().optional().default(false),
      description: z19.string().trim().nullable().or(z19.literal("")).transform((val) => val === "" ? null : val).optional(),
      sequence: z19.number().optional().default(0),
      data: z19.object({ color: z19.string().optional() }).nullable().optional()
    });
    updateEmploymentStatusSchema = z19.object({
      name: z19.string().trim().min(1, "Name is required").optional(),
      code: z19.string().trim().min(1, "Code is required").optional(),
      employed: z19.boolean().optional(),
      description: z19.string().trim().nullable().or(z19.literal("")).transform((val) => val === "" ? null : val).optional(),
      sequence: z19.number().optional(),
      data: z19.object({ color: z19.string().optional() }).nullable().optional()
    }).strict();
    assignRoleSchema = z19.object({
      userId: z19.string(),
      roleId: z19.string()
    });
    assignPermissionSchema = z19.object({
      roleId: z19.string(),
      permissionKey: z19.string()
      // Changed from permissionId to permissionKey
    });
    wizardStepProgressSchema = z19.object({
      status: z19.enum(["pending", "in_progress", "completed"]),
      completedAt: z19.string().optional(),
      payload: z19.any().optional()
    });
    wizardStepStatusSchema = z19.object({
      isComplete: z19.boolean(),
      updatedAt: z19.string()
    });
    wizardDataSchema = z19.object({
      progress: z19.record(z19.string(), wizardStepProgressSchema).optional(),
      stepStatus: z19.record(z19.string(), wizardStepStatusSchema).optional(),
      metadata: z19.object({
        lastUpdatedBy: z19.string().optional(),
        lastUpdatedAt: z19.string().optional()
      }).optional()
    }).passthrough();
    insertFileSchema = createInsertSchema39(files).omit({
      id: true,
      uploadedAt: true
    });
    insertEsigSchema = createInsertSchema39(esigs).omit({
      id: true
    });
    insertEventSchema = createInsertSchema39(events).omit({
      id: true,
      createdAt: true
    });
    insertEventOccurrenceSchema = createInsertSchema39(eventOccurrences).omit({
      id: true,
      createdAt: true
    });
    insertEventParticipantSchema = createInsertSchema39(eventParticipants).omit({
      id: true
    });
    parseAddressRequestSchema = z19.object({
      rawAddress: z19.string().min(1, "Address cannot be empty"),
      context: z19.object({
        country: z19.string().optional(),
        region: z19.string().optional()
      }).optional()
    });
    structuredAddressSchema = z19.object({
      street: z19.string().optional(),
      city: z19.string().optional(),
      state: z19.string().optional(),
      postalCode: z19.string().optional(),
      country: z19.string().optional(),
      // Additional fields for international support
      sublocality: z19.string().optional(),
      province: z19.string().optional(),
      locality: z19.string().optional()
    });
    addressSuggestionSchema = z19.object({
      field: z19.string(),
      value: z19.string(),
      confidence: z19.number().min(0).max(1).optional()
    });
    addressParseValidationSchema = z19.object({
      isValid: z19.boolean(),
      errors: z19.array(z19.string()),
      warnings: z19.array(z19.string()),
      source: z19.enum(["local", "google"]),
      confidence: z19.number().min(0).max(1).optional(),
      suggestions: z19.array(addressSuggestionSchema).optional(),
      providerMetadata: z19.record(z19.any()).optional()
    });
    parseAddressResponseSchema = z19.discriminatedUnion("success", [
      z19.object({
        success: z19.literal(true),
        structuredAddress: structuredAddressSchema,
        validation: addressParseValidationSchema
      }),
      z19.object({
        success: z19.literal(false),
        validation: addressParseValidationSchema,
        message: z19.string()
      })
    ]);
    employerMonthlyPluginConfigSchema = z19.record(
      z19.string(),
      // roleId
      z19.array(z19.string())
      // array of wizard type names
    );
    pluginConfigs = pgTable41("plugin_configs", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      // PluginKind discriminator (e.g. "charge", "dispatch-eligibility",
      // "trust-eligibility", "dashboard", "client-injection").
      pluginKind: varchar39("plugin_kind").notNull(),
      pluginId: text24("plugin_id").notNull(),
      // the registered plugin's id within its kind
      enabled: boolean10("enabled").default(false).notNull(),
      name: text24("name"),
      // optional descriptive name for this configuration
      // Optional, unique, editable stable identifier. Manual rows leave it null
      // (multiple NULLs are allowed by the unique constraint); component-owned
      // rows use the scheme `auto.<componentId>.<localId>` so the component
      // lifecycle can reconcile them by sirius_id.
      siriusId: varchar39("sirius_id").unique(),
      // CORE ordering dimension (deterministic listing / precedence) shared by
      // every kind — intentionally on the base table, not a subsidiary.
      ordering: integer12("ordering").default(0).notNull(),
      // Per-row singleton marker. Set by the storage layer from the plugin type's
      // manifest `singleton` flag at create time (omitted from the insert schema so
      // it can never be set from request input). Drives the partial unique index
      // below, making the singleton backstop fully per-TYPE instead of hardcoded to
      // a specific kind: any plugin type that declares `singleton: true` is covered
      // with no schema/migration change.
      isSingleton: boolean10("is_singleton").default(false).notNull(),
      data: jsonb37("data").default(sql40`'{}'::jsonb`)
      // kind-specific opaque settings blob
      // No created_at / updated_at: a configuration's provenance and change
      // history live in `entity_metadata` and the audit log, written by the
      // storage logging middleware (see `pluginConfigLoggingConfig`), which record
      // who changed the row and what changed as well as when.
    }, (table) => [
      // Singleton plugin types permit exactly one config row per plugin id.
      // Non-singleton types (charge, trust-eligibility, …) legitimately have many
      // rows per (kind, plugin_id), so this uniqueness is a PARTIAL index scoped to
      // rows the storage layer flagged `is_singleton`. This is the race-safe
      // backstop behind the app-level singleton check, and it covers EVERY
      // singleton type (any kind) without a predicate that names a specific kind.
      // The reflected predicate for a boolean column is just the bare column name
      // (`WHERE is_singleton`), which normalizes cleanly for the startup drift gate
      // — no `::text` cast needed (unlike the previous string-literal predicate).
      uniqueIndex4("plugin_configs_singleton_uniq").on(table.pluginKind, table.pluginId).where(sql40`${table.isSingleton}`)
    ]);
    insertPluginConfigSchema = createInsertSchema39(pluginConfigs).omit({
      id: true,
      // Derived by the storage layer from the plugin type's manifest singleton
      // flag — never accepted from request input.
      isSingleton: true
    }).extend({
      data: z19.unknown().optional().default({})
    });
    pluginConfigsCharge = pgTable41("plugin_configs_charge", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      scope: varchar39("scope").notNull(),
      // 'global' or 'employer'
      employerId: varchar39("employer_id").references(() => employers.id, { onDelete: "cascade" }),
      // Required FK: every charge config must target a ledger account. Delete is
      // RESTRICT so a referenced account cannot be removed out from under a config
      // (which would otherwise violate this NOT NULL).
      account: varchar39("account").notNull().references(() => ledgerAccounts.id, { onDelete: "restrict" })
    });
    insertPluginConfigChargeSchema = createInsertSchema39(pluginConfigsCharge);
    pluginConfigsDashboard = pgTable41("plugin_configs_dashboard", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      roles: varchar39("roles").array().notNull(),
      autoRefresh: boolean10("auto_refresh").notNull().default(false),
      refreshIntervalSeconds: integer12("refresh_interval_seconds").notNull().default(30)
    });
    insertPluginConfigDashboardSchema = createInsertSchema39(pluginConfigsDashboard);
    pluginConfigsQuicksearch = pgTable41("plugin_configs_quicksearch", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      roles: varchar39("roles").array().notNull()
    });
    insertPluginConfigQuicksearchSchema = createInsertSchema39(pluginConfigsQuicksearch);
    pluginConfigsWcVendors = pgTable41("plugin_configs_wc_vendors", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" })
    });
    insertPluginConfigWcVendorsSchema = createInsertSchema39(pluginConfigsWcVendors);
    pluginConfigsEventNotifier = pgTable41("plugin_configs_event_notifier", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      media: text24("media")
    });
    insertPluginConfigEventNotifierSchema = createInsertSchema39(pluginConfigsEventNotifier);
    pluginConfigsFlood = pgTable41("plugin_configs_flood", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" })
    });
    pluginConfigsCron = pgTable41("plugin_configs_cron", {
      id: varchar39("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      schedule: varchar39("schedule").notNull()
    });
    insertPluginConfigCronSchema = createInsertSchema39(pluginConfigsCron);
    denormStatusEnum = pgEnum6("denorm_status", ["ok", "stale", "error"]);
    denorm = pgTable41("denorm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      entityId: varchar39("entity_id").notNull(),
      entityType: varchar39("entity_type").notNull(),
      configId: varchar39("config_id").notNull().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      status: denormStatusEnum("status").notNull(),
      computedAt: timestamp14("computed_at"),
      staleAt: timestamp14("stale_at"),
      message: varchar39("message")
    }, (table) => [
      uniqueIndex4("denorm_entity_config_uniq").on(table.entityId, table.configId),
      index5("denorm_status_idx").on(table.status),
      index5("denorm_config_idx").on(table.configId)
    ]);
    insertDenormSchema = createInsertSchema39(denorm);
    workerMshDenorm = pgTable41("worker_msh_denorm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      denormId: varchar39("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      msId: varchar39("ms_id").notNull().references(() => optionsWorkerMs.id, { onDelete: "cascade" })
    }, (table) => [
      uniqueIndex4("worker_msh_denorm_worker_ms_uniq").on(table.workerId, table.msId),
      index5("worker_msh_denorm_denorm_idx").on(table.denormId)
    ]);
    insertWorkerMshDenormSchema = createInsertSchema39(workerMshDenorm).omit({
      id: true
    });
    workerWshDenorm = pgTable41("worker_wsh_denorm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      denormId: varchar39("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      wsId: varchar39("ws_id").notNull().references(() => optionsWorkerWs.id, { onDelete: "cascade" })
    }, (table) => [
      uniqueIndex4("worker_wsh_denorm_worker_uniq").on(table.workerId),
      index5("worker_wsh_denorm_denorm_idx").on(table.denormId)
    ]);
    insertWorkerWshDenormSchema = createInsertSchema39(workerWshDenorm).omit({
      id: true
    });
    workerEmploymentDenorm = pgTable41("worker_employment_denorm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      denormId: varchar39("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      workerId: varchar39("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      employerId: varchar39("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      home: boolean10("home").notNull().default(false),
      jobTitle: text24("job_title")
    }, (table) => [
      uniqueIndex4("worker_employment_denorm_worker_employer_uniq").on(table.workerId, table.employerId),
      index5("worker_employment_denorm_denorm_idx").on(table.denormId)
    ]);
    insertWorkerEmploymentDenormSchema = createInsertSchema39(workerEmploymentDenorm).omit({
      id: true
    });
    ebsDenorm = pgTable41("ebs_denorm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      denormId: varchar39("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      uniqueId: varchar39("unique_id").notNull(),
      pluginId: varchar39("plugin_id").notNull(),
      eventType: varchar39("event_type").notNull(),
      payload: jsonb37("payload").notNull(),
      // The owning subject the scheduled event is *about* (e.g. the worker), so the
      // bus can be operated at subject granularity (find/purge every scheduled event
      // for a subject) without decoding each `unique_id`. Indexed; opaque to the pump.
      subjectId: varchar39("subject_id").notNull(),
      sendOn: timestamp14("send_on").notNull(),
      dontSendAfter: timestamp14("dont_send_after").notNull()
    }, (table) => [
      uniqueIndex4("ebs_denorm_denorm_uniq").on(table.denormId),
      uniqueIndex4("ebs_denorm_unique_id_uniq").on(table.uniqueId),
      index5("ebs_denorm_send_on_idx").on(table.sendOn),
      index5("ebs_denorm_subject_idx").on(table.subjectId)
    ]);
    insertEbsDenormSchema = createInsertSchema39(ebsDenorm).omit({
      id: true
    });
    ebsDeliveryStatusEnum = pgEnum6("ebs_delivery_status", ["sent", "expired"]);
    ebsStatus = pgTable41("ebs_status", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      uniqueId: varchar39("unique_id").notNull(),
      status: ebsDeliveryStatusEnum("status").notNull(),
      createdAt: timestamp14("created_at").notNull().defaultNow(),
      purgeAfter: timestamp14("purge_after").notNull()
    }, (table) => [
      unique25("ebs_status_unique_id_uniq").on(table.uniqueId),
      index5("ebs_status_purge_idx").on(table.purgeAfter)
    ]);
    insertEbsStatusSchema = createInsertSchema39(ebsStatus).omit({
      id: true,
      createdAt: true
    });
    baseRateHistoryEntrySchema = z19.object({
      effectiveDate: z19.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
      rate: z19.number().positive("Rate must be positive")
    });
    createRateHistorySchema = (minEntries = 1) => {
      return z19.array(baseRateHistoryEntrySchema).min(minEntries, `At least ${minEntries} rate entry is required`);
    };
    jobRuns = pgTable41("job_runs", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      configurationId: varchar39("configuration_id").references(() => pluginConfigs.id, { onDelete: "set null" }),
      pluginKind: varchar39("plugin_kind").notNull(),
      pluginId: text24("plugin_id").notNull(),
      operation: varchar39("operation").notNull().default("execute"),
      status: varchar39("status").notNull(),
      // 'running', 'success', 'error'
      mode: varchar39("mode").notNull().default("live"),
      // 'live' or 'test'
      output: text24("output"),
      error: text24("error"),
      input: jsonb37("input"),
      progress: jsonb37("progress"),
      checkpoint: jsonb37("checkpoint"),
      heartbeatAt: timestamp14("heartbeat_at"),
      cancelRequested: boolean10("cancel_requested").notNull().default(false),
      confirmationHash: text24("confirmation_hash"),
      confirmationUsedAt: timestamp14("confirmation_used_at"),
      startedAt: timestamp14("started_at").default(sql40`now()`).notNull(),
      completedAt: timestamp14("completed_at"),
      triggeredBy: varchar39("triggered_by")
      // 'scheduler' or user id
    }, (table) => [
      index5("job_runs_configuration_started_idx").on(table.configurationId, table.startedAt),
      index5("job_runs_kind_plugin_started_idx").on(table.pluginKind, table.pluginId, table.startedAt)
    ]);
    insertJobRunSchema = createInsertSchema39(jobRuns).omit({
      id: true,
      startedAt: true
    });
    letterTemplates = pgTable41("letter_templates", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      contextIds: text24("context_ids").array().notNull().default(sql40`'{}'::text[]`),
      content: jsonb37("content").notNull().default(sql40`'{}'::jsonb`),
      medium: varchar39("medium").notNull(),
      name: text24("name").notNull(),
      siriusId: varchar39("sirius_id").unique(),
      data: jsonb37("data").notNull().default(sql40`'{}'::jsonb`)
    });
    comm = pgTable41("comm", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      medium: varchar39("medium").notNull(),
      contactId: varchar39("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      status: varchar39("status").notNull(),
      sent: timestamp14("sent"),
      received: timestamp14("received"),
      data: jsonb37("data"),
      /**
       * Optional caller-supplied send key: "send this exact message at most once,
       * ever". A repeating job (a threshold scan, a reminder sweep) hands over a
       * key it can recompute on every run; the first send claims it and every
       * later send with the same key, to the same contact, on the same medium is
       * refused before anything reaches the provider.
       *
       * The claim is the INSERT of this row under
       * `comm_medium_contact_id_send_key_unique`, not a read-then-write — two
       * racing sends cannot both win. NULL is unconstrained (Postgres treats
       * nulls as distinct), so un-keyed sends are unaffected and a contact can
       * receive any number of them. A blank string is normalized to NULL at the
       * insert boundary (`createComm`), because an empty string IS a value to the
       * constraint and two unrelated un-keyed sends would collide on it.
       *
       * TRADE-OFF — a spent key stays spent. A keyed send that FAILS (recipient
       * not opted in, provider outage, anything) has still consumed its key and
       * will never be retried; the failed communication row stays in the log as
       * the evidence of what happened. The alternative — re-opening the key when
       * a send fails — puts the race back, because "did it fail?" is only
       * knowable after the provider has been called. Callers that need retries
       * must vary the key (e.g. include the attempt or the day in it).
       */
      sendKey: varchar39("send_key")
    }, (table) => ({
      sendKeyUnique: unique25("comm_medium_contact_id_send_key_unique").on(
        table.medium,
        table.contactId,
        table.sendKey
      )
    }));
    insertCommSchema = createInsertSchema39(comm).omit({
      id: true
    });
    commSms = pgTable41("comm_sms", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      commId: varchar39("comm_id").notNull().references(() => comm.id, { onDelete: "cascade" }),
      to: varchar39("to"),
      body: text24("body"),
      data: jsonb37("data")
    });
    insertCommSmsSchema = createInsertSchema39(commSms).omit({
      id: true
    });
    commEmail = pgTable41("comm_email", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      commId: varchar39("comm_id").notNull().references(() => comm.id, { onDelete: "cascade" }),
      to: text24("to"),
      toName: varchar39("to_name"),
      from: text24("from_address"),
      fromName: varchar39("from_name"),
      replyTo: text24("reply_to"),
      subject: text24("subject"),
      bodyText: text24("body_text"),
      bodyHtml: text24("body_html"),
      data: jsonb37("data")
    });
    insertCommEmailSchema = createInsertSchema39(commEmail).omit({
      id: true
    });
    commSmsOptin = pgTable41("comm_sms_optin", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      phoneNumber: text24("phone_number").notNull().unique(),
      optin: boolean10("optin").default(false).notNull(),
      optinUser: varchar39("optin_user").references(() => users.id, { onDelete: "set null" }),
      optinDate: timestamp14("optin_date"),
      optinIp: varchar39("optin_ip"),
      allowlist: boolean10("allowlist").default(false).notNull(),
      publicToken: varchar39("public_token").unique(),
      smsPossible: boolean10("sms_possible"),
      voicePossible: boolean10("voice_possible"),
      validatedAt: timestamp14("validated_at"),
      validationResponse: jsonb37("validation_response")
    });
    ipAddressRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$|^(?:[a-fA-F0-9]{1,4}:){7}[a-fA-F0-9]{1,4}$/;
    insertCommSmsOptinSchema = createInsertSchema39(commSmsOptin, {
      phoneNumber: z19.string().min(1, "Phone number is required"),
      optinIp: z19.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable()
    }).omit({
      id: true
    });
    commEmailOptin = pgTable41("comm_email_optin", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      email: text24("email").notNull().unique(),
      optin: boolean10("optin").default(false).notNull(),
      optinUser: varchar39("optin_user").references(() => users.id, { onDelete: "set null" }),
      optinDate: timestamp14("optin_date"),
      optinIp: varchar39("optin_ip"),
      allowlist: boolean10("allowlist").default(false).notNull(),
      publicToken: varchar39("public_token").unique(),
      emailValid: boolean10("email_valid"),
      validatedAt: timestamp14("validated_at"),
      validationResponse: jsonb37("validation_response")
    });
    insertCommEmailOptinSchema = createInsertSchema39(commEmailOptin, {
      email: z19.string().email("Invalid email address"),
      optinIp: z19.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable()
    }).omit({
      id: true
    });
    commPostal = pgTable41("comm_postal", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      commId: varchar39("comm_id").notNull().references(() => comm.id, { onDelete: "cascade" }),
      toName: varchar39("to_name"),
      toCompany: varchar39("to_company"),
      toAddressLine1: text24("to_address_line1").notNull(),
      toAddressLine2: text24("to_address_line2"),
      toCity: text24("to_city").notNull(),
      toState: text24("to_state").notNull(),
      toZip: text24("to_zip").notNull(),
      toCountry: text24("to_country").notNull().default("US"),
      fromName: varchar39("from_name"),
      fromCompany: varchar39("from_company"),
      fromAddressLine1: text24("from_address_line1"),
      fromAddressLine2: text24("from_address_line2"),
      fromCity: text24("from_city"),
      fromState: text24("from_state"),
      fromZip: text24("from_zip"),
      fromCountry: text24("from_country").default("US"),
      description: text24("description"),
      body: text24("body"),
      fileUrl: text24("file_url"),
      templateId: varchar39("template_id"),
      mergeVariables: jsonb37("merge_variables"),
      color: boolean10("color").default(false).notNull(),
      doubleSided: boolean10("double_sided").default(false).notNull(),
      mailType: varchar39("mail_type").default("usps_first_class").notNull(),
      extraService: varchar39("extra_service"),
      lobLetterId: varchar39("lob_letter_id"),
      lobTrackingEvents: jsonb37("lob_tracking_events"),
      expectedDeliveryDate: timestamp14("expected_delivery_date"),
      data: jsonb37("data")
    });
    insertCommPostalSchema = createInsertSchema39(commPostal).omit({
      id: true
    });
    commPostalOptin = pgTable41("comm_postal_optin", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      canonicalAddress: text24("canonical_address").notNull().unique(),
      addressLine1: text24("address_line1").notNull(),
      addressLine2: text24("address_line2"),
      city: text24("city").notNull(),
      state: text24("state").notNull(),
      zip: text24("zip").notNull(),
      country: text24("country").notNull().default("US"),
      optin: boolean10("optin").default(false).notNull(),
      optinUser: varchar39("optin_user").references(() => users.id, { onDelete: "set null" }),
      optinDate: timestamp14("optin_date"),
      optinIp: varchar39("optin_ip"),
      allowlist: boolean10("allowlist").default(false).notNull(),
      publicToken: varchar39("public_token").unique(),
      deliverable: boolean10("deliverable"),
      deliverabilityAnalysis: jsonb37("deliverability_analysis"),
      validatedAt: timestamp14("validated_at"),
      validationResponse: jsonb37("validation_response")
    });
    insertCommPostalOptinSchema = createInsertSchema39(commPostalOptin, {
      canonicalAddress: z19.string().min(1, "Canonical address is required"),
      addressLine1: z19.string().min(1, "Address line 1 is required"),
      city: z19.string().min(1, "City is required"),
      state: z19.string().min(1, "State is required"),
      zip: z19.string().min(1, "ZIP code is required"),
      country: z19.string().min(1, "Country is required"),
      optinIp: z19.string().regex(ipAddressRegex, "Invalid IP address format").optional().nullable()
    }).omit({
      id: true
    });
    commInapp = pgTable41("comm_inapp", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      commId: varchar39("comm_id").notNull().references(() => comm.id, { onDelete: "cascade" }),
      userId: varchar39("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
      title: varchar39("title", { length: 100 }).notNull(),
      body: varchar39("body", { length: 500 }).notNull(),
      linkUrl: varchar39("link_url", { length: 2048 }),
      linkLabel: varchar39("link_label", { length: 50 }),
      status: varchar39("status").notNull().default("pending"),
      // pending, read, expired
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull()
    }, (table) => ({
      userIdIdx: index5("comm_inapp_user_id_idx").on(table.userId),
      statusIdx: index5("comm_inapp_status_idx").on(table.status),
      userStatusIdx: index5("comm_inapp_user_status_idx").on(table.userId, table.status)
    }));
    insertCommInappSchema = createInsertSchema39(commInapp, {
      title: z19.string().min(1, "Title is required").max(100, "Title must be 100 characters or less"),
      body: z19.string().min(1, "Body is required").max(500, "Body must be 500 characters or less"),
      linkUrl: z19.string().max(2048, "Link URL must be 2048 characters or less").optional().nullable(),
      linkLabel: z19.string().max(50, "Link label must be 50 characters or less").optional().nullable(),
      status: z19.enum(["pending", "read", "expired"]).optional()
    }).omit({
      id: true,
      createdAt: true
    });
    commTags = pgTable41("comm_tags", {
      commId: varchar39("comm_id").notNull().references(() => comm.id, { onDelete: "cascade" }),
      commTagId: varchar39("comm_tag_id").notNull().references(() => optionsCommTags.id, { onDelete: "cascade" })
    }, (table) => ({
      pk: primaryKey({ columns: [table.commId, table.commTagId] }),
      commTagIdIdx: index5("comm_tags_comm_tag_id_idx").on(table.commTagId)
    }));
    insertCommTagLinkSchema = createInsertSchema39(commTags);
    flood = pgTable41("flood", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      pluginConfigurationId: varchar39("plugin_configuration_id").notNull().references(() => pluginConfigsFlood.id, { onDelete: "cascade" }),
      event: varchar39("event").notNull(),
      identifier: varchar39("identifier").notNull(),
      createdAt: timestamp14("created_at").default(sql40`now()`).notNull(),
      expiresAt: timestamp14("expires_at").notNull()
    }, (table) => ({
      eventIdentifierIdx: index5("flood_event_identifier_idx").on(table.event, table.identifier),
      configurationWindowIdx: index5("flood_config_identifier_created_idx").on(table.pluginConfigurationId, table.identifier, table.createdAt),
      expiresAtIdx: index5("flood_expires_at_idx").on(table.expiresAt)
    }));
    insertFloodSchema = createInsertSchema39(flood).omit({
      id: true
    });
    snapshots = pgTable41("snapshots", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      createdAt: timestamp14("created_at").default(sql40`now()`),
      authorId: varchar39("author_id").references(() => users.id, { onDelete: "set null" }),
      authorName: text24("author_name"),
      entityType: varchar39("entity_type", { length: 100 }).notNull(),
      entityId: varchar39("entity_id").notNull(),
      label: text24("label"),
      data: jsonb37("data").notNull()
    }, (table) => ({
      entityIdx: index5("snapshots_entity_type_entity_id_created_at_idx").on(table.entityType, table.entityId, table.createdAt)
    }));
    insertSnapshotSchema = createInsertSchema39(snapshots).omit({
      id: true,
      createdAt: true
    });
    businessCalendarSources = [
      "weekends",
      "manual-byday",
      "manual-vacation",
      "manual-open",
      "date-holiday-public",
      "date-holiday-bank",
      "date-holiday-observance",
      "date-holiday-school",
      "date-holiday-optional"
    ];
    businessCalendarDataSchema = z19.object({
      region: z19.string().optional(),
      weekends: z19.array(z19.number().int().min(1).max(7)).optional()
    }).passthrough();
    businessCalendars = pgTable41("business_calendars", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      siriusId: varchar39("sirius_id").unique(),
      name: text24("name").notNull(),
      description: text24("description"),
      sources: text24("sources").array().notNull().default(sql40`'{}'::text[]`),
      data: jsonb37("data").notNull().default(sql40`'{}'::jsonb`)
    });
    businessCalendarManualByday = pgTable41("business_calendar_manual_byday", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      calendarId: varchar39("calendar_id").notNull(),
      ymd: varchar39("ymd").notNull()
    }, (table) => ({
      fkCalendar: foreignKey15({
        name: "bcal_manual_byday_calendar_id_fkey",
        columns: [table.calendarId],
        foreignColumns: [businessCalendars.id]
      }).onDelete("cascade"),
      uniqueCalendarYmd: unique25("bcal_manual_byday_calendar_id_ymd_unique").on(table.calendarId, table.ymd)
    }));
    businessCalendarManualVacation = pgTable41("business_calendar_manual_vacation", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      calendarId: varchar39("calendar_id").notNull(),
      startYmd: varchar39("start_ymd").notNull(),
      endYmd: varchar39("end_ymd").notNull()
    }, (table) => ({
      fkCalendar: foreignKey15({
        name: "bcal_manual_vacation_calendar_id_fkey",
        columns: [table.calendarId],
        foreignColumns: [businessCalendars.id]
      }).onDelete("cascade"),
      startBeforeEnd: check3("bcal_manual_vacation_range_check", sql40`start_ymd <= end_ymd`)
    }));
    businessCalendarManualOpen = pgTable41("business_calendar_manual_open", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      calendarId: varchar39("calendar_id").notNull(),
      ymd: varchar39("ymd").notNull()
    }, (table) => ({
      fkCalendar: foreignKey15({
        name: "bcal_manual_open_calendar_id_fkey",
        columns: [table.calendarId],
        foreignColumns: [businessCalendars.id]
      }).onDelete("cascade"),
      uniqueCalendarYmd: unique25("bcal_manual_open_calendar_id_ymd_unique").on(table.calendarId, table.ymd)
    }));
    ymdString = z19.string().refine(isValidYmd, "must be YYYY-MM-DD");
    insertBusinessCalendarSchema = createInsertSchema39(businessCalendars).omit({
      id: true
    }).extend({
      siriusId: z19.string().nullish(),
      description: z19.string().nullish(),
      sources: z19.array(z19.enum(businessCalendarSources)).default([]),
      data: businessCalendarDataSchema.default({})
    });
    insertBusinessCalendarManualBydaySchema = createInsertSchema39(businessCalendarManualByday).omit({
      id: true
    }).extend({ ymd: ymdString });
    insertBusinessCalendarManualVacationSchema = createInsertSchema39(businessCalendarManualVacation).omit({
      id: true
    }).extend({ startYmd: ymdString, endYmd: ymdString }).refine(
      (v) => v.startYmd <= v.endYmd,
      { message: "startYmd must be <= endYmd", path: ["endYmd"] }
    );
    insertBusinessCalendarManualOpenSchema = createInsertSchema39(businessCalendarManualOpen).omit({
      id: true
    }).extend({ ymd: ymdString });
    helps = pgTable41("help", {
      id: varchar39("id").primaryKey().default(sql40`gen_random_uuid()`),
      paths: text24("paths").array().notNull().default(sql40`'{}'::text[]`),
      summary: text24("summary").notNull(),
      details: text24("details"),
      data: jsonb37("data")
    });
    insertHelpSchema = createInsertSchema39(helps).omit({
      id: true
    }).extend({
      paths: z19.array(z19.string().trim().min(1, "path pattern cannot be empty")).min(1, "at least one path pattern is required"),
      summary: z19.string().trim().min(1, "summary is required"),
      details: z19.string().nullish()
    });
  }
});

// shared/schema/dispatch/schema.ts
import { foreignKey as foreignKey16, pgTable as pgTable42, text as text25, timestamp as timestamp15, varchar as varchar40, jsonb as jsonb38, index as index6, uniqueIndex as uniqueIndex5, integer as integer13, boolean as boolean11, date as date14, numeric as numeric5, time as time2 } from "drizzle-orm/pg-core";
import { sql as sql41 } from "drizzle-orm";
import { createInsertSchema as createInsertSchema40 } from "drizzle-zod";
import { z as z20 } from "zod";
var optionsDispatchJobType, pluginConfigsDispatch, insertPluginConfigDispatchSchema, dispatchJobStatusEnum, dispatchJobs, insertDispatchJobTypeSchema, insertDispatchJobSchema, dispatchStatusEnum, dispatches, insertDispatchSchema, dispatchJobEmployerContacts, insertDispatchJobEmployerContactSchema, workerDispatchStatusEnum, workerDispatchStatus, insertWorkerDispatchStatusSchema, workerDispatchEligDenorm, insertWorkerDispatchEligDenormSchema;
var init_schema23 = __esm({
  "shared/schema/dispatch/schema.ts"() {
    init_schema22();
    optionsDispatchJobType = pgTable42("options_dispatch_job_type", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      name: text25("name").notNull(),
      description: text25("description"),
      data: jsonb38("data")
    });
    pluginConfigsDispatch = pgTable42("plugin_configs_dispatch", {
      id: varchar40("id").primaryKey().references(() => pluginConfigs.id, { onDelete: "cascade" }),
      jobType: varchar40("job_type")
    }, (table) => [
      foreignKey16({
        name: "plugin_configs_dispatch_job_type_options_dispatch_job_type_id_f",
        columns: [table.jobType],
        foreignColumns: [optionsDispatchJobType.id]
      }).onDelete("cascade")
    ]);
    insertPluginConfigDispatchSchema = createInsertSchema40(pluginConfigsDispatch);
    dispatchJobStatusEnum = ["draft", "open", "closed", "archived"];
    dispatchJobs = pgTable42("dispatch_jobs", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      employerId: varchar40("employer_id").notNull().references(() => employers.id, { onDelete: "cascade" }),
      jobTypeId: varchar40("job_type_id").references(() => optionsDispatchJobType.id, { onDelete: "set null" }),
      title: text25("title").notNull(),
      description: text25("description"),
      status: varchar40("status").notNull().default("draft"),
      running: boolean11("running").notNull().default(false),
      startYmd: date14("start_ymd").notNull(),
      workerCount: integer13("worker_count"),
      payRate: numeric5("pay_rate", { precision: 10, scale: 2 }),
      startTime: time2("start_time"),
      endTime: time2("end_time"),
      data: jsonb38("data")
    });
    insertDispatchJobTypeSchema = createInsertSchema40(optionsDispatchJobType).omit({
      id: true
    });
    insertDispatchJobSchema = createInsertSchema40(dispatchJobs).omit({
      id: true
    }).extend({
      startYmd: z20.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD format")
    });
    dispatchStatusEnum = [
      "pending",
      "notified",
      "accepted",
      "layoff",
      "resigned",
      "declined"
    ];
    dispatches = pgTable42("dispatches", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      jobId: varchar40("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      workerId: varchar40("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      status: varchar40("status").notNull().default("pending"),
      isPrimary: boolean11("is_primary").notNull().default(false),
      data: jsonb38("data"),
      startDate: timestamp15("start_date"),
      endDate: timestamp15("end_date"),
      commIds: varchar40("comm_ids").array()
    }, (table) => ({
      // Hard constraint: a worker can have at most ONE accepted primary dispatch.
      // The status comparison must be declared with explicit ::text casts so the
      // startup drift gate's predicate comparison matches what Postgres reflects
      // for a varchar column (it does not strip casts).
      onePrimaryAcceptedPerWorker: uniqueIndex5("dispatches_one_primary_accepted_per_worker").on(table.workerId).where(sql41`((${table.status})::text = 'accepted'::text) AND (${table.isPrimary} = true)`)
    }));
    insertDispatchSchema = createInsertSchema40(dispatches).omit({
      id: true,
      // isPrimary is intentionally not settable through the normal insert/update
      // API paths for now — it is read-only in the UX.
      isPrimary: true
    }).extend({
      startDate: z20.coerce.date().optional().nullable(),
      endDate: z20.coerce.date().optional().nullable()
    });
    dispatchJobEmployerContacts = pgTable42("dispatch_job_employer_contacts", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      jobId: varchar40("job_id").notNull().references(() => dispatchJobs.id, { onDelete: "cascade" }),
      contactId: varchar40("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
      data: jsonb38("data")
    }, (table) => [
      uniqueIndex5("dispatch_job_employer_contacts_job_contact_unique").on(table.jobId, table.contactId)
    ]);
    insertDispatchJobEmployerContactSchema = createInsertSchema40(dispatchJobEmployerContacts).omit({
      id: true
    });
    workerDispatchStatusEnum = ["available", "not_available"];
    workerDispatchStatus = pgTable42("worker_dispatch_status", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      workerId: varchar40("worker_id").notNull().unique().references(() => workers.id, { onDelete: "cascade" }),
      status: varchar40("status").notNull().default("available"),
      seniorityDate: timestamp15("seniority_date", { withTimezone: true })
    });
    insertWorkerDispatchStatusSchema = createInsertSchema40(workerDispatchStatus).omit({
      id: true
    }).extend({
      status: z20.enum(workerDispatchStatusEnum).default("available"),
      seniorityDate: z20.coerce.date().optional().nullable()
    });
    workerDispatchEligDenorm = pgTable42("worker_dispatch_elig_denorm", {
      id: varchar40("id").primaryKey().default(sql41`gen_random_uuid()`),
      denormId: varchar40("denorm_id").notNull().references(() => denorm.id, { onDelete: "cascade" }),
      workerId: varchar40("worker_id").notNull().references(() => workers.id, { onDelete: "cascade" }),
      category: varchar40("category").notNull(),
      value: varchar40("value").notNull()
    }, (table) => ({
      categoryValueWorkerIdx: index6("idx_worker_dispatch_elig_denorm_cat_val_worker").on(table.category, table.value, table.workerId),
      workerCategoryIdx: index6("idx_worker_dispatch_elig_denorm_worker_cat").on(table.workerId, table.category),
      denormIdx: index6("idx_worker_dispatch_elig_denorm_denorm").on(table.denormId)
    }));
    insertWorkerDispatchEligDenormSchema = createInsertSchema40(workerDispatchEligDenorm).omit({
      id: true
    });
  }
});

export {
  formatDurationMs,
  formatDurationBetween,
  isValidYmd,
  toYmd,
  parseYmdParts,
  getTodayYmd,
  formatYmd,
  isYmdBefore,
  isYmdAfter,
  ymdToLocalDate,
  ymdToDateForPicker,
  addDaysYmd,
  dateToYmd,
  normalizeToDateOnly,
  getTodayDateOnly,
  init_date,
  processes,
  init_processes_schema,
  semaphores,
  optionsDispatchJobType,
  pluginConfigsDispatch,
  insertPluginConfigDispatchSchema,
  dispatchJobStatusEnum,
  dispatchJobs,
  insertDispatchJobTypeSchema,
  insertDispatchJobSchema,
  dispatchStatusEnum,
  dispatches,
  insertDispatchSchema,
  dispatchJobEmployerContacts,
  insertDispatchJobEmployerContactSchema,
  workerDispatchStatusEnum,
  workerDispatchStatus,
  insertWorkerDispatchStatusSchema,
  workerDispatchEligDenorm,
  insertWorkerDispatchEligDenormSchema,
  init_schema23 as init_schema,
  dispatchJobFore,
  insertDispatchJobForeSchema,
  init_fore_schema,
  facilities,
  insertFacilitySchema,
  dispatchJobFacility,
  insertDispatchJobFacilitySchema,
  dispatchJobEvent,
  insertDispatchJobEventSchema,
  workerDispatchDepartmentPreferenceEnum,
  workerDispatchDepartment,
  insertWorkerDispatchDepartmentSchema,
  dispatchJobDepartment,
  insertDispatchJobDepartmentSchema,
  dispatchWorkerDncTypeEnum,
  workerDispatchDnc,
  insertWorkerDispatchDncSchema,
  workerDispatchHfe,
  insertWorkerDispatchHfeSchema,
  workerDispatchAsi,
  insertWorkerDispatchAsiSchema,
  workerDispatchEba,
  insertWorkerDispatchEbaSchema,
  dispatchJobGroups,
  insertDispatchJobGroupSchema,
  eligibilityPluginConfigSchema,
  jobTypeEligibilitySchema,
  jobTypePrimarySettingEnum,
  jobTypeBullpenEnum,
  wsClientStatusEnum,
  wsClients,
  insertWsClientSchema,
  wsClientGrants,
  insertWsClientGrantSchema,
  wsClientCredentials,
  insertWsClientCredentialSchema,
  wsClientIpRules,
  insertWsClientIpRuleSchema,
  wsStats,
  insertWsStatsSchema,
  wcCacheOutcomeEnum,
  wcCache,
  wcStats,
  insertWcStatsSchema,
  insertWcCacheSchema,
  cardcheckDefinitions,
  cardcheckStatusEnum,
  cardchecks,
  insertCardcheckDefinitionSchema,
  insertCardcheckSchema,
  init_schema5 as init_schema2,
  workerStewardAssignments,
  insertWorkerStewardAssignmentSchema,
  sitespecificBtuCsg,
  insertBtuCsgSchema,
  btuTerritories,
  insertBtuTerritorySchema,
  sitespecificBtuEmployerMap,
  insertBtuEmployerMapSchema,
  btuTerritoryReps,
  insertBtuTerritoryRepSchema,
  btuTerritoryWorkers,
  insertBtuTerritoryWorkerSchema,
  sitespecificBtuSchoolTypes,
  insertBtuSchoolTypeSchema,
  sitespecificBtuRegions,
  insertBtuRegionSchema,
  sitespecificBtuSchoolAttributes,
  btuScheduleItemSchema,
  insertBtuSchoolAttributesSchema,
  init_schema7 as init_schema3,
  bulkMediumEnum,
  bulkMessageStatusEnum,
  bulkMessages,
  insertBulkMessageSchema,
  bulkMessagesEmail,
  insertBulkMessagesEmailSchema,
  bulkMessagesSms,
  insertBulkMessagesSmsSchema,
  bulkMessagesPostal,
  insertBulkMessagesPostalSchema,
  bulkMessagesInapp,
  insertBulkMessagesInappSchema,
  bulkParticipantStatusEnum,
  bulkParticipants,
  insertBulkParticipantSchema,
  init_schema8 as init_schema4,
  companies,
  employerCompanies,
  insertCompanySchema,
  insertEmployerCompanySchema,
  init_company_schema,
  ledgerPaymentBatches,
  insertLedgerPaymentBatchSchema,
  ledgerPaymentBatchAssignments,
  insertLedgerPaymentBatchAssignmentSchema,
  init_schema9 as init_schema5,
  sessionHistory,
  insertSessionHistorySchema,
  pluginConfigsTrustProviderEdi,
  insertPluginConfigTrustProviderEdiSchema,
  sitespecificBtuPoliticalOfficials,
  insertBtuPoliticalOfficialSchema,
  sitespecificBtuPoliticalWorkerReps,
  insertBtuPoliticalWorkerRepSchema,
  sitespecificBtuPoliticalDistrictCache,
  insertBtuPoliticalDistrictCacheSchema,
  init_political_schema,
  gbhetPensionBenefitSchedules,
  insertGbhetPensionBenefitScheduleSchema,
  pensionPlanTypeEnum,
  gbhetPensionAccrualTiers,
  insertGbhetPensionAccrualTierSchema,
  gbhetPensionEmployerPlans,
  insertGbhetPensionEmployerPlanSchema,
  gbhetPensionAnnualSummary,
  insertGbhetPensionAnnualSummarySchema,
  accrualMethodEnum,
  gbhetPensionPlanYears,
  insertGbhetPensionPlanYearSchema,
  vdbElectionTypeEnum,
  gbhetPensionAiFactors,
  insertGbhetPensionAiFactorSchema,
  gbhetPensionPayoutFactors,
  insertGbhetPensionPayoutFactorSchema,
  gbhetPensionEarlyRetirementFactors,
  insertGbhetPensionEarlyRetirementFactorSchema,
  gbhetPensionInterestRates,
  insertGbhetPensionInterestRateSchema,
  gbhetPensionShareValues,
  insertGbhetPensionShareValueSchema,
  init_schema10 as init_schema6,
  sitespecificBaoEmployerImmediateEligibility,
  insertBaoEmployerImmediateEligibilitySchema,
  createBaoEmployerImmediateEligibilityRequestSchema,
  updateBaoEmployerImmediateEligibilityRequestSchema,
  BAO_BENEFICIARY_PERCENT_EPSILON,
  baoBeneficiarySchema,
  baoBeneficiaryListSchema,
  baoEchpBreakpointSchema,
  baoEchpChargeSettingsSchema,
  DEFAULT_BAO_ECHP_BREAKPOINTS,
  init_schema11 as init_schema7,
  optionsGrievanceStatus,
  insertOptionsGrievanceStatusSchema,
  optionsGrievanceCategory,
  insertOptionsGrievanceCategorySchema,
  optionsGrievanceSteps,
  insertOptionsGrievanceStepsSchema,
  optionsGrievanceComplaints,
  insertOptionsGrievanceComplaintSchema,
  optionsGrievanceRemedies,
  insertOptionsGrievanceRemedySchema,
  optionsGrievanceRoles,
  insertOptionsGrievanceRoleSchema,
  GRIEVANCE_CARDINALITIES,
  grievances,
  insertGrievanceSchema,
  grievanceStatusHistory,
  insertGrievanceStatusHistorySchema,
  grievanceTimelineAdjustmentSchema,
  TIMELINE_ADJUSTMENT_DATA_KEY,
  readTimelineAdjustment,
  grievanceWorkers,
  insertGrievanceWorkerSchema,
  grievanceEmployers,
  insertGrievanceEmployerSchema,
  grievanceUsers,
  insertGrievanceUserSchema,
  grievanceComplaints,
  insertGrievanceComplaintSchema,
  grievanceRemedies,
  insertGrievanceRemedySchema,
  grievanceStepsDenorm,
  insertGrievanceStepsDenormSchema,
  GRIEVANCE_TIMELINE_DAY_TYPES,
  grievanceTimelineTemplates,
  insertGrievanceTimelineTemplateSchema,
  grievanceTimelineTemplateSteps,
  insertGrievanceTimelineTemplateStepSchema,
  grievanceNameDenorm,
  insertGrievanceNameDenormSchema,
  init_schema12 as init_schema8,
  optionsGrievanceSettlementType,
  insertOptionsGrievanceSettlementTypeSchema,
  grievanceSettlements,
  insertGrievanceSettlementSchema,
  init_settlement_schema,
  contracts,
  insertContractSchema,
  contractArticles,
  insertContractArticleSchema,
  contractSections,
  insertContractSectionSchema,
  init_schema13 as init_schema9,
  grievanceContractSections,
  insertGrievanceContractSectionSchema,
  grievanceContracts,
  insertGrievanceContractSchema,
  optionsSkills,
  insertOptionsSkillsSchema,
  workerSkills,
  insertWorkerSkillsSchema,
  optionsWorkerBadgeTypes,
  insertOptionsWorkerBadgeTypeSchema,
  workerBadgesDenorm,
  insertWorkerBadgeDenormSchema,
  optionsCertifications,
  insertOptionsCertificationsSchema,
  workerCertificationStatusEnum,
  workerCertifications,
  insertWorkerCertificationSchema,
  optionsWorkerRatings,
  insertOptionsWorkerRatingsSchema,
  workerRatings,
  insertWorkerRatingsSchema,
  workerTos,
  insertWorkerTosSchema,
  workerAat,
  insertWorkerAatSchema,
  optionsWorkerRelationType,
  insertOptionsWorkerRelationTypeSchema,
  workerRelations,
  insertWorkerRelationSchema,
  workerTrustElections,
  insertWorkerTrustElectionSchema,
  createWorkerTrustElectionRequestSchema,
  updateWorkerTrustElectionRequestSchema,
  trustBenefitEligibilityExemptions,
  insertTrustBenefitEligibilityExemptionSchema,
  createTrustBenefitEligibilityExemptionRequestSchema,
  updateTrustBenefitEligibilityExemptionRequestSchema,
  edlsSheetStatusEnum,
  optionsEdlsShowStatus,
  insertEdlsShowStatusSchema,
  edlsSheets,
  insertEdlsSheetsSchema,
  edlsCrews,
  insertEdlsCrewsSchema,
  edlsAssignments,
  insertEdlsAssignmentsSchema,
  updateAssignmentExtraSchema,
  optionsEdlsTasks,
  insertEdlsTaskSchema,
  workerEdls,
  insertWorkerEdlsSchema,
  init_schema21 as init_schema10,
  pluginConfigsBenefitEligibility,
  trustWmbEvents,
  insertTrustWmbEventSchema,
  insertPluginConfigBenefitEligibilitySchema,
  sessions,
  users,
  authProviderTypeEnum,
  authIdentities,
  authIdentitiesRelations,
  roles,
  userRoles,
  rolePermissions,
  contacts,
  workers,
  optionsWorkerBanType,
  optionsNoteType,
  optionsFileType,
  entityNotes,
  workerBans,
  employers,
  policies,
  bargainingUnits,
  employerPolicyHistory,
  employerContacts,
  workerHours,
  trustProviders,
  trustProviderContacts,
  trustBenefits,
  trustWmb,
  trustWmbScanStatus,
  trustWmbScanQueue,
  configurationRevisions,
  variables,
  optionsGender,
  optionsWorkerIdType,
  optionsTrustBenefitType,
  optionsLedgerPaymentType,
  optionsEmployerContactType,
  optionsEmployerType,
  optionsDepartment,
  optionsClassifications,
  optionsIndustry,
  optionsWorkerWs,
  optionsWorkerMs,
  optionsEmploymentStatus,
  optionsTrustProviderType,
  optionsCommTags,
  optionsEventType,
  events,
  eventOccurrences,
  eventParticipants,
  workerIds,
  workerWsh,
  workerMsh,
  contactPostal,
  phoneNumbers,
  bookmarks,
  ledgerPaymentMethods,
  ledgerGatewayCustomers,
  insertLedgerGatewayCustomerSchema,
  ledgerAccounts,
  ledgerPayments,
  ledgerEa,
  ledger,
  wizards,
  wizardEmployerMonthly,
  wizardFeedMappings,
  wizardEmploymentStatusMappings,
  wizardReportData,
  files,
  entityFiles,
  insertEntityFileSchema,
  entityMetadata,
  esigStatusEnum,
  esigTypeEnum,
  esigs,
  winstonLogs,
  insertUserSchema,
  upsertUserSchema,
  createUserSchema,
  insertRoleSchema,
  insertContactSchema,
  insertWorkerSchema,
  insertWorkerBanSchema,
  insertEntityNoteSchema,
  insertEmployerSchema,
  insertPolicySchema,
  insertBargainingUnitSchema,
  insertEmployerContactSchema,
  insertTrustProviderContactSchema,
  insertWorkerHoursSchema,
  insertTrustProviderSchema,
  insertTrustBenefitSchema,
  insertTrustWmbSchema,
  insertTrustWmbScanStatusSchema,
  insertTrustWmbScanQueueSchema,
  insertVariableSchema,
  insertContactPostalSchema,
  insertPhoneNumberSchema,
  insertBookmarkSchema,
  insertLedgerPaymentMethodSchema,
  ledgerAccountDataSchema,
  insertLedgerAccountSchema,
  insertLedgerPaymentSchema,
  insertLedgerEaSchema,
  insertLedgerSchema,
  insertWizardSchema,
  insertWizardEmployerMonthlySchema,
  insertWizardFeedMappingSchema,
  insertWizardEmploymentStatusMappingSchema,
  insertWizardReportDataSchema,
  insertGenderOptionSchema,
  insertWorkerIdTypeSchema,
  insertWorkerIdSchema,
  insertWorkerWshSchema,
  insertWorkerMshSchema,
  insertEmployerPolicyHistorySchema,
  insertTrustBenefitTypeSchema,
  insertLedgerPaymentTypeSchema,
  insertEmployerContactTypeSchema,
  insertEmployerTypeSchema,
  insertDepartmentSchema,
  insertClassificationSchema,
  insertTrustProviderTypeSchema,
  insertEventTypeSchema,
  insertCommTagSchema,
  insertWorkerWsSchema,
  updateWorkerWsSchema,
  insertEmploymentStatusSchema,
  updateEmploymentStatusSchema,
  assignRoleSchema,
  assignPermissionSchema,
  wizardStepProgressSchema,
  wizardStepStatusSchema,
  wizardDataSchema,
  insertFileSchema,
  insertEsigSchema,
  insertEventSchema,
  insertEventOccurrenceSchema,
  insertEventParticipantSchema,
  parseAddressRequestSchema,
  structuredAddressSchema,
  addressSuggestionSchema,
  addressParseValidationSchema,
  parseAddressResponseSchema,
  generateDisplayName,
  formatSSN2 as formatSSN,
  unformatSSN,
  employerMonthlyPluginConfigSchema,
  pluginConfigs,
  insertPluginConfigSchema,
  pluginConfigsCharge,
  insertPluginConfigChargeSchema,
  pluginConfigsDashboard,
  insertPluginConfigDashboardSchema,
  pluginConfigsQuicksearch,
  insertPluginConfigQuicksearchSchema,
  pluginConfigsWcVendors,
  insertPluginConfigWcVendorsSchema,
  pluginConfigsEventNotifier,
  insertPluginConfigEventNotifierSchema,
  pluginConfigsFlood,
  pluginConfigsCron,
  insertPluginConfigCronSchema,
  denormStatusEnum,
  denorm,
  insertDenormSchema,
  workerMshDenorm,
  insertWorkerMshDenormSchema,
  workerWshDenorm,
  insertWorkerWshDenormSchema,
  workerEmploymentDenorm,
  insertWorkerEmploymentDenormSchema,
  ebsDenorm,
  insertEbsDenormSchema,
  ebsDeliveryStatusEnum,
  ebsStatus,
  insertEbsStatusSchema,
  baseRateHistoryEntrySchema,
  createRateHistorySchema,
  jobRuns,
  insertJobRunSchema,
  letterTemplates,
  comm,
  insertCommSchema,
  commSms,
  insertCommSmsSchema,
  commEmail,
  insertCommEmailSchema,
  commSmsOptin,
  insertCommSmsOptinSchema,
  commEmailOptin,
  insertCommEmailOptinSchema,
  commPostal,
  insertCommPostalSchema,
  commPostalOptin,
  insertCommPostalOptinSchema,
  commInapp,
  insertCommInappSchema,
  commTags,
  insertCommTagLinkSchema,
  flood,
  insertFloodSchema,
  snapshots,
  insertSnapshotSchema,
  businessCalendarSources,
  businessCalendarDataSchema,
  businessCalendars,
  businessCalendarManualByday,
  businessCalendarManualVacation,
  businessCalendarManualOpen,
  insertBusinessCalendarSchema,
  insertBusinessCalendarManualBydaySchema,
  insertBusinessCalendarManualVacationSchema,
  insertBusinessCalendarManualOpenSchema,
  helps,
  insertHelpSchema,
  schema_exports,
  init_schema22 as init_schema11
};
