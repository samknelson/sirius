import { useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, CheckCircle2, GitMerge, Loader2, UserCheck, UserPlus, XCircle } from "lucide-react";
import { EMPLOYER_WAITING_LABEL, type IdentityReviewCandidateView, type IdentityReviewDetail, type ResolveUploadDecision } from "../../../shared/worker-identity-review";
import { workerMergeUrl } from "../../../../worker.merge/shared/worker-merge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  REVIEW_ITEMS_KEY, UploadedIdentity, WorkerIdentity, formatInstant, formatUploadMonth,
} from "../components/worker-identity-review/format";
import { ComponentSlot } from "@/lib/component-contributions";
type MoveTarget = { workerId: string; name?: string | null } | { newWorker: true; name?: string | null };

type Pending =
  | { kind: "confirm" }
  | { kind: "merged" }
  | { kind: "resolve"; decision: ResolveUploadDecision; worker: IdentityReviewCandidateView | null };

const RESOLVE_TITLES: Record<ResolveUploadDecision, string> = {
  use_existing: "Use this existing worker",
  ssn_changed: "Existing worker whose SSN changed",
  create_new: "Accept as a new worker",
};

/** One Worker Identity Review item: who the row went to, candidates and the actions. */
export default function WorkerIdentityReviewItemPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const itemKey = [REVIEW_ITEMS_KEY, id];
  const detail = useQuery<IdentityReviewDetail>({
    queryKey: itemKey,
    queryFn: () => apiRequest("GET", `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}`),
    refetchOnMount: "always",
  });
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState("");
  const [move, setMove] = useState<{ target: MoveTarget; notSamePerson: boolean } | null>(null);
  const [ssnRow, setSsnRow] = useState<string>("");
  const [ssnChoice, setSsnChoice] = useState<"keep_actual" | "use_reported">("keep_actual");
  const [ssnNote, setSsnNote] = useState("");
  const [ssnFile, setSsnFile] = useState<File | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [REVIEW_ITEMS_KEY] });
    queryClient.invalidateQueries({ queryKey: ["/api/menu"] });
  };
  const done = (title: string) => {
    toast({ title });
    setPending(null);
    setNote("");
    setMove(null);
    refresh();
  };
  const fail = (title: string) => (error: unknown) => {
    toast({ title, description: getApiErrorMessage(error, "Please try again."), variant: "destructive" });
    refresh();
  };

  const act = useMutation({
    mutationFn: (p: Pending) => {
      const base = `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}`;
      if (p.kind === "confirm") return apiRequest("POST", `${base}/confirm`, { note: note || undefined });
      if (p.kind === "merged") return apiRequest("POST", `${base}/merged`, { note: note || undefined });
      return apiRequest("POST", `${base}/resolve-upload`, { decision: p.decision, workerId: p.worker?.id ?? null, note: note || undefined });
    },
    onSuccess: (_r, p) => done(p.kind === "confirm" ? "Confirmed" : p.kind === "merged" ? "Merge recorded" : "Row resolved for the employer"),
    onError: fail("Nothing was changed"),
  });
  const d = detail.data;
  const open = d?.status === "open";
  const effectiveSsnRow = ssnRow || d?.reportedSsns[0]?.id || "";
  const isReportedSsnOtherWorker = !!d?.reason?.startsWith("Reported SSN belongs to another worker");

  const confirmSsn = useMutation({
    mutationFn: async () => {
      const url = `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}/confirm-ssn`;
      if (ssnChoice === "use_reported" && ssnFile) {
        const form = new FormData();
        form.append("reportedIdRowId", effectiveSsnRow);
        form.append("choice", ssnChoice);
        if (ssnNote.trim()) form.append("note", ssnNote.trim());
        form.append("file", ssnFile);
        const res = await fetch(url, { method: "POST", credentials: "include", body: form });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "Could not confirm the SSN.");
        }
        return res.json();
      }
      return apiRequest("POST", url, {
        reportedIdRowId: effectiveSsnRow,
        choice: ssnChoice,
        note: ssnNote || undefined,
      });
    },
    onSuccess: () => { setSsnNote(""); setSsnFile(null); done("SSN confirmed"); },
    onError: fail("SSN not confirmed"),
  });

  return (
    <>
      <PageHeader title="Worker Identity Review" icon={<UserCheck className="h-4 w-4 text-primary-foreground" />} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Link href="/workers/identity-review" className="text-sm text-primary hover:underline" data-testid="link-back-to-list">← Back to the list</Link>
        {detail.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : detail.isError || !d ? (
          <div className="text-sm text-destructive" data-testid="text-item-error">{getApiErrorMessage(detail.error, "Could not load the review item.")}</div>
        ) : (
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle data-testid="text-item-scenario">{d.scenarioLabel}</CardTitle>
                  {d.employerWaiting && <Badge variant="destructive" data-testid="badge-employer-waiting">{EMPLOYER_WAITING_LABEL}</Badge>}
                  <Badge variant={open ? "secondary" : "outline"} data-testid="badge-item-status">{open ? "Open" : d.status === "withdrawn" ? "Withdrawn" : "Closed"}</Badge>
                </div>
                <CardDescription>
                  {d.reason ? `${d.reason}. ` : ""}
                  {d.employerName ?? "Unknown employer"} · {d.upload ? `${formatUploadMonth(d.uploadMonth)} upload` : "Direct employer report"}
                  {d.rowIndex !== null ? ` · row ${d.rowIndex + 1}` : ""} · open {d.daysOpen} day{d.daysOpen === 1 ? "" : "s"}
                  {d.upload && <> · <Link href={d.upload.href} className="text-primary hover:underline" data-testid="link-upload">open the upload</Link></>}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="text-xs font-medium uppercase text-muted-foreground">Uploaded</div>
                  <UploadedIdentity uploaded={d.uploaded} testId="text-uploaded" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-medium uppercase text-muted-foreground">Went to</div>
                  {d.worker ? <WorkerIdentity worker={d.worker} testId="text-went-to" />
                    : <p className="text-sm text-muted-foreground">{d.heldRow ? "Not posted yet: the employer is waiting for this decision." : "No worker"}</p>}
                </div>
                {d.employerAcknowledgment && (
                  <div className="space-y-1 sm:col-span-2" data-testid="text-employer-acknowledgment">
                    <div className="text-xs font-medium uppercase text-muted-foreground">Employer acknowledgment</div>
                    <p className="text-sm">
                      Confirmed by {d.employerAcknowledgment.userName || d.employerAcknowledgment.userEmail || d.employerAcknowledgment.userId || "employer user"}
                      {d.employerAcknowledgment.userEmail && d.employerAcknowledgment.userName && d.employerAcknowledgment.userName !== d.employerAcknowledgment.userEmail
                        ? ` (${d.employerAcknowledgment.userEmail})`
                        : ""}
                      {" · "}
                      {formatInstant(d.employerAcknowledgment.acknowledgedAt)}
                    </p>
                  </div>
                )}
                {typeof d.documentAttached === "boolean" && (
                  <div className="space-y-1 sm:col-span-2" data-testid="text-ssn-document-status">
                    <div className="text-xs font-medium uppercase text-muted-foreground">SSN document</div>
                    <p className="text-sm">
                      {d.documentAttached
                        ? "Document provided by the employer (attached to this worker's Files tab)."
                        : "No SSN document was provided by the employer."}
                    </p>
                  </div>
                )}
                {!open && (
                  <div className="space-y-1 sm:col-span-2" data-testid="text-resolution">
                    <div className="text-xs font-medium uppercase text-muted-foreground">Decision</div>
                    <p className="text-sm">{d.decisionLabel ?? d.status} · {d.resolvedByEmail ?? "System"} · {formatInstant(d.resolvedAt)}</p>
                    {d.note && <p className="text-sm text-muted-foreground">{d.note}</p>}
                  </div>
                )}
              </CardContent>
            </Card>

            {open && !d.canAct && !d.heldRow && (
              <p className="text-sm text-muted-foreground" data-testid="text-view-only">
                Moving hours, merging and Not the same person need the worker.merge permission.
              </p>
            )}

            {open && (d.actions.confirm || d.actions.notSamePerson) && (
              <Card>
                <CardHeader>
                  <CardTitle>Decide</CardTitle>
                  <CardDescription>Confirm keeps what the upload did. Not the same person moves this row's hours to a new worker and records the two as different people.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {d.actions.confirm && (
                    <Button onClick={() => { setNote(""); setPending({ kind: "confirm" }); }} data-testid="button-confirm">
                      <CheckCircle2 className="mr-1 h-4 w-4" />Confirm
                    </Button>
                  )}
                  {d.actions.notSamePerson && (
                    <Button variant="outline" onClick={() => setMove({ target: { newWorker: true }, notSamePerson: true })} data-testid="button-not-same-person">
                      <XCircle className="mr-1 h-4 w-4" />Not the same person
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {open && d.actions.confirmSsn && (
              <Card>
                <CardHeader>
                  <CardTitle>Confirm correct SSN</CardTitle>
                  <CardDescription>
                    {isReportedSsnOtherWorker
                      ? "The reported SSN belongs to another worker. Confirm the SSN on file is right to mark the reported SSN as incorrectly reported on this worker (keeping the other worker's SSN), or merge the two workers below if they are the same person."
                      : d.scenario === "B"
                        ? "Choose whether the worker's SSN changed (optionally attaching an SSN document) or the SSN on file is right."
                        : "Pick which SSN is right. The other is kept on the worker as an incorrectly reported SSN."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1">
                    <Label>Reported SSN</Label>
                    <RadioGroup value={effectiveSsnRow} onValueChange={setSsnRow}>
                      {d.reportedSsns.map((r) => (
                        <div key={r.id} className="flex items-center gap-2">
                          <RadioGroupItem value={r.id} id={`ssn-${r.id}`} data-testid={`radio-reported-${r.id}`} />
                          <Label htmlFor={`ssn-${r.id}`} className="font-normal">
                            Ending <PersonalText kind="ssn">{r.last4}</PersonalText>{r.matchesUpload ? " (this upload)" : ""}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                  </div>
                  <div className="space-y-1">
                    <Label>Which is correct?</Label>
                    <RadioGroup value={isReportedSsnOtherWorker ? "keep_actual" : ssnChoice} onValueChange={(v) => setSsnChoice(v as typeof ssnChoice)}>
                      <div className="flex items-center gap-2">
                        <RadioGroupItem value="keep_actual" id="ssn-keep" data-testid="radio-keep-actual" />
                        <Label htmlFor="ssn-keep" className="font-normal">
                          The SSN on file is right{d.worker?.ssnLast4 ? ` (ending ${d.worker.ssnLast4})` : ""}
                        </Label>
                      </div>
                      {!isReportedSsnOtherWorker && (
                        <div className="flex items-center gap-2">
                          <RadioGroupItem value="use_reported" id="ssn-use" data-testid="radio-use-reported" />
                          <Label htmlFor="ssn-use" className="font-normal">
                            {d.scenario === "B" ? "SSN changed (use the reported SSN)" : "The reported SSN"}
                          </Label>
                        </div>
                      )}
                    </RadioGroup>
                  </div>
                  {!isReportedSsnOtherWorker && ssnChoice === "use_reported" && (
                    <div className="space-y-1">
                      <Label htmlFor="ssn-document">SSN document (optional)</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          id="ssn-document"
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="max-w-sm"
                          data-testid="input-confirm-ssn-file"
                          onChange={(e) => setSsnFile(e.target.files?.[0] ?? null)}
                        />
                        {ssnFile && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => setSsnFile(null)} data-testid="button-clear-ssn-file">
                            Remove file
                          </Button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Attach an SSN card or SSA letter to record a documented change and keep the old SSN as Previous SSN.
                      </p>
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="ssn-note">Note (optional)</Label>
                    <Textarea id="ssn-note" value={ssnNote} onChange={(e) => setSsnNote(e.target.value)} maxLength={2000} data-testid="input-ssn-note" />
                  </div>
                  <Button disabled={!effectiveSsnRow || confirmSsn.isPending} onClick={() => confirmSsn.mutate()} data-testid="button-confirm-ssn">
                    {confirmSsn.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Confirm correct SSN
                  </Button>
                </CardContent>
              </Card>
            )}

            {open && (d.candidates.length > 0 || d.heldRow || d.actions.recordMerge) && (
              <Card>
                <CardHeader>
                  <CardTitle>{d.heldRow ? "Resolve for the employer" : "Other matching workers"}</CardTitle>
                  <CardDescription>
                    {d.heldRow
                      ? "Decide which worker this row is. The decision is written into the employer's upload, so they can submit it."
                      : "Workers that match the uploaded row now, strongest first."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {d.actions.resolveUpload === false && d.heldRow && (
                    <p className="text-sm text-destructive" data-testid="text-row-gone">The upload was checked again and this row is no longer in its results. Ask the employer to re-run Verify Workers.</p>
                  )}
                  {d.candidates.length === 0 && <p className="text-sm text-muted-foreground" data-testid="text-no-candidates">No existing worker matches this row now.</p>}
                  {d.candidates.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3" data-testid={`candidate-${c.id}`}>
                      <div className="space-y-1">
                        <WorkerIdentity worker={c} />
                        <ul className="list-disc pl-4 text-xs text-muted-foreground">{c.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {d.actions.resolveUpload && (
                          <>
                            <Button size="sm" onClick={() => { setNote(""); setPending({ kind: "resolve", decision: "use_existing", worker: c }); }} data-testid={`button-use-existing-${c.id}`}>
                              <UserCheck className="mr-1 h-4 w-4" />Use this worker
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => { setNote(""); setPending({ kind: "resolve", decision: "ssn_changed", worker: c }); }} data-testid={`button-ssn-changed-${c.id}`}>
                              SSN changed
                            </Button>
                          </>
                        )}
                        {d.actions.moveHours && (
                          <Button size="sm" variant="outline" onClick={() => setMove({ target: { workerId: c.id, name: c.name }, notSamePerson: false })} data-testid={`button-move-${c.id}`}>
                            <ArrowRightLeft className="mr-1 h-4 w-4" />Move these hours to this worker
                          </Button>
                        )}
                        {d.actions.merge && d.worker && (
                          <Button size="sm" variant="outline" asChild data-testid={`button-merge-${c.id}`}>
                            <Link href={workerMergeUrl(c.id, d.worker.id)}><GitMerge className="mr-1 h-4 w-4" />Merge workers</Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {d.actions.resolveCreateNew && (
                    <Button variant="outline" onClick={() => { setNote(""); setPending({ kind: "resolve", decision: "create_new", worker: null }); }} data-testid="button-accept-new">
                      <UserPlus className="mr-1 h-4 w-4" />Accept as a new worker
                    </Button>
                  )}
                  {d.actions.recordMerge && (
                    <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
                      Already merged this worker with another in the merge wizard?
                      <Button size="sm" variant="secondary" onClick={() => { setNote(""); setPending({ kind: "merged" }); }} data-testid="button-record-merge">
                        Record the merge
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>

      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "confirm" ? "Confirm this decision?" : pending?.kind === "merged" ? "Record the merge?" : pending ? RESOLVE_TITLES[pending.decision] : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "confirm" && "The upload's decision stands and the item closes."}
              {pending?.kind === "merged" && "The item closes as merged. This only works after the merge wizard has merged this worker."}
              {pending?.kind === "resolve" && (pending.worker
                ? `The row is decided as ${pending.worker.name ?? "this worker"} in the employer's upload.`
                : "The row will create a new worker when the employer's upload is processed.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="action-note">Note (optional)</Label>
            <Textarea id="action-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="input-action-note" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-action">Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={act.isPending} onClick={(e) => { e.preventDefault(); if (pending) act.mutate(pending); }} data-testid="button-submit-action">
              {act.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {move && (
        <ComponentSlot name="worker-identity-review.move-hours" props={{ itemId: id, target: move.target, notSamePerson: move.notSamePerson, onClose: () => setMove(null), onDone: () => done(move.notSamePerson ? "Hours moved to a new worker" : "Hours moved") }} />
      )}
    </>
  );
}
