import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "@/lib/date-format";
import { ChevronLeft, ChevronRight, GitMerge, Loader2, Trash2, Users, XCircle } from "lucide-react";
import {
  DUPLICATE_CANDIDATE_LEVELS,
  DUPLICATE_LEVEL_LABELS,
  type DuplicateCandidateLevel,
  type DuplicatePairListResponse,
  type DuplicatePairRow,
  type DuplicatePairWorker,
  type S1LeftoverListResponse,
  type S1LeftoverWorker,
} from "../../../shared/worker-duplicates";
import { WORKER_MERGE_PERMISSION, workerMergeUrl } from "../../../../worker.merge/shared/worker-merge";
import { formatYmd, isValidYmd } from "@shared/utils/date";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const PAGE_SIZE = 50;
const PAIRS_KEY = "/api/worker-duplicates/pairs";
const LEFTOVERS_KEY = "/api/worker-duplicates/s1-leftovers";

function formatInstant(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : format(d, "MMM d, yyyy h:mm a");
}

function formatDob(value: string | null): string {
  if (!value) return "—";
  return isValidYmd(value) ? formatYmd(value, "short") : value;
}

const LEVEL_BADGE: Record<DuplicateCandidateLevel, "destructive" | "default" | "secondary"> = {
  same_worker: "destructive",
  strong: "default",
  medium: "secondary",
};

function formatHoursSummary(count: number, first: string | null, last: string | null): string {
  if (count === 0) return "0 records";
  const label = `${count} ${count === 1 ? "record" : "records"}`;
  if (!first || !last) return label;
  return first === last ? `${label} (${first})` : `${label} (${first} to ${last})`;
}

function formatBenefitSummary(count: number, last: string | null): string {
  if (count === 0) return "0 records";
  const label = `${count} ${count === 1 ? "record" : "records"}`;
  return last ? `${label} (latest ${last})` : label;
}

function WorkerCell({ worker, testId }: { worker: DuplicatePairWorker; testId: string }) {
  if (!worker.exists) {
    return <span className="text-sm text-muted-foreground" data-testid={testId}>Worker no longer exists</span>;
  }
  return (
    <div className="space-y-0.5 text-sm" data-testid={testId}>
      <Link href={`/workers/${worker.id}`} className="font-medium text-primary hover:underline">
        {worker.name || "Unnamed worker"}
      </Link>
      <div className="text-xs text-muted-foreground">
        Sirius ID {worker.siriusId ?? "none"} · SSN {worker.ssnLast4 ? `ends ${worker.ssnLast4}` : "none"} · DOB {formatDob(worker.birthDate)}
      </div>
      <div className="text-xs text-muted-foreground" data-testid={`${testId}-counts`}>
        Hours: {formatHoursSummary(worker.hoursRows, worker.firstHoursMonth, worker.lastHoursMonth)}
        {" · "}
        Benefits: {formatBenefitSummary(worker.benefitRows, worker.lastBenefitMonth)}
      </div>
    </div>
  );
}

