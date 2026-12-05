import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { TrustBenefit } from "../../../../shared/schema/trust/benefits-schema";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { renderIcon } from "@/components/ui/icon-picker";
import { TableSectionsProvider } from "@/lib/contributed-table-sections";

type BenefitWithIcon = TrustBenefit & {
  benefitTypeIcon?: string | null;
  color?: string | null;
  benefitTypeName?: string | null;
  benefitTypeSequence?: number | null;
};
interface BenefitGroup {
  key: string;
  name: string;
  benefits: BenefitWithIcon[];
}

function groupBenefitsByType(benefits: BenefitWithIcon[]): BenefitGroup[] {
  const groups = new Map<string, BenefitGroup & { sequence: number }>();
  for (const b of benefits) {
    const key = b.benefitType ?? "__none__";
    let group = groups.get(key);
    if (!group) {
      group = {
        key, name: b.benefitTypeName || "Other",
        sequence: b.benefitTypeSequence ?? Number.MAX_SAFE_INTEGER, benefits: [],
      };
      groups.set(key, group);
    }
    group.benefits.push(b);
  }
  const list = Array.from(groups.values());
  list.sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
  for (const g of list) g.benefits.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

interface CountsContribution {
  benefitCounts?: Record<string, Record<string, number>>;
}

export default function EmployerBenefitColumns({ extensionData, countsLoading, children }: {
  extensionData?: CountsContribution;
  countsLoading?: boolean;
  children: ReactNode;
}) {
  const { data: benefits = [] } = useQuery<BenefitWithIcon[]>({
    queryKey: ["/api/trust-benefits"],
  });
  const groups = useMemo(
    () => groupBenefitsByType(benefits.filter(benefit => benefit.isActive && benefit.showOnWorkerList)),
    [benefits],
  );
  const counts = extensionData?.benefitCounts;
  return <TableSectionsProvider sections={[{
    table: "employers", id: "trust.benefits",
    columnCount: groups.reduce((count, group) => count + group.benefits.length, 0),
    groupHeaders: groups.map(group => <th
      key={group.key} colSpan={group.benefits.length}
      className="px-2 py-1.5 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-l border-border"
      data-testid={`th-benefit-group-${group.key}`}
    >{group.name}</th>),
    headers: groups.flatMap(group => group.benefits.map((benefit, index) => <th
      key={benefit.id}
      className={`px-2 py-3 text-center text-xs font-medium text-muted-foreground whitespace-nowrap ${index === 0 ? "border-l border-border" : ""}`}
      title={benefit.name} data-testid={`th-benefit-${benefit.id}`}
    ><Tooltip><TooltipTrigger asChild>
      <span className="inline-flex justify-center" style={benefit.color ? { color: benefit.color } : undefined}>
        {renderIcon(benefit.benefitTypeIcon || "Circle", benefit.color ? "w-4 h-4" : "w-4 h-4 text-muted-foreground")}
      </span>
    </TooltipTrigger><TooltipContent>{benefit.name}</TooltipContent></Tooltip></th>)),
    cells: employer => groups.flatMap(group => group.benefits.map((benefit, index) => {
      const count = counts?.[employer.id]?.[benefit.id] ?? 0;
      return <td key={benefit.id}
        className={`px-2 py-4 whitespace-nowrap text-center text-sm ${index === 0 ? "border-l border-border" : ""}`}
        data-testid={`text-employer-benefit-count-${employer.id}-${benefit.id}`}>
        {countsLoading && !counts ? <Skeleton className="h-4 w-6 mx-auto" />
          : count > 0 ? <span className="font-medium tabular-nums">{count}</span>
          : <span className="text-muted-foreground tabular-nums">0</span>}
      </td>;
    })),
  }]}>{children}</TableSectionsProvider>;
}
