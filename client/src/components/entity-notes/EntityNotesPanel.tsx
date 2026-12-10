import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { ComponentSlot } from "@/lib/component-contributions";
import { useFormContributions, type FormContributionSnapshot } from "@/lib/form-contributions";
import type { NoteFormContributionProps } from "./contributions";
import { apiRequest, queryClient, getApiErrorMessage } from "@/lib/queryClient";
import { ChevronsDownUp, ChevronsUpDown, NotebookPen, Plus } from "lucide-react";
import {
  ALL_TYPES,
  TypeFilter,
  buildTypeFilterChoices,
  typeFilterMatches,
  type TypeFilterChoice,
} from "@/components/type-filter";
import NoteCard, { type NoteRow } from "./NoteCard";
import {
  collapseAll,
  expandAll,
  initialNotesDisplayState,
  isNoteExpanded,
  toggleNote,
} from "./note-display";
import { recordFocusElementId, useRecordFocus } from "@/hooks/use-record-focus";

interface NoteTypeOption {
  id: string;
  name: string;
  description: string | null;
  data: { contextIds?: string[] } | null;
}

interface NoteDraft {
  values: { typeId: string; subject: string; body: string | null };
  extensions: FormContributionSnapshot;
}

interface NotesPanelProps {
  /** Registered note context, e.g. "worker". */
  contextId: string;
  /** Id of the record the notes hang off. */
  entityId: string;
  /** Contexts with separate view/manage policies hide unavailable controls. */
  canManage?: boolean;
  description?: string;
}

/**
 * Notes tab content, shared by every note-able record type.
 *
 * The only thing that varies per record is the `contextId` / `entityId` pair:
 * the note-type dropdown filters itself to the types that declare this
 * context, and every mutation posts the pair back. The context's own access
 * callback authorizes each API operation. The tab is hidden
 * entirely where an operator has not switched notes on, so this panel does not
 * render there at all.
 */
