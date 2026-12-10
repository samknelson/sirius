/**
 * Shared write rules for the unified options registry.
 *
 * Every rule the single-record create / update / delete routes enforce lives
 * here so the JSON import planner can enforce exactly the same ones. The
 * import must not be able to write anything the single-record form would
 * reject, so both call these helpers rather than keeping their own copies.
 */
import { getEntityNoteContext } from "../services/entity-notes/registry";
import { getEntityFileContext } from "../services/entity-files/registry";
import { checkContributedOptionsDelete, validateContributedOptionsData, type OptionsWriteContext } from "./options-contributions";
import { OptionsWriteError } from "../storage/options-write-error";
import { storage } from "../storage";
import { isSystemWorkerIdType, SSN_DOCUMENT_FILE_TYPE } from "@shared/worker-identity";
import { getOptionsStorage, type OptionsTypeConfig } from "./options-registry";
import { getDatabaseError, type DatabaseErrorInfo } from "@shared/utils/database-error";
import { isValidHexColor } from "@shared/utils/color";
import { optionsMetadata, type OptionsTypeName } from "../storage/unified-options";

/**
 * Map a caught database error to a clear, user-facing message (or null if
 * unrecognized).
 */
export function optionDbErrorMessage(error: unknown): { status: number; message: string } | null {
  if (error instanceof OptionsWriteError) return { status: error.status, message: error.message };
  const dbError = getDatabaseError(error);
  // Unique violation — name the offending field when the constraint tells us.
  if (dbError?.code === "23505") {
    const field = humanizeConstraintColumn(dbError);
    return {
      status: 400,
      message: field
        ? `An item with this ${field} already exists. ${field === "Sirius ID" ? "Sirius IDs must be unique." : "Please choose a different value."}`
        : "An item with this value already exists",
    };
  }
  // Not-null violation — name the missing column.
  if (dbError?.code === "23502") {
    const column = dbError.column || null;
    return {
      status: 400,
      message: column ? `${column.replace(/_/g, " ")} is required` : "A required field is missing",
    };
  }
  // FK violation on insert/update — referenced record doesn't exist.
  if (dbError?.code === "23503") {
    return { status: 400, message: "A referenced record does not exist" };
  }
  return null;
}

function humanizeConstraintColumn(error: DatabaseErrorInfo): string | null {
  const constraint = error.constraint ?? "";
  if (constraint.includes("sirius_id")) return "Sirius ID";
  if (constraint.includes("name")) return "name";
  if (constraint.includes("code")) return "code";
  return null;
}

/**
 * Validation for `worker-ban-type` writes: `data.pluginIds` must be a
 * non-empty array of registered worker-ban plugin ids. The UI already
 * constrains this via the ban-plugins widget, but a direct API call must
 * not persist unknown plugin ids. Returns an error message or null.
 */
async function validateWorkerBanTypePlugins(data: unknown): Promise<string | null> {
  const pluginIds = (data as { pluginIds?: unknown } | null | undefined)?.pluginIds;
  if (!Array.isArray(pluginIds) || pluginIds.length === 0) {
    return "At least one ban behavior is required";
  }
  const { workerBanPluginRegistry } = await import("../plugins/worker-bans/registry");
  const known = new Set(workerBanPluginRegistry.listIds());
  const unknown = pluginIds.filter((p) => typeof p !== "string" || !known.has(p));
  if (unknown.length > 0) {
    return `Unknown ban behavior(s): ${unknown.join(", ")}`;
  }
  const defaultDurationDays = (data as { defaultDurationDays?: unknown } | null | undefined)?.defaultDurationDays;
  if (defaultDurationDays !== undefined && defaultDurationDays !== null) {
    if (typeof defaultDurationDays !== "number" || !Number.isInteger(defaultDurationDays) || defaultDurationDays < 1) {
      return "Default duration (days) must be a positive integer";
    }
  }
  return null;
}

