import type { EntityNoteContext } from "./registry";

/** Shared by ordinary note writes and routes that append an advisory note. */
export async function checkEntityNoteType(
  typeId: string,
  context: EntityNoteContext,
): Promise<{ status: number; message: string } | null> {
  const optionsStorage = (await import("../../modules/options-registry")).getOptionsStorage();
  const noteType = await optionsStorage.get("note-type", typeId);
  if (!noteType) return { status: 400, message: "Unknown note type" };
  const contextIds = (noteType.data as { contextIds?: unknown } | null)?.contextIds;
  if (!Array.isArray(contextIds) || !contextIds.includes(context.id)) {
    return {
      status: 400,
      message: `Note type "${noteType.name}" does not apply to ${context.recordLabel} records`,
    };
  }
  return null;
}
