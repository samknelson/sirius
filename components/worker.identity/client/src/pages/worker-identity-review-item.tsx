import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  FileCheck2,
  FileUp,
  FileX2,
  GitMerge,
  Loader2,
  ShieldAlert,
  UserCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  EMPLOYER_WAITING_LABEL,
  buildIdentityReviewQueueSearch,
  parseIdentityReviewQueueParams,
  type IdentityReviewCandidateView,
  type IdentityReviewDetail,
  type IdentityReviewNeighbors,
  type ResolveUploadDecision,
} from "../../../shared/worker-identity-review";
import { workerMergeUrl } from "../../../../worker.merge/shared/worker-merge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  REVIEW_ITEMS_KEY,
  WorkerIdentity,
  formatDob,
  formatInstant,
  formatUploadMonth,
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

function getPlainIssueTag(scenario: string, fallback: string): string {
  if (scenario === "A") return "SSN mismatch";
  if (scenario === "B") return "SSN changed";
  if (scenario === "C") return "Invalid tax ID";
  if (scenario === "D") return "Name variation";
  if (scenario === "new_worker") return "Possible duplicate";
  return fallback;
}

/** One Worker Identity Review item: who the row went to, candidates and the actions. */
export default function WorkerIdentityReviewItemPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <PageHeader title="Worker Identity Review" icon={<UserCheck className="h-4 w-4 text-primary-foreground" />} />
      <WorkerIdentityReviewItemContent key={id} id={id} />
    </>
  );
}

