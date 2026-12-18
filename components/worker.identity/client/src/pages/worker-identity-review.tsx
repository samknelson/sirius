import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileX2,
  Loader2,
  Search,
  UserCheck,
} from "lucide-react";
import {
  EMPLOYER_WAITING_LABEL,
  type IdentityReviewListItem,
  type IdentityReviewListResponse,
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

type QueueFilter = "all" | "waiting" | "ssn" | "duplicate" | "name";

function getPlainIssueTag(item: IdentityReviewListItem): string {
  if (item.scenario === "A") return "SSN mismatch";
  if (item.scenario === "B") return "SSN changed";
  if (item.scenario === "C") return "Invalid tax ID";
  if (item.scenario === "D") return "Name variation";
  if (item.scenario === "new_worker") return "Possible duplicate";
  return item.scenarioLabel;
}

function getUrgencyBorder(item: IdentityReviewListItem): string {
  if (item.employerWaiting) return "border-l-4 border-l-destructive";
  if (item.scenario === "A" || item.scenario === "B" || item.scenario === "C" || item.scenario === "new_worker") {
    return "border-l-4 border-l-amber-500";
  }
  return "border-l-4 border-l-border";
}

/** Staff list of open Worker Identity Review items (duplicate-workers v2, section 6). */
export default function WorkerIdentityReviewPage() {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"urgent" | "oldest">("urgent");

  const list = useQuery<IdentityReviewListResponse>({
    queryKey: [REVIEW_ITEMS_KEY],
    queryFn: () => apiRequest("GET", REVIEW_ITEMS_KEY),
    refetchOnMount: "always",
  });
  const data = list.data;
  const items = data?.items ?? [];

  const waitingCount = items.filter((i) => i.employerWaiting).length;
  const ssnCount = items.filter((i) => i.scenario === "A" || i.scenario === "B" || i.scenario === "C").length;
  const dupCount = items.filter((i) => i.scenario === "new_worker").length;
  const nameCount = items.filter((i) => i.scenario === "D").length;
  const docCount = items.filter((i) => i.documentAttached === true).length;

  const filtered = items
    .filter((item) => {
      if (filter === "waiting" && !item.employerWaiting) return false;
      if (filter === "ssn" && item.scenario !== "A" && item.scenario !== "B" && item.scenario !== "C") return false;
      if (filter === "duplicate" && item.scenario !== "new_worker") return false;
      if (filter === "name" && item.scenario !== "D") return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${item.uploaded.name ?? ""} ${item.worker?.name ?? ""} ${item.employerName ?? ""} ${item.scenarioLabel} ${item.reason ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "oldest") return b.daysOpen - a.daysOpen;
      if (a.employerWaiting !== b.employerWaiting) return a.employerWaiting ? -1 : 1;
      return b.daysOpen - a.daysOpen;
    });

  return (
    <>
      <PageHeader title="Worker Identity Review" icon={<UserCheck className="h-4 w-4 text-primary-foreground" />} />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <Card>
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">Open review queue</h2>
                <p className="text-sm text-muted-foreground" data-testid="text-review-summary">
                  {data
                    ? `${data.total} open${data.waiting ? `, ${data.waiting} with the employer waiting` : ""}. Each item is a decision an upload made about which worker a row belongs to.`
                    : "Decisions uploads made about which worker a row belongs to."}
                </p>
              </div>
              {data && (
                <div className="flex items-center gap-2 flex-wrap">
                  {waitingCount > 0 && (
                    <Badge variant="destructive" className="gap-1">
                      <AlertTriangle className="h-3 w-3" /> {waitingCount} employer waiting
                    </Badge>
                  )}
                  <Badge variant="secondary" className="font-normal">
                    {data.total} open
                  </Badge>
                  {docCount > 0 && (
                    <Badge variant="outline" className="font-normal">
                      {docCount} with SSN doc
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {data && items.length > 0 && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="relative flex-1 min-w-[240px]">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by worker name, employer, or issue…"
                      className="pl-9 h-9"
                      data-testid="input-review-search"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">Sort:</span>
                    <button
                      type="button"
                      onClick={() => setSortBy("urgent")}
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
                      onClick={() => setSortBy("oldest")}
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
                </div>

                <div className="flex items-center gap-2 flex-wrap" data-testid="review-filter-tabs">
                  {(
                    [
                      { id: "all", label: `All open (${items.length})` },
                      ...(waitingCount > 0 ? [{ id: "waiting" as const, label: `Employer waiting (${waitingCount})` }] : []),
                      ...(ssnCount > 0 ? [{ id: "ssn" as const, label: `SSN verification (${ssnCount})` }] : []),
                      ...(dupCount > 0 ? [{ id: "duplicate" as const, label: `Possible duplicates (${dupCount})` }] : []),
                      ...(nameCount > 0 ? [{ id: "name" as const, label: `Name variations (${nameCount})` }] : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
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
              </div>
            )}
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
              No open items.
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No open items match your current filter.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3.5">
            {filtered.map((item) => {
              const ssnDiffers =
                !!item.worker?.ssnLast4 &&
                !!item.uploaded.ssnLast4 &&
                item.worker.ssnLast4 !== item.uploaded.ssnLast4;
              const nameDiffers =
                !!item.worker?.name &&
                !!item.uploaded.name &&
                item.worker.name.toLowerCase() !== item.uploaded.name.toLowerCase();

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
                          {item.employerWaiting && (
                            <Badge variant="destructive" className="text-[11px]" data-testid={`badge-waiting-${item.id}`}>
                              {EMPLOYER_WAITING_LABEL}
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
                          <span className="text-xs text-muted-foreground inline-flex items-center gap-1" data-testid={`text-days-${item.id}`}>
                            · <Clock className="h-3 w-3" /> {item.daysOpen}d open
                          </span>
                        </div>
                        {item.reason && <p className="text-sm text-muted-foreground">{item.reason}</p>}
                      </div>
                      <Button asChild size="sm" variant={item.employerWaiting ? "default" : "outline"} className="shrink-0">
                        <Link href={`/workers/identity-review/${item.id}`} data-testid={`button-open-${item.id}`}>
                          Review case <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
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

                    {(item.employerAcknowledgment || typeof item.documentAttached === "boolean") && (
                      <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-0.5">
                        {item.employerAcknowledgment && (
                          <span className="inline-flex items-center gap-1.5 text-foreground" data-testid={`text-ack-${item.id}`}>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            Acknowledged by{" "}
                            <strong>
                              {item.employerAcknowledgment.userName ||
                                item.employerAcknowledgment.userEmail ||
                                item.employerAcknowledgment.userId ||
                                "employer"}
                            </strong>{" "}
                            ({formatInstant(item.employerAcknowledgment.acknowledgedAt)})
                          </span>
                        )}
                        {typeof item.documentAttached === "boolean" && (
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
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
