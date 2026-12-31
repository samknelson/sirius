// apparently-unused-20261231: Appears unused after caller review; preserved for restoration or later removal.
// import { useMutation } from "@tanstack/react-query";
// import { ApiError, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
// import { Button } from "@/components/ui/button";
// import { useToast } from "@/hooks/use-toast";
//
// interface TestResult {
//   status?: string;
//   account?: { capabilities?: { label: string }[] };
//   error?: { message?: string };
// }
//
// /** The test route nests its reason under `error.message`; a refused request does not. */
// function failure(e: unknown): string {
//   if (e instanceof ApiError) {
//     if (e.data?.error?.message) return e.data.error.message;
//     if (e.status === 403) return "Access denied";
//   }
//   return getApiErrorMessage(e, "Please try again.");
// }
//
// /** Runs the webclient's own connection test against one saved connection. */
// export function ConnectionTest({ configId, name }: { configId: string; name: string }) {
//   const { toast } = useToast();
//   const test = useMutation({
//     mutationFn: async () => {
//       const result: TestResult = await apiRequest("GET", `/api/wc-vendors/${encodeURIComponent(configId)}/test`);
//       if (result.status !== "connected") {
//         throw new Error(result.error?.message ?? `Connection status: ${result.status ?? "unknown"}`);
//       }
//       return result;
//     },
//     onSuccess: (result) => toast({
//       title: `${name}: Connected`,
//       description: (result.account?.capabilities ?? []).map((c) => c.label).join(". "),
//     }),
//     onError: (error) => toast({ title: `${name}: Test failed`, description: failure(error), variant: "destructive" }),
//   });
//
//   return (
//     <Button variant="outline" size="sm" className="w-36" disabled={test.isPending} onClick={() => test.mutate()}
//       aria-label={`Test ${name}`} data-testid={`button-test-connection-${configId}`}>
//       {test.isPending ? "Testing…" : "Test connection"}
//     </Button>
//   );
// }