export default function EntityNotesPanel({ contextId, entityId, canManage = true, description = "Staff-only notes on this record." }: NotesPanelProps) {
  const { toast } = useToast();
  const formContributions = useFormContributions();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteRow | null>(null);
  const [deletingNote, setDeletingNote] = useState<NoteRow | null>(null);
  const [formTypeId, setFormTypeId] = useState("");
  const [formSubject, setFormSubject] = useState("");
  const [formBody, setFormBody] = useState("");
  // Body display state: full text by default; Collapse/Expand all reset every
  // note, later per-note toggles override just that note. Never persisted.
  const [displayState, setDisplayState] = useState(initialNotesDisplayState);

  const [typeFilter, setTypeFilter] = useState<TypeFilterChoice>(ALL_TYPES);

  const notesQueryKey = ["/api/entity-notes", contextId, entityId];

  const { data: notes = [], isLoading, isFetching, isError } = useQuery<NoteRow[]>({
    queryKey: notesQueryKey,
  });
  const focus = useRecordFocus(notes.map(note => note.id), `${contextId}:${entityId}`, isFetching, isError);
  // A deep link must not land on an item hidden by a previous local type filter.
  useEffect(() => {
    if (focus.id) setTypeFilter(ALL_TYPES);
  }, [focus.id, contextId, entityId]);

  const { data: allNoteTypes = [] } = useQuery<NoteTypeOption[]>({
    queryKey: ["/api/options/note-type"],
  });

  // Only types that declare this record type are offerable; the server
  // enforces the same pairing on save.
  const noteTypes = useMemo(
    () => allNoteTypes.filter((t) => (t.data?.contextIds ?? []).includes(contextId)),
    [allNoteTypes, contextId],
  );

  // A view over the notes already loaded: the filter narrows what is listed,
  // it never changes what was fetched.
  const filterChoices = useMemo(() => buildTypeFilterChoices(notes, typeFilter), [notes, typeFilter]);
  const visibleNotes = useMemo(
    () => notes.filter((note) => typeFilterMatches(typeFilter, note)),
    [notes, typeFilter],
  );

  const closeDialog = () => {
    setIsDialogOpen(false);
    setEditingNote(null);
    setFormTypeId("");
    setFormSubject("");
    setFormBody("");
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: notesQueryKey });
    if (contextId === "worker") {
      // Prefix invalidation covers every viewer's separate source-enriched cache.
      queryClient.invalidateQueries({
        queryKey: [`/api/workers/${encodeURIComponent(entityId)}/badges`],
      });
    }
  };

  const createMutation = useMutation({
    mutationFn: async ({ values, extensions }: NoteDraft) => {
      const note = extensions.prepareData(values);
      const created = await apiRequest("POST", "/api/entity-notes", { ...note, contextId, entityId });
      if (typeof created?.id !== "string") throw new Error("Invalid note save response");
      await extensions.afterSave(created.id);
      return created;
    },
    onSuccess: () => {
      invalidate();
      toast({ title: "Note added" });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: getApiErrorMessage(error, "Failed to add note."), variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, values, extensions }: { id: string } & NoteDraft) => {
      const note = extensions.prepareData(values);
      const updated = await apiRequest("PUT", `/api/entity-notes/${id}`, note);
      await extensions.afterSave(id);
      return updated;
    },
    onSuccess: () => {
      invalidate();
      toast({ title: "Note updated" });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: getApiErrorMessage(error, "Failed to update note."), variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiRequest("DELETE", `/api/entity-notes/${id}`),
    onSuccess: () => {
      invalidate();
      toast({ title: "Note deleted" });
      setDeletingNote(null);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: getApiErrorMessage(error, "Failed to delete note."), variant: "destructive" });
      setDeletingNote(null);
    },
  });

  const openAddDialog = () => {
    setEditingNote(null);
    setFormTypeId(noteTypes[0]?.id ?? "");
    setFormSubject("");
    setFormBody("");
    setIsDialogOpen(true);
  };

  const openEditDialog = (note: NoteRow) => {
    setEditingNote(note);
    setFormTypeId(note.typeId);
    setFormSubject(note.subject);
    setFormBody(note.body ?? "");
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!formTypeId) {
      toast({ title: "Note type required", description: "Choose a note type.", variant: "destructive" });
      return;
    }
    if (formSubject.trim() === "") {
      toast({ title: "Subject required", description: "Enter a subject for this note.", variant: "destructive" });
      return;
    }
    const draft: NoteDraft = {
      values: {
        typeId: formTypeId,
        subject: formSubject.trim(),
        body: formBody.trim() === "" ? null : formBody,
      },
      extensions: formContributions.snapshot(),
    };
    if (editingNote) {
      updateMutation.mutate({ id: editingNote.id, ...draft });
    } else {
      createMutation.mutate(draft);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;
  const noTypesConfigured = noteTypes.length === 0;
  const formContributionProps: NoteFormContributionProps = {
    record: editingNote, contextId, entityId, register: formContributions.register,
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <NotebookPen className="h-5 w-5" />
              Notes
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {canManage && <Button onClick={openAddDialog} disabled={noTypesConfigured} data-testid="button-add-note">
            <Plus className="h-4 w-4 mr-2" />
            Add Note
          </Button>}
        </CardHeader>
        <CardContent>
          {isError && <p role="alert" className="mb-4 text-destructive">Failed to load notes.</p>}
          {focus.missing && <p role="status" className="mb-4 text-muted-foreground">The linked source record is no longer available on this page.</p>}
          {noTypesConfigured && (
            <p className="text-sm text-muted-foreground" data-testid="text-no-note-types">
              No note types apply to this kind of record yet. An administrator can add one under Dropdown Lists → Note Types.
            </p>
          )}

          {!isLoading && (
            <TypeFilter
              id="note-type-filter"
              value={typeFilter}
              onChange={setTypeFilter}
              choices={filterChoices}
              shown={visibleNotes.length}
              total={notes.length}
            />
          )}

          {isLoading ? (
            <div className="space-y-3" data-testid="loading-notes">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : notes.length === 0 ? (
            !noTypesConfigured && (
              <p className="text-sm text-muted-foreground" data-testid="text-no-notes">
                No notes on this record yet.
              </p>
            )
          ) : visibleNotes.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-no-notes-match">
              No notes of this type. {notes.length} note{notes.length === 1 ? " is" : "s are"} hidden
              by the filter.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDisplayState(collapseAll())}
                  data-testid="button-collapse-all-notes"
                >
                  <ChevronsDownUp className="h-4 w-4 mr-2" />
                  Collapse all
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDisplayState(expandAll())}
                  data-testid="button-expand-all-notes"
                >
                  <ChevronsUpDown className="h-4 w-4 mr-2" />
                  Expand all
                </Button>
              </div>
              {visibleNotes.map((note) => (
                <div key={note.id} id={recordFocusElementId(note.id)} tabIndex={-1}
                  className={focus.matches(note.id) ? "rounded-md ring-2 ring-primary" : ""}>
                <NoteCard
                  key={note.id}
                  note={note}
                  contextId={contextId}
                  entityId={entityId}
                  expanded={focus.matches(note.id) || isNoteExpanded(displayState, note.id)}
                  onToggleExpanded={() => setDisplayState((prev) => toggleNote(prev, note.id))}
                  canManage={canManage}
                  onEdit={() => openEditDialog(note)}
                  onDelete={() => setDeletingNote(note)}
                />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={(open) => (open ? setIsDialogOpen(true) : closeDialog())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingNote ? "Edit Note" : "Add Note"}</DialogTitle>
            <DialogDescription>
              {editingNote ? "Update this note." : "Add a staff note to this record."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="note-type">Type</Label>
              <Select value={formTypeId} onValueChange={setFormTypeId}>
                <SelectTrigger id="note-type" data-testid="select-note-type">
                  <SelectValue placeholder="Select a note type" />
                </SelectTrigger>
                <SelectContent>
                  {noteTypes.map((type) => (
                    <SelectItem key={type.id} value={type.id} data-testid={`option-note-type-${type.id}`}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="note-subject">Subject</Label>
              <Input
                id="note-subject"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                placeholder="What is this note about?"
                data-testid="input-note-subject"
              />
            </div>
            <ComponentSlot key={editingNote?.id ?? "new"} name="entity-notes.form-fields" props={formContributionProps} />
            <div className="space-y-2">
              <Label htmlFor="note-body">Note (optional)</Label>
              <Textarea
                id="note-body"
                value={formBody}
                onChange={(e) => setFormBody(e.target.value)}
                rows={6}
                placeholder="Details…"
                data-testid="textarea-note-body"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={isPending} data-testid="button-cancel-note">
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isPending} data-testid="button-save-note">
              {isPending ? "Saving..." : editingNote ? "Save Changes" : "Add Note"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deletingNote !== null} onOpenChange={(open) => (open ? null : setDeletingNote(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingNote ? `"${deletingNote.subject}" will be permanently removed.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-note">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingNote && deleteMutation.mutate(deletingNote.id)}
              data-testid="button-confirm-delete-note"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