/**
 * Validation for the two "applies to" option kinds — `note-type` and
 * `file-type`: `data.contextIds` must be a non-empty array of contexts
 * registered with that kind's framework. The form constrains this via a
 * multi-select, but a direct API call must not be able to declare a type for a
 * record kind that cannot hold notes (or files).
 *
 * Registration, not configuration: a type may name an area an operator has
 * currently switched off. Switching an area back on must not have to repair
 * types that were edited while it was off.
 */
function validateContextIds(
  data: unknown,
  isRegistered: (id: string) => boolean,
): string | null {
  const contextIds = (data as { contextIds?: unknown } | null | undefined)?.contextIds;
  if (!Array.isArray(contextIds) || contextIds.length === 0) {
    return "At least one record type is required";
  }
  const unknown = contextIds.filter((t) => typeof t !== "string" || !isRegistered(t));
  if (unknown.length > 0) {
    return `Unknown record type(s): ${unknown.join(", ")}`;
  }
  return null;
}

/**
 * Run the per-type special validators against a `data` payload. Callers pass
 * the JSONB `data` value exactly as it will be persisted.
 */
export async function validateOptionTypeSpecificData(
  type: string,
  data: unknown,
  context?: OptionsWriteContext,
): Promise<string | null> {
  if (type === "worker-ms" && data !== undefined && data !== null &&
      (typeof data !== "object" || Array.isArray(data))) {
    return "data must be a JSON object";
  }
  const contributedError = await validateContributedOptionsData(type, data, context);
  if (contributedError) return contributedError;
  if (type === "note-type") {
    return validateContextIds(data, (id) => Boolean(getEntityNoteContext(id)));
  }
  if (type === "file-type") {
    return validateContextIds(data, (id) => Boolean(getEntityFileContext(id)));
  }
  if (type === "worker-ban-type") {
    return await validateWorkerBanTypePlugins(data);
  }
  return null;
}

/** Validate fields whose values have domain-specific formats beyond JSON Schema. */
export function validateOptionTypeSpecificFields(
  type: string,
  values: Record<string, unknown>,
): string | null {
  for (const field of optionsMetadata[type as OptionsTypeName]?.fields ?? []) {
    if (field.inputType === "color" && values[field.name] !== undefined && !isValidHexColor(values[field.name])) {
      return `${field.label} must be a six-digit hex value such as #336699`;
    }
  }
  return null;
}

/**
 * Enforce fixed-value (enum) fields so no write path can persist a value
 * outside the allowed set.
 */
export function checkOptionEnumValues(
  config: OptionsTypeConfig,
  values: Record<string, any>,
): string | null {
  for (const [field, allowed] of Object.entries(config.enumConstraints())) {
    const value = values[field];
    if (value !== undefined && value !== null && !allowed.includes(value)) {
      return `${field} must be one of: ${allowed.join(", ")}`;
    }
  }
  return null;
}

/**
 * Build the insert payload for a create: required fields must be present and
 * non-empty, optional empty strings are dropped so database defaults apply,
 * and strings are trimmed.
 */
export function buildOptionCreateData(
  config: OptionsTypeConfig,
  body: Record<string, any>,
): { data: Record<string, any> } | { error: string } {
  if (config.writeSchema) {
    const parsed = config.writeSchema.safeParse(body);
    if (!parsed.success) return { error: parsed.error.issues.map(issue => issue.message).join("; ") };
    body = parsed.data;
  }
  for (const field of config.requiredFields) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      return { error: `${field} is required` };
    }
  }

  const data: Record<string, any> = {};
  for (const field of config.requiredFields) {
    const value = typeof body[field] === "string" ? body[field].trim() : body[field];
    data[field] = value;
  }
  for (const field of config.optionalFields) {
    if (body[field] !== undefined) {
      const value = typeof body[field] === "string" ? body[field].trim() : body[field];
      // Skip empty strings for optional fields to let database defaults apply
      if (value !== "") {
        data[field] = value;
      }
    }
  }

  const enumError = checkOptionEnumValues(config, data);
  if (enumError) return { error: enumError };

  return { data };
}

/**
 * Build the update payload: absent fields are left unchanged, an explicit
 * `null` clears an optional column, an empty string on an optional field is
 * ignored, and a required field may not be cleared.
 */
