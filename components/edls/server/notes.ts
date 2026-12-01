import { buildContext, checkAccess } from "../../../server/services/access-policy-evaluator";
import { getEntityNoteContext, registerEntityNoteContext, type EntityNoteContext } from "../../../server/services/entity-notes/registry";
import { resolveEntityContextAvailability } from "../../../server/modules/entity-contexts";
import { checkEntityNoteType } from "../../../server/services/entity-notes/validation";
import { edlsSheets } from "../shared/schema/edls/schema";
import type { SheetUnlockReasonConfig } from "../shared/settings";
import { getEdlsSettings } from "./modules/edls/supervisor-context";

export const EDLS_SHEET_NOTES_CONTEXT = "edls_sheet";

export function registerEdlsSheetNotes(): void {
  const checkAccessForUser: NonNullable<EntityNoteContext["checkAccessForUser"]> =
    async (verb, entityId, user) =>
      (await checkAccess(verb === "view" ? "edls.sheet.view" : "edls.sheet.manage", user, entityId)).granted;
  registerEntityNoteContext({
    id: EDLS_SHEET_NOTES_CONTEXT,
    label: "EDLS Sheets",
    recordLabel: "EDLS Sheet",
    component: "edls",
    table: edlsSheets,
    async entityExists(entityId) {
      const { storage } = await import("../../../server/storage");
      return Boolean(await storage.edlsSheets.get(entityId));
    },
    checkAccessForUser,
    async checkAccess(verb, entityId, req) {
      const context = await buildContext(req);
      return checkAccessForUser(verb, entityId, context.user);
    },
  });
}

/** One source for both the prompt and the route's pre-write checks. */
export async function getSheetUnlockReasonConfig(): Promise<SheetUnlockReasonConfig> {
  const { unlock_reason_note_type: noteTypeId } = await getEdlsSettings();
  if (!noteTypeId) return { required: false, noteTypeId: null, error: null };
  const availability = await resolveEntityContextAvailability({
    framework: "entity-notes", contextId: EDLS_SHEET_NOTES_CONTEXT,
  });
  if (!availability.available) return { required: true, noteTypeId, error: availability.reason };
  const context = getEntityNoteContext(EDLS_SHEET_NOTES_CONTEXT)!;
  const typeError = await checkEntityNoteType(noteTypeId, context);
  return {
    required: true, noteTypeId,
    error: typeError ? `${typeError.message}. Please update the unlock reason note type in EDLS Settings.` : null,
  };
}
