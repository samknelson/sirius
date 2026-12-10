import { Link } from "wouter";
import { GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import type { RecordActionsProps } from "@/lib/record-actions";
import { WORKER_MERGE_PERMISSION, workerMergeUrl } from "../../shared/worker-merge";

export function WorkerMergeAction({ record, entityLabel }: RecordActionsProps) {
  const { hasPermission } = useAuth();
  if (entityLabel !== "Worker" || !hasPermission(WORKER_MERGE_PERMISSION)) return null;
  const workerId = (record as { id?: string } | null)?.id;
  if (!workerId) return null;
  return (
    <Button asChild variant="outline" size="sm" data-testid="button-merge-duplicate">
      <Link href={workerMergeUrl(workerId, null)}>
        <GitMerge className="h-4 w-4 mr-1" />
        Merge duplicate
      </Link>
    </Button>
  );
}
