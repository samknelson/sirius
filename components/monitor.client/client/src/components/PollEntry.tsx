import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SITES, type Poll, type PollRef } from "../api";

const variant = { ok: "default", error: "destructive", warning: "destructive", notice: "secondary", pending: "outline" } as const;

export function PollStatusBadge({ status }: { status: Poll["status"] }) {
  return <Badge variant={variant[status]}>{status}</Badge>;
}

/** The server's wall clock exactly as stored; never parsed, so never shifted. */
export const pollTime = (timestamp: string) => timestamp.slice(0, 19);

/** Mounted only while the modal is open, so the poll is read when it is asked for. */
function PollDetailsBody({ siteId, pollId }: { siteId: string; pollId: string }) {
  const { data: poll, error } = useQuery<Poll>({
    // Under the "polls" key, so polling the site again refreshes it.
    queryKey: [SITES, siteId, "polls", "detail", pollId],
    queryFn: () => apiRequest("GET", `${SITES}/${siteId}/polls/${pollId}`),
    staleTime: 0,
  });

  if (error) {
    return <p role="alert" className="text-destructive">{getApiErrorMessage(error, "Could not load the poll.")}</p>;
  }
  if (!poll) return <Skeleton className="h-24 w-full" aria-label="Loading the poll" />;

  const field = (label: string, value: React.ReactNode) => (
    <div><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>
  );
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-2 gap-3">
        {field("Connection", poll.connection)}
        {field("Time (server)", pollTime(poll.timestamp))}
        {field("Status", <PollStatusBadge status={poll.status} />)}
        {field("Duration", poll.duration === null ? "—" : `${poll.duration} ms`)}
        {poll.metric !== null && field("Metric", poll.metric)}
      </dl>
      <div>
        <div className="text-muted-foreground">Message</div>
        <p className="whitespace-pre-wrap break-words">{poll.message ?? "—"}</p>
      </div>
      {poll.data !== undefined && poll.data !== null && (
        <div>
          <div className="text-muted-foreground">JSON results</div>
          <pre tabIndex={0} className="max-h-[40vh] overflow-auto rounded-md border bg-muted p-3 text-xs whitespace-pre-wrap break-all">
            {JSON.stringify(poll.data, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

/** The eye button and the one "Poll details" modal, for every place that shows a poll. */
export function PollDetails({ siteId, pollId, label = "View poll details" }: {
  siteId: string; pollId: string; label?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label}>
          <Eye size={16} />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto grid-cols-1" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Poll details</DialogTitle></DialogHeader>
        <PollDetailsBody siteId={siteId} pollId={pollId} />
      </DialogContent>
    </Dialog>
  );
}

/** An incident's start or end poll: its status and eye button, or a dash when it has none. */
export function IncidentPoll({ siteId, poll, which }: { siteId: string; poll: PollRef | null; which: "start" | "end" }) {
  if (!poll) return <>—</>;
  return (
    <span className="flex items-center gap-1">
      <PollStatusBadge status={poll.status} />
      <PollDetails siteId={siteId} pollId={poll.id} label={`View ${which} poll details`} />
    </span>
  );
}
