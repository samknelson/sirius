import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { NoteRow } from "@/components/entity-notes/NoteCard";
import type { NoteContributionProps, NoteFormContributionProps } from "@/components/entity-notes/contributions";
import { apiRequest } from "@/lib/queryClient";

interface NoteTag {
  id: string;
  name: string;
  tagTypeId: string;
  tagTypeName: string | null;
  tagTypeSequence: number | null;
}
export interface BaoNoteRow extends NoteRow {
  tags?: NoteTag[];
  caseId?: string | null;
}
interface NoteTagOption { id: string; name: string; tagTypeId: string; sequence: number }
interface NoteTagTypeOption { id: string; name: string; sequence: number }

/** Historical import provenance remains readable without migration tooling. */
export function NoteHeadingBadges({ note }: NoteContributionProps) {
  return note.data?.s1Loader ? (
    <Badge variant="outline" data-testid={`badge-note-imported-${note.id}`}>Imported</Badge>
  ) : null;
}

export function NoteActions({ note: base, contextId, entityId }: NoteContributionProps) {
  const note = base as BaoNoteRow;
  return note.caseId ? (
    <Link href={`/bao/cases/${note.caseId}`}>
      <Button variant="outline" size="sm" data-testid={`button-view-case-note-${note.id}`}>View Case</Button>
    </Link>
  ) : (
    <Link href={`/bao/cases/new?entityType=${encodeURIComponent(contextId)}&entityId=${encodeURIComponent(entityId)}&noteId=${encodeURIComponent(note.id)}`}>
      <Button variant="outline" size="sm" data-testid={`button-create-case-note-${note.id}`}>Create Case</Button>
    </Link>
  );
}

export function NoteFooter({ note: base }: NoteContributionProps) {
  const note = base as BaoNoteRow;
  if (!note.tags?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid={`tags-note-${note.id}`}>
      <Tag className="h-3.5 w-3.5 text-muted-foreground" />
      {note.tags.map(tag => (
        <Badge key={tag.id} variant="outline" data-testid={`badge-note-tag-${note.id}-${tag.id}`}>
          {tag.tagTypeName ? `${tag.tagTypeName}: ${tag.name}` : tag.name}
        </Badge>
      ))}
    </div>
  );
}

export function NoteTagFields({ record, register }: NoteFormContributionProps) {
  const [tagIds, setTagIds] = useState(() => ((record as BaoNoteRow | null)?.tags ?? []).map(tag => tag.id));
  const { data: tagOptions = [] } = useQuery<NoteTagOption[]>({
    queryKey: ["/api/options/bao-notes-tag"],
  });
  const { data: tagTypes = [] } = useQuery<NoteTagTypeOption[]>({
    queryKey: ["/api/options/bao-notes-tag-type"],
  });
  const groups = useMemo(() => {
    const sortedTypes = [...tagTypes].sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
    const byType = new Map<string, NoteTagOption[]>();
    for (const tag of tagOptions) {
      const tags = byType.get(tag.tagTypeId) ?? [];
      tags.push(tag);
      byType.set(tag.tagTypeId, tags);
    }
    return sortedTypes.flatMap(type => {
      const tags = (byType.get(type.id) ?? []).sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
      return tags.length ? [{ ...type, tags }] : [];
    });
  }, [tagOptions, tagTypes]);

  useEffect(() => register("sitespecific.bao.note-tags", {
    async afterSave(id) {
      if (record || tagIds.length) {
        await apiRequest("PUT", `/api/entity-notes/${id}/tags`, { tagIds });
      }
    },
  }), [record, register, tagIds]);

  if (!groups.length) return null;
  return (
    <div className="space-y-2">
      <Label>Tags</Label>
      <div className="rounded-md border p-3 space-y-3 max-h-56 overflow-y-auto" data-testid="picker-note-tags">
        {groups.map(group => (
          <div key={group.id} className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{group.name}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {group.tags.map(tag => (
                <label key={tag.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={tagIds.includes(tag.id)}
                    onCheckedChange={checked => setTagIds(previous => checked === true
                      ? [...new Set([...previous, tag.id])] : previous.filter(id => id !== tag.id))}
                    data-testid={`checkbox-note-tag-${tag.id}`} />
                  {tag.name}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
