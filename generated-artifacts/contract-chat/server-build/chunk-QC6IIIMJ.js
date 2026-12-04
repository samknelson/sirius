import {
  getEntityFilesContextConfig,
  getEntityNotesContextConfig,
  init_config,
  init_config2
} from "./chunk-AUPSOE3E.js";
import {
  init_components,
  isComponentEnabled
} from "./chunk-MDAB2VDS.js";
import {
  buildContext,
  checkAccess,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  getMetadataRecordContext,
  init_entity_metadata_record_tables,
  metadataRecordHref
} from "./chunk-D7ZWKCTG.js";
import {
  getEntityFileContext,
  getEntityNoteContext,
  init_registry,
  init_registry2
} from "./chunk-HN6H6RFX.js";
import {
  entityMetadataStorage,
  init_entity_metadata
} from "./chunk-75MDI2AZ.js";

// server/services/record-go-access.ts
init_components();
init_storage();
init_access_policy_evaluator();

// server/services/record-go.ts
init_entity_metadata();
init_entity_metadata_record_tables();

// shared/utils/record-sequence.ts
function formatRecordSequence(seq) {
  const digits = Math.trunc(Math.abs(seq)).toString();
  const groups = [];
  let rest = digits;
  while (rest.length > 4) {
    groups.unshift(rest.slice(-4));
    rest = rest.slice(0, -4);
  }
  groups.unshift(rest);
  if (groups.length === 1) return `000.${groups[0].padStart(4, "0")}`;
  if (groups.length === 2) return `${groups[0].padStart(3, "0")}.${groups[1]}`;
  return groups.join(".");
}
function formatRecordRevision(rev) {
  const digits = Math.trunc(Math.abs(rev)).toString();
  const groups = [];
  let rest = digits;
  while (rest.length > 4) {
    groups.unshift(rest.slice(-4));
    rest = rest.slice(0, -4);
  }
  groups.unshift(rest);
  if (groups.length === 1) return groups[0].padStart(4, "0");
  return groups.join(".");
}

