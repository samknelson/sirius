import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  FileX2,
  Loader2,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import {
  EMPLOYER_SAYS_SSN_WRONG_REASON,
  EMPLOYER_WAITING_LABEL,
  buildIdentityReviewQueueSearch,
  parseIdentityReviewQueueParams,
  type IdentityReviewListItem,
  type IdentityReviewListResponse,
  type IdentityReviewQueueFilter,
  type IdentityReviewSort,
  type IdentityReviewStatusFilter,
} from "../../../shared/worker-identity-review";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import {
  REVIEW_ITEMS_KEY,
  formatDob,
  formatInstant,
  formatUploadMonth,
} from "../components/worker-identity-review/format";

const PAGE_SIZE = 50;

const STATUS_TABS: ReadonlyArray<{ id: IdentityReviewStatusFilter; label: string }> = [
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "withdrawn", label: "Withdrawn" },
  { id: "all", label: "All" },
];

function readInitialQueryParams() {
  if (typeof window === "undefined") {
    return parseIdentityReviewQueueParams("");
  }
  return parseIdentityReviewQueueParams(window.location.search);
}

function getPlainIssueTag(item: IdentityReviewListItem): string {
  if (item.scenario === "A") return "SSN mismatch";
  if (item.scenario === "B") return "SSN changed";
  if (item.scenario === "C") return "Invalid tax ID";
  if (item.scenario === "D") return "Name variation";
  if (item.scenario === "new_worker") return "Possible duplicate";
  return item.scenarioLabel;
}

function getUrgencyBorder(item: IdentityReviewListItem): string {
  if (item.status !== "open") return "border-l-4 border-l-emerald-500/70";
  if (item.employerWaiting) return "border-l-4 border-l-destructive";
  if (item.scenario === "A" || item.scenario === "B" || item.scenario === "C" || item.scenario === "new_worker") {
    return "border-l-4 border-l-amber-500";
  }
  return "border-l-4 border-l-border";
}

function closedDecisionSummary(item: IdentityReviewListItem): string {
  if (item.employerAcknowledgment && item.decision === "ssn_use_reported") {
    return "Employer said the SSN on file was wrong. Staff agreed";
  }
  if (item.employerAcknowledgment && item.decision === "ssn_keep_actual") {
    return "Employer said the SSN on file was wrong. Staff disagreed";
  }
  if (item.status === "withdrawn") return "Withdrawn";
  return item.decisionLabel ?? item.status;
}

