import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import NoteCard from "@/components/entity-notes/NoteCard";
import type { BaoNoteRow } from "../../client/src/components/notes/NoteExtensions";

vi.mock("@/lib/component-contributions", async () => {
  const views = await import("../../client/src/components/notes/NoteExtensions");
  const sections = {
    "entity-notes.heading-badges": views.NoteHeadingBadges,
    "entity-notes.actions": views.NoteActions,
    "entity-notes.footer": views.NoteFooter,
  };
  return {
    ComponentSlot: ({ name, props }: { name: string; props: any }) => {
      const Section = sections[name as keyof typeof sections];
      return Section ? <Section {...props} /> : null;
    },
  };
});

const note: BaoNoteRow = {
  id: "note-1", contextId: "worker", entityId: "worker-1", typeId: "type-1",
  subject: "Eligibility", body: "First line\nSecond line", data: { s1Loader: "log-notes" },
  timestamp: "2026-08-27T15:30:00.000Z", userId: "author-1",
  typeName: "Member Inbound", authorName: "Example Author", caseId: null,
  tags: [{ id: "tag-1", name: "Enrollment", tagTypeId: "issue", tagTypeName: "Issue", tagTypeSequence: 1 }],
};
function render(expanded: boolean, overrides: Partial<BaoNoteRow> = {}) {
  return renderToStaticMarkup(<Router ssrPath="/">
    <NoteCard note={{ ...note, ...overrides }} contextId={note.contextId} entityId={note.entityId}
      expanded={expanded} onToggleExpanded={() => {}} onEdit={() => {}} onDelete={() => {}} />
  </Router>);
}

describe("owned note card contributions", () => {
  it("keeps imported provenance, tags and case actions visible in either body state", () => {
    for (const expanded of [true, false]) {
      const html = render(expanded);
      expect(html).toContain("badge-note-imported-note-1");
      expect(html).toContain("Issue: Enrollment");
      expect(html).toContain("button-create-case-note-note-1");
    }
  });
  it("does not mark a hand-written note as imported", () => {
    expect(render(true, { data: null })).not.toContain("badge-note-imported-note-1");
  });
  it("links an existing case instead of offering to create another", () => {
    const html = render(true, { caseId: "case-1" });
    expect(html).toContain('href="/bao/cases/case-1"');
    expect(html).toContain("button-view-case-note-note-1");
    expect(html).not.toContain("button-create-case-note-note-1");
  });
});