function PairsSection() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [level, setLevel] = useState<DuplicateCandidateLevel | null>(null);
  const [dismissing, setDismissing] = useState<DuplicatePairRow | null>(null);
  const [note, setNote] = useState("");

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (level) params.set("level", level);
  const url = `${PAIRS_KEY}?${params}`;
  const pairs = useQuery<DuplicatePairListResponse>({
    queryKey: [PAIRS_KEY, { page, level }],
    queryFn: () => apiRequest("GET", url),
    refetchOnMount: "always",
  });

  const notDuplicate = useMutation({
    mutationFn: (input: { id: string; note: string }) =>
      apiRequest("POST", `${PAIRS_KEY}/${encodeURIComponent(input.id)}/not-duplicate`, { note: input.note || undefined }),
    onSuccess: () => {
      toast({ title: "Recorded as not a duplicate", description: "This pair will not be suggested again." });
      setDismissing(null);
      setNote("");
      queryClient.invalidateQueries({ queryKey: [PAIRS_KEY] });
    },
    onError: (error) => {
      toast({ title: "Not recorded", description: getApiErrorMessage(error, "Please try again."), variant: "destructive" });
      queryClient.invalidateQueries({ queryKey: [PAIRS_KEY] });
    },
  });

  const data = pairs.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Possible duplicate pairs</CardTitle>
        <CardDescription data-testid="text-last-scan">
          {data
            ? data.scan.lastScanCompletedAt
              ? `Found by the nightly scan. Last completed scan: ${formatInstant(data.scan.lastScanCompletedAt)}.`
              : "No nightly scan has finished yet, so no pairs have been found."
            : "Pairs found by the nightly scan."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {pairs.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading pairs…</div>
        ) : pairs.isError || !data ? (
          <div className="text-sm text-destructive" data-testid="text-pairs-error">{getApiErrorMessage(pairs.error, "Could not load possible duplicate workers.")}</div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2" data-testid="filter-levels">
              <Button size="sm" variant={level === null ? "default" : "outline"} onClick={() => { setLevel(null); setPage(1); }} data-testid="filter-level-all">
                All open ({DUPLICATE_CANDIDATE_LEVELS.reduce((n, l) => n + data.countsByLevel[l], 0)})
              </Button>
              {DUPLICATE_CANDIDATE_LEVELS.map((l) => (
                <Button key={l} size="sm" variant={level === l ? "default" : "outline"} onClick={() => { setLevel(l); setPage(1); }} data-testid={`filter-level-${l}`}>
                  {DUPLICATE_LEVEL_LABELS[l]} ({data.countsByLevel[l]})
                </Button>
              ))}
            </div>
            {!data.canAct && (
              <p className="text-sm text-muted-foreground" data-testid="text-view-only">
                You can review these pairs. Merging or recording a pair as not a duplicate needs the worker.merge permission.
              </p>
            )}
            {data.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-pairs">No open pairs.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Level</TableHead>
                    <TableHead>Worker 1</TableHead>
                    <TableHead>Worker 2</TableHead>
                    <TableHead>Why they match</TableHead>
                    <TableHead className="w-32">First seen</TableHead>
                    {data.canAct && <TableHead className="w-48 text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((row) => {
                    const mergeable = row.workerA.exists && row.workerB.exists;
                    return (
                      <TableRow key={row.id} data-testid={`row-pair-${row.id}`}>
                        <TableCell className="align-top">
                          <Badge variant={LEVEL_BADGE[row.level]}>{DUPLICATE_LEVEL_LABELS[row.level]}</Badge>
                          {row.noLongerMatches && (
                            <div className="mt-1 text-xs text-muted-foreground">Not found by the last scan</div>
                          )}
                        </TableCell>
                        <TableCell className="align-top"><WorkerCell worker={row.workerA} testId={`text-worker-a-${row.id}`} /></TableCell>
                        <TableCell className="align-top"><WorkerCell worker={row.workerB} testId={`text-worker-b-${row.id}`} /></TableCell>
                        <TableCell className="align-top">
                          <ul className="list-disc space-y-0.5 pl-4 text-sm">
                            {row.reasons.map((r, i) => <li key={i}>{r}</li>)}
                          </ul>
                        </TableCell>
                        <TableCell className="align-top text-sm">{formatInstant(row.firstSeen)}</TableCell>
                        {data.canAct && (
                          <TableCell className="align-top">
                            <div className="flex justify-end gap-2">
                              {mergeable ? (
                                <Button size="sm" asChild data-testid={`button-merge-${row.id}`}>
                                  <Link href={workerMergeUrl(row.workerA.id, row.workerB.id)}><GitMerge className="mr-1 h-4 w-4" />Merge</Link>
                                </Button>
                              ) : (
                                <Button size="sm" disabled data-testid={`button-merge-${row.id}`}><GitMerge className="mr-1 h-4 w-4" />Merge</Button>
                              )}
                              <Button size="sm" variant="outline" disabled={!mergeable} onClick={() => { setDismissing(row); setNote(""); }} data-testid={`button-not-duplicate-${row.id}`}>
                                <XCircle className="mr-1 h-4 w-4" />Not a duplicate
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            {data.total > data.pageSize && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Page {page} of {totalPages} · {data.total} pairs</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="button-prev-page"><ChevronLeft className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)} data-testid="button-next-page"><ChevronRight className="h-4 w-4" /></Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>

      <AlertDialog open={!!dismissing} onOpenChange={(open) => { if (!open) setDismissing(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Record as not a duplicate?</AlertDialogTitle>
            <AlertDialogDescription>
              {dismissing ? `${dismissing.workerA.name ?? "Worker 1"} and ${dismissing.workerB.name ?? "Worker 2"} will be recorded as different people. The pair closes and will not be suggested again.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="not-duplicate-note">Note (optional)</Label>
            <Textarea id="not-duplicate-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="input-not-duplicate-note" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-not-duplicate">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={notDuplicate.isPending}
              onClick={(e) => { e.preventDefault(); if (dismissing) notDuplicate.mutate({ id: dismissing.id, note }); }}
              data-testid="button-confirm-not-duplicate"
            >
              {notDuplicate.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Not a duplicate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function LeftoversSection() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleting, setDeleting] = useState<S1LeftoverWorker | null>(null);
  const leftovers = useQuery<S1LeftoverListResponse>({
    queryKey: [LEFTOVERS_KEY],
    queryFn: () => apiRequest("GET", LEFTOVERS_KEY),
  });
  const remove = useMutation({
    mutationFn: (workerId: string) => apiRequest("DELETE", `${LEFTOVERS_KEY}/${encodeURIComponent(workerId)}`),
    onSuccess: () => {
      toast({ title: "Worker deleted" });
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: [LEFTOVERS_KEY] });
      queryClient.invalidateQueries({ queryKey: [PAIRS_KEY] });
    },
    onError: (error) => {
      toast({ title: "Not deleted", description: getApiErrorMessage(error, "Please try again."), variant: "destructive" });
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: [LEFTOVERS_KEY] });
    },
  });
  const data = leftovers.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Empty leftover from S1</CardTitle>
        <CardDescription>
          Workers whose S1 record was deleted and that have no hours, benefit elections or ledger accounts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {leftovers.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : leftovers.isError || !data ? (
          <div className="text-sm text-destructive" data-testid="text-leftovers-error">{getApiErrorMessage(leftovers.error, "Could not load S1 leftovers.")}</div>
        ) : !data.available ? (
          <p className="text-sm text-muted-foreground" data-testid="text-leftovers-unavailable">This database has no S1 identity map, so there are no S1 leftovers to list.</p>
        ) : data.rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-leftovers">No empty S1 leftovers.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Worker</TableHead>
                <TableHead>Sirius ID</TableHead>
                <TableHead>DOB</TableHead>
                <TableHead>S1 record</TableHead>
                <TableHead>Deletion recorded</TableHead>
                {data.canAct && <TableHead className="w-28 text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((w) => (
                <TableRow key={w.workerId} data-testid={`row-leftover-${w.workerId}`}>
                  <TableCell>
                    <Link href={`/workers/${w.workerId}`} className="font-medium text-primary hover:underline">{w.name || "Unnamed worker"}</Link>
                  </TableCell>
                  <TableCell>{w.siriusId ?? "—"}</TableCell>
                  <TableCell>{formatDob(w.birthDate)}</TableCell>
                  <TableCell>{w.s1Ids.join(", ")}</TableCell>
                  <TableCell>{w.s1DeletedAt ? formatInstant(w.s1DeletedAt) : "Missing from S1 staging"}</TableCell>
                  {data.canAct && (
                    <TableCell className="text-right">
                      <Button size="sm" variant="destructive" onClick={() => setDeleting(w)} data-testid={`button-delete-leftover-${w.workerId}`}>
                        <Trash2 className="mr-1 h-4 w-4" />Delete
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this worker?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${deleting.name ?? "This worker"} and their contact record will be permanently deleted. Before deleting, every record type that can name a worker is checked again; if anything is attached, nothing is deleted.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-leftover">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => { e.preventDefault(); if (deleting) remove.mutate(deleting.workerId); }}
              data-testid="button-confirm-delete-leftover"
            >
              {remove.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default function WorkerPossibleDuplicates() {
  const { hasPermission } = useAuth();
  const canMerge = hasPermission(WORKER_MERGE_PERMISSION);

  return (
    <>
      <PageHeader
        title="Possible Duplicate Workers"
        icon={<Users className="h-4 w-4 text-primary-foreground" />}
        actions={
          canMerge ? (
            <Button asChild size="sm" data-testid="button-merge-duplicate-adhoc">
              <Link href={workerMergeUrl()}>
                <GitMerge className="mr-1 h-4 w-4" />
                Merge duplicate workers
              </Link>
            </Button>
          ) : undefined
        }
      />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <PairsSection />
        <LeftoversSection />
      </main>
    </>
  );
}
