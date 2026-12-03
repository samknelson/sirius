import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoNotesHelp: SystemHelpEntry = {
  id: "system:bao-note-extensions",
  paths: ["/workers/%/notes", "/employers/%/notes", "/trust/provider/%/notes", "/grievance/%/notes"],
  summary: "Classify notes with BAO tags, review imported-note markers, and open or start a case linked to a note.",
  details: `
    <h3>Purpose</h3><p>Use note tags and linked cases to organize BAO follow-up without changing the note's record context.</p>
    <h3>Before you start</h3><p>BAO must be enabled and you need access to the record's Notes area. Adding or editing still requires that area's note-management access. Available tags depend on the configured tag types and tags.</p>
    <h3>How to use this page</h3>
    <ol><li>Choose <strong>Add Note</strong> or edit an existing note.</li><li>Select tags that describe the note, grouped under their tag type, then save the note.</li><li>Use <strong>View Case</strong> for an existing link, or <strong>Create Case</strong> to start a case from this note. Case access is checked separately.</li></ol>
    <h3>Results and status meanings</h3><p>Tag badges, case actions, and an <strong>Imported</strong> marker remain visible whether the note body is expanded or collapsed. Imported identifies legacy provenance; it does not change your editing permissions.</p>
    <h3>Limitations and common problems</h3><p>A note linked to a BAO case cannot be deleted while BAO is enabled. Turning BAO off hides these additions and removes this BAO-only refusal; it does not delete notes. If you later delete a note while BAO is off, its case link is also removed, but the case remains. A note does not send a message or complete a case outcome.</p>
  `,
};
