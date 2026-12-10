import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { parseISO, isValid } from "date-fns";
import { format } from "@/lib/date-format";
import { firstLineOf } from "./note-display";
import { ComponentSlot } from "@/lib/component-contributions";
import type { NoteContributionProps } from "./contributions";

export interface NoteRow {
  id: string;
  contextId: string;
  entityId: string;
  typeId: string;
  subject: string;
  body: string | null;
  data?: Record<string, unknown> | null;
  timestamp: string;
  userId: string | null;
  typeName: string | null;
  authorName: string | null;
}

export interface NoteCardProps {
  note: NoteRow;
  contextId: string;
  entityId: string;
  /** Whether the complete body is shown (true) or the compact preview (false). */
  expanded: boolean;
  onToggleExpanded: () => void;
  /** False hides edit/delete; the context's access callback still authorizes the API. */
  canManage?: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

function formatTimestamp(value: string): string {
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, "MMM d, yyyy h:mm a") : value;
}

/**
 * One note in the shared notes list.
 *
 * The type badge, subject, author/timestamp line, contributed sections and
 * action buttons are ALWAYS visible — expand/collapse only changes how
 * the body renders: complete and whitespace-preserved when expanded, the
 * first non-blank line when compact. The toggle is a real button carrying
 * `aria-expanded` and `aria-controls` so its state is announced.
 */
export default function NoteCard({
  note,
  contextId,
  entityId,
  expanded,
  onToggleExpanded,
  canManage = true,
  onEdit,
  onDelete,
}: NoteCardProps) {
  const { preview, hasMore } = firstLineOf(note.body);
  const bodyId = `note-body-${note.id}`;
  const contributionProps: NoteContributionProps = { note, contextId, entityId, canManage };

  return (
    <div className="rounded-md border p-4 space-y-2" data-testid={`card-note-${note.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" data-testid={`badge-note-type-${note.id}`}>
              {note.typeName ?? "Unknown type"}
            </Badge>
            <ComponentSlot name="entity-notes.heading-badges" props={contributionProps} />
            <span className="font-medium" data-testid={`text-note-subject-${note.id}`}>
              {note.subject}
            </span>
          </div>
          <p className="text-xs text-muted-foreground" data-testid={`text-note-meta-${note.id}`}>
            {formatTimestamp(note.timestamp)}
            {note.authorName ? ` · ${note.authorName}` : ""}
          </p>
        </div>
        <div className="flex gap-1">
          <ComponentSlot name="entity-notes.actions" props={contributionProps} />
          {canManage && <Button
            variant="ghost"
            size="icon"
            onClick={onEdit}
            aria-label="Edit note"
            data-testid={`button-edit-note-${note.id}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>}
          {canManage && <Button
            variant="ghost"
            size="icon"
            onClick={onDelete}
            aria-label="Delete note"
            data-testid={`button-delete-note-${note.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>}
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            aria-controls={bodyId}
            aria-label={expanded ? "Collapse note" : "Expand note"}
            data-testid={`button-toggle-note-${note.id}`}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      {expanded ? (
        note.body && (
          <p id={bodyId} className="text-sm whitespace-pre-wrap" data-testid={`text-note-body-${note.id}`}>
            {note.body}
          </p>
        )
      ) : (
        preview !== null && (
          <p id={bodyId} className="text-sm text-muted-foreground truncate" data-testid={`text-note-preview-${note.id}`}>
            {preview}
            {hasMore ? "…" : ""}
          </p>
        )
      )}
      <ComponentSlot name="entity-notes.footer" props={contributionProps} />
    </div>
  );
}
