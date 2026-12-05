import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { WorkerFilters } from "@/components/workers/workers-table";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface MemberStatusOption { id: string; name: string; code?: string | null; industryId?: string | null }
export function useMemberStatusOptions() {
  return useQuery<MemberStatusOption[]>({ queryKey: ["/api/options/worker-ms"] });
}
export function MemberStatusFilter({ filters, onChange, field }: {
  filters: WorkerFilters; onChange: (filters: WorkerFilters) => void;
  field: (label: string, control: ReactNode, help?: ReactNode) => ReactNode;
}) {
  const { data: statuses = [] } = useMemberStatusOptions();
  const { data: industries = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["/api/options/industry"],
  });
  const selected = filters.memberStatusIds ?? [];
  const options = [
    { value: "none", label: "No membership status", group: "No status" },
    ...statuses.map(status => ({ value: status.id, label: status.name,
      group: status.industryId ? industries.find(industry => industry.id === status.industryId)?.name ?? "Unknown industry" : "No industry" })),
    ...selected.filter(id => id !== "none" && !statuses.some(status => status.id === id))
      .map(id => ({ value: id, label: `Unknown (${id})` })),
  ];
  return <>{field("Membership statuses", <MultiSelect aria-label="Membership statuses"
    value={selected} onChange={value => onChange({ ...filters, memberStatusIds: value })}
    options={options} placeholder="All membership statuses" searchPlaceholder="Search statuses..."
    selectionActions testId="select-member-status-filter" />)}</>;
}
export function LegacyMemberStatusFilter({ filters, onChange }: {
  filters: WorkerFilters; onChange: (filters: WorkerFilters) => void;
}) {
  const { data: statuses = [] } = useMemberStatusOptions();
  return <div className="w-48"><Select value={filters.memberStatusId}
    onValueChange={value => onChange({ ...filters, memberStatusId: value })}>
    <SelectTrigger data-testid="select-member-status-filter"><SelectValue placeholder="All Member Statuses" /></SelectTrigger>
    <SelectContent><SelectItem value="all">All Member Statuses</SelectItem>
      <SelectItem value="none"><span className="text-muted-foreground italic">No Status</span></SelectItem>
      {[...statuses].sort((a, b) => a.name.localeCompare(b.name)).map(ms => <SelectItem key={ms.id}
        value={ms.id} data-testid={`select-member-status-${ms.id}`}><span className={ms.code === "paid" ? "text-green-600"
          : ms.code === "delinquent" ? "text-red-600" : ms.code === "pend" ? "text-yellow-600" : "text-muted-foreground"}>{ms.name}</span></SelectItem>)}
    </SelectContent>
  </Select></div>;
}
