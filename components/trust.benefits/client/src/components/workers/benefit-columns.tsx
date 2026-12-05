import { useEffect, type ReactNode } from "react";
import type { WorkerFilters } from "@/components/workers/workers-table";
import { benefitFilterChips, canonicalizeRoleEditor, useWorkerBenefitChoices } from "./directory-filters";
import { Star } from "lucide-react";
import { TableSectionsProvider } from "@/lib/contributed-table-sections";
import { renderIcon } from "@/components/ui/icon-picker";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface WorkerBenefit {
  id: string;
  name: string;
  typeName: string;
  typeIcon?: string;
  color?: string;
}

function WorkerBenefitCells({ record }: { record: { id: string } }) {
  const value = Reflect.get(record, "benefits");
  let benefits: WorkerBenefit[] = [];
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (Array.isArray(parsed)) benefits = parsed;
  } catch {
    console.warn("Failed to parse worker benefit display data");
  }
  return <td className="px-3 py-3 whitespace-nowrap"><TooltipProvider>
    <div className="flex items-center gap-2" data-testid={`benefits-icons-${record.id}`}>
      {benefits.length > 0 ? benefits.map((benefit, index) => {
        const color = benefit.color;
        const icon = renderIcon(benefit.typeIcon, color ? "h-4 w-4" : "h-4 w-4 text-muted-foreground");
        return <Tooltip key={index}><TooltipTrigger asChild>
          <div className="cursor-help" style={color ? { color } : undefined}>
            {icon ?? <Star className="h-4 w-4 text-muted-foreground" />}
          </div>
        </TooltipTrigger><TooltipContent><p>{benefit.name}</p></TooltipContent></Tooltip>;
      }) : <span className="text-sm text-muted-foreground italic">None</span>}
    </div>
  </TooltipProvider></td>;
}

export default function WorkerBenefitColumns({ children, filterModel, appliedFilterModel, onFilterChange, extendedFilters = false }: {
  children: ReactNode;
  filterModel?: WorkerFilters;
  appliedFilterModel?: WorkerFilters;
  onFilterChange?: (filters: WorkerFilters) => void;
  extendedFilters?: boolean;
}) {
  const choices = useWorkerBenefitChoices();
  useEffect(() => {
    if (!filterModel || !onFilterChange || !extendedFilters) return;
    const next = canonicalizeRoleEditor(filterModel);
    if (next !== filterModel) onFilterChange(next);
  }, [filterModel, onFilterChange, extendedFilters]);
  return <TableSectionsProvider sections={[{
    table: "workers", id: "trust.benefits", columnCount: 1,
    filterChips: appliedFilterModel ? benefitFilterChips(appliedFilterModel, choices, extendedFilters) : [],
    headers: <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
      <span>Benefits</span>
    </th>,
    cells: record => <WorkerBenefitCells record={record} />,
  }]}>{children}</TableSectionsProvider>;
}
