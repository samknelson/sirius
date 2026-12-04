import { useState, useMemo, useEffect } from "react";
import { ArrowUpDown, Building2, Eye, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Employer, TrustBenefit } from "@shared/schema";
import { Company } from "@shared/schema/employer/company-schema";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { renderIcon } from "@/components/ui/icon-picker";

type EmployerWithCompany = Employer & {
  companyId?: string | null;
  companyName?: string | null;
  industryName?: string | null;
  currentPolicyId?: string | null;
  currentPolicyName?: string | null;
};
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
        key,
        name: b.benefitTypeName || "Other",
        sequence: b.benefitTypeSequence ?? Number.MAX_SAFE_INTEGER,
        benefits: [],
      };
      groups.set(key, group);
    }
    group.benefits.push(b);
  }
  const list = Array.from(groups.values());
  list.sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
  for (const g of list) {
    g.benefits.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

interface ContactIndicator {
  contactId: string;
  contactName: string | null;
  contactTypeName: string | null;
  icon: string | null;
  hasActiveUser: boolean;
}

interface ContactIndicator {
  contactId: string;
  contactName: string | null;
  contactTypeName: string | null;
  icon: string | null;
  hasActiveUser: boolean;
}

interface EmployersTableProps {
  employers: EmployerWithCompany[];
  isLoading: boolean;
  includeInactive: boolean;
  onToggleInactive: () => void;
  showCompany?: boolean;
  companies?: Company[];
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (selectedIds: Set<string>) => void;
  workerCounts?: Record<string, number>;
  benefitCounts?: Record<string, Record<string, number>>;
  contactIndicators?: Record<string, ContactIndicator[]>;
  countsLoading?: boolean;
  showBenefits?: boolean;
  benefits?: BenefitWithIcon[];
}

const avatarColors = [
  "bg-primary/10 text-primary",
  "bg-accent/10 text-accent", 
  "bg-yellow-100 text-yellow-600",
  "bg-purple-100 text-purple-600",
  "bg-red-100 text-red-600",
];

interface EmployerType {
  id: string;
  name: string;
  data?: { icon?: string } | null;
}

export function EmployersTable({ employers, isLoading, includeInactive, onToggleInactive, showCompany, companies = [], selectable = false, selectedIds, onSelectionChange, workerCounts, benefitCounts, contactIndicators, countsLoading = false, showBenefits = false, benefits = [] }: EmployersTableProps) {
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTypeId, setSelectedTypeId] = useState<string>("all");
  const [companyFilter, setCompanyFilter] = useState<string>("all");

  // Fetch employer types for icons
  const { data: employerTypes = [] } = useQuery<EmployerType[]>({
    queryKey: ["/api/employer-types"],
  });

  // Create map for employer type info (icon and name)
  const employerTypeMap = useMemo(() => {
    const map = new Map<string, { icon: string; name: string }>();
    for (const type of employerTypes) {
      const iconName = type.data?.icon || "Building";
      map.set(type.id, { icon: iconName, name: type.name });
    }
    return map;
  }, [employerTypes]);

  // Filter employers based on search query and type
  const filteredEmployers = useMemo(() => {
    return employers.filter(employer => {
      // Filter by employer type
      if (selectedTypeId !== "all" && employer.typeId !== selectedTypeId) {
        return false;
      }
      
      // Filter by search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const id = employer.id.toLowerCase();
        const name = employer.name.toLowerCase();
        const siriusId = String(employer.siriusId ?? "");
        
        if (!id.includes(query) && !name.includes(query) && !siriusId.includes(query)) {
          return false;
        }
      }
      
      // Filter by company
      if (showCompany && companyFilter !== "all") {
        if (companyFilter === "none") {
          if (employer.companyId) return false;
        } else {
          if (employer.companyId !== companyFilter) return false;
        }
      }

      return true;
    });
  }, [employers, searchQuery, selectedTypeId, showCompany, companyFilter]);

  const sortedEmployers = [...filteredEmployers].sort((a, b) => {
    if (sortOrder === "asc") {
      return a.name.localeCompare(b.name);
    }
    return b.name.localeCompare(a.name);
  });

  // Prune selection to currently visible (filtered) rows whenever the visible set changes.
  const visibleIdsKey = sortedEmployers.map((e) => e.id).join(",");
  useEffect(() => {
    if (!selectable || !selectedIds || !onSelectionChange) return;
    if (selectedIds.size === 0) return;
    const visible = new Set(sortedEmployers.map((e) => e.id));
    let changed = false;
    const pruned = new Set<string>();
    selectedIds.forEach((id) => {
      if (visible.has(id)) {
        pruned.add(id);
      } else {
        changed = true;
      }
    });
    if (changed) {
      onSelectionChange(pruned);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleIdsKey, selectable]);

  const toggleSort = () => {
    setSortOrder(sortOrder === "asc" ? "desc" : "asc");
  };

  const benefitGroups = useMemo(() => groupBenefitsByType(benefits), [benefits]);

  if (isLoading) {
    return (
      <Card className="shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/30">
          <Skeleton className="h-6 w-48" />
        </div>
        <CardContent className="p-0">
          <div className="space-y-4 p-6">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex items-center space-x-4">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-8 w-16" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-foreground">Employers Database</h2>
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <ArrowUpDown className="text-muted-foreground" size={16} />
                <span className="text-sm text-muted-foreground">Sort by Name</span>
              </div>
              <span className="text-sm font-medium text-primary" data-testid="text-total-employers">
                {filteredEmployers.length} of {employers.length}
              </span>
            </div>
          </div>
          
          {/* Search Input */}
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={16} />
            <Input
              type="text"
              placeholder="Search by Record ID or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
              data-testid="input-search-employers"
            />
          </div>
          
          {/* Filters Row */}
          <div className="flex items-center gap-4 flex-wrap">
            {/* Include Inactive Toggle */}
            <div className="flex items-center space-x-2">
              <Checkbox
                id="include-inactive"
                checked={includeInactive}
                onCheckedChange={onToggleInactive}
                data-testid="checkbox-include-inactive"
              />
              <Label
                htmlFor="include-inactive"
                className="text-sm text-muted-foreground cursor-pointer"
              >
                Include inactive employers
              </Label>
            </div>
            
            {/* Employer Type Filter */}
            <div className="flex items-center gap-2">
              <Select value={selectedTypeId} onValueChange={setSelectedTypeId}>
                <SelectTrigger className="w-[180px]" data-testid="select-employer-type-filter">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {employerTypes.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      <div className="flex items-center gap-2">
                        {renderIcon(type.data?.icon || "Building2", "w-4 h-4")}
                        <span>{type.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Company Filter */}
            {showCompany && (
              <div className="flex items-center space-x-2">
                <Label className="text-sm text-muted-foreground whitespace-nowrap">Company:</Label>
                <Select value={companyFilter} onValueChange={setCompanyFilter}>
                  <SelectTrigger className="w-[200px] h-8 text-sm" data-testid="select-company-filter">
                    <SelectValue placeholder="All companies" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" data-testid="select-company-all">All</SelectItem>
                    <SelectItem value="none" data-testid="select-company-none">No company</SelectItem>
                    {companies.map((c) => (
                      <SelectItem key={c.id} value={c.id} data-testid={`select-company-${c.id}`}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-muted/20">
              {showBenefits && benefitGroups.length > 0 && (
                <tr>
                  <th colSpan={(selectable ? 1 : 0) + 3} />
                  {benefitGroups.map((g) => (
                    <th
                      key={g.key}
                      colSpan={g.benefits.length}
                      className="px-2 py-1.5 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-l border-border"
                      data-testid={`th-benefit-group-${g.key}`}
                    >
                      {g.name}
                    </th>
                  ))}
                  <th />
                </tr>
              )}
              <tr>
                {selectable && (
                  <th className="px-6 py-3 text-left w-10">
                    <Checkbox
                      checked={
                        sortedEmployers.length > 0 &&
                        sortedEmployers.every((e) => selectedIds?.has(e.id))
                      }
                      onCheckedChange={(checked) => {
                        if (!onSelectionChange) return;
                        const next = new Set(selectedIds ?? []);
                        if (checked) {
                          sortedEmployers.forEach((e) => next.add(e.id));
                        } else {
                          sortedEmployers.forEach((e) => next.delete(e.id));
                        }
                        onSelectionChange(next);
                      }}
                      data-testid="checkbox-select-all-employers"
                      aria-label="Select all visible employers"
                    />
                  </th>
                )}
                <th 
                  className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground transition-colors"
                  onClick={toggleSort}
                  data-testid="button-sort-name"
                >
                  <div className="flex items-center space-x-2">
                    <span>Employer Name</span>
                    <ArrowUpDown size={12} />
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  <span>Contacts</span>
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                  <span>Workers</span>
                </th>
                {showBenefits && benefitGroups.map((g) =>
                  g.benefits.map((b, i) => (
                    <th
                      key={b.id}
                      className={`px-2 py-3 text-center text-xs font-medium text-muted-foreground whitespace-nowrap ${i === 0 ? "border-l border-border" : ""}`}
                      title={b.name}
                      data-testid={`th-benefit-${b.id}`}
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            className="inline-flex justify-center"
                            style={b.color ? { color: b.color } : undefined}
                          >
                            {renderIcon(b.benefitTypeIcon || "Circle", b.color ? "w-4 h-4" : "w-4 h-4 text-muted-foreground")}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{b.name}</TooltipContent>
                      </Tooltip>
                    </th>
                  ))
                )}
                <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  <span>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="bg-background divide-y divide-border">
              {sortedEmployers.map((employer, index) => (
                <tr key={employer.id} className="hover:bg-muted/30 transition-colors" data-testid={`row-employer-${employer.id}`}>
                  {selectable && (
                    <td className="px-6 py-4 whitespace-nowrap w-10">
                      <Checkbox
                        checked={selectedIds?.has(employer.id) ?? false}
                        onCheckedChange={(checked) => {
                          if (!onSelectionChange) return;
                          const next = new Set(selectedIds ?? []);
                          if (checked) {
                            next.add(employer.id);
                          } else {
                            next.delete(employer.id);
                          }
                          onSelectionChange(next);
                        }}
                        data-testid={`checkbox-select-employer-${employer.id}`}
                        aria-label={`Select ${employer.name}`}
                      />
                    </td>
                  )}
                  <td className="px-6 py-4 whitespace-nowrap">
                    {showCompany && employer.companyName && (
                      <div
                        className="text-xs text-muted-foreground"
                        data-testid={`text-employer-company-${employer.id}`}
                      >
                        {employer.companyName}
                      </div>
                    )}
                    <Link
                      href={`/employers/${employer.id}`}
                      className="text-sm font-medium text-primary hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      data-testid={`text-employer-name-${employer.id}`}
                    >
                      {employer.name}
                    </Link>
                    {!employer.isActive && (
                      <span
                        className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200"
                        data-testid={`badge-inactive-employer-${employer.id}`}
                      >
                        Inactive
                      </span>
                    )}
                    {(employer.industryName || employer.currentPolicyName) && (
                      <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                        {employer.industryName && (
                          <span data-testid={`text-employer-industry-${employer.id}`}>
                            {employer.industryName}
                          </span>
                        )}
                        {employer.industryName && employer.currentPolicyName && (
                          <span aria-hidden="true">·</span>
                        )}
                        {employer.currentPolicyName && (
                          <span data-testid={`text-employer-policy-${employer.id}`}>
                            {employer.currentPolicyName}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4" data-testid={`cell-employer-contacts-${employer.id}`}>
                    {(() => {
                      const list = contactIndicators?.[employer.id] ?? [];
                      if (list.length === 0) {
                        return <span className="text-sm text-muted-foreground">—</span>;
                      }
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 max-w-[220px]">
                          {list.map((c, i) => (
                            <Tooltip key={`${c.contactId}-${i}`}>
                              <TooltipTrigger asChild>
                                <span
                                  className={
                                    c.hasActiveUser
                                      ? "text-green-600 dark:text-green-400"
                                      : "text-muted-foreground/60"
                                  }
                                  data-testid={`contact-indicator-${employer.id}-${c.contactId}`}
                                >
                                  {renderIcon(c.icon || "User", "w-4 h-4") || renderIcon("User", "w-4 h-4")}
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>
                                <div className="text-xs">
                                  <div className="font-medium">{c.contactName || "Unnamed contact"}</div>
                                  {c.contactTypeName && (
                                    <div className="text-muted-foreground">{c.contactTypeName}</div>
                                  )}
                                  <div>{c.hasActiveUser ? "Active user" : "No active user"}</div>
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          ))}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm" data-testid={`text-employer-worker-count-${employer.id}`}>
                    {countsLoading && !workerCounts ? (
                      <Skeleton className="h-4 w-8 ml-auto" />
                    ) : (workerCounts?.[employer.id] ?? 0) > 0 ? (
                      <span className="font-medium tabular-nums">{workerCounts?.[employer.id]}</span>
                    ) : (
                      <span className="text-muted-foreground tabular-nums">0</span>
                    )}
                  </td>
                  {showBenefits && benefitGroups.map((g) =>
                    g.benefits.map((b, i) => {
                    const count = benefitCounts?.[employer.id]?.[b.id] ?? 0;
                    return (
                      <td
                        key={b.id}
                        className={`px-2 py-4 whitespace-nowrap text-center text-sm ${i === 0 ? "border-l border-border" : ""}`}
                        data-testid={`text-employer-benefit-count-${employer.id}-${b.id}`}
                      >
                        {countsLoading && !benefitCounts ? (
                          <Skeleton className="h-4 w-6 mx-auto" />
                        ) : count > 0 ? (
                          <span className="font-medium tabular-nums">{count}</span>
                        ) : (
                          <span className="text-muted-foreground tabular-nums">0</span>
                        )}
                      </td>
                    );
                  }))}
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <div className="flex items-center space-x-2">
                      <Link
                        href={`/employers/${employer.id}/wizards`}
                        className="text-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
                        aria-label={`View ${employer.name} Wizards`}
                        data-testid={`link-employer-wizards-${employer.id}`}
                      >
                        Wizards
                      </Link>
                      <Link href={`/employers/${employer.id}`}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="p-2 text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950"
                          title="View employer"
                          data-testid={`button-view-employer-${employer.id}`}
                        >
                          <Eye size={12} />
                        </Button>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {employers.length === 0 && !isLoading && (
          <div className="px-6 py-12 text-center border-t border-border">
            <div className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
                <Building2 className="text-muted-foreground" size={32} />
              </div>
              <div>
                <h3 className="text-lg font-medium text-foreground mb-2">No employers found</h3>
                <p className="text-muted-foreground">Add your first employer using the Add tab.</p>
              </div>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
