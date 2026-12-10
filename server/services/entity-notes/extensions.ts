import { alterHooks } from "@shared/alter";
import type { EntityNote } from "@shared/schema";

export const entityNotesReadHook = alterHooks.declare<EntityNote[], { contextId: string; entityId: string }>({
  id: "entity-notes.read-result",
  description: "Enrich an authorized batch of entity notes",
  semantics: "Runs only after context, record and viewer authorization. Contributions may enrich returned notes, never grant access to other records.",
});

export const entityNotesDeleteRefusalHook = alterHooks.declare<string | null, { note: EntityNote }>({
  id: "entity-notes.delete-refusal",
  description: "Refuse deleting a note referenced by an enabled component",
  semantics: "Runs inside the delete transaction with the note row locked. Route callers must authorize manage access first. A non-null refusal must be preserved; this hook cannot grant access.",
});

export class EntityNoteDeleteRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EntityNoteDeleteRefusedError";
  }
}