export function buildOptionUpdateData(
  config: OptionsTypeConfig,
  body: Record<string, any>,
): { updates: Record<string, any> } | { error: string } {
  if (config.writeSchema) {
    const parsed = config.writeSchema.partial().safeParse(body);
    if (!parsed.success) return { error: parsed.error.issues.map(issue => issue.message).join("; ") };
    body = parsed.data;
  }
  const updates: Record<string, any> = {};
  const allFields = [...config.requiredFields, ...config.optionalFields];

  for (const field of allFields) {
    if (body[field] !== undefined) {
      const value = typeof body[field] === "string" ? body[field].trim() : body[field];
      if (config.requiredFields.includes(field) && (value === null || value === "")) {
        return { error: `${field} cannot be empty` };
      }
      // Skip empty strings for optional fields to let database defaults/current values remain
      if (config.optionalFields.includes(field) && value === "") {
        continue;
      }
      updates[field] = value;
    }
  }

  const enumError = checkOptionEnumValues(config, updates);
  if (enumError) return { error: enumError };

  return { updates };
}

/**
 * System option rows (seeded with fixed ids that code depends on): the four
 * system worker ID types and the SSN document file type. They can never be
 * edited or deleted — through the options routes, or an options import.
 */
export function systemOptionRefusal(type: string, id: string): { status: number; message: string } | null {
  if (type === "worker-id-type" && isSystemWorkerIdType(id)) {
    return { status: 403, message: "This is a system worker ID type. It cannot be edited or deleted." };
  }
  if (type === "file-type" && id === SSN_DOCUMENT_FILE_TYPE.id) {
    return { status: 403, message: "This is a system file type. It cannot be edited or deleted." };
  }
  return null;
}

/**
 * Pre-delete guards for the option types whose rows are referenced without a
 * database foreign key (or with an ON DELETE RESTRICT one we want to explain).
 * Returns a status + message when the delete must be refused.
 */
export async function checkOptionDeleteGuard(
  type: string,
  id: string,
): Promise<{ status: number; message: string } | null> {
  const system = systemOptionRefusal(type, id);
  if (system) return system;
  // A component's own guard (for a list it declares or extends) runs first.
  const contributed = await checkContributedOptionsDelete(type, id);
  if (contributed) return contributed;

  // A note type still used by any note cannot be deleted. The FK is ON
  // DELETE RESTRICT so the database would refuse anyway; this pre-check
  // turns that into a message that says what to do about it.
  if (type === "note-type") {
    const inUse = await storage.entityNotes.countByTypeId(id);
    if (inUse > 0) {
      return {
        status: 409,
        message: `This note type is used by ${inUse} note${inUse === 1 ? "" : "s"} and cannot be deleted. Retype or delete those notes first.`,
      };
    }
  }

  // Same for a file type still named by an attachment: the FK is ON DELETE
  // RESTRICT, so this pre-check only turns the database's refusal into a
  // message that says what to do about it.
  if (type === "file-type") {
    const inUse = await storage.entityFiles.countByTypeId(id);
    if (inUse > 0) {
      return {
        status: 409,
        message: `This file type is used by ${inUse} file${inUse === 1 ? "" : "s"} and cannot be deleted. Retype or delete those files first.`,
      };
    }
  }

  // A worker ban type referenced by any ban cannot be deleted —
  // `worker_bans.type` is a soft reference (no FK), so guard here to
  // avoid orphaning bans onto an unknown (unenforced) type.
  if (type === "worker-ban-type") {
    const allBans = await storage.workerBans.getAll();
    if (allBans.some((ban) => ban.type === id)) {
      return {
        status: 409,
        message:
          "This ban type is used by one or more worker bans and cannot be deleted. Remove or retype those bans first.",
      };
    }
  }

  return null;
}

/**
 * The fallback message for a foreign-key RESTRICT violation raised by the
 * database when nothing above caught the reference first.
 */
export function optionInUseDeleteMessage(displayName: string | undefined): string {
  return `This ${displayName ?? "option"} is in use and cannot be deleted. Remove it from everything that references it first.`;
}