// server/services/record-go.ts
var recordGoAccessRequirements = {
  bargaining_units: { kind: "policy", id: "admin" },
  bulk_messages: { kind: "policy", id: "bulk.edit" },
  cardcheck_definitions: { kind: "permission", id: "staff", componentId: "cardcheck" },
  cardchecks: { kind: "policy", id: "cardcheck.view", componentId: "cardcheck" },
  companies: { kind: "policy", id: "staff", componentId: "employer.company" },
  contracts: { kind: "policy", id: "staff", componentId: "contract" },
  dispatch_job_group: { kind: "policy", id: "authenticated", componentId: "dispatch.job_group" },
  dispatch_jobs: { kind: "policy", id: "admin", componentId: "dispatch" },
  dispatches: { kind: "policy", id: "worker.view", componentId: "dispatch" },
  edls_sheets: { kind: "policy", id: "edls.sheet.view", componentId: "edls" },
  employer_contacts: { kind: "policy", id: "employer.manage" },
  employers: { kind: "policy", id: "employer.view" },
  entity_notes: { kind: "permission", id: "staff" },
  events: { kind: "policy", id: "admin", componentId: "event" },
  facilities: { kind: "policy", id: "facility.view", componentId: "facility" },
  grievance_timeline_templates: { kind: "policy", id: "staff", componentId: "grievance" },
  grievances: { kind: "policy", id: "staff", componentId: "grievance" },
  policies: { kind: "policy", id: "admin" },
  sftp_client_destinations: { kind: "policy", id: "admin", componentId: "system.sftp.client" },
  sitespecific_btu_csg: { kind: "policy", id: "authenticated", componentId: "sitespecific.btu" },
  trust_benefits: { kind: "permission", id: "staff" },
  trust_provider_contacts: { kind: "policy", id: "staff" },
  trust_providers: { kind: "permission", id: "staff", componentId: "trust.providers" },
  users: { kind: "policy", id: "admin" },
  wizards: { kind: "policy", id: "employer.mine" },
  worker_hours: { kind: "permission", id: "staff" },
  worker_skills: { kind: "policy", id: "worker.view", componentId: "worker.skills" },
  worker_trust_elections: { kind: "policy", id: "staff", componentId: "trust.elections" },
  workers: { kind: "policy", id: "worker.view" },
  ws_clients: { kind: "permission", id: "admin" }
};
function recordGoAccessRequirement(contextId) {
  return recordGoAccessRequirements[contextId];
}
var SEQUENCE_PART = /^\d+(?:\.\d+)*$/;
var UUID_PART = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parseRecordGoIdentifier(input) {
  const value = input.trim();
  if (UUID_PART.test(value)) return { kind: "uuid", value };
  const [sequenceText, revisionText, ...extra] = value.split("::");
  if (extra.length > 0 || !SEQUENCE_PART.test(sequenceText)) return null;
  const sequenceDigits = sequenceText.replaceAll(".", "");
  const sequence = Number(sequenceDigits);
  if (!Number.isSafeInteger(sequence) || sequence <= 0) return null;
  if (revisionText === void 0) {
    return { kind: "sequence", value: sequence };
  }
  if (!SEQUENCE_PART.test(revisionText)) return null;
  const revision = Number(revisionText.replaceAll(".", ""));
  if (!Number.isSafeInteger(revision) || revision <= 0) return null;
  return { kind: "sequence", value: sequence, revision };
}
async function resolveRecordGoIdentifier(input) {
  const parsed = parseRecordGoIdentifier(input);
  if (!parsed) return { kind: "not_found", reason: "unknown" };
  const metadata = parsed.kind === "uuid" ? await entityMetadataStorage.getByMetadataId(parsed.value) ?? await entityMetadataStorage.get(parsed.value) : await entityMetadataStorage.getBySequence(parsed.value);
  if (!metadata) return { kind: "not_found", reason: "unknown" };
  return resolveRecordGoMetadata(metadata);
}
async function resolveRecordGoSource(entityType, entityId) {
  const metadata = await entityMetadataStorage.get(entityId);
  if (!metadata) return { kind: "not_found", reason: "unknown" };
  const context = getMetadataRecordContext(metadata.contextId);
  if (!context || metadata.contextId !== entityType && !context.entityTypes?.includes(entityType)) {
    return { kind: "not_found", reason: "unknown" };
  }
  return resolveRecordGoMetadata(metadata);
}
async function resolveRecordGoMetadata(metadata) {
  if (metadata.contextId === "entity_notes" || metadata.contextId === "worker_skills") {
    if (metadata.contextId === "worker_skills") {
      const { isComponentEnabled: isComponentEnabled2 } = await import("./components-5OVL6EZ5.js");
      if (!await isComponentEnabled2("worker.skills")) return { kind: "not_found", reason: "unknown" };
    }
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    if (metadata.contextId === "entity_notes") {
      const note = await storage2.entityNotes.get(metadata.entityId);
      if (!note) return { kind: "not_found", reason: "unknown" };
      if (note.contextId !== "worker") return { kind: "not_found", reason: "no_page" };
      return {
        kind: "resolved",
        metadata,
        parent: { workerId: note.entityId, noteContextId: "worker" },
        href: `/workers/${encodeURIComponent(note.entityId)}/notes?record=${encodeURIComponent(note.id)}`
      };
    }
    const skill = await storage2.workerSkills.get(metadata.entityId);
    if (!skill) return { kind: "not_found", reason: "unknown" };
    return {
      kind: "resolved",
      metadata,
      parent: { workerId: skill.workerId },
      href: `/workers/${encodeURIComponent(skill.workerId)}/skills?record=${encodeURIComponent(skill.id)}`
    };
  }
  const href = metadataRecordHref(metadata.contextId, metadata.entityId);
  if (!href) return { kind: "not_found", reason: "no_page" };
  return { kind: "resolved", metadata, href };
}
function presentRecordGo(resolution) {
  const context = getMetadataRecordContext(resolution.metadata.contextId);
  if (!context) return null;
  return {
    id: resolution.metadata.entityId,
    title: context.label,
    subtitle: `${formatRecordSequence(resolution.metadata.seq)}::${formatRecordRevision(resolution.metadata.rev)}`,
    href: resolution.href
  };
}

// server/services/record-go-access.ts
init_registry2();

