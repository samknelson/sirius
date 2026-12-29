import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import type { Draft, MergePlan } from "../../../shared/draft";

export function useMergePlan(id: string, draft: Draft) {
  const url = `/api/wizards/${id}`;
  return useQuery<MergePlan>({
    queryKey: ["worker-merge-plan", id, draft.revision],
    enabled: !!draft.keepId && !!draft.removeId && !draft.receipt,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: "always",
    queryFn: async () => {
      const plan = await apiRequest("GET", `${url}/dispatch/review/data`);
      if (
        plan.revision !== draft.revision ||
        plan.keep.id !== draft.keepId ||
        plan.remove.id !== draft.removeId
      ) {
        void queryClient.invalidateQueries({ queryKey: [url], exact: true });
        throw new Error("Draft changed. Reload the saved record.");
      }
      return plan;
    },
  });
}
export function unresolved(plan: MergePlan) {
  return plan.blocks.length + plan.decisions.filter((d) => !d.outcome).length;
}
export function useMergeSubmit({ wizardId, step, data }: WizardStepComponentProps) {
  const url = `/api/wizards/${wizardId}`;
  return useMutation({
    mutationKey: [url, "submit"],
    mutationFn: (input: object) =>
      apiRequest("POST", `${url}/dispatch/${step.id}/submit`, {
        input: { ...input, revision: data.revision },
      }),
    onSuccess: async (saved) => {
      if (saved.data.receipt) {
        void queryClient.invalidateQueries({ queryKey: ["/api/workers"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/worker-duplicates/pairs"] });
        queryClient.removeQueries({ queryKey: ["/api/worker-merge/compare"] });
      }
      // Next refreshes after navigation. Do not refetch the old plan while changing revision.
      await queryClient.invalidateQueries({
        queryKey: [url],
        exact: true,
        refetchType: step.submitOnNext ? "none" : "active",
      });
    },
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: [url], exact: true });
      const current = queryClient.getQueryData<{ data: Draft }>([url]);
      if (current && !current.data.receipt && current.data.revision === data.revision) {
        await queryClient.invalidateQueries({ queryKey: ["worker-merge-plan", wizardId, data.revision] });
      }
    },
  });
}
