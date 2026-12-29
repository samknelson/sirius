import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

interface PollResult {
  outcome: string;
  value?: unknown;
  error?: string;
}

/** Runs one saved connection's "monitor.poll" and shows the reply. Nothing is saved. */
export function PollNow({ configId, name }: { configId: string; name: string }) {
  const poll = useMutation({
    mutationFn: async () => {
      const result: PollResult = await apiRequest(
        "POST", `/api/admin/wc-overview/${encodeURIComponent(configId)}/monitor.poll/run`, { args: {} });
      if (result.outcome !== "success") throw new Error(result.error ?? "The poll did not run.");
      return result.value;
    },
  });

  return (
    <div className="space-y-2 text-sm">
      <Button variant="outline" size="sm" disabled={poll.isPending} onClick={() => poll.mutate()}
        aria-label={`Poll ${name}`} data-testid={`button-poll-connection-${configId}`}>
        {poll.isPending ? "Polling…" : "Poll now"}
      </Button>
      {poll.isError && (
        <p role="alert" className="text-destructive">
          Failed: {poll.error instanceof ApiError && poll.error.status === 403
            ? "Access denied" : getApiErrorMessage(poll.error, "Please try again.")}
        </p>
      )}
      {poll.isSuccess && (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted p-3 text-xs whitespace-pre-wrap break-all"
          data-testid={`text-poll-result-${configId}`}>
          {JSON.stringify(poll.data, null, 2)}
        </pre>
      )}
    </div>
  );
}
