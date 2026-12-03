import { z } from "zod";
import { alterHooks } from "@shared/alter";
import { storage } from "../../../server/storage";
import { isComponentEnabled } from "../../../server/modules/components";
import { resolveContextAndAuthorize } from "../../../server/modules/entity-notes";
import { getOptionsStorage } from "../../../server/modules/options-registry";
import { logger } from "../../../server/logger";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { entityNotesReadHook, entityNotesDeleteRefusalHook } from "../../../server/services/entity-notes/extensions";
import { getNoteDeleteRefusal } from "./storage/note-delete-refusal";

const tagsSchema = z.object({ tagIds: z.array(z.string().min(1)).max(200) });
function toTagPayload(row: { tagId: string; tagName: string; tagTypeId: string; tagTypeName: string | null; tagTypeSequence: number | null }) {
  return { id: row.tagId, name: row.tagName, tagTypeId: row.tagTypeId, tagTypeName: row.tagTypeName, tagTypeSequence: row.tagTypeSequence };
}
export function registerNotes(): void {
  alterHooks.register(entityNotesReadHook, {
    id: "sitespecific.bao.notes.enrichment", component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Attach note tags and case links to authorized notes",
    async alter(notes) {
      const ids = notes.map(n => n.id);
      const rows = await storage.baoNoteTags.listByNotes(ids);
      const byNote = new Map<string, typeof rows>();
      for (const row of rows) {
        const group = byNote.get(row.noteId) ?? [];
        group.push(row);
        byNote.set(row.noteId, group);
      }
      const cases = await storage.baoCases.getByNoteIds(ids);
      return notes.map(note => ({ ...note, tags: (byNote.get(note.id) ?? []).map(toTagPayload), caseId: cases.get(note.id) ?? null }));
    },
  });
  alterHooks.register(entityNotesDeleteRefusalHook, {
    id: "sitespecific.bao.notes.retention", component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Protect case-linked notes while BAO is enabled",
    async alter(refusal, { note }) {
      return refusal ?? await getNoteDeleteRefusal([note.id]);
    },
  });
}
export const registerNoteRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app, requireAuth) => {
  app.put("/api/entity-notes/:id/tags", requireAuth, async (req, res) => {
    try {
      if (!await isComponentEnabled("sitespecific.bao")) {
        return res.status(403).json({ message: "Access denied: note tagging requires the BAO feature to be enabled" });
      }
      const validated = tagsSchema.parse(req.body);
      const existing = await storage.entityNotes.get(req.params.id);
      if (!existing) return res.status(404).json({ message: "Note not found" });
      const context = await resolveContextAndAuthorize(req, res, existing.contextId, existing.entityId, "manage");
      if (!context) return;
      const tagIds = [...new Set(validated.tagIds)];
      if (tagIds.length) {
        const known = new Set((await getOptionsStorage().list("bao-notes-tag")).map((t: { id: string }) => t.id));
        const unknown = tagIds.filter(id => !known.has(id));
        if (unknown.length) return res.status(400).json({ message: `Unknown tag id(s): ${unknown.join(", ")}` });
      }
      const rows = await storage.baoNoteTags.setForNote(req.params.id, tagIds);
      res.json(rows.map(toTagPayload));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid data", details: error.errors });
      logger.error("Failed to set note tags", { service: "entityNotes", error: error instanceof Error ? error.message : String(error) });
      res.status(500).json({ message: "Failed to set note tags" });
    }
  });
};
