import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "@/lib/date-format";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  GitMerge,
  HeartPulse,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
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
import { Card, CardContent } from "@/components/ui/card";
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

function formatHoursRange(first: string | null, last: string | null): string | null {
  if (!first || !last) return null;
  return first === last ? first : `${first}–${last}`;
}

function levelBorder(level: DuplicateCandidateLevel): string {
  if (level === "same_worker") return "border-l-4 border-l-destructive";
  if (level === "strong") return "border-l-4 border-l-amber-500";
  return "border-l-4 border-l-border";
}

function WorkerPanel({
  worker,
  other,
  recommendedKeeper,
  testId,
}: {
  worker: DuplicatePairWorker;
  other: DuplicatePairWorker;
  recommendedKeeper: boolean;
  testId: string;
}) {
  if (!worker.exists) {
    return (
      <div className="rounded-lg border bg-muted/20 p-3.5 text-sm text-muted-foreground" data-testid={testId}>
        Worker no longer exists
      </div>
    );
  }

  const ssnSame = !!worker.ssnLast4 && !!other.ssnLast4 && worker.ssnLast4 === other.ssnLast4;
  const ssnDiffers = !!worker.ssnLast4 && !!other.ssnLast4 && worker.ssnLast4 !== other.ssnLast4;
  const hoursRange = formatHoursRange(worker.firstHoursMonth, worker.lastHoursMonth);

  return (
    <div
      className={`rounded-lg border p-3.5 space-y-2 ${
        recommendedKeeper
          ? "bg-emerald-50/35 border-emerald-200/80 dark:bg-emerald-950/20 dark:border-emerald-900/60"
          : "bg-muted/25"
      }`}
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/workers/${worker.id}`} className="text-sm font-semibold text-primary hover:underline">
              {worker.name ? <PersonalText kind="name">{worker.name}</PersonalText> : "Unnamed worker"}
            </Link>
            {recommendedKeeper && (
              <Badge
                variant="outline"
                className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 font-medium"
              >
                More history
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Sirius #{worker.siriusId ? <PersonalText kind="identifier">{worker.siriusId}</PersonalText> : "none"}
            {" · "}
            DOB <PersonalText kind="dob">{formatDob(worker.birthDate)}</PersonalText>
          </p>
        </div>

        {worker.ssnLast4 ? (
          <span
            className={`font-mono text-xs px-2 py-0.5 rounded shrink-0 ${
              ssnSame
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800 font-semibold"
                : ssnDiffers
                  ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800 font-semibold"
                  : "bg-background border text-foreground"
            }`}
          >
            ***-**-<PersonalText kind="ssn">{worker.ssnLast4}</PersonalText>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground italic">No SSN</span>
        )}
      </div>

      <div
        className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-1.5 border-t"
        data-testid={`${testId}-counts`}
      >
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" />
          <strong className="text-foreground">{worker.hoursRows}</strong> hrs{" "}
          {worker.hoursRows === 1 ? "record" : "records"}
          {hoursRange ? ` (${hoursRange})` : ""}
        </span>
        <span className="inline-flex items-center gap-1">
          <HeartPulse className="h-3 w-3" />
          <strong className="text-foreground">{worker.benefitRows}</strong>{" "}
          {worker.benefitRows === 1 ? "benefit" : "benefits"}
          {worker.lastBenefitMonth ? ` (latest ${worker.lastBenefitMonth})` : ""}
        </span>
      </div>
    </div>
  );
}

function PairsSection() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [level, setLevel] = useState<DuplicateCandidateLevel | null>(null);
  const [search, setSearch] = useState("");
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
      apiRequest("POST", `${PAIRS_KEY}/${encodeURIComponent(input.id)}/not-duplicate`, {
        note: input.note || undefined,
      }),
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
  const allOpenTotal = data ? DUPLICATE_CANDIDATE_LEVELS.reduce((n, l) => n + data.countsByLevel[l], 0) : 0;

  const visibleRows = (data?.rows ?? []).filter((row) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const hay = `${row.workerA.name ?? ""} ${row.workerB.name ?? ""} ${row.workerA.siriusId ?? ""} ${row.workerB.siriusId ?? ""} ${row.reasons.join(" ")}`.toLowerCase();
    return hay.includes(q);
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight">Possible duplicate pairs</h2>
              <p className="text-sm text-muted-foreground" data-testid="text-last-scan">
                {data
                  ? data.scan.lastScanCompletedAt
                    ? `Found by the nightly scan. Last completed scan: ${formatInstant(data.scan.lastScanCompletedAt)}.`
                    : "No nightly scan has finished yet, so no pairs have been found."
                  : "Pairs found by the nightly scan."}
              </p>
            </div>
            {data && (
              <Badge variant="secondary" className="font-normal">
                {allOpenTotal} open {allOpenTotal === 1 ? "pair" : "pairs"}
              </Badge>
            )}
          </div>

          {data && (
            <div className="space-y-3 pt-1">
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by worker name, Sirius ID, or match reason…"
                  className="pl-9 h-9"
                  data-testid="input-duplicates-search"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2" data-testid="filter-levels">
                <button
                  type="button"
                  onClick={() => {
                    setLevel(null);
                    setPage(1);
                  }}
                  data-testid="filter-level-all"
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                    level === null
                      ? "bg-foreground text-background border-foreground"
                      : "bg-background text-muted-foreground border-border hover:bg-muted"
                  }`}
                >
                  All open ({allOpenTotal})
                </button>
                {DUPLICATE_CANDIDATE_LEVELS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => {
                      setLevel(l);
                      setPage(1);
                    }}
                    data-testid={`filter-level-${l}`}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                      level === l
                        ? "bg-foreground text-background border-foreground"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {DUPLICATE_LEVEL_LABELS[l]} ({data.countsByLevel[l]})
                  </button>
                ))}
              </div>

              {!data.canAct && (
                <p className="text-sm text-muted-foreground" data-testid="text-view-only">
                  You can review these pairs. Merging or recording a pair as not a duplicate needs the worker.merge permission.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {pairs.isLoading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading pairs…
          </CardContent>
        </Card>
      ) : pairs.isError || !data ? (
        <Card>
          <CardContent className="py-8 text-sm text-destructive" data-testid="text-pairs-error">
            {getApiErrorMessage(pairs.error, "Could not load possible duplicate workers.")}
          </CardContent>
        </Card>
      ) : data.rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground" data-testid="text-no-pairs">
            No open pairs.
          </CardContent>
        </Card>
      ) : visibleRows.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No open pairs match your search.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {visibleRows.map((row) => {
            const mergeable = row.workerA.exists && row.workerB.exists;
            const aHasMore = row.workerA.hoursRows >= row.workerB.hoursRows;
            const keepId = aHasMore ? row.workerA.id : row.workerB.id;
            const removeId = aHasMore ? row.workerB.id : row.workerA.id;

            return (
              <Card
                key={row.id}
                data-testid={`row-pair-${row.id}`}
                className={`transition-colors hover:border-primary/40 ${levelBorder(row.level)}`}
              >
                <CardContent className="p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                          variant={row.level === "same_worker" ? "destructive" : "outline"}
                          className={
                            row.level === "strong"
                              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                              : row.level === "medium"
                                ? "bg-muted text-muted-foreground"
                                : undefined
                          }
                        >
                          {DUPLICATE_LEVEL_LABELS[row.level]}
                        </Badge>
                        {row.noLongerMatches && (
                          <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                            Not found by the last scan
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">First seen {formatInstant(row.firstSeen)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {row.reasons.map((r, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground"
                          >
                            <Sparkles className="h-3 w-3 text-muted-foreground" /> {r}
                          </span>
                        ))}
                      </div>
                    </div>

                    {data.canAct && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!mergeable}
                          onClick={() => {
                            setDismissing(row);
                            setNote("");
                          }}
                          data-testid={`button-not-duplicate-${row.id}`}
                        >
                          <XCircle className="mr-1.5 h-3.5 w-3.5" /> Not a duplicate
                        </Button>
                        {mergeable ? (
                          <Button size="sm" asChild data-testid={`button-merge-${row.id}`}>
                            <Link href={workerMergeUrl(keepId, removeId)}>
                              <GitMerge className="mr-1.5 h-3.5 w-3.5" /> Review & merge
                            </Link>
                          </Button>
                        ) : (
                          <Button size="sm" disabled data-testid={`button-merge-${row.id}`}>
                            <GitMerge className="mr-1.5 h-3.5 w-3.5" /> Review & merge
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <WorkerPanel
                      worker={row.workerA}
                      other={row.workerB}
                      recommendedKeeper={aHasMore && row.workerA.hoursRows > row.workerB.hoursRows}
                      testId={`text-worker-a-${row.id}`}
                    />
                    <WorkerPanel
                      worker={row.workerB}
                      other={row.workerA}
                      recommendedKeeper={!aHasMore && row.workerB.hoursRows > row.workerA.hoursRows}
                      testId={`text-worker-b-${row.id}`}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm pt-1">
          <span className="text-muted-foreground">
            Page {page} of {totalPages} · {data.total} pairs
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              data-testid="button-prev-page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              data-testid="button-next-page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={!!dismissing} onOpenChange={(open) => { if (!open) setDismissing(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Record as not a duplicate?</AlertDialogTitle>
            <AlertDialogDescription>
              {dismissing
                ? `${dismissing.workerA.name ?? "Worker 1"} and ${dismissing.workerB.name ?? "Worker 2"} will be recorded as different people. The pair closes and will not be suggested again.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="not-duplicate-note">Note (optional)</Label>
            <Textarea
              id="not-duplicate-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              data-testid="input-not-duplicate-note"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-not-duplicate">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={notDuplicate.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (dismissing) notDuplicate.mutate({ id: dismissing.id, note });
              }}
              data-testid="button-confirm-not-duplicate"
            >
              {notDuplicate.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Not a duplicate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LeftoversSection() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleting, setDeleting] = useState<S1LeftoverWorker | null>(null);
  const [expanded, setExpanded] = useState(false);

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
  const count = data?.rows.length ?? 0;

  return (
    <Card>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-muted/40 transition-colors rounded-xl"
        data-testid="toggle-s1-leftovers"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="text-sm font-semibold">
            Empty leftovers from S1{data?.available ? ` (${count})` : ""}
          </span>
          <span className="text-xs text-muted-foreground">
            Workers deleted in S1 with no hours, benefit elections, or ledger accounts
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <CardContent className="border-t pt-4">
          {leftovers.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : leftovers.isError || !data ? (
            <div className="text-sm text-destructive" data-testid="text-leftovers-error">
              {getApiErrorMessage(leftovers.error, "Could not load S1 leftovers.")}
            </div>
          ) : !data.available ? (
            <p className="text-sm text-muted-foreground" data-testid="text-leftovers-unavailable">
              This database has no S1 identity map, so there are no S1 leftovers to list.
            </p>
          ) : data.rows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground" data-testid="text-no-leftovers">
              No empty S1 leftovers.
            </p>
          ) : (
            <div className="divide-y">
              {data.rows.map((w) => (
                <div
                  key={w.workerId}
                  data-testid={`row-leftover-${w.workerId}`}
                  className="py-3 flex items-center justify-between gap-3 flex-wrap text-sm"
                >
                  <div className="space-y-0.5">
                    <Link href={`/workers/${w.workerId}`} className="font-medium text-primary hover:underline">
                      {w.name ? <PersonalText kind="name">{w.name}</PersonalText> : "Unnamed worker"}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      Sirius #{w.siriusId ? <PersonalText kind="identifier">{w.siriusId}</PersonalText> : "—"}
                      {" · "}
                      DOB <PersonalText kind="dob">{formatDob(w.birthDate)}</PersonalText>
                      {" · "}
                      S1 {w.s1Ids.join(", ")}
                      {" · "}
                      {w.s1DeletedAt ? formatInstant(w.s1DeletedAt) : "Missing from S1 staging"}
                    </p>
                  </div>
                  {data.canAct && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setDeleting(w)}
                      data-testid={`button-delete-leftover-${w.workerId}`}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this worker?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${deleting.name ?? "This worker"} and their contact record will be permanently deleted. Before deleting, every record type that can name a worker is checked again; if anything is attached, nothing is deleted.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-leftover">Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.workerId);
              }}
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
                <GitMerge className="mr-1.5 h-4 w-4" />
                Merge duplicate workers
              </Link>
            </Button>
          ) : undefined
        }
      />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <PairsSection />
        <LeftoversSection />
      </main>
    </>
  );
}
