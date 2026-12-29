import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { SITES, type Poll } from "../api";

/** Polls one of the site's connections; the refreshed poll queries show the result. */
export function PollNow({ siteId, linkId, name }: { siteId: string; linkId: string; name: string }) {
  const poll = useMutation({
    mutationFn: async (): Promise<Poll> =>
      apiRequest("POST", `${SITES}/${siteId}/connections/${linkId}/poll`),
    onSettled: () => Promise.all(["polls", "incidents"].map((part) =>
      queryClient.invalidateQueries({ queryKey: [SITES, siteId, part] }))),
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
    </div>
  );
}
