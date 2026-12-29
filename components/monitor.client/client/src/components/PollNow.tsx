import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { SITES, type Poll } from "../api";
import { PollData, PollStatusBadge } from "./PollEntry";

/** Polls one of the site's connections; the result is kept in the site's Polls tab. */
export function PollNow({ siteId, linkId, name }: { siteId: string; linkId: string; name: string }) {
  const poll = useMutation({
    mutationFn: async (): Promise<Poll> =>
      apiRequest("POST", `${SITES}/${siteId}/connections/${linkId}/poll`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [SITES, siteId, "polls"] }),
  });

  return (
    <div className="space-y-2 text-sm">
      <Button variant="outline" size="sm" disabled={poll.isPending} onClick={() => poll.mutate()}
        aria-label={`Poll ${name}`} data-testid={`button-poll-connection-${linkId}`}>
        {poll.isPending ? "Polling…" : "Poll now"}
      </Button>
      {poll.isError && (
        <p role="alert" className="text-destructive">
          Failed: {poll.error instanceof ApiError && poll.error.status === 403
            ? "Access denied" : getApiErrorMessage(poll.error, "Please try again.")}
        </p>
      )}
      {poll.isSuccess && (
        <div className="space-y-1" data-testid={`text-poll-result-${linkId}`}>
          <p className="flex flex-wrap items-center gap-2">
            <PollStatusBadge status={poll.data.status} />
            <span>{poll.data.message}</span>
            <span className="text-muted-foreground">{poll.data.duration} ms</span>
          </p>
          <PollData data={poll.data.data} />
        </div>
      )}
    </div>
  );
}
