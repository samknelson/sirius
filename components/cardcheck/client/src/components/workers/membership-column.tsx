import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { ComponentSlot, ComponentWrappers } from "@/lib/component-contributions";
import { TableSectionsProvider } from "@/lib/contributed-table-sections";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import type { WorkerFilters } from "@/components/workers/workers-table";

interface MemberStatus { id: string; name: string; code?: string | null }
interface MemberRecord { id: string; denormMsIdsParsed?: string[]; bargainingUnitName?: string | null }
interface Dues { amount?: string; date?: string; balance?: string }

function MembershipCell({ worker, statuses, dues, authorizationMode, authorized }: {
  worker: MemberRecord; statuses: MemberStatus[]; dues?: Dues;
  authorizationMode: boolean; authorized: boolean;
}) {
  const buName = worker.bargainingUnitName;
  const statusName = statuses[0]?.name;
  if (!authorizationMode && !statusName && !buName) {
    return <td className="px-3 py-3 whitespace-nowrap"><span className="text-sm text-muted-foreground italic" data-testid={`membership-${worker.id}`}>-</span></td>;
  }
  const content = <div className="flex flex-col" data-testid={`membership-${worker.id}`}>
    {buName && <span className="text-xs text-muted-foreground" data-testid={`membership-bu-${worker.id}`}>{buName}</span>}
    {statuses.map(ms => {
      const color = authorizationMode ? "text-foreground" : ms.code === "paid" ? "text-green-600"
        : ms.code === "delinquent" ? "text-red-600" : ms.code === "pend" ? "text-yellow-600" : "text-muted-foreground";
      return <span key={ms.id} className={`text-xs font-medium ${color}`}>{ms.name}</span>;
    })}
    {!authorizationMode && !statuses.length && <span className="text-xs text-muted-foreground italic">-</span>}
    {authorizationMode && <>
      <ComponentSlot name="workers.membership-evidence" props={{ workerId: worker.id, variant: "compact" }} />
      {authorized && <span className="text-sm font-medium text-green-600" data-testid={`membership-authorized-${worker.id}`}>Authorized</span>}
      {dues?.balance !== undefined && <span className="text-xs text-muted-foreground" data-testid={`membership-balance-${worker.id}`}>Balance: ${parseFloat(dues.balance).toFixed(2)}</span>}
    </>}
  </div>;
  return <td className="px-3 py-3 whitespace-nowrap">
    {!authorizationMode && !statusName ? content : <HoverCard>
      <HoverCardTrigger asChild><div className="cursor-pointer">{content}</div></HoverCardTrigger>
      <HoverCardContent className="w-64" data-testid={`membership-hover-${worker.id}`}><div className="space-y-2">
        {buName && <p className="text-xs text-muted-foreground">{buName}</p>}
        {statuses.map(ms => <p key={ms.id} className="text-sm font-semibold text-foreground">{ms.name}</p>)}
        {authorizationMode && <>
          <ComponentSlot name="workers.membership-evidence" props={{ workerId: worker.id, variant: "details" }} />
          {authorized && <p className="text-sm font-semibold text-green-600">Withholding Authorized</p>}
          {dues?.balance !== undefined && <p>Balance: ${parseFloat(dues.balance).toFixed(2)}</p>}
        </>}
        {dues?.amount !== undefined && dues.date ? <div className="text-sm text-muted-foreground">
          <p>{authorizationMode ? "Last payment" : "Last dues"}: ${parseFloat(dues.amount).toFixed(2)}</p><p>Date: {dues.date}</p>
        </div> : <p className="text-sm text-muted-foreground italic">{authorizationMode ? "No payments on record" : "No dues on record"}</p>}
        <Link href={`/workers/${worker.id}/union/cardchecks`}><span className="text-sm text-primary hover:underline cursor-pointer" data-testid={`link-cardchecks-${worker.id}`}>View Card Checks →</span></Link>
      </div></HoverCardContent>
    </HoverCard>}
  </td>;
}

export default function MembershipColumn({ workerIds, directoryExtensions = false, appliedFilterModel, children }: {
  workerIds: string[]; directoryExtensions?: boolean; children: ReactNode;
  appliedFilterModel: WorkerFilters;
}) {
  const { hasPermission } = useAuth();
  const enabled = directoryExtensions && hasPermission("staff");
  const { data: settings } = useQuery<{ displayMode: "member-status" | "authorization" }>({
    queryKey: ["/api/workers/list-settings"], enabled,
  });
  const authorizationMode = settings?.displayMode === "authorization";
  const { data: statuses = [] } = useQuery<MemberStatus[]>({
    queryKey: ["/api/options/worker-ms"], enabled,
  });
  const { data: authorized = {} } = useQuery<Record<string, boolean>>({
    queryKey: ["/api/workers/cardcheck-authorizations", workerIds],
    queryFn: () => apiRequest("POST", "/api/workers/cardcheck-authorizations", { workerIds }),
    enabled: enabled && authorizationMode && workerIds.length > 0,
  });
  const { data: dues = {} } = useQuery<Record<string, Dues>>({
    queryKey: ["/api/workers/latest-dues", workerIds],
    queryFn: () => apiRequest("POST", "/api/workers/latest-dues", { workerIds }),
    enabled: enabled && workerIds.length > 0,
  });
  return <ComponentWrappers name="workers.membership" props={{
    workerIds, membershipAuthorizationEnabled: enabled && authorizationMode,
  }}><TableSectionsProvider sections={enabled ? [{
    id: "cardcheck.membership", table: "workers", columnCount: 1,
    filterChips: appliedFilterModel.memberStatusIds?.length ? [{
      key: "memberStatusIds", reset: { memberStatusIds: [], memberStatusId: "all" },
      label: `Membership: ${appliedFilterModel.memberStatusIds.map(id => id === "none" ? "No membership status"
        : statuses.find(status => status.id === id)?.name ?? `Unknown (${id})`).join(", ")}`,
    }] : [],
    headers: <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider"><span>Membership</span></th>,
    cells: record => <MembershipCell worker={record as MemberRecord}
      statuses={((record as MemberRecord).denormMsIdsParsed ?? []).flatMap(id => statuses.filter(status => status.id === id))}
      dues={dues[record.id]} authorizationMode={authorizationMode} authorized={authorized[record.id] === true} />,
  }] : []}>{children}</TableSectionsProvider></ComponentWrappers>;
}