/** Staff list of Worker Identity Review items (Open, Closed, Withdrawn, All). */
export default function WorkerIdentityReviewPage() {
  const initial = readInitialQueryParams();
  const [statusFilter, setStatusFilter] = useState<IdentityReviewStatusFilter>(initial.status);
  const [workerIdFilter, setWorkerIdFilter] = useState<string | null>(initial.workerId);
  const [filter, setFilter] = useState<IdentityReviewQueueFilter>(initial.filter);
  const [search, setSearch] = useState(initial.search);
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<IdentityReviewSort>(initial.sort);

  const effectiveSort: IdentityReviewSort = statusFilter === "open" ? sortBy : "urgent";
  const queueSearch = buildIdentityReviewQueueSearch({
    status: statusFilter,
    filter,
    search: search.trim(),
    sort: effectiveSort,
    workerId: workerIdFilter,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.search !== queueSearch) {
      window.history.replaceState(null, "", `${window.location.pathname}${queueSearch}${window.location.hash}`);
    }
  }, [queueSearch]);

  const params = new URLSearchParams({
    status: statusFilter,
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (filter !== "all") params.set("filter", filter);
  if (statusFilter === "open" && effectiveSort !== "urgent") params.set("sort", effectiveSort);
  if (search.trim()) params.set("search", search.trim());
  if (workerIdFilter) params.set("workerId", workerIdFilter);
  const queryUrl = `${REVIEW_ITEMS_KEY}?${params.toString()}`;

  const list = useQuery<IdentityReviewListResponse>({
    queryKey: [
      REVIEW_ITEMS_KEY,
      { status: statusFilter, filter, sort: effectiveSort, search: search.trim(), workerId: workerIdFilter, page },
    ],
    queryFn: () => apiRequest("GET", queryUrl),
    refetchOnMount: "always",
  });
  const data = list.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.pageSize ?? PAGE_SIZE)));

  const fc = data?.filterCounts;
  const allCount = fc ? fc.all : items.length;
  const waitingCount = fc ? fc.waiting : items.filter((i) => i.employerWaiting).length;
  const ackCount = fc ? fc.employer_says_wrong : items.filter((i) => !!i.employerAcknowledgment).length;
  const ssnCount = fc ? fc.ssn : items.filter((i) => i.scenario === "A" || i.scenario === "B" || i.scenario === "C").length;
  const dupCount = fc ? fc.duplicate : items.filter((i) => i.scenario === "new_worker").length;
  const nameCount = fc ? fc.name : items.filter((i) => i.scenario === "D").length;
  const docCount = items.filter((i) => i.documentAttached === true).length;

  const filtered = items.filter((item) => {
    if (filter === "waiting" && !item.employerWaiting) return false;
    if (filter === "employer_says_wrong" && !item.employerAcknowledgment) return false;
    if (filter === "ssn" && item.scenario !== "A" && item.scenario !== "B" && item.scenario !== "C") return false;
    if (filter === "duplicate" && item.scenario !== "new_worker") return false;
    if (filter === "name" && item.scenario !== "D") return false;
    return true;
  });

  const headingByStatus: Record<IdentityReviewStatusFilter, string> = {
    open: "Open review queue",
    closed: "Closed review cases",
    withdrawn: "Withdrawn review cases",
    all: "All review cases",
  };

  return (
    <>
      <PageHeader title="Worker Identity Review" icon={<UserCheck className="h-4 w-4 text-primary-foreground" />} />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <Card>
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">{headingByStatus[statusFilter]}</h2>
                <p className="text-sm text-muted-foreground" data-testid="text-review-summary">
                  {data
                    ? statusFilter === "open"
                      ? `${data.total} open${data.waiting ? `, ${data.waiting} with the employer waiting` : ""}. Each item is a decision an upload made about which worker a row belongs to.`
                      : `${data.total} ${statusFilter === "all" ? "total" : statusFilter} ${data.total === 1 ? "item" : "items"}.`
                    : "Decisions uploads made about which worker a row belongs to."}
                </p>
              </div>
              {data && (
                <div className="flex items-center gap-2 flex-wrap">
                  {statusFilter === "open" && waitingCount > 0 && (
                    <Badge variant="destructive" className="gap-1">
                      <AlertTriangle className="h-3 w-3" /> {waitingCount} employer waiting
                    </Badge>
                  )}
                  <Badge variant="secondary" className="font-normal">
                    {data.total} {statusFilter === "all" ? "total" : statusFilter}
                  </Badge>
                  {docCount > 0 && (
                    <Badge variant="outline" className="font-normal">
                      {docCount} with SSN doc
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {/* Status filter tabs: Open (default), Closed, Withdrawn, All */}
            <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-b pb-3">
              <div className="flex items-center gap-1.5 flex-wrap" data-testid="review-status-tabs">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id);
                      setFilter("all");
                      setPage(1);
                    }}
                    data-testid={`status-filter-${tab.id}`}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors border ${
                      statusFilter === tab.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {workerIdFilter && (
                <Badge variant="outline" className="gap-1.5 font-normal" data-testid="badge-worker-filter">
                  Filtered to one worker
                  <button
                    type="button"
                    onClick={() => {
                      setWorkerIdFilter(null);
                      setPage(1);
                    }}
                    aria-label="Clear worker filter"
                    className="hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search by worker, employer, or upload month (YYYY-MM)…"
                    className="pl-9 h-9"
                    data-testid="input-review-search"
                  />
                </div>
                {statusFilter === "open" && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">Sort:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy("urgent");
                        setPage(1);
                      }}
                      data-testid="sort-review-urgent"
                      className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                        sortBy === "urgent"
                          ? "bg-secondary text-foreground border-border"
                          : "border-transparent text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Employer waiting first
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy("oldest");
                        setPage(1);
                      }}
                      data-testid="sort-review-oldest"
                      className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                        sortBy === "oldest"
                          ? "bg-secondary text-foreground border-border"
                          : "border-transparent text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Oldest first
                    </button>
                  </div>
                )}
              </div>

              {data && (allCount > 0 || filter !== "all") && (
                <div className="flex items-center gap-2 flex-wrap" data-testid="review-filter-tabs">
                  {(
                    [
                      { id: "all" as const, label: fc ? `All (${allCount})` : `All on page (${items.length})` },
                      ...(waitingCount > 0 || filter === "waiting" ? [{ id: "waiting" as const, label: `Employer waiting (${waitingCount})` }] : []),
                      ...(ackCount > 0 || filter === "employer_says_wrong" ? [{ id: "employer_says_wrong" as const, label: `Employer says SSN on file is wrong (${ackCount})` }] : []),
                      ...(ssnCount > 0 || filter === "ssn" ? [{ id: "ssn" as const, label: `SSN verification (${ssnCount})` }] : []),
                      ...(dupCount > 0 || filter === "duplicate" ? [{ id: "duplicate" as const, label: `Possible duplicates (${dupCount})` }] : []),
                      ...(nameCount > 0 || filter === "name" ? [{ id: "name" as const, label: `Name variations (${nameCount})` }] : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setFilter(tab.id);
                        setPage(1);
                      }}
                      data-testid={`filter-review-${tab.id}`}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                        filter === tab.id
                          ? "bg-foreground text-background border-foreground"
                          : "bg-background text-muted-foreground border-border hover:bg-muted"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {list.isLoading ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </CardContent>
          </Card>
        ) : list.isError || !data ? (
          <Card>
            <CardContent className="py-8 text-sm text-destructive" data-testid="text-review-error">
              {getApiErrorMessage(list.error, "Could not load the review list.")}
            </CardContent>
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground" data-testid="text-no-items">
              {statusFilter === "open"
                ? "No open items."
                : statusFilter === "closed"
                  ? "No closed items."
                  : statusFilter === "withdrawn"
                    ? "No withdrawn items."
                    : "No review items."}
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No items match your current filter.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3.5">
            {filtered.map((item) => {
              const isOpen = item.status === "open";
              const ssnDiffers =
                !!item.worker?.ssnLast4 &&
                !!item.uploaded.ssnLast4 &&
                item.worker.ssnLast4 !== item.uploaded.ssnLast4;
              const nameDiffers =
                !!item.worker?.name &&
                !!item.uploaded.name &&
                item.worker.name.toLowerCase() !== item.uploaded.name.toLowerCase();
              const ackActor =
                item.employerAcknowledgment?.userName ||
                item.employerAcknowledgment?.userEmail ||
                item.employerAcknowledgment?.userId ||
                "employer";

              return (
                <Card
                  key={item.id}
                  data-testid={`row-review-${item.id}`}
                  className={`transition-colors hover:border-primary/40 ${getUrgencyBorder(item)}`}
                >
                  <CardContent className="p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {item.employerWaiting && isOpen && (
                            <Badge variant="destructive" className="text-[11px]" data-testid={`badge-waiting-${item.id}`}>
                              {EMPLOYER_WAITING_LABEL}
                            </Badge>
                          )}
                          {!isOpen && (
                            <Badge variant="secondary" className="text-[11px]" data-testid={`badge-status-${item.id}`}>
                              {item.status === "withdrawn" ? "Withdrawn" : "Closed"}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 text-[11px]"
                          >
                            {getPlainIssueTag(item)}
                          </Badge>
                          <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5" />
                            {item.employerId ? (
                              <Link href={`/employers/${item.employerId}`} className="font-medium text-foreground hover:text-primary hover:underline">
                                {item.employerName ?? "Employer"}
                              </Link>
                            ) : (
                              <span>—</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            · {item.wizardId ? formatUploadMonth(item.uploadMonth) : "Direct report"}
                            {item.rowIndex !== null ? ` · Row ${item.rowIndex + 1}` : ""}
                          </span>
                          {isOpen && (
                            <span className="text-xs text-muted-foreground inline-flex items-center gap-1" data-testid={`text-days-${item.id}`}>
                              · <Clock className="h-3 w-3" /> {item.daysOpen}d open
                            </span>
                          )}
                        </div>
                        {item.employerAcknowledgment ? (
                          <div className="space-y-0.5" data-testid={`text-ack-${item.id}`}>
                            <p className="text-sm font-medium text-foreground">{EMPLOYER_SAYS_SSN_WRONG_REASON}</p>
                            <p className="text-xs text-muted-foreground">
                              Use reported SSN ending{" "}
                              {item.uploaded.ssnLast4 ? (
                                <PersonalText kind="ssn">{item.uploaded.ssnLast4}</PersonalText>
                              ) : (
                                "—"
                              )}
                              {" · "}
                              {ackActor}
                              {" · "}
                              {formatInstant(item.employerAcknowledgment.acknowledgedAt)}
                            </p>
                          </div>
                        ) : (
                          item.reason && <p className="text-sm text-muted-foreground">{item.reason}</p>
                        )}
                      </div>
                      <Button asChild size="sm" variant={item.employerWaiting && isOpen ? "default" : "outline"} className="shrink-0">
                        <Link href={`/workers/identity-review/${item.id}${queueSearch}`} data-testid={`button-open-${item.id}`}>
                          {isOpen ? "Review case" : "View case"} <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div
                        className="rounded-lg border bg-muted/30 px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap"
                        data-testid={`uploaded-${item.id}`}
                      >
                        <div className="space-y-0.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Uploaded {item.rowIndex !== null ? `(Row ${item.rowIndex + 1})` : "(Direct report)"}
                          </p>
                          <p className={`text-sm ${nameDiffers ? "font-semibold text-amber-900 dark:text-amber-200" : "font-medium"}`}>
                            {item.uploaded.name ? <PersonalText kind="name">{item.uploaded.name}</PersonalText> : "No name"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            DOB <PersonalText kind="dob">{formatDob(item.uploaded.dateOfBirth)}</PersonalText>
                          </p>
                        </div>
                        {item.uploaded.ssnLast4 ? (
                          <span
                            className={`font-mono text-xs px-2 py-1 rounded ${
                              ssnDiffers
                                ? "font-semibold text-rose-700 bg-rose-50 border border-rose-200 dark:text-rose-200 dark:bg-rose-950/60 dark:border-rose-800"
                                : "bg-background border text-foreground"
                            }`}
                          >
                            ***-**-<PersonalText kind="ssn">{item.uploaded.ssnLast4}</PersonalText>
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">No SSN</span>
                        )}
                      </div>

                      <div
                        className="rounded-lg border bg-background px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap"
                        data-testid={item.worker ? `worker-${item.id}` : undefined}
                      >
                        {item.worker ? (
                          <>
                            <div className="space-y-0.5">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Went to · Sirius #{item.worker.siriusId ? <PersonalText kind="identifier">{item.worker.siriusId}</PersonalText> : "none"}
                              </p>
                              <Link href={`/workers/${item.worker.id}`} className="text-sm font-medium text-primary hover:underline block">
                                {item.worker.name ? <PersonalText kind="name">{item.worker.name}</PersonalText> : "Unnamed worker"}
                              </Link>
                              <p className="text-xs text-muted-foreground">
                                DOB <PersonalText kind="dob">{formatDob(item.worker.birthDate)}</PersonalText>
                              </p>
                            </div>
                            {item.worker.ssnLast4 ? (
                              <span
                                className={`font-mono text-xs px-2 py-1 rounded ${
                                  ssnDiffers ? "font-semibold bg-muted text-foreground" : "bg-muted/50 text-muted-foreground"
                                }`}
                              >
                                ***-**-<PersonalText kind="ssn">{item.worker.ssnLast4}</PersonalText>
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">No SSN</span>
                            )}
                          </>
                        ) : (
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Went to</p>
                            <p className="text-sm text-muted-foreground">Not posted yet</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {!isOpen && (
                      <div
                        className="rounded-md border border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20 px-3 py-2 text-xs flex items-center gap-2 flex-wrap"
                        data-testid={`text-decision-${item.id}`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span className="font-medium text-foreground">{closedDecisionSummary(item)}</span>
                        <span className="text-muted-foreground">
                          · {item.resolvedByEmail ?? "System"} · {formatInstant(item.resolvedAt)}
                        </span>
                      </div>
                    )}

                    {typeof item.documentAttached === "boolean" && (
                      <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-0.5">
                        <Badge variant={item.documentAttached ? "secondary" : "outline"} className="gap-1" data-testid={`badge-doc-${item.id}`}>
                          {item.documentAttached ? (
                            <>
                              <FileCheck2 className="h-3 w-3 text-emerald-600" /> SSN document provided
                            </>
                          ) : (
                            <>
                              <FileX2 className="h-3 w-3" /> No SSN document provided
                            </>
                          )}
                        </Badge>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {data && total > (data.pageSize ?? PAGE_SIZE) && (
          <div className="flex items-center justify-between text-sm pt-1" data-testid="review-pagination">
            <span className="text-muted-foreground">
              Page {page} of {totalPages} · {total} items
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                data-testid="button-review-prev-page"
              >
                <ChevronLeft className="h-4 w-4 mr-1" /> Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                data-testid="button-review-next-page"
              >
                Next <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
