import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import type { WorkerFilters } from "@/components/workers/workers-table";
import type { TableFilterChip } from "@/lib/contributed-table-sections";
import { renderIcon } from "@/components/ui/icon-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
interface BenefitChoice { id: string; name: string; isActive: boolean; benefitTypeIcon?: string; color?: string }
export function useWorkerBenefitChoices() {
  return useQuery<BenefitChoice[]>({ queryKey: ["/api/trust-benefits"] }).data ?? [];
}
function selectedIds(filters: WorkerFilters): string[] {
  return filters.benefitIds?.length ? filters.benefitIds
    : filters.benefitId && filters.benefitId !== "all" ? [filters.benefitId] : [];
}
function clearRole(role: "subscriber" | "dependent"): Record<string, undefined> {
  return role === "subscriber"
    ? { isSubscriber: undefined, subscriberSinceFrom: undefined, subscriberSinceThrough: undefined }
    : { isDependent: undefined, dependentSinceFrom: undefined, dependentSinceThrough: undefined };
}
export function canonicalizeRoleEditor(filters: WorkerFilters): WorkerFilters {
  const next = { ...filters };
  let changed = false;
  for (const role of ["subscriber", "dependent"] as const) {
    const key = role === "subscriber" ? "isSubscriber" : "isDependent";
    const from = `${role}SinceFrom` as const, through = `${role}SinceThrough` as const;
    if (filters[key] === "no") {
      delete next[key]; delete next[from]; delete next[through]; changed = true;
    } else if (filters[key] !== "yes" && (filters[from] || filters[through])) {
      next[key] = "yes"; changed = true;
    }
  }
  return changed ? next : filters;
}
export function benefitFilterChips(filters: WorkerFilters, choices: BenefitChoice[], extended: boolean): TableFilterChip[] {
  const ids = selectedIds(filters);
  const chips: TableFilterChip[] = ids.length ? [{
    key: "benefitIds", label: `Benefits: ${ids.map(id => choices.find(choice => choice.id === id)?.name ?? `Unknown (${id})`).join(", ")}`,
    reset: { benefitId: "all", benefitIds: [] },
  }] : [];
  if (extended) for (const role of ["subscriber", "dependent"] as const) {
    const key = role === "subscriber" ? "isSubscriber" : "isDependent";
    const from = filters[`${role}SinceFrom` as const], through = filters[`${role}SinceThrough` as const];
    if (filters[key] === "yes" || from || through) {
      chips.push({ key, label: `${role === "subscriber" ? "Subscriber" : "Dependent"}${from || through ? " · date range" : ""}`, reset: clearRole(role) });
    }
  }
  return chips;
}
interface FilterProps { filters: WorkerFilters; onChange: (filters: WorkerFilters) => void; extendedFilters: boolean }
function RoleControls({ filters, onChange, contextual = false }: Omit<FilterProps, "extendedFilters"> & { contextual?: boolean }) {
  const uniqueId = useId();
  return <>
    {(["subscriber", "dependent"] as const).map(role => {
      const title = role === "subscriber" ? "Subscriber" : "Dependent";
      const key = role === "subscriber" ? "isSubscriber" : "isDependent";
      const from = `${role}SinceFrom` as const, through = `${role}SinceThrough` as const;
      const enabled = filters[key] === "yes" || (filters[key] !== "no" && Boolean(filters[from] || filters[through]));
      const checkboxId = contextual ? `${uniqueId}-${role}` : `is-${role}-filter`;
      const fromId = contextual ? `${uniqueId}-${role}-from` : `${role}-since-from`;
      const throughId = contextual ? `${uniqueId}-${role}-through` : `${role}-since-through`;
      return <div key={role} className={contextual ? "flex flex-wrap items-center gap-3" : "flex items-center gap-3"}>
        <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3">
          <Checkbox id={checkboxId} checked={enabled} aria-label={title} data-testid={`checkbox-is-${role}-filter`}
            onCheckedChange={checked => onChange({ ...filters, ...(checked === true ? { [key]: "yes" } : clearRole(role)) })} />
          <label htmlFor={checkboxId} className="cursor-pointer text-sm font-medium">{title}</label>
        </div>
        {enabled && <div className="flex items-center gap-2">
          <label htmlFor={fromId} className="text-xs text-muted-foreground">{contextual ? "Since" : "Since (optional)"}</label>
          <Input id={fromId} type="month" aria-label={`${title} since from`} value={filters[from] ?? ""}
            onChange={event => onChange({ ...filters, [from]: event.target.value })} className="h-9 w-36 text-foreground"
            data-testid={contextual ? undefined : `input-${role}-since-from`} />
          <label htmlFor={throughId} className="sr-only">{title} since through</label>
          <Input id={throughId} type="month" aria-label={`${title} since through`} value={filters[through] ?? ""}
            onChange={event => onChange({ ...filters, [through]: event.target.value })} className="h-9 w-36 text-foreground"
            data-testid={contextual ? undefined : `input-${role}-since-through`} />
        </div>}
      </div>;
    })}
    <p className="basis-full text-xs text-muted-foreground" aria-live="polite" data-testid="text-benefit-role-filter-help">
      {contextual ? "Select a role, then Apply. Dates filter retained coverage history; leave blank for any month."
        : "Select a role, then click Apply. Leave dates blank for all subscribers or dependents. Optional dates filter the earliest month of retained coverage, not just current coverage."}
    </p>
  </>;
}
export default function LegacyBenefitFilters({ filters, onChange, extendedFilters }: FilterProps) {
  const choices = useWorkerBenefitChoices();
  return <>
    <div className="w-64">
      <Select value={filters.benefitId ?? "all"} onValueChange={benefitId => onChange({ ...filters, benefitId })}>
        <SelectTrigger data-testid="select-benefit-filter"><div className="flex items-center gap-2">
          <Star size={16} className="text-muted-foreground" /><SelectValue placeholder="All Benefits" />
        </div></SelectTrigger>
        <SelectContent><SelectItem value="all">All Benefits</SelectItem>
          {choices.filter(choice => choice.isActive).slice().sort((a, b) => a.name.localeCompare(b.name)).map(choice =>
            <SelectItem key={choice.id} value={choice.id} data-testid={`select-benefit-${choice.id}`}>
              <div className="flex items-center gap-2"><span style={choice.color ? { color: choice.color } : undefined}>
                {renderIcon(choice.benefitTypeIcon, choice.color ? "h-3.5 w-3.5" : "h-3.5 w-3.5 text-muted-foreground") ?? <Star className="h-3.5 w-3.5 text-muted-foreground" />}
              </span><span>{choice.name}</span></div>
            </SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    {extendedFilters && <RoleControls filters={filters} onChange={onChange} />}
  </>;
}
export function ContextualBenefitFilters({ filters, onChange, extendedFilters, header, field, mkOptions }: FilterProps & {
  header: (title: string, summary: string, active: boolean) => ReactNode;
  field: (label: string, control: ReactNode, help?: ReactNode) => ReactNode;
  mkOptions: (values: { id: string; name: string }[], chosen: string[]) => MultiSelectOption[];
}) {
  const choices = useWorkerBenefitChoices();
  const ids = selectedIds(filters);
  return <AccordionItem value="benefits" className="border-0 px-4">
    <AccordionTrigger className="py-3 hover:no-underline">
      {header("Benefits", filters.benefitIds?.length ? `${filters.benefitIds.length} selected`
        : ids.length ? choices.find(choice => choice.id === ids[0])?.name ?? "Benefit selected" : "All benefits", !!ids.length)}
    </AccordionTrigger>
    <AccordionContent className="pt-1"><div className="grid gap-4 pb-2 md:grid-cols-2">
      {field("Benefits", <MultiSelect aria-label="Benefits" value={ids}
        onChange={benefitIds => onChange({ ...filters, benefitId: "all", benefitIds })}
        options={mkOptions(choices.filter(choice => choice.isActive).slice().sort((a, b) => a.name.localeCompare(b.name)), filters.benefitIds ?? [])}
        placeholder="All benefits" searchPlaceholder="Search benefits..." selectionActions testId="select-benefit-filter" />)}
      {extendedFilters && <div className="space-y-3 md:col-span-2"><RoleControls filters={filters} onChange={onChange} contextual /></div>}
    </div></AccordionContent>
  </AccordionItem>;
}
