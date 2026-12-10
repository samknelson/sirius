import { inArray } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import { sitespecificBaoCaseNotes } from "../../shared/schema/sitespecific/bao/schema";

/** Call with the note rows locked for update until the delete commits. */
export async function getNoteDeleteRefusal(noteIds: string[]): Promise<string | null> {
  if (!noteIds.length) return null;
  const [linked] = await getClient().select({ id: sitespecificBaoCaseNotes.id })
    .from(sitespecificBaoCaseNotes)
    .where(inArray(sitespecificBaoCaseNotes.noteId, noteIds)).limit(1);
  return linked ? "This note is part of a BAO case and cannot be deleted." : null;
}
