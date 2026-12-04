import {
  entityMetadataStorage,
  init_entity_metadata
} from "./chunk-75MDI2AZ.js";

// server/services/edls-worker-assignment.ts
init_entity_metadata();
async function projectWorkerAssignments(assignments) {
  const metadata = await entityMetadataStorage.getMany(
    assignments.filter((a) => a.sheetStatus === "lock" || a.sheetStatus === "reserved").map((a) => a.assignmentId)
  );
  return assignments.map((assignment) => {
    if (assignment.sheetStatus === "draft" || assignment.sheetStatus === "request") {
      return { assignmentId: assignment.assignmentId, ymd: assignment.ymd, sheetStatus: assignment.sheetStatus };
    }
    if (assignment.sheetStatus !== "lock" && assignment.sheetStatus !== "reserved") {
      throw new Error("Unexpected EDLS public schedule sheet status");
    }
    const record = metadata.get(assignment.assignmentId);
    const own = record?.contextId === "edls_assignments" ? record : null;
    const modified = own?.modified.date;
    return {
      ...assignment,
      sheetStatus: assignment.sheetStatus,
      revision: own && Number.isSafeInteger(own.rev) && own.rev > 0 ? own.rev : null,
      updatedAt: modified && Number.isFinite(modified.getTime()) ? modified.toISOString() : null
    };
  });
}

// server/modules/sitespecific/t631/interview-rules.ts
var INTERVIEW_STATUSES = [
  "offered",
  "accepted",
  "declined",
  "passed",
  "failed"
];
var EMPLOYER_VISIBLE_STATUSES = /* @__PURE__ */ new Set([
  "accepted",
  "passed",
  "failed"
]);
function targetsForPersona(persona, current) {
  switch (persona) {
    case "staff":
      return INTERVIEW_STATUSES.filter((s) => s !== current);
    case "worker":
      return current === "offered" ? ["accepted", "declined"] : [];
    case "employer":
      return current === "accepted" ? ["passed", "failed"] : [];
  }
}
function allowedTargetStatuses(personas, current) {
  const set = /* @__PURE__ */ new Set();
  for (const p of personas) for (const t of targetsForPersona(p, current)) set.add(t);
  return INTERVIEW_STATUSES.filter((s) => set.has(s));
}
function editableCommentSlots(personas) {
  if (personas.includes("staff")) return ["worker", "employer", "staff"];
  const slots = [];
  if (personas.includes("worker")) slots.push("worker");
  if (personas.includes("employer")) slots.push("employer");
  return slots;
}
function validateTransition(personas, current, target) {
  if (personas.length === 0) return { ok: false, reason: "No access to this interview" };
  if (target === void 0 || target === current) return { ok: true };
  if (!allowedTargetStatuses(personas, current).includes(target)) {
    return {
      ok: false,
      reason: `Your role cannot change this interview from '${current}' to '${target}'`
    };
  }
  return { ok: true };
}
function validateCommentEdits(personas, edits) {
  if (!edits) return { ok: true };
  const editable = new Set(editableCommentSlots(personas));
  for (const slot of Object.keys(edits)) {
    if (!editable.has(slot)) {
      return { ok: false, reason: `Your role cannot edit the ${slot} comment` };
    }
  }
  return { ok: true };
}
function mergeComments(data, edits) {
  const base = data && typeof data === "object" && !Array.isArray(data) ? { ...data } : {};
  if (!edits) return base;
  const existing = base.comments && typeof base.comments === "object" && !Array.isArray(base.comments) ? { ...base.comments } : {};
  for (const [slot, value] of Object.entries(edits)) {
    if (value === void 0) continue;
    if (value === "") delete existing[slot];
    else existing[slot] = value;
  }
  base.comments = existing;
  return base;
}
function readComments(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const comments = data.comments;
  if (!comments || typeof comments !== "object" || Array.isArray(comments)) return {};
  const out = {};
  for (const slot of ["worker", "employer", "staff"]) {
    const v = comments[slot];
    if (typeof v === "string" && v.length > 0) out[slot] = v;
  }
  return out;
}

export {
  projectWorkerAssignments,
  INTERVIEW_STATUSES,
  EMPLOYER_VISIBLE_STATUSES,
  allowedTargetStatuses,
  editableCommentSlots,
  validateTransition,
  validateCommentEdits,
  mergeComments,
  readComments
};