function WorkerIdentityReviewItemContent({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const rawSearch = typeof window !== "undefined" ? window.location.search : "";
  const queueCtx = parseIdentityReviewQueueParams(rawSearch);
  const queueSearch = buildIdentityReviewQueueSearch(queueCtx);
  const backHref = `/workers/identity-review${queueSearch}`;

  const itemKey = [REVIEW_ITEMS_KEY, id];
  const detail = useQuery<IdentityReviewDetail>({
    queryKey: itemKey,
    queryFn: () => apiRequest("GET", `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}`),
    refetchOnMount: "always",
  });
  const neighbors = useQuery<IdentityReviewNeighbors>({
    queryKey: [REVIEW_ITEMS_KEY, id, "neighbors", queueSearch],
    queryFn: () => apiRequest("GET", `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}/neighbors${queueSearch}`),
    refetchOnMount: "always",
  });
  const [retainedNav, setRetainedNav] = useState<IdentityReviewNeighbors | null>(null);
  useEffect(() => {
    if (neighbors.data && typeof neighbors.data.position === "number") {
      setRetainedNav(neighbors.data);
    }
  }, [neighbors.data]);
  const validNeighbors = neighbors.data && typeof neighbors.data.position === "number" ? neighbors.data : null;
  const activeNav = validNeighbors ?? retainedNav;

  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState("");
  const [move, setMove] = useState<{ target: MoveTarget; notSamePerson: boolean } | null>(null);
  const [ssnRow, setSsnRow] = useState<string>("");
  const [ssnChoice, setSsnChoice] = useState<"keep_actual" | "use_reported" | null>(null);
  const [ssnNote, setSsnNote] = useState("");
  const [ssnFile, setSsnFile] = useState<File | null>(null);
  const [showOtherActions, setShowOtherActions] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [REVIEW_ITEMS_KEY] });
    queryClient.invalidateQueries({ queryKey: itemKey });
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
      return apiRequest("POST", `${base}/resolve-upload`, {
        decision: p.decision,
        workerId: p.worker?.id ?? null,
        note: note || undefined,
      });
    },
    onSuccess: (_r, p) =>
      done(p.kind === "confirm" ? "Confirmed" : p.kind === "merged" ? "Merge recorded" : "Row resolved for the employer"),
    onError: fail("Nothing was changed"),
  });

  const d = detail.data;
  const open = d?.status === "open";
  const effectiveSsnRow = ssnRow || d?.reportedSsns[0]?.id || "";
  const selectedReported = d?.reportedSsns.find((r) => r.id === effectiveSsnRow) ?? d?.reportedSsns[0] ?? null;
  const isReportedSsnOtherWorker = !!d?.reason?.startsWith("Reported SSN belongs to another worker");
  // Item 3: when the employer acknowledged that the SSN on file is wrong,
  // preselect the employer's answer ("use_reported") unless staff change it.
  const defaultSsnChoice: "keep_actual" | "use_reported" =
    d?.employerAcknowledgment && !isReportedSsnOtherWorker ? "use_reported" : "keep_actual";
  const effectiveSsnChoice = isReportedSsnOtherWorker ? "keep_actual" : (ssnChoice ?? defaultSsnChoice);

  const confirmSsn = useMutation({
    mutationFn: async () => {
      const url = `${REVIEW_ITEMS_KEY}/${encodeURIComponent(id)}/confirm-ssn`;
      if (effectiveSsnChoice === "use_reported" && ssnFile) {
        const form = new FormData();
        form.append("reportedIdRowId", effectiveSsnRow);
        form.append("choice", effectiveSsnChoice);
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
        choice: effectiveSsnChoice,
        note: ssnNote || undefined,
      });
    },
    onSuccess: () => {
      setSsnNote("");
      setSsnFile(null);
      done("SSN confirmed");
    },
    onError: fail("SSN not confirmed"),
  });

  const ssnDiffers =
    !!d?.worker?.ssnLast4 && !!d?.uploaded.ssnLast4 && d.worker.ssnLast4 !== d.uploaded.ssnLast4;
  const nameDiffers =
    !!d?.worker?.name && !!d?.uploaded.name && d.worker.name.toLowerCase() !== d.uploaded.name.toLowerCase();

  // When Confirm SSN is the primary guided action, secondary actions collapse cleanly unless opened.
  const hasSecondaryActions = !!(
    d &&
    open &&
    (d.actions.confirm || d.actions.notSamePerson || d.candidates.length > 0 || d.heldRow || d.actions.recordMerge)
  );
  const collapseSecondary = !!(d && open && d.actions.confirmSsn && !d.heldRow);

  return (
    <>
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            data-testid="link-back-to-list"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Identity Review
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            {activeNav && (
              <div className="flex items-center gap-1.5" data-testid="review-queue-nav">
                <span className="text-xs text-muted-foreground tabular-nums px-1" data-testid="text-queue-position">
                  {activeNav.position} of {activeNav.total}
                </span>
                {activeNav.prevId ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link
                      href={`/workers/identity-review/${activeNav.prevId}${queueSearch}`}
                      data-testid="button-review-prev"
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                    </Link>
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled data-testid="button-review-prev">
                    <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                  </Button>
                )}
                {activeNav.nextId ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link
                      href={`/workers/identity-review/${activeNav.nextId}${queueSearch}`}
                      data-testid="button-review-next"
                    >
                      Next <ChevronRight className="h-4 w-4 ml-1" />
                    </Link>
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled data-testid="button-review-next">
                    Next <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                )}
              </div>
            )}
            {d?.upload && (
              <Button size="sm" variant="outline" asChild>
                <Link href={d.upload.href} data-testid="link-upload">
                  Open {formatUploadMonth(d.uploadMonth)} upload <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {detail.isLoading ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </CardContent>
          </Card>
        ) : detail.isError || !d ? (
          <Card>
            <CardContent className="py-8 text-sm text-destructive" data-testid="text-item-error">
              {getApiErrorMessage(detail.error, "Could not load the review item.")}
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Case Summary & Side-by-Side Comparison Card */}
            <Card
              className={
                !open
                  ? "border-emerald-200 dark:border-emerald-900/60"
                  : d.employerWaiting
                    ? "border-l-4 border-l-destructive"
                    : "border-l-4 border-l-amber-500"
              }
            >
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {d.employerWaiting && (
                        <Badge variant="destructive" data-testid="badge-employer-waiting">
                          {EMPLOYER_WAITING_LABEL}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                      >
                        {getPlainIssueTag(d.scenario, d.scenarioLabel)}
                      </Badge>
                      <Badge variant={open ? "secondary" : "outline"} data-testid="badge-item-status">
                        {open ? "Open" : d.status === "withdrawn" ? "Withdrawn" : "Closed"}
                      </Badge>
                    </div>
                    <h1 className="text-lg font-semibold pt-0.5" data-testid="text-item-scenario">
                      {d.scenarioLabel}
                    </h1>
                    {d.reason && <p className="text-sm text-muted-foreground">{d.reason}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                      {d.employerName ?? "Unknown employer"}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      {d.upload ? `${formatUploadMonth(d.uploadMonth)} upload` : "Direct employer report"}
                      {d.rowIndex !== null ? ` · Row ${d.rowIndex + 1}` : ""}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> Open {d.daysOpen} day{d.daysOpen === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>

                {/* Side-by-side Uploaded vs. Worker on file */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border bg-muted/30 p-3.5 space-y-2" data-testid="text-uploaded">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Uploaded {d.rowIndex !== null ? `(Row ${d.rowIndex + 1})` : "(Direct report)"}
                    </p>
                    <div className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-sm">
                      <span className="text-muted-foreground">Name</span>
                      <span className={nameDiffers ? "font-semibold text-amber-900 dark:text-amber-200" : "font-medium"}>
                        {d.uploaded.name ? <PersonalText kind="name">{d.uploaded.name}</PersonalText> : "No name"}
                      </span>
                      <span className="text-muted-foreground">SSN</span>
                      <span
                        className={`font-mono ${
                          ssnDiffers
                            ? "font-semibold text-rose-700 bg-rose-50 dark:text-rose-200 dark:bg-rose-950/60 px-1.5 py-0.5 rounded w-fit border border-rose-200 dark:border-rose-800"
                            : ""
                        }`}
                      >
                        {d.uploaded.ssnLast4 ? (
                          <>***-**-<PersonalText kind="ssn">{d.uploaded.ssnLast4}</PersonalText></>
                        ) : (
                          "No SSN"
                        )}
                      </span>
                      <span className="text-muted-foreground">Birth date</span>
                      <span>
                        <PersonalText kind="dob">{formatDob(d.uploaded.dateOfBirth)}</PersonalText>
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border bg-card p-3.5 space-y-2" data-testid="text-went-to">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Went to (Worker on file)
                      </p>
                      {d.worker && (
                        <Link href={`/workers/${d.worker.id}`} className="text-xs font-medium text-primary hover:underline">
                          View profile →
                        </Link>
                      )}
                    </div>
                    {d.worker ? (
                      <div className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-sm">
                        <span className="text-muted-foreground">Name</span>
                        <span className="font-medium">
                          {d.worker.name ? <PersonalText kind="name">{d.worker.name}</PersonalText> : "Unnamed worker"}
                        </span>
                        <span className="text-muted-foreground">SSN</span>
                        <span className={`font-mono ${ssnDiffers ? "font-semibold bg-muted px-1.5 py-0.5 rounded w-fit" : ""}`}>
                          {d.worker.ssnLast4 ? (
                            <>***-**-<PersonalText kind="ssn">{d.worker.ssnLast4}</PersonalText></>
                          ) : (
                            "No SSN"
                          )}
                        </span>
                        <span className="text-muted-foreground">Birth date</span>
                        <span>
                          <PersonalText kind="dob">{formatDob(d.worker.birthDate)}</PersonalText>
                        </span>
                        <span className="text-muted-foreground">Sirius ID</span>
                        <span className="font-mono text-xs">
                          {d.worker.siriusId ? <PersonalText kind="identifier">{d.worker.siriusId}</PersonalText> : "none"}
                        </span>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {d.heldRow ? "Not posted yet: the employer is waiting for this decision." : "No worker"}
                      </p>
                    )}
                  </div>
                </div>

                {/* Evidence strips */}
                {d.employerAcknowledgment && (
                  <div
                    className="rounded-lg border border-blue-200/80 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/30 p-4 text-sm space-y-2.5"
                    data-testid="text-employer-acknowledgment"
                  >
                    <p className="leading-relaxed">
                      <strong>Employer's statement:</strong>{" "}
                      {d.employerAcknowledgment.userName ||
                        d.employerAcknowledgment.userEmail ||
                        d.employerAcknowledgment.userId ||
                        "employer user"}
                      {d.employerAcknowledgment.userEmail &&
                      d.employerAcknowledgment.userName &&
                      d.employerAcknowledgment.userName !== d.employerAcknowledgment.userEmail
                        ? ` (${d.employerAcknowledgment.userEmail})`
                        : ""}{" "}
                      said on {formatInstant(d.employerAcknowledgment.acknowledgedAt)} that the SSN on file
                      {d.worker?.ssnLast4 ? (
                        <>
                          {" (ending "}
                          <PersonalText kind="ssn">{d.worker.ssnLast4}</PersonalText>
                          {")"}
                        </>
                      ) : null}{" "}
                      is wrong and the SSN in their upload
                      {d.uploaded.ssnLast4 ? (
                        <>
                          {" (ending "}
                          <PersonalText kind="ssn">{d.uploaded.ssnLast4}</PersonalText>
                          {")"}
                        </>
                      ) : null}{" "}
                      is the correct one.
                      {typeof d.employerEarlierUploadCount === "number" && (
                        <>
                          {" "}
                          This employer has reported this worker in {d.employerEarlierUploadCount} earlier{" "}
                          {d.employerEarlierUploadCount === 1 ? "upload" : "uploads"}.
                        </>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Nothing has changed on the worker yet. The hours posted to this worker and the reported SSN is saved as unconfirmed until you decide.
                    </p>
                    {d.worker?.ssnLast4 && d.uploaded.ssnLast4 && (
                      <div
                        className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono"
                        data-testid="text-ssn-side-by-side"
                      >
                        <span className="inline-flex items-center gap-1.5 rounded border bg-background px-2.5 py-1">
                          <span className="font-sans text-muted-foreground">SSN on file: ending</span>
                          <PersonalText kind="ssn">
                            {d.worker.ssnLast4}
                          </PersonalText>
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded border border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/40 px-2.5 py-1">
                          <span className="font-sans text-muted-foreground">Employer reports: ending</span>
                          <PersonalText kind="ssn">
                            {d.uploaded.ssnLast4}
                          </PersonalText>
                        </span>
                        {d.worker.ssnLast4.length === 4 && d.uploaded.ssnLast4.length === 4 && (() => {
                          const diffs: number[] = [];
                          for (let i = 0; i < 4; i++) {
                            if (d.worker!.ssnLast4![i] !== d.uploaded.ssnLast4![i]) diffs.push(i + 1);
                          }
                          if (diffs.length === 0) return null;
                          return (
                            <span className="font-sans text-muted-foreground" data-testid="text-ssn-diff-position">
                              Differs at last-4 digit position{diffs.length === 1 ? "" : "s"} {diffs.join(" & ")}
                            </span>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {typeof d.documentAttached === "boolean" && (
                  <div
                    className="rounded-lg border bg-muted/25 px-3.5 py-2.5 text-xs flex items-center gap-2"
                    data-testid="text-ssn-document-status"
                  >
                    {d.documentAttached ? (
                      <>
                        <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>Document provided by the employer (attached to this worker's Files tab).</span>
                      </>
                    ) : (
                      <>
                        <FileX2 className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="text-muted-foreground">No SSN document was provided by the employer.</span>
                      </>
                    )}
                  </div>
                )}

                {!open && (
                  <div
                    className="rounded-lg border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20 p-3.5 space-y-1"
                    data-testid="text-resolution"
                  >
                    <div className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Decision
                    </div>
                    <p className="text-sm font-medium">
                      {d.employerAcknowledgment && d.decision === "ssn_use_reported"
                        ? "Employer said the SSN on file was wrong. Staff agreed"
                        : d.employerAcknowledgment && d.decision === "ssn_keep_actual"
                          ? "Employer said the SSN on file was wrong. Staff disagreed"
                          : d.decisionLabel ?? d.status}
                      {" · "}
                      {d.resolvedByEmail ?? "System"} · {formatInstant(d.resolvedAt)}
                    </p>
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

            {/* Primary Guided Action: Confirm correct SSN */}
            {open && d.actions.confirmSsn && (
              <Card>
                <CardContent className="p-5 space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-primary" />
                      <h2 className="text-base font-semibold">Confirm correct SSN</h2>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {isReportedSsnOtherWorker
                        ? "The reported SSN belongs to another worker. Confirm the SSN on file is right to mark the reported SSN as incorrectly reported on this worker (keeping the other worker's SSN), or merge the two workers below if they are the same person."
                        : d.scenario === "B"
                          ? "Choose whether the worker's SSN changed (optionally attaching an SSN document) or the SSN on file is right."
                          : "Pick which SSN is right. The other is kept on the worker as an incorrectly reported SSN."}
                    </p>
                  </div>

                  {d.reportedSsns.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-medium text-muted-foreground">Reported SSN:</span>
                      {d.reportedSsns.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSsnRow(r.id)}
                          data-testid={`radio-reported-${r.id}`}
                          className={`rounded-full px-3 py-1 font-mono border transition-colors ${
                            effectiveSsnRow === r.id
                              ? "bg-foreground text-background border-foreground"
                              : "bg-background text-muted-foreground border-border hover:bg-muted"
                          }`}
                        >
                          Ending <PersonalText kind="ssn">{r.last4}</PersonalText>
                          {r.matchesUpload ? " (this upload)" : ""}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label
                      className={`block rounded-lg border p-3.5 cursor-pointer transition-colors ${
                        effectiveSsnChoice === "keep_actual"
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="ssn-choice"
                          checked={effectiveSsnChoice === "keep_actual"}
                          onChange={() => setSsnChoice("keep_actual")}
                          data-testid="radio-keep-actual"
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          {d.employerAcknowledgment ? (
                            <p className="text-sm font-semibold">
                              Employer is wrong: keep the SSN ending{" "}
                              {d.worker?.ssnLast4 ? <PersonalText kind="ssn">{d.worker.ssnLast4}</PersonalText> : "on file"}.
                              {" "}The reported one is kept as incorrectly reported.
                            </p>
                          ) : (
                            <>
                              <p className="text-sm font-semibold">
                                The SSN on file is right
                                {d.worker?.ssnLast4 ? (
                                  <>
                                    {" (ending "}
                                    <PersonalText kind="ssn">{d.worker.ssnLast4}</PersonalText>
                                    {")"}
                                  </>
                                ) : null}
                              </p>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                Marks the reported SSN
                                {selectedReported ? (
                                  <>
                                    {" (ending "}
                                    <PersonalText kind="ssn">{selectedReported.last4}</PersonalText>
                                    {")"}
                                  </>
                                ) : null}{" "}
                                as incorrectly reported and closes this review item.
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    </label>

                    {!isReportedSsnOtherWorker && (
                      <label
                        className={`block rounded-lg border p-3.5 cursor-pointer transition-colors ${
                          effectiveSsnChoice === "use_reported"
                            ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                            : "border-border hover:bg-muted/30"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="radio"
                            name="ssn-choice"
                            checked={effectiveSsnChoice === "use_reported"}
                            onChange={() => setSsnChoice("use_reported")}
                            data-testid="radio-use-reported"
                            className="mt-1"
                          />
                          <div className="space-y-1">
                            {d.employerAcknowledgment ? (
                              <p className="text-sm font-semibold">
                                Employer is right: change the SSN to the one ending{" "}
                                {selectedReported ? (
                                  <PersonalText kind="ssn">{selectedReported.last4}</PersonalText>
                                ) : d.uploaded.ssnLast4 ? (
                                  <PersonalText kind="ssn">{d.uploaded.ssnLast4}</PersonalText>
                                ) : (
                                  "reported"
                                )}
                                . The old one
                                {d.worker?.ssnLast4 ? (
                                  <>
                                    {" (ending "}
                                    <PersonalText kind="ssn">{d.worker.ssnLast4}</PersonalText>
                                    {")"}
                                  </>
                                ) : null}{" "}
                                is kept as incorrectly reported.
                              </p>
                            ) : (
                              <>
                                <p className="text-sm font-semibold">
                                  {d.scenario === "B" ? "SSN changed (use the reported SSN)" : "The reported SSN"}
                                  {selectedReported ? (
                                    <>
                                      {" (ending "}
                                      <PersonalText kind="ssn">{selectedReported.last4}</PersonalText>
                                      {")"}
                                    </>
                                  ) : null}
                                </p>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                  Updates the worker's primary SSN to the reported SSN and preserves the previous SSN in history.
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      </label>
                    )}
                  </div>

                  {!isReportedSsnOtherWorker && effectiveSsnChoice === "use_reported" && (
                    <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <Label htmlFor="ssn-document" className="text-xs font-medium flex items-center gap-1.5">
                          <FileUp className="h-3.5 w-3.5 text-muted-foreground" /> SSN document (optional)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Attach an SSN card or SSA letter to record a documented change and keep the old SSN as Previous SSN.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Input
                          id="ssn-document"
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="h-8 max-w-xs text-xs bg-background"
                          data-testid="input-confirm-ssn-file"
                          onChange={(e) => setSsnFile(e.target.files?.[0] ?? null)}
                        />
                        {ssnFile && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setSsnFile(null)}
                            data-testid="button-clear-ssn-file"
                          >
                            Remove file
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="ssn-note" className="text-xs text-muted-foreground">
                      Note (optional)
                    </Label>
                    <Textarea
                      id="ssn-note"
                      value={ssnNote}
                      onChange={(e) => setSsnNote(e.target.value)}
                      maxLength={2000}
                      rows={2}
                      placeholder="Record verification details (optional)…"
                      data-testid="input-ssn-note"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                    {hasSecondaryActions ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="px-0 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowOtherActions((prev) => !prev)}
                        data-testid="toggle-other-case-actions"
                      >
                        {showOtherActions ? (
                          <ChevronUp className="mr-1 h-4 w-4" />
                        ) : (
                          <ChevronDown className="mr-1 h-4 w-4" />
                        )}
                        Other actions & matching workers ({d.candidates.length})
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button
                      disabled={!effectiveSsnRow || confirmSsn.isPending}
                      onClick={() => confirmSsn.mutate()}
                      data-testid="button-confirm-ssn"
                    >
                      {confirmSsn.isPending ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="mr-1.5 h-4 w-4" />
                      )}
                      Confirm correct SSN
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Secondary / Primary-when-no-Confirm-SSN sections */}
            {open && (!collapseSecondary || showOtherActions) && (
              <>
                {(d.actions.confirm || d.actions.notSamePerson) && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">Decide</CardTitle>
                      <CardDescription>
                        Confirm keeps what the upload did. Not the same person moves this row's hours to a new worker and records the two as different people.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-2">
                      {d.actions.confirm && (
                        <Button onClick={() => { setNote(""); setPending({ kind: "confirm" }); }} data-testid="button-confirm">
                          <CheckCircle2 className="mr-1.5 h-4 w-4" /> Confirm
                        </Button>
                      )}
                      {d.actions.notSamePerson && (
                        <Button
                          variant="outline"
                          onClick={() => setMove({ target: { newWorker: true }, notSamePerson: true })}
                          data-testid="button-not-same-person"
                        >
                          <XCircle className="mr-1.5 h-4 w-4" /> Not the same person
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                )}

                {(d.candidates.length > 0 || d.heldRow || d.actions.recordMerge) && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">
                        {d.heldRow ? "Resolve for the employer" : "Other matching workers"}
                      </CardTitle>
                      <CardDescription>
                        {d.heldRow
                          ? "Decide which worker this row is. The decision is written into the employer's upload, so they can submit it."
                          : "Workers that match the uploaded row now, strongest first."}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {d.actions.resolveUpload === false && d.heldRow && (
                        <p className="text-sm text-destructive" data-testid="text-row-gone">
                          The upload was checked again and this row is no longer in its results. Ask the employer to re-run Verify Workers.
                        </p>
                      )}
                      {d.candidates.length === 0 && (
                        <p className="text-sm text-muted-foreground" data-testid="text-no-candidates">
                          No existing worker matches this row now.
                        </p>
                      )}
                      {d.candidates.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 bg-background"
                          data-testid={`candidate-${c.id}`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <WorkerIdentity worker={c} />
                              <Badge variant={c.level === "strong" ? "secondary" : "outline"} className="text-[11px] font-normal">
                                {c.level} match
                              </Badge>
                            </div>
                            <ul className="list-disc pl-4 text-xs text-muted-foreground">
                              {c.reasons.map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {d.actions.resolveUpload && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setNote("");
                                    setPending({ kind: "resolve", decision: "use_existing", worker: c });
                                  }}
                                  data-testid={`button-use-existing-${c.id}`}
                                >
                                  <UserCheck className="mr-1.5 h-4 w-4" />{" "}
                                  {d.incorrectlyReportedMismatchWorkerId === c.id ? "Same person (attach & record alias)" : "Use this worker"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setNote("");
                                    setPending({ kind: "resolve", decision: "ssn_changed", worker: c });
                                  }}
                                  data-testid={`button-ssn-changed-${c.id}`}
                                >
                                  SSN changed
                                </Button>
                              </>
                            )}
                            {d.actions.moveHours && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setMove({ target: { workerId: c.id, name: c.name }, notSamePerson: false })}
                                data-testid={`button-move-${c.id}`}
                              >
                                <ArrowRightLeft className="mr-1.5 h-4 w-4" /> Move these hours to this worker
                              </Button>
                            )}
                            {d.actions.merge && d.worker && (
                              <Button size="sm" variant="outline" asChild data-testid={`button-merge-${c.id}`}>
                                <Link href={workerMergeUrl(c.id, d.worker.id)}>
                                  <GitMerge className="mr-1.5 h-4 w-4" /> Merge workers
                                </Link>
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                      {d.actions.resolveCreateNew && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setNote("");
                            setPending({ kind: "resolve", decision: "create_new", worker: null });
                          }}
                          data-testid="button-accept-new"
                        >
                          <UserPlus className="mr-1.5 h-4 w-4" />{" "}
                          {d.incorrectlyReportedMismatchWorkerId
                            ? "Different person (create new worker & remove Incorrectly reported SSN)"
                            : "Accept as a new worker"}
                        </Button>
                      )}
                      {d.actions.recordMerge && (
                        <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
                          Already merged this worker with another in the merge wizard?
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setNote("");
                              setPending({ kind: "merged" });
                            }}
                            data-testid="button-record-merge"
                          >
                            Record the merge
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </>
        )}
      </main>

      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "confirm"
                ? "Confirm this decision?"
                : pending?.kind === "merged"
                  ? "Record the merge?"
                  : pending
                    ? RESOLVE_TITLES[pending.decision]
                    : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "confirm" && "The upload's decision stands and the item closes."}
              {pending?.kind === "merged" && "The item closes as merged. This only works after the merge wizard has merged this worker."}
              {pending?.kind === "resolve" &&
                (pending.worker
                  ? `The row is decided as ${pending.worker.name ?? "this worker"} in the employer's upload.`
                  : "The row will create a new worker when the employer's upload is processed.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="action-note">Note (optional)</Label>
            <Textarea
              id="action-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              data-testid="input-action-note"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-action">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={act.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (pending) act.mutate(pending);
              }}
              data-testid="button-submit-action"
            >
              {act.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {move && (
        <ComponentSlot
          name="worker-identity-review.move-hours"
          props={{
            itemId: id,
            target: move.target,
            notSamePerson: move.notSamePerson,
            onClose: () => setMove(null),
            onDone: () => done(move.notSamePerson ? "Hours moved to a new worker" : "Hours moved"),
          }}
        />
      )}
    </>
  );
}
