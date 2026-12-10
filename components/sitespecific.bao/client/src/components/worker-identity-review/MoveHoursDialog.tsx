import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import type { UploadHoursMovePreview } from "../../../../../worker.merge/shared/worker-merge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { formatUploadMonth } from "../../../../../worker.identity/client/src/components/worker-identity-review/format";

export type MoveTarget = { workerId: string; name: string | null } | { newWorker: true };

interface Props {
  itemId: string;
  target: MoveTarget | null;
  /** "Not the same person": new worker + not-duplicate record. */
  notSamePerson: boolean;
  onClose: () => void;
  onDone: () => void;
}

function Messages({ title, items, tone }: { title: string; items: Array<{ message: string }>; tone: "destructive" | "muted" }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1">
      <div className={tone === "destructive" ? "text-sm font-medium text-destructive" : "text-sm font-medium"}>{title}</div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">
        {items.map((m, i) => <li key={i}>{m.message}</li>)}
      </ul>
    </div>
  );
}

/** Balance preview, reason and run for moving one upload row's hours. */
export function MoveHoursDialog({ itemId, target, notSamePerson, onClose, onDone }: Props) {
  const [note, setNote] = useState("");
  useEffect(() => { setNote(""); }, [target]);
  const to = target ? ("newWorker" in target ? { newWorker: true as const } : { workerId: target.workerId }) : null;
  const preview = useQuery<UploadHoursMovePreview>({
    queryKey: ["/api/worker-identity-review/items", itemId, "move-preview", to],
    queryFn: () => apiRequest("POST", `/api/worker-identity-review/items/${encodeURIComponent(itemId)}/move-hours/preview`, { to }),
    enabled: !!to,
    retry: false,
    gcTime: 0,
  });
  const run = useMutation({
    mutationFn: () => notSamePerson
      ? apiRequest("POST", `/api/worker-identity-review/items/${encodeURIComponent(itemId)}/not-same-person`,
        { note, fingerprint: preview.data!.fingerprint })
      : apiRequest("POST", `/api/worker-identity-review/items/${encodeURIComponent(itemId)}/move-hours/run`,
        { to, note, fingerprint: preview.data!.fingerprint }),
    onSuccess: onDone,
  });
  const p = preview.data;

  return (
    <Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{notSamePerson ? "Not the same person" : "Move these hours to another worker"}</DialogTitle>
          <DialogDescription>
            {notSamePerson
              ? "The hours move to a new worker created from the uploaded name, and the two workers are recorded as different people."
              : "The hours this upload row posted move to the chosen worker. Employer charges stay exactly as posted."}
          </DialogDescription>
        </DialogHeader>

        {preview.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Building the preview…</div>
        ) : preview.isError || !p ? (
          <div className="text-sm text-destructive" data-testid="text-move-preview-error">
            {getApiErrorMessage(preview.error, "The move preview could not be built.")}
          </div>
        ) : (
          <div className="space-y-4" data-testid="move-preview">
            <p className="text-sm">
              <strong>{p.totalHours}</strong> hours for {formatUploadMonth(`${p.year}-${String(p.month).padStart(2, "0")}`)} at {p.employerName} move
              from <strong><PersonalText>{p.from.name}</PersonalText></strong> to{" "}
              <strong>{p.to.created ? `a new worker (${p.to.name})` : <PersonalText>{p.to.name}</PersonalText>}</strong>.
              Eligibility is recalculated for both workers from {p.months[0]}.
            </p>
            <Messages title="Why this cannot be moved" items={p.blocks} tone="destructive" />
            <Messages title="Warnings" items={p.warnings} tone="muted" />
            <Messages title="Notes" items={[...p.notices, ...p.manual]} tone="muted" />
            {p.balancesBefore.length > 0 && (
              <div className="space-y-1">
                <div className="text-sm font-medium">
                  Balances {p.balancesMatch ? "(the same before and after)" : "(do not match: the move will refuse)"}
                </div>
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Account</TableHead><TableHead>Owner</TableHead><TableHead className="text-right">Before</TableHead><TableHead className="text-right">After</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.balancesBefore.map((b) => {
                      const after = p.balancesAfter.find((a) => a.eaId === b.eaId);
                      return (
                        <TableRow key={b.eaId}>
                          <TableCell className="text-sm">{b.accountName}</TableCell>
                          <TableCell className="text-sm">{b.owner}</TableCell>
                          <TableCell className="text-right text-sm">{b.balance}</TableCell>
                          <TableCell className="text-right text-sm">{after?.balance ?? "—"}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {p.canMove && (
              <div className="space-y-1">
                <Label htmlFor="move-note">Reason (required)</Label>
                <Textarea id="move-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="input-move-note" />
              </div>
            )}
            {run.isError && (
              <div className="text-sm text-destructive" data-testid="text-move-error">{getApiErrorMessage(run.error, "Nothing was moved.")}</div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid="button-cancel-move">Cancel</Button>
          <Button
            disabled={!p?.canMove || !note.trim() || run.isPending}
            onClick={() => run.mutate()}
            data-testid="button-run-move"
          >
            {run.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {notSamePerson ? "Move to a new worker" : "Move the hours"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