// server/modules/entity-contexts.ts
init_components();
init_registry();
init_config();
init_registry2();
init_config2();
async function resolveFilesContext(contextId) {
  const context = getEntityFileContext(contextId);
  if (!context) {
    return { available: false, status: 404, reason: "Unknown entity file context" };
  }
  if (context.component && !await isComponentEnabled(context.component)) {
    return { available: false, status: 404, reason: "Unknown entity file context" };
  }
  if (!await getEntityFilesContextConfig(contextId)) {
    return {
      available: false,
      status: 403,
      reason: "File attachments are not configured for this area. An administrator can configure them under Config \u2192 Entity Files."
    };
  }
  return { available: true };
}
async function resolveNotesContext(contextId) {
  const context = getEntityNoteContext(contextId);
  if (!context) {
    return { available: false, status: 404, reason: "Unknown entity note context" };
  }
  if (context.component && !await isComponentEnabled(context.component)) {
    return { available: false, status: 404, reason: "Unknown entity note context" };
  }
  if (!await getEntityNotesContextConfig(contextId)) {
    return {
      available: false,
      status: 403,
      reason: "Notes are not enabled for this area. An administrator can enable them under Config \u2192 Entity Notes."
    };
  }
  return { available: true };
}
async function resolveEntityContextAvailability(target) {
  switch (target.framework) {
    case "entity-files":
      return resolveFilesContext(target.contextId);
    case "entity-notes":
      return resolveNotesContext(target.contextId);
  }
}
async function isEntityContextAvailable(target) {
  return (await resolveEntityContextAvailability(target)).available;
}

// server/services/record-go-access.ts
async function authorizeRecordGoRequest(req, resolution) {
  const context = await buildContext(req);
  return authorizeRecordGoUser(context.user, resolution);
}
async function authorizeRecordGoUser(user, resolution) {
  const requirement = recordGoAccessRequirement(resolution.metadata.contextId);
  if (!requirement) return false;
  if (requirement.componentId && !await isComponentEnabled(requirement.componentId)) {
    return false;
  }
  if (requirement.kind === "permission" && (!user || !await storage.users.userHasPermission(user.id, requirement.id))) return false;
  if (resolution.metadata.contextId === "entity_notes") {
    const parent = resolution.parent;
    if (!parent?.workerId || parent.noteContextId !== "worker") return false;
    const availability = await resolveEntityContextAvailability({
      framework: "entity-notes",
      contextId: parent.noteContextId
    });
    if (!availability.available) return false;
    const notesContext = getEntityNoteContext(parent.noteContextId);
    if (!notesContext?.checkAccessForUser) return false;
    return await notesContext.checkAccessForUser("view", parent.workerId, user) && await notesContext.entityExists(parent.workerId) && (await checkAccess("worker.view", user, parent.workerId)).granted;
  }
  if (resolution.metadata.contextId === "worker_skills") {
    const workerId = resolution.parent?.workerId;
    if (!workerId || !await storage.workers.getWorker(workerId)) return false;
    return (await checkAccess("worker.view", user, workerId)).granted;
  }
  if (requirement.kind === "permission") {
    return true;
  }
  let entityId = resolution.metadata.entityId;
  if (resolution.metadata.contextId === "employer_contacts") {
    const employerContact = await storage.employerContacts.get(entityId);
    entityId = employerContact?.employerId ?? "";
  } else if (resolution.metadata.contextId === "dispatches") {
    const dispatch = await storage.dispatches.get(entityId);
    entityId = dispatch?.workerId ?? "";
  } else if (resolution.metadata.contextId === "wizards") {
    const wizard = await storage.wizards.getById(entityId);
    if (!wizard) return false;
    const adminAccess = await checkAccess("admin", user);
    if (adminAccess.granted) return true;
    entityId = wizard.entityId ?? "";
  }
  if (!entityId) return false;
  const result = await checkAccess(requirement.id, user, entityId);
  return result.granted;
}
async function presentAuthorizedRecordGoSource(user, entityType, entityId) {
  const resolution = await resolveRecordGoSource(entityType, entityId);
  if (resolution.kind !== "resolved" || !await authorizeRecordGoUser(user, resolution)) return null;
  return presentRecordGo(resolution);
}

// shared/utils/record-go.ts
function recordGoHref(identifier) {
  return `/go/${encodeURIComponent(identifier.trim())}`;
}

export {
  recordGoHref,
  recordGoAccessRequirement,
  resolveRecordGoIdentifier,
  presentRecordGo,
  resolveEntityContextAvailability,
  isEntityContextAvailable,
  authorizeRecordGoRequest,
  authorizeRecordGoUser,
  presentAuthorizedRecordGoSource
};
