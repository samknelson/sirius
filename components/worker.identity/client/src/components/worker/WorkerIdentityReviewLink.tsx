import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import type { IdentityReviewListResponse } from "../../../../shared/worker-identity-review";
import { REVIEW_ITEMS_KEY } from "../worker-identity-review/format";

/**
 * Compact link on a worker's view page to their open and closed Worker
 * Identity Review items (staff only).
 */
export function WorkerIdentityReviewLink({ workerId }: { workerId: string }) {
  const { hasPermission } = useAuth();
  const isStaff = hasPermission("staff");
  const queryUrl = `${REVIEW_ITEMS_KEY}?workerId=${encodeURIComponent(workerId)}&status=all&pageSize=100`;

  const { data } = useQuery<IdentityReviewListResponse>({
    queryKey: [REVIEW_ITEMS_KEY, "worker", workerId],
    queryFn: () => apiRequest("GET", queryUrl),
    enabled: isStaff && !!workerId,
  });

  if (!isStaff || !data || data.total === 0) return null;

  const openCount = data.items.filter((i) => i.status === "open").length;
  const closedCount = data.items.filter((i) => i.status === "confirmed" || i.status === "changed").length;

  return (
    <div
      className="mt-3 pt-3 border-t flex items-center justify-between gap-2 flex-wrap text-sm"
      data-testid="worker-identity-review-links"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <UserCheck className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">Identity review history</span>
        {openCount > 0 && (
          <Badge variant="destructive" className="text-[11px]">
            {openCount} open
          </Badge>
        )}
        {closedCount > 0 && (
          <Badge variant="secondary" className="text-[11px]">
            {closedCount} closed
          </Badge>
        )}
      </div>
      <Link
        href={`/workers/identity-review?workerId=${encodeURIComponent(workerId)}&status=all`}
        className="text-xs font-medium text-primary hover:underline"
        data-testid="link-worker-identity-reviews"
      >
        View all ({data.total}) →
      </Link>
    </div>
  );
}
