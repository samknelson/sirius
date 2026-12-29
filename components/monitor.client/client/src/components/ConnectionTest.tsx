import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

interface TestResult {
  status?: string;
  account?: { capabilities?: { label: string }[] };
  error?: { message?: string };
}

/** The test route nests its reason under `error.message`; a refused request does not. */
function failure(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.data?.error?.message) return e.data.error.message;
    if (e.status === 403) return "Access denied";
  }
  return getApiErrorMessage(e, "Please try again.");
}

/** Runs the webclient's own connection test against one saved connection. */
export function ConnectionTest({ configId, name }: { configId: string; name: string }) {
  const test = useMutation({
    mutationFn: async () => {
      const result: TestResult = await apiRequest("GET", `/api/wc-vendors/${encodeURIComponent(configId)}/test`);
      if (result.status !== "connected") {
        throw new Error(result.error?.message ?? `Connection status: ${result.status ?? "unknown"}`);
      }
      return result;
    },
  });

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate()}
        aria-label={`Test ${name}`} data-testid={`button-test-connection-${configId}`}>
        {test.isPending ? "Testing…" : "Test connection"}
      </Button>
      <span role="status" className={test.isError ? "text-destructive" : "text-muted-foreground"}
        data-testid={`text-test-result-${configId}`}>
        {test.isError && `Failed: ${failure(test.error)}`}
        {test.isSuccess && ["Connected", ...(test.data.account?.capabilities ?? []).map((c) => c.label)].join(". ")}
      </span>
    </div>
  );
}
