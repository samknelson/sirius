import {
  init_types,
  memo,
  tokenEntityOf
} from "./chunk-PN5JONX5.js";
import {
  init_registry,
  registerTokenPlugin
} from "./chunk-HVS4O6WW.js";
import {
  WORKER_EXTRA_FIELDS,
  init_tokens
} from "./chunk-ENP6X6TC.js";
import {
  init_interviews_schema,
  sitespecificT631JobInterviews
} from "./chunk-MGMNK4CV.js";
import {
  bargainingUnits,
  contacts,
  dispatchJobs,
  formatYmd,
  init_date,
  init_schema11 as init_schema,
  optionsWorkerWs,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/plugins/worker.ts
async function loadWorkerEntity(ctx, contactId) {
  const row = await memo(ctx, `worker-row:${contactId}`, async () => {
    return await ctx.storage.bulkTokens.getWorkerRowByContactId(contactId) ?? null;
  });
  if (!row) return null;
  return { kind: "worker", row, table: workers };
}
var WORKER_SAMPLE_SETS, WORK_STATUS_SAMPLE_SETS, MEMBER_STATUS_SAMPLE_SETS, CARDCHECK_SAMPLE_SETS, WORKER_ROOT_NAME, WORKER_DEFAULT_LEAF;
var init_worker = __esm({
  "server/plugins/tokens/plugins/worker.ts"() {
    "use strict";
    init_schema();
    init_tokens();
    init_registry();
    init_types();
    WORKER_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          sirius_id: "SAMPLE-0001",
          ssn: "000-00-0000",
          job_title: "Regolith Hauler"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          sirius_id: "SAMPLE-0002",
          ssn: "000-00-0000",
          job_title: "Analytical Engine Operator"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          sirius_id: "SAMPLE-0003",
          ssn: "000-00-0000",
          job_title: "Ship's Navigator"
        }
      }
    ];
    WORK_STATUS_SAMPLE_SETS = [
      { id: "martian", label: "Martian", values: { name: "Active" } },
      { id: "historical", label: "Historical", values: { name: "Active" } },
      { id: "mythological", label: "Mythological", values: { name: "Laid off" } }
    ];
    MEMBER_STATUS_SAMPLE_SETS = [
      { id: "martian", label: "Martian", values: { name: "Member in good standing" } },
      { id: "historical", label: "Historical", values: { name: "Member in good standing" } },
      { id: "mythological", label: "Mythological", values: { name: "Withdrawn" } }
    ];
    CARDCHECK_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: { type: "Authorization", status: "Signed", signed_date: "March 14, 2031" }
      },
      {
        id: "historical",
        label: "Historical",
        values: { type: "Authorization", status: "Signed", signed_date: "December 10, 1843" }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: { type: "Authorization", status: "Not signed", signed_date: "\u2014" }
      }
    ];
    WORKER_ROOT_NAME = "worker";
    WORKER_DEFAULT_LEAF = "sirius_id";
    registerTokenPlugin({
      metadata: {
        id: "token.worker",
        name: "Worker",
        description: "The recipient's worker record",
        segmentName: WORKER_ROOT_NAME,
        inputTypes: ["root"],
        outputType: "worker",
        entityTable: workers,
        entityFields: WORKER_EXTRA_FIELDS,
        defaultLeaf: WORKER_DEFAULT_LEAF,
        recipientRooted: true,
        sampleSets: WORKER_SAMPLE_SETS,
        // A worker has their own page.
        entityLocation: {
          tabEntity: "worker",
          idField: "id",
          defaultTab: "details"
        },
        // A worker record is read behind `worker.view` on that worker
        // everywhere else in the app; preview is no different.
        previewEntity: {
          gate: { scope: "record", policy: "worker.view" },
          async load(storage, id) {
            const row = await storage.bulkTokens.getWorkerRowById(id);
            if (!row) return null;
            return {
              entity: { kind: "worker", row, table: workers },
              label: await storage.workers.getWorkerDisplayName(id)
            };
          }
        }
      },
      async resolve(_entity, _args, ctx) {
        const seeded = ctx.roots.worker;
        if (seeded) return seeded;
        if (!ctx.contactId) return null;
        return loadWorkerEntity(ctx, ctx.contactId);
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.contact.worker",
        name: "Worker",
        description: "The worker record behind a contact",
        segmentName: WORKER_ROOT_NAME,
        inputTypes: ["contact"],
        outputType: "worker",
        entityTable: workers,
        entityFields: WORKER_EXTRA_FIELDS,
        defaultLeaf: WORKER_DEFAULT_LEAF,
        hiddenFromPicker: true
      },
      async resolve(entity, _args, ctx) {
        const c = tokenEntityOf(entity, "contact");
        const contactId = c?.row.id;
        if (typeof contactId !== "string") return null;
        return loadWorkerEntity(ctx, contactId);
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.bargaining_unit",
        name: "Bargaining unit",
        description: "The worker's bargaining unit",
        segmentName: "bargaining_unit",
        inputTypes: ["worker"],
        outputType: "bargaining_unit",
        entityTable: bargainingUnits,
        defaultLeaf: "name",
        // A bargaining unit has its own page, whose detail tab is called
        // `view` — which is exactly why the default tab is named here
        // rather than assumed to be "details".
        entityLocation: {
          tabEntity: "bargaining_unit",
          idField: "id",
          defaultTab: "view"
        }
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        const buId = w?.row.bargainingUnitId;
        if (typeof buId !== "string") return null;
        const row = await memo(ctx, `bu-row:${buId}`, async () => {
          return await ctx.storage.bulkTokens.getBargainingUnitRow(buId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "bargaining_unit", row, table: bargainingUnits };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.work_status",
        name: "Work status",
        description: "The worker's current work status option",
        segmentName: "work_status",
        inputTypes: ["worker"],
        outputType: "work_status",
        entityTable: optionsWorkerWs,
        defaultLeaf: "name",
        sampleSets: WORK_STATUS_SAMPLE_SETS
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        const wsId = w?.row.wsId;
        if (typeof wsId !== "string") return null;
        const row = await memo(ctx, `ws-row:${wsId}`, async () => {
          return await ctx.storage.bulkTokens.getWorkStatusRow(wsId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "work_status", row, table: optionsWorkerWs };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.member_status",
        name: "Member status",
        description: "The worker's member statuses (multiple values joined with /)",
        segmentName: "member_status",
        inputTypes: ["worker"],
        outputType: "member_status",
        entityFields: ["name"],
        defaultLeaf: "name",
        sampleSets: MEMBER_STATUS_SAMPLE_SETS
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        const msIds = w?.row.msIds;
        if (!Array.isArray(msIds) || msIds.length === 0) return null;
        const ids = msIds.filter((v) => typeof v === "string");
        const names = await memo(
          ctx,
          `ms-names:${[...ids].sort().join(",")}`,
          () => ctx.storage.bulkTokens.getMemberStatusNames(ids)
        );
        if (names.length === 0) return null;
        const out = {
          kind: "member_status",
          row: { name: names.join(" / ") }
        };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.cardcheck",
        name: "Cardcheck",
        description: "The worker's most recent cardcheck",
        segmentName: "cardcheck",
        inputTypes: ["worker"],
        outputType: "cardcheck",
        requiredComponent: "cardcheck",
        // Assembled in code rather than read straight from a table: `type`
        // is the definition's name, and `worker_id` is the cardcheck column
        // the location below is built from.
        entityFields: ["type", "status", "signed_date", "worker_id"],
        sampleSets: CARDCHECK_SAMPLE_SETS,
        // No page of its own: the worker's cardchecks tab is where the
        // record is listed, reached through the row's worker id.
        entityLocation: {
          tabEntity: "worker",
          idField: "worker_id",
          defaultTab: "cardchecks"
        }
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        const workerId = w?.row.id;
        if (typeof workerId !== "string") return null;
        const cc = await memo(ctx, `cardcheck:${workerId}`, async () => {
          return await ctx.storage.bulkTokens.getLatestCardcheckForWorker(workerId) ?? null;
        });
        if (!cc) return null;
        const status = cc.status ? cc.status.charAt(0).toUpperCase() + cc.status.slice(1).toLowerCase() : null;
        const out = {
          kind: "cardcheck",
          row: {
            workerId: cc.workerId,
            type: cc.type,
            status,
            signedDate: cc.signedDate
          }
        };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.building_rep",
        name: "Building rep",
        description: "Contact of the steward for this worker's bargaining unit and employer",
        segmentName: "building_rep",
        inputTypes: ["worker"],
        outputType: "contact",
        entityTable: contacts
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        if (!w) return null;
        const buId = w.row.bargainingUnitId;
        const employerId = w.row.homeEmployerId ?? (Array.isArray(w.row.employerIds) ? w.row.employerIds[0] : null) ?? null;
        if (typeof employerId !== "string" || typeof buId !== "string") return null;
        const workerId = typeof w.row.id === "string" ? w.row.id : null;
        const row = await memo(
          ctx,
          `building-rep:${employerId}:${buId}:${workerId}`,
          async () => {
            return await ctx.storage.bulkTokens.getBuildingRepContactRow(
              employerId,
              buId,
              workerId
            ) ?? null;
          }
        );
        if (!row) return null;
        const out = { kind: "contact", row, table: contacts };
        return out;
      }
    });
  }
});

// server/plugins/tokens/plugins/sitespecific-t631-interview.ts
function previewStatusLabel(status) {
  if (!status) return status;
  return status.charAt(0).toUpperCase() + status.slice(1);
}
var COMPONENT, T631_INTERVIEW_ENTITY_KIND, T631_INTERVIEW_SAMPLE_SETS;
var init_sitespecific_t631_interview = __esm({
  "server/plugins/tokens/plugins/sitespecific-t631-interview.ts"() {
    "use strict";
    init_schema();
    init_interviews_schema();
    init_tokens();
    init_worker();
    init_registry();
    init_types();
    COMPONENT = "sitespecific.t631.interviews";
    T631_INTERVIEW_ENTITY_KIND = "sitespecific_t631_interview";
    T631_INTERVIEW_SAMPLE_SETS = [
      { id: "martian", label: "Martian", values: { status: "offered" } },
      { id: "historical", label: "Historical", values: { status: "accepted" } },
      { id: "mythological", label: "Mythological", values: { status: "declined" } }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.sitespecific_t631_interview",
        name: "T631 interview",
        description: "Descriptor for the T631 job-interview entity kind",
        segmentName: "__sitespecific_t631_interview",
        inputTypes: [],
        outputType: T631_INTERVIEW_ENTITY_KIND,
        entityTable: sitespecificT631JobInterviews,
        // `{{interview}}` on its own means the interview's status — the one
        // fact a human states about an interview ("offered", "accepted"), and
        // what the picker's hint shows. Worker and job are separate records,
        // reached through their relations.
        defaultLeaf: "status",
        hiddenFromPicker: true,
        requiredComponent: COMPONENT,
        sampleSets: T631_INTERVIEW_SAMPLE_SETS,
        // No page of its own: the job's interviews tab lists it, reached
        // through the row's job FK.
        entityLocation: {
          tabEntity: "dispatch_job",
          idField: "jobId",
          defaultTab: "sitespecific-t631-interviews"
        },
        // Interviews have no entity-scoped view policy: the interviews page
        // is gated `admin` plus the interviews component, with no interview
        // id passed. Preview enforces that same gate.
        previewEntity: {
          gate: { scope: "route", policy: "admin" },
          async load(storage, id) {
            const row = await storage.t631Interviews.get(id);
            if (!row) return null;
            const workerName = await storage.workers.getWorkerDisplayName(
              row.workerId
            );
            const job = await storage.dispatchJobs.get(row.jobId);
            return {
              entity: {
                kind: T631_INTERVIEW_ENTITY_KIND,
                row,
                table: sitespecificT631JobInterviews
              },
              label: `${workerName} \u2014 ${job?.title ?? "Untitled job"} (${previewStatusLabel(row.status)})`
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.sitespecific_t631_interview.worker",
        name: "Interview worker",
        description: "The worker the interview is for",
        segmentName: "worker",
        inputTypes: [T631_INTERVIEW_ENTITY_KIND],
        outputType: "worker",
        entityTable: workers,
        entityFields: WORKER_EXTRA_FIELDS,
        defaultLeaf: WORKER_DEFAULT_LEAF,
        hiddenFromPicker: true,
        requiredComponent: COMPONENT
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, T631_INTERVIEW_ENTITY_KIND);
        const workerId = e?.row.workerId;
        if (typeof workerId !== "string") return null;
        const row = await memo(ctx, `worker-row-by-id:${workerId}`, async () => {
          return await ctx.storage.bulkTokens.getWorkerRowById(workerId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "worker", row, table: workers };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.sitespecific_t631_interview.dispatch_job",
        name: "Interview dispatch job",
        description: "The dispatch job the interview is for",
        segmentName: "dispatch_job",
        inputTypes: [T631_INTERVIEW_ENTITY_KIND],
        outputType: "dispatch_job",
        entityTable: dispatchJobs,
        hiddenFromPicker: true,
        requiredComponent: COMPONENT
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, T631_INTERVIEW_ENTITY_KIND);
        const jobId = e?.row.jobId;
        if (typeof jobId !== "string") return null;
        const row = await memo(ctx, `dispatch-job-row:${jobId}`, async () => {
          return await ctx.storage.dispatchJobs.get(jobId) ?? null;
        });
        if (!row) return null;
        const out = {
          kind: "dispatch_job",
          row,
          table: dispatchJobs
        };
        return out;
      }
    });
  }
});

// shared/edls-worker-assignment.ts
function workerAssignmentStartTime(assignment) {
  const override = assignment.data?.startTime;
  const time = (typeof override === "string" ? override : null) || assignment.startTime;
  if (!time) return "";
  const [hours, minutes] = time.split(":");
  const hour = parseInt(hours, 10);
  if (Number.isNaN(hour)) return "";
  return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? "PM" : "AM"}`;
}
function workerAssignmentFields(assignment) {
  return [
    { label: "Event", value: assignment.jobGroup?.name ?? "", testId: "text-event" },
    { label: "Event Status", value: assignment.showStatus?.name ?? "", testId: "text-event-status" },
    { label: "Department", value: assignment.department?.name ?? "", testId: "text-department" },
    { label: "Job #", value: assignment.sheetTitle ?? "", testId: "text-job-number" },
    { label: "Facility", value: assignment.facility?.name ?? "", testId: "text-facility" },
    { label: "Crew", value: assignment.crewTitle ?? "", testId: "text-crew" },
    { label: "Task", value: assignment.task?.name ?? "", testId: "text-task" },
    ...assignment.classification ? [{
      label: "Classification",
      value: assignment.classification.code || assignment.classification.name,
      testId: "text-classification"
    }] : [],
    { label: "Start Time", value: workerAssignmentStartTime(assignment), testId: "text-start-time" },
    { label: "Checkin Location", value: assignment.location ?? "", testId: "text-checkin-location" }
  ];
}
function renderWorkerAssignmentSms(assignment) {
  const date = `
=== ${formatYmd(assignment.ymd, "full-weekday-short-month").toUpperCase()} ===
`;
  if (assignment.sheetStatus === "draft" || assignment.sheetStatus === "request") {
    return `${date}
${EDLS_REVIEW_NOTICE}`;
  }
  if (assignment.sheetStatus !== "lock" && assignment.sheetStatus !== "reserved") {
    return `${date}
This assignment is not currently published. Please check your current schedule.`;
  }
  const details = assignment;
  return [
    date,
    ...workerAssignmentFields(details).map(({ label, value }) => `${label}: ${value}`)
  ].join("\n");
}
var EDLS_REVIEW_NOTICE;
var init_edls_worker_assignment = __esm({
  "shared/edls-worker-assignment.ts"() {
    "use strict";
    init_date();
    EDLS_REVIEW_NOTICE = "The assignment for this day is being reviewed. This page will be updated when the assignment is final.";
  }
});

export {
  loadWorkerEntity,
  WORKER_ROOT_NAME,
  WORKER_DEFAULT_LEAF,
  init_worker,
  T631_INTERVIEW_ENTITY_KIND,
  init_sitespecific_t631_interview,
  renderWorkerAssignmentSms,
  init_edls_worker_assignment
};
