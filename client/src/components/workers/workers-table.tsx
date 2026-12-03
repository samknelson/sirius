import { formatEmployerLabel, sortEmployerOptions } from "@/lib/employer-options";
import { useState, useMemo, useEffect } from "react";
import { ArrowUpDown, User, Eye, Search, Home, Building2, MapPin, CheckCircle2, XCircle, Scale, Stethoscope, Smile, Eye as EyeIcon, Star, Download, GraduationCap, Heart, Laptop, ShoppingBag, Mail, Phone, FileText, Briefcase, Users, Landmark, type LucideIcon } from "lucide-react";
import { renderIcon } from "@/components/ui/icon-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Worker, Contact, PhoneNumber, Employer, ContactPostal } from "@shared/schema";
import { ComponentConfig } from "@shared/components";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { parsePhoneNumber } from "libphonenumber-js";
import {
  normalizeWorkerBenefitRoleFilters,
  type WorkerBenefitRoleFilters,
} from "@shared/worker-benefit-role-filters";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ContextualWorkerFilters } from "@/components/workers/contextual-worker-filters";
import { useAuth } from "@/contexts/AuthContext";
import { useTerminology } from "@/contexts/TerminologyContext";
import { normalizeWorkerDirectoryFilters, type WorkerDirectoryFilters } from "@shared/worker-directory-filters";
import { getDisplayedWorkerEmployers } from "./employer-display";

export interface WorkerFilters extends Omit<Partial<WorkerDirectoryFilters>, "workStatusActive" | "isSteward"> {
  employerId: string;
  employerTypeId: string;
  bargainingUnitId: string;
  benefitId: string;
  benefitIds?: string[];
  contactStatus: string;
  hasMultipleEmployers?: boolean;
  jobTitle: string;
  memberStatusId: string;
  representativeId?: string;
  isSubscriber?: "any" | "yes" | "no";
  isDependent?: "any" | "yes" | "no";
  subscriberSinceFrom?: string;
  subscriberSinceThrough?: string;
  dependentSinceFrom?: string;
  dependentSinceThrough?: string;
  employerIds?: string[];
  employmentMode?: "current" | "ever" | "custom";
  employmentStatusIds?: string[];
  memberStatusIds?: string[];
  bargainingUnitIds?: string[];
  workStatusIds?: string[];
  workStatusActive?: "all" | "yes" | "no";
  isSteward?: "all" | "yes" | "no";
  representativeIds?: string[];
  fieldRepIds?: string[];
  enableBenefitRoleFilters?: boolean;
}

interface WorkersTableProps {
  workers: Worker[];
  isLoading: boolean;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  nameIdQuery?: string;
  onNameIdChange?: (query: string) => void;
  contactQuery?: string;
  onContactChange?: (query: string) => void;
  ssnQuery?: string;
  onSsnChange?: (query: string) => void;
  onSecureExport?: (filters: Record<string, unknown>) => void;
  onApplySearch?: () => void;
  appliedNameId?: string;
  appliedContact?: string;
  sortOrder?: "asc" | "desc";
  onSortOrderChange?: (order: "asc" | "desc") => void;
  sortBy?: "lastName" | "firstName" | "employer";
  onSortByChange?: (sortBy: "lastName" | "firstName" | "employer") => void;
  filters?: WorkerFilters;
  onFiltersChange?: (filters: WorkerFilters) => void;
  onClearFilters?: () => void;
  onRemoveAppliedFilter?: (key: keyof WorkerFilters | "contactSearch" | "nameIdSearch") => void;
  enableContextualFilters?: boolean;
  /** Last-applied filters (apply-button model); used for CSV export so it matches the visible list. */
  appliedFilters?: WorkerFilters;
  /** Opt in only on the workers page; other table consumers do not support these controls. */
  enableBenefitRoleFilters?: boolean;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (selectedIds: Set<string>) => void;
  disabledIds?: Set<string>;
}

interface WorkerBenefit {
  id: string;
  name: string;
  typeName: string;
  typeIcon?: string;
  color?: string;
}

interface CardcheckStatusSummary {
  workerId: string;
  definitionId: string;
  definitionName: string;
  definitionIcon: string;
  status: 'signed' | 'pending' | 'revoked' | 'none';
}

interface WorkerWithContact extends Worker {
  contactName?: string;
  email?: string;
  phoneNumber?: string;
  given?: string;
  middle?: string;
  family?: string;
  employers?: EmployerInfo[];
  address?: ContactPostal | null;
  benefitTypes?: string[];
  benefitIds?: string[];
  benefits?: WorkerBenefit[];
  workStatusName?: string;
  bargainingUnitCode?: string | null;
  bargainingUnitName?: string | null;
  denormMsIdsParsed?: string[];
}

interface MemberStatusOption {
  id: string;
  name: string;
  code: string | null;
  industryId: string;
  data?: { color?: string } | null;
}

interface EmployerInfo {
  id: string;
  name: string;
  isHome: boolean;
  employmentStatusId?: string;
  employmentStatusName?: string;
  employmentStatusCode?: string;
  employmentStatusEmployed?: boolean;
  employmentStatusColor?: string;
  employerTypeId?: string;
  employerTypeName?: string;
  employerTypeIcon?: string;
}

interface WorkerEmployerSummary {
  workerId: string;
  employers: EmployerInfo[];
  homeEmployerId: string | null;
}

const avatarColors = [
  "bg-primary/10 text-primary",
  "bg-accent/10 text-accent", 
  "bg-yellow-100 text-yellow-600",
  "bg-purple-100 text-purple-600",
  "bg-red-100 text-red-600",
];

export function WorkersTable({ 
  workers, 
  isLoading,
  page = 1,
  pageSize = 50,
  totalPages = 1,
  total = 0,
  onPageChange,
  nameIdQuery: externalNameIdQuery,
  onNameIdChange,
  contactQuery: externalContactQuery,
  onContactChange,
  ssnQuery,
  onSsnChange,
  onSecureExport,
  onApplySearch,
  appliedNameId: externalAppliedNameId,
  appliedContact: externalAppliedContact,
  sortOrder: externalSortOrder,
  onSortOrderChange,
  sortBy: externalSortBy,
  onSortByChange,
  filters: externalFilters,
  onFiltersChange,
  onClearFilters,
  onRemoveAppliedFilter,
  enableContextualFilters = false,
  appliedFilters: externalAppliedFilters,
  enableBenefitRoleFilters = false,
  selectable = false,
  selectedIds,
  onSelectionChange,
  disabledIds,
}: WorkersTableProps) {
  const { hasPermission } = useAuth();
  const { term } = useTerminology();
  const canReadStaffWorkerIds = hasPermission("staff");
  const [openWorkerFilterSections, setOpenWorkerFilterSections] = useState(["contact"]);
  const isPaginated = onPageChange !== undefined;
  const [internalSortOrder, setInternalSortOrder] = useState<"asc" | "desc">("asc");
  const [internalSortBy, setInternalSortBy] = useState<"lastName" | "firstName" | "employer">("lastName");
  const [internalNameIdQuery, setInternalNameIdQuery] = useState("");
  const [internalContactQuery, setInternalContactQuery] = useState("");
  const [internalFilters, setInternalFilters] = useState<WorkerFilters>({
    employerId: "all",
    employerTypeId: "all",
    bargainingUnitId: "all",
    benefitId: "all",
    contactStatus: "all",
    jobTitle: "",
    memberStatusId: "all",
  });
  
  const sortOrder = externalSortOrder ?? internalSortOrder;
  const setSortOrder = onSortOrderChange ?? setInternalSortOrder;
  const sortBy = externalSortBy ?? internalSortBy;
  const setSortBy = onSortByChange ?? setInternalSortBy;
  const nameIdQuery = externalNameIdQuery ?? internalNameIdQuery;
  const setNameIdQuery = onNameIdChange ?? setInternalNameIdQuery;
  const contactQuery = externalContactQuery ?? internalContactQuery;
  const setContactQuery = onContactChange ?? setInternalContactQuery;
  
  // Use external filters if provided (server-side filtering), otherwise use internal
  const filters = externalFilters ?? internalFilters;
  const setFilters = onFiltersChange ?? setInternalFilters;
  
  const selectedEmployerId = filters.employerId;
  const selectedBenefitId = filters.benefitId;
  const selectedBenefitIds = filters.benefitIds?.length
    ? filters.benefitIds
    : selectedBenefitId !== "all" ? [selectedBenefitId] : [];
  const contactStatusFilter = filters.contactStatus;
  const selectedEmployerTypeId = filters.employerTypeId;
  const selectedBargainingUnitId = filters.bargainingUnitId;
  
  // Helper to update a single filter
  const updateFilter = (key: keyof WorkerFilters, value: string) => {
    setFilters({ ...filters, [key]: value });
  };

  // Fetch component configs to check if trust benefits is enabled
  const { data: componentConfigs = [], isSuccess: componentConfigsLoaded } = useQuery<ComponentConfig[]>({
    queryKey: ["/api/components/config"],
  });
  const trustBenefitsEnabled = componentConfigs.find(c => c.componentId === "trust.benefits")?.enabled ?? false;
  const cardcheckEnabled = componentConfigs.find(c => c.componentId === "cardcheck")?.enabled ?? false;
  const politicalEnabled = componentConfigs.find(c => c.componentId === "sitespecific.btu.political")?.enabled ?? false;
  // The role controls are affirmative checkboxes. Date-only values can exist
  // in saved/legacy filter state, so surface their intent as checked rather
  // than hiding the dates and making the filter impossible to inspect.
  const subscriberRoleEnabled =
    filters.isSubscriber === "yes" ||
    (filters.isSubscriber !== "no" &&
      Boolean(filters.subscriberSinceFrom || filters.subscriberSinceThrough));
  const dependentRoleEnabled =
    filters.isDependent === "yes" ||
    (filters.isDependent !== "no" &&
      Boolean(filters.dependentSinceFrom || filters.dependentSinceThrough));
  const showBenefitRoleFilters = enableBenefitRoleFilters && trustBenefitsEnabled;

  const setBenefitRoleEnabled = (
    role: "subscriber" | "dependent",
    checked: boolean,
  ) => {
    if (checked) {
      setFilters({
        ...filters,
        [role === "subscriber" ? "isSubscriber" : "isDependent"]: "yes",
      });
      return;
    }

    const nextFilters = { ...filters };
    if (role === "subscriber") {
      delete nextFilters.isSubscriber;
      delete nextFilters.subscriberSinceFrom;
      delete nextFilters.subscriberSinceThrough;
    } else {
      delete nextFilters.isDependent;
      delete nextFilters.dependentSinceFrom;
      delete nextFilters.dependentSinceThrough;
    }
    setFilters(nextFilters);
  };

  // Values from the previous select-based UI can persist in a bookmarked URL
  // or pending state. A legacy negative selection now means unchecked/no
  // restriction; a date-only selection retains its intent by becoming the
  // affirmative checkbox state.
  useEffect(() => {
    const nextFilters = { ...filters };
    let changed = false;

    if (filters.isSubscriber === "no") {
      delete nextFilters.isSubscriber;
      delete nextFilters.subscriberSinceFrom;
      delete nextFilters.subscriberSinceThrough;
      changed = true;
    } else if (
      filters.isSubscriber !== "yes" &&
      (filters.subscriberSinceFrom || filters.subscriberSinceThrough)
    ) {
      nextFilters.isSubscriber = "yes";
      changed = true;
    }

    if (filters.isDependent === "no") {
      delete nextFilters.isDependent;
      delete nextFilters.dependentSinceFrom;
      delete nextFilters.dependentSinceThrough;
      changed = true;
    } else if (
      filters.isDependent !== "yes" &&
      (filters.dependentSinceFrom || filters.dependentSinceThrough)
    ) {
      nextFilters.isDependent = "yes";
      changed = true;
    }

    if (changed) setFilters(nextFilters);
  }, [filters, setFilters]);

  // Reset benefit filter when trust.benefits is disabled
  useEffect(() => {
    if (!componentConfigsLoaded) return;
    if (!trustBenefitsEnabled && (selectedBenefitId !== "all" || filters.benefitIds?.length)) {
      setFilters({ ...filters, benefitId: "all", benefitIds: [] });
    }
  }, [componentConfigsLoaded, trustBenefitsEnabled, selectedBenefitId, filters.benefitIds]);

  // Role-history controls are opt-in because this table is also used by
  // recipient-selection pages whose endpoints do not support them.
  useEffect(() => {
    if (!componentConfigsLoaded) return;
    if (!showBenefitRoleFilters && enableBenefitRoleFilters) {
      const {
        isSubscriber: _isSubscriber,
        isDependent: _isDependent,
        subscriberSinceFrom: _subscriberSinceFrom,
        subscriberSinceThrough: _subscriberSinceThrough,
        dependentSinceFrom: _dependentSinceFrom,
        dependentSinceThrough: _dependentSinceThrough,
        ...withoutRoleFilters
      } = filters;
      if (
        _isSubscriber !== undefined ||
        _isDependent !== undefined ||
        _subscriberSinceFrom !== undefined ||
        _subscriberSinceThrough !== undefined ||
        _dependentSinceFrom !== undefined ||
        _dependentSinceThrough !== undefined
      ) {
        setFilters(withoutRoleFilters);
      }
    }
  }, [componentConfigsLoaded, enableBenefitRoleFilters, filters, setFilters, showBenefitRoleFilters]);

  // Reset member status filter when cardcheck is disabled
  useEffect(() => {
    if (!componentConfigsLoaded) return;
    if (!cardcheckEnabled && filters.memberStatusId !== "all") {
      updateFilter("memberStatusId", "all");
    }
  }, [componentConfigsLoaded, cardcheckEnabled, filters.memberStatusId]);

  // Reset representative filter when political component is disabled
  useEffect(() => {
    if (!componentConfigsLoaded) return;
    if (!politicalEnabled && filters.representativeId && filters.representativeId !== "all") {
      updateFilter("representativeId", "all");
    }
  }, [componentConfigsLoaded, politicalEnabled, filters.representativeId]);

  const { data: politicalOfficials = [] } = useQuery<{ id: string; name: string; officeName: string; level: string }[]>({
    queryKey: ["/api/sitespecific/btu/political/officials"],
    enabled: politicalEnabled && canReadStaffWorkerIds,
  });

  // Fetch worker-employer summary
  const {
    data: workerEmployers = [],
    isPending: workerEmployersPending,
    isError: workerEmployersError,
    isFetching: workerEmployersFetching,
    refetch: retryWorkerEmployers,
  } = useQuery<WorkerEmployerSummary[]>({
    queryKey: ["/api/workers/employers/summary"],
    enabled: workers.length > 0,
  });

  // Fetch current month benefits for all workers (only when trust.benefits is enabled)
  const { data: workerCurrentBenefits = [] } = useQuery<any[]>({
    queryKey: ["/api/workers/benefits/current"],
    enabled: workers.length > 0 && trustBenefitsEnabled,
  });

  // Fetch employers for filter dropdown
  const { data: employers = [] } = useQuery<(Employer & { companyName?: string | null })[]>({
    queryKey: ["/api/employers"],
  });

  // Fetch employer types for filter dropdown icons
  const { data: employerTypes = [] } = useQuery<{ id: string; name: string; data?: Record<string, unknown> | null }[]>({
    queryKey: ["/api/options/employer-type"],
  });

  // Fetch bargaining units for filter dropdown
  const { data: bargainingUnits = [] } = useQuery<{ id: string; siriusId: string; name: string; data?: { icon?: string } | null }[]>({
    queryKey: ["/api/bargaining-units"],
  });

  const bargainingUnitsEnabled =
    componentConfigs.find(config => config.componentId === "bargainingunits")?.enabled ?? false;
  const stewardEnabled =
    componentConfigs.find(config => config.componentId === "worker.steward")?.enabled ?? false;
  const btuEnabled =
    componentConfigs.find(config => config.componentId === "sitespecific.btu")?.enabled ?? false;
  const { data: employmentStatusOptions = [] } = useQuery<{
    id: string; name: string; code?: string | null; employed?: boolean;
  }[]>({
    queryKey: ["/api/options/employment-status"],
    enabled: enableContextualFilters && canReadStaffWorkerIds,
  });
  const { data: workStatusOptions = [] } = useQuery<{
    id: string; name: string; data?: { isActive?: boolean | string } | null;
  }[]>({
    queryKey: ["/api/options/worker-ws"],
    enabled: enableContextualFilters && canReadStaffWorkerIds,
  });
  const { data: industryOptions = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["/api/options/industry"],
    enabled: enableContextualFilters && canReadStaffWorkerIds && cardcheckEnabled,
  });
  const {
    data: fieldRepOptions = [],
    isLoading: fieldRepsLoading,
    isError: fieldRepsError,
    refetch: retryFieldReps,
  } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["/api/sitespecific/btu/territories/field-reps"],
    enabled: enableContextualFilters && canReadStaffWorkerIds && btuEnabled,
  });

  
  // Create map for employer type icons
  const employerTypeIconMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const type of employerTypes) {
      const iconName = type.data?.icon;
      if (typeof iconName === "string") {
        map.set(type.id, iconName);
      }
    }
    return map;
  }, [employerTypes]);

  // Create map for bargaining unit icons (by ID)
  const bargainingUnitIconMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const unit of bargainingUnits) {
      const iconName = unit.data?.icon;
      if (typeof iconName === "string") {
        map.set(unit.id, iconName);
      }
    }
    return map;
  }, [bargainingUnits]);

  // Fetch trust benefits for filter dropdown (only when trust.benefits is enabled)
  const { data: trustBenefits = [] } = useQuery<any[]>({
    queryKey: ["/api/trust-benefits"],
    enabled: trustBenefitsEnabled,
  });

  // Fetch cardcheck status summary (only when cardcheck is enabled)
  const { data: cardcheckStatusSummary = [] } = useQuery<CardcheckStatusSummary[]>({
    queryKey: ["/api/cardchecks/status-summary"],
    enabled: workers.length > 0 && cardcheckEnabled,
  });

  // Fetch cardcheck definitions for filters (only when cardcheck is enabled)
  const { data: cardcheckDefinitions = [] } = useQuery<{ id: string; name: string; data?: { icon?: string } | null }[]>({
    queryKey: ["/api/cardcheck/definitions"],
    enabled: cardcheckEnabled,
    staleTime: 0,
  });

  // Create map for worker cardcheck statuses
  const cardcheckMap = useMemo(() => {
    const map = new Map<string, CardcheckStatusSummary[]>();
    for (const summary of cardcheckStatusSummary) {
      if (!map.has(summary.workerId)) {
        map.set(summary.workerId, []);
      }
      map.get(summary.workerId)!.push(summary);
    }
    return map;
  }, [cardcheckStatusSummary]);

  // Get cardcheck definitions with icons for filter dropdowns
  // Use status summary as primary source (synced with column display), 
  // fall back to definitions for definitions without worker records yet
  const cardcheckDefinitionsWithIcons = useMemo(() => {
    const defsMap = new Map<string, { id: string; name: string; icon: string }>();
    
    // First, add definitions from status summary (always in sync with column display)
    for (const summary of cardcheckStatusSummary) {
      if (summary.definitionIcon && !defsMap.has(summary.definitionId)) {
        defsMap.set(summary.definitionId, {
          id: summary.definitionId,
          name: summary.definitionName,
          icon: summary.definitionIcon,
        });
      }
    }
    
    // Then add any additional definitions with icons from definitions query
    for (const def of cardcheckDefinitions) {
      if (def.data?.icon && !defsMap.has(def.id)) {
        defsMap.set(def.id, {
          id: def.id,
          name: def.name,
          icon: def.data.icon,
        });
      }
    }
    
    return Array.from(defsMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [cardcheckStatusSummary, cardcheckDefinitions]);

  // Fetch member status options (when cardcheck is enabled, for membership column)
  const { data: memberStatusOptions = [] } = useQuery<MemberStatusOption[]>({
    queryKey: ["/api/options/worker-ms"],
    enabled: cardcheckEnabled,
  });

  // Create map for member status lookup by ID
  const memberStatusMap = useMemo(() => {
    const map = new Map<string, MemberStatusOption>();
    for (const ms of memberStatusOptions) {
      map.set(ms.id, ms);
    }
    return map;
  }, [memberStatusOptions]);

  // Fetch worker ID types configured to show on lists
  const {
    data: showOnListsIdTypes = [],
    isError: showOnListsTypesError,
    refetch: retryShowOnListsTypes,
  } = useQuery<{ id: string; name: string; sequence?: number }[]>({
    queryKey: ["/api/worker-id-types/show-on-lists"],
    enabled: canReadStaffWorkerIds,
  });
  const orderedShowOnListsIdTypes = useMemo(
    () => showOnListsIdTypes.every(type => typeof type.sequence === "number")
      ? [...showOnListsIdTypes].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      : showOnListsIdTypes,
    [showOnListsIdTypes],
  );

  // Fetch worker IDs for show-on-lists types
  const workerIdsList = useMemo(() => workers.map((w: any) => w.id), [workers]);
  const workerIdsForListRequest = workerIdsList;
  const {
    data: workerIdsForList = [],
    isError: workerIdsForListError,
    refetch: retryWorkerIdsForList,
  } = useQuery<{ workerId: string; typeId: string; value: string }[]>({
    queryKey: ["/api/worker-ids/for-list", workerIdsForListRequest],
    queryFn: async () => {
      if (workerIdsForListRequest.length === 0 || orderedShowOnListsIdTypes.length === 0) return [];
      return apiRequest("POST", "/api/worker-ids/for-list", { workerIds: workerIdsForListRequest });
    },
    enabled: canReadStaffWorkerIds && workerIdsForListRequest.length > 0 && orderedShowOnListsIdTypes.length > 0,
  });

  // Create map: workerId -> { typeId -> value }
  const workerIdValueMap = useMemo(() => {
    const map = new Map<string, Map<string, string>>();
    for (const item of workerIdsForList) {
      if (!map.has(item.workerId)) {
        map.set(item.workerId, new Map());
      }
      map.get(item.workerId)!.set(item.typeId, item.value);
    }
    return map;
  }, [workerIdsForList]);

  // Effective worker-list column settings (display mode of the Membership
  // column). Defaults to member-status when unconfigured, matching today's
  // behavior exactly.
  const { data: listSettings } = useQuery<{
    displayMode: "member-status" | "authorization";
    accountConfigured: boolean;
    cardcheckDefinitionIds: string[];
  }>({
    queryKey: ["/api/workers/list-settings"],
    enabled: cardcheckEnabled,
  });
  const authorizationMode = listSettings?.displayMode === "authorization";

  // Batch "has a signed cardcheck of a configured definition" lookup —
  // only needed in authorization mode.
  const { data: cardcheckAuthMap = {} } = useQuery<Record<string, boolean>>({
    queryKey: ["/api/workers/cardcheck-authorizations", workerIdsList],
    queryFn: async () => {
      if (workerIdsList.length === 0) return {};
      const res = await fetch("/api/workers/cardcheck-authorizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workerIds: workerIdsList }),
        credentials: "include",
      });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: workerIdsList.length > 0 && cardcheckEnabled && authorizationMode,
  });

  // Batch active-election + resolved-policy lookup — only needed in
  // authorization mode. Policy is derived server-side via the
  // policy-resolution service (the election's stored policy id is
  // legacy/audit only).
  const { data: electionPolicyMap = {} } = useQuery<Record<string, { hasActiveElection: boolean; policyName: string | null }>>({
    queryKey: ["/api/workers/election-policies", workerIdsList],
    queryFn: async () => {
      if (workerIdsList.length === 0) return {};
      const res = await fetch("/api/workers/election-policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workerIds: workerIdsList }),
        credentials: "include",
      });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: workerIdsList.length > 0 && cardcheckEnabled && authorizationMode,
  });

  // Fetch latest dues payment (and account balance) for displayed workers
  const { data: latestDuesMap = {} } = useQuery<Record<string, { amount?: string; date?: string; balance?: string }>>({
    queryKey: ["/api/workers/latest-dues", workerIdsList],
    queryFn: async () => {
      if (workerIdsList.length === 0) return {};
      const res = await fetch("/api/workers/latest-dues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workerIds: workerIdsList }),
        credentials: "include",
      });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: workerIdsList.length > 0 && cardcheckEnabled,
  });

  // Create map for worker employers
  const employerMap = new Map(workerEmployers.map(we => [we.workerId, we.employers]));

  // Create map for worker current benefits
  const currentBenefitsMap = new Map(workerCurrentBenefits.map((wb: any) => [wb.workerId, wb.benefits]));

  // Add employer information to workers (contact, phone, and address data already included in workers from optimized endpoint)
  const workersWithNames: WorkerWithContact[] = workers.map((worker: any) => {
    const employers = employerMap.get(worker.id) || [];
    
    let formattedPhone = '';
    if (worker.phone_number) {
      try {
        const parsed = parsePhoneNumber(worker.phone_number, 'US');
        formattedPhone = parsed ? parsed.formatNational() : worker.phone_number;
      } catch {
        formattedPhone = worker.phone_number;
      }
    }
    
    // Build address object if address data exists
    let address: ContactPostal | null = null;
    if (worker.address_id) {
      address = {
        id: worker.address_id,
        contactId: worker.contact_id,
        friendlyName: worker.address_friendly_name,
        street: worker.address_street,
        street2: worker.address_street2 || null,
        city: worker.address_city,
        state: worker.address_state,
        postalCode: worker.address_postal_code,
        country: worker.address_country,
        isPrimary: worker.address_is_primary,
        isActive: true,
        validationResponse: null,
        latitude: null,
        longitude: null,
        accuracy: null,
        source: 'admin',
        deliverabilityStatus: 'unknown',
        lastVerifiedAt: null,
        needsReview: false,
      };
    }
    
    // Parse benefit types from JSON array
    let benefitTypes: string[] = [];
    if (worker.benefit_types) {
      try {
        benefitTypes = Array.isArray(worker.benefit_types) 
          ? worker.benefit_types 
          : JSON.parse(worker.benefit_types);
      } catch {
        benefitTypes = [];
      }
    }
    
    // Parse benefit IDs from JSON array
    let benefitIds: string[] = [];
    if (worker.benefit_ids) {
      try {
        benefitIds = Array.isArray(worker.benefit_ids) 
          ? worker.benefit_ids 
          : JSON.parse(worker.benefit_ids);
      } catch {
        benefitIds = [];
      }
    }
    
    // Parse benefits from JSON array
    let benefits: WorkerBenefit[] = [];
    if (worker.benefits) {
      try {
        benefits = Array.isArray(worker.benefits) 
          ? worker.benefits 
          : JSON.parse(worker.benefits);
      } catch {
        benefits = [];
      }
    }
    
    return {
      ...worker,
      contactId: worker.contact_id,
      siriusId: worker.sirius_id,
      denormWsId: worker.denorm_ws_id,
      denormJobTitle: worker.denorm_job_title,
      denormHomeEmployerId: worker.denorm_home_employer_id,
      denormEmployerIds: worker.denorm_employer_ids,
      contactName: worker.contact_name || 'Unknown',
      email: worker.contact_email || '',
      phoneNumber: formattedPhone,
      given: worker.given,
      middle: worker.middle,
      family: worker.family,
      employers,
      address,
      benefitTypes,
      benefitIds,
      benefits,
      workStatusName: worker.work_status_name || '',
      bargainingUnitId: worker.bargaining_unit_id || undefined,
      bargainingUnitCode: worker.bargaining_unit_code || undefined,
      bargainingUnitName: worker.bargaining_unit_name || undefined,
      denormMsIdsParsed: Array.isArray(worker.denorm_ms_ids) ? worker.denorm_ms_ids : [],
    };
  });

  // Filter workers based on search query, employer, and benefit
  // When using server-side pagination (isPaginated), skip client-side filters as they're already applied on the server
  const filteredWorkers = useMemo(() => {
    let filtered = workersWithNames;
    
    // Skip these filters when using server-side pagination - they're handled by the API
    if (!isPaginated) {
      // Filter by employer if selected
      if (selectedEmployerId !== "all") {
        filtered = filtered.filter(worker => 
          worker.employers?.some(emp => emp.id === selectedEmployerId)
        );
      }
      
      // Filter by employer type if selected
      if (selectedEmployerTypeId !== "all") {
        filtered = filtered.filter(worker => 
          worker.employers?.some(emp => emp.employerTypeId === selectedEmployerTypeId)
        );
      }
      
      // Filter by bargaining unit if selected
      if (selectedBargainingUnitId !== "all") {
        filtered = filtered.filter(worker => 
          worker.bargainingUnitId === selectedBargainingUnitId
        );
      }
      
      // Filter by specific benefit if selected (using benefit IDs) - only when trust.benefits is enabled
      if (trustBenefitsEnabled && selectedBenefitIds.length) {
        filtered = filtered.filter(worker => 
          selectedBenefitIds.some(id => worker.benefitIds?.includes(id))
        );
      }
      
      // Filter by contact status
      if (contactStatusFilter !== "all") {
        filtered = filtered.filter(worker => {
          const hasEmail = Boolean(worker.email);
          const hasPhone = Boolean(worker.phoneNumber);
          const hasAddress = Boolean(worker.address);
          
          switch (contactStatusFilter) {
            case "has_email":
              return hasEmail;
            case "missing_email":
              return !hasEmail;
            case "has_phone":
              return hasPhone;
            case "missing_phone":
              return !hasPhone;
            case "has_address":
              return hasAddress;
            case "missing_address":
              return !hasAddress;
            case "complete":
              return hasEmail && hasPhone && hasAddress;
            case "incomplete":
              return !hasEmail || !hasPhone || !hasAddress;
            default:
              return true;
          }
        });
      }
      
      // Filter by search queries (only client-side when not paginated).
      // Mirrors the server split and term semantics: terms are whitespace-split,
      // every term must match (AND), and a term may match any of the field's
      // values (OR). Name/ID terms match name/sirius ID/worker IDs; Contact
      // terms match email/phone (raw or digit-normalized)/address. Note the
      // client only sees each worker's primary phone/address, so this is a
      // best-effort mirror of the server's active-record search.
      const nameIdTerms = nameIdQuery.toLowerCase().split(/\s+/).filter(t => t.length > 0);
      if (nameIdTerms.length > 0) {
        filtered = filtered.filter(worker => {
          const name = (worker.contactName || '').toLowerCase();
          const given = (worker.given || '').toLowerCase();
          const family = (worker.family || '').toLowerCase();
          const siriusId = String(worker.siriusId ?? '');
          const idValues = Array.from(workerIdValueMap.get(worker.id)?.values() ?? []).map(v => v.toLowerCase());
          return nameIdTerms.every(term =>
            name.includes(term) ||
            given.includes(term) ||
            family.includes(term) ||
            siriusId.includes(term) ||
            idValues.some(v => v.includes(term))
          );
        });
      }
      const contactTerms = contactQuery.toLowerCase().split(/\s+/).filter(t => t.length > 0);
      if (contactTerms.length > 0) {
        filtered = filtered.filter(worker => {
          const email = (worker.email || '').toLowerCase();
          const phone = (worker.phoneNumber || '').toLowerCase();
          const phoneDigits = phone.replace(/\D/g, '');
          const address = worker.address
            ? `${worker.address.street ?? ''} ${worker.address.city ?? ''} ${worker.address.state ?? ''} ${worker.address.postalCode ?? ''}`.toLowerCase()
            : '';
          return contactTerms.every(term => {
            const termDigits = term.replace(/\D/g, '');
            return email.includes(term) ||
                   phone.includes(term) ||
                   (termDigits.length >= 3 && phoneDigits.includes(termDigits)) ||
                   address.includes(term);
          });
        });
      }
    }
    
    return filtered;
  }, [workersWithNames, nameIdQuery, contactQuery, workerIdValueMap, selectedEmployerId, selectedEmployerTypeId, selectedBargainingUnitId, selectedBenefitId, selectedBenefitIds, contactStatusFilter, trustBenefitsEnabled, isPaginated]);

  const sortedWorkers = [...filteredWorkers].sort((a, b) => {
    const familyA = a.family || '';
    const familyB = b.family || '';
    const givenA = a.given || '';
    const givenB = b.given || '';
    const dir = sortOrder === "asc" ? 1 : -1;
    
    if (sortBy === 'firstName') {
      const givenCompare = givenA.localeCompare(givenB) * dir;
      if (givenCompare !== 0) return givenCompare;
      return familyA.localeCompare(familyB) * dir;
    } else if (sortBy === 'employer') {
      const empA = a.employers?.[0]?.name || '';
      const empB = b.employers?.[0]?.name || '';
      const empCompare = empA.localeCompare(empB) * dir;
      if (empCompare !== 0) return empCompare;
      const familyCompare = familyA.localeCompare(familyB) * dir;
      if (familyCompare !== 0) return familyCompare;
      return givenA.localeCompare(givenB) * dir;
    } else {
      const familyCompare = familyA.localeCompare(familyB) * dir;
      if (familyCompare !== 0) return familyCompare;
      return givenA.localeCompare(givenB) * dir;
    }
  });

  const toggleSort = () => {
    setSortOrder(sortOrder === "asc" ? "desc" : "asc");
  };

  // CSV Export function - calls server endpoint to get all matching workers
  const handleExportCSV = () => {
    // Build URL with the last-APPLIED search/filter parameters so the export
    // always matches what the list is showing (apply-button model).
    const exportNameId = externalAppliedNameId ?? nameIdQuery;
    const exportContact = externalAppliedContact ?? contactQuery;
    const exportFilters = externalAppliedFilters ?? filters;
    const employmentMode = exportFilters.employmentMode ??
      (exportFilters.employerId && exportFilters.employerId !== "all" ? "ever" : undefined);
    const exportBenefitRoleFilters: WorkerBenefitRoleFilters =
      normalizeWorkerBenefitRoleFilters(exportFilters, showBenefitRoleFilters);
    const requestFilters: Record<string, unknown> = {
      nameIdSearch: exportNameId,
      contactSearch: exportContact,
      sortBy,
      sortOrder,
      employerIds: exportFilters.employerIds?.length
        ? exportFilters.employerIds
        : exportFilters.employerId !== "all" ? [exportFilters.employerId] : [],
      employerId: exportFilters.employerIds?.length === 1
        ? exportFilters.employerIds[0]
        : exportFilters.employerId,
      employerTypeId: exportFilters.employerTypeId,
      bargainingUnitIds: bargainingUnitsEnabled && exportFilters.bargainingUnitIds?.length
        ? exportFilters.bargainingUnitIds
        : bargainingUnitsEnabled && exportFilters.bargainingUnitId !== "all" ? [exportFilters.bargainingUnitId] : [],
      bargainingUnitId: !bargainingUnitsEnabled ? "all" : exportFilters.bargainingUnitIds?.length === 1
        ? exportFilters.bargainingUnitIds[0]
        : exportFilters.bargainingUnitId,
      benefitIds: trustBenefitsEnabled && exportFilters.benefitIds?.length
        ? exportFilters.benefitIds
        : trustBenefitsEnabled && exportFilters.benefitId !== "all" ? [exportFilters.benefitId] : [],
      benefitId: trustBenefitsEnabled ? exportFilters.benefitId : "all",
      contactStatus: exportFilters.contactStatus,
      hasMultipleEmployers: exportFilters.hasMultipleEmployers,
      jobTitle: exportFilters.jobTitle,
      memberStatusIds: cardcheckEnabled && exportFilters.memberStatusIds?.length
        ? exportFilters.memberStatusIds
        : cardcheckEnabled && exportFilters.memberStatusId !== "all" ? [exportFilters.memberStatusId] : [],
      memberStatusId: !cardcheckEnabled ? "all" : exportFilters.memberStatusIds?.length === 1
        ? exportFilters.memberStatusIds[0]
        : exportFilters.memberStatusId,
      representativeIds: politicalEnabled && exportFilters.representativeIds?.length
        ? exportFilters.representativeIds
        : politicalEnabled && exportFilters.representativeId && exportFilters.representativeId !== "all"
          ? [exportFilters.representativeId] : [],
      representativeId: !politicalEnabled ? undefined : exportFilters.representativeIds?.length === 1
        ? exportFilters.representativeIds[0]
        : exportFilters.representativeId,
      employmentMode,
      employmentStatusIds: employmentMode === "custom" ? exportFilters.employmentStatusIds ?? [] : [],
      workStatusIds: exportFilters.workStatusIds ?? [],
      workStatusActive: normalizeWorkerDirectoryFilters({
        workStatusActive: exportFilters.workStatusActive,
      }).workStatusActive,
      isSteward: stewardEnabled && exportFilters.isSteward !== "all" ? exportFilters.isSteward : undefined,
      fieldRepIds: btuEnabled ? exportFilters.fieldRepIds ?? [] : [],
      includeBenefits: trustBenefitsEnabled ? "true" : undefined,
      ...exportBenefitRoleFilters,
    };
    if (onSecureExport) {
      onSecureExport(requestFilters);
      return;
    }
    
    // Trigger download by opening the export URL
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(requestFilters)) {
      if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) continue;
      if (Array.isArray(value)) value.forEach(item => params.append(key, String(item)));
      else params.set(key, String(value));
    }
    const exportUrl = `/api/workers/export?${params.toString()}`;
    window.location.href = exportUrl;
  };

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
          <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
            <h2 className="text-lg font-semibold text-foreground">Workers Database</h2>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="text-muted-foreground" size={16} />
                <Select
                  value={sortBy}
                  onValueChange={(value) => setSortBy(value as "lastName" | "firstName" | "employer")}
                >
                  <SelectTrigger className="w-36" data-testid="select-sort-by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lastName">Last Name</SelectItem>
                    <SelectItem value="firstName">First Name</SelectItem>
                    <SelectItem value="employer">Employer</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleSort}
                  data-testid="button-toggle-sort"
                >
                  {sortOrder === "asc" ? "A-Z" : "Z-A"}
                </Button>
              </div>
              <span className="text-sm font-medium text-primary" data-testid="text-total-workers">
                {filteredWorkers.length} of {workers.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCSV}
                data-testid="button-export-csv"
                className="gap-2"
              >
                <Download size={16} />
                Export CSV
              </Button>
            </div>
          </div>
          
          {/* Search fields with a single Apply button.
              Nothing re-queries until Apply is pressed (Enter also applies). */}
          <div className="flex gap-2 mb-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={16} />
              <Input
                type="text"
                placeholder="Name, Sirius ID, or worker ID..."
                value={nameIdQuery}
                onChange={(e) => setNameIdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && onApplySearch) {
                    onApplySearch();
                  }
                }}
                className="pl-10"
                data-testid="input-search-name-id"
              />
            </div>
            {!enableContextualFilters && <div className="relative flex-1 min-w-48">
              <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={16} />
              <Input
                type="text"
                placeholder="Email, phone, or address..."
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && onApplySearch) {
                    onApplySearch();
                  }
                }}
                className="pl-10"
                data-testid="input-search-contact"
              />
            </div>}
            {ssnQuery !== undefined && (
              <div className="relative flex-1 min-w-48">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" size={16} />
                <Input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="Search by SSN"
                  placeholder="Full SSN or last four..."
                  value={ssnQuery}
                  onChange={(e) => onSsnChange?.(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") onApplySearch?.(); }}
                  className="pl-10"
                  data-testid="input-search-ssn"
                />
              </div>
            )}
            <Button
              onClick={() => onApplySearch?.()}
              data-testid="button-apply-search"
            >
              Apply
            </Button>
          </div>
          {enableContextualFilters && filters && onFiltersChange && (
            <div className="mb-3">
              <ContextualWorkerFilters
                filters={filters}
                appliedFilters={externalAppliedFilters ?? filters}
                onChange={onFiltersChange}
                employers={employers}
                employerTypes={employerTypes}
                bargainingUnits={bargainingUnits}
                benefits={trustBenefits}
                memberStatuses={memberStatusOptions}
                employmentStatuses={employmentStatusOptions}
                workStatuses={workStatusOptions}
                industries={industryOptions}
                politicalOfficials={politicalOfficials}
                fieldReps={fieldRepOptions}
                bargainingUnitsEnabled={bargainingUnitsEnabled}
                cardcheckEnabled={cardcheckEnabled}
                stewardEnabled={stewardEnabled}
                stewardLabel={term("steward")}
                btuEnabled={btuEnabled}
                benefitsEnabled={trustBenefitsEnabled}
                politicalEnabled={politicalEnabled}
                fieldRepsLoading={fieldRepsLoading}
                fieldRepsError={fieldRepsError}
                onRetryFieldReps={() => { void retryFieldReps(); }}
                enableBenefitRoleFilters={enableBenefitRoleFilters}
                contactQuery={contactQuery}
                appliedContact={externalAppliedContact ?? ""}
                appliedNameId={externalAppliedNameId ?? ""}
                openSections={openWorkerFilterSections}
                onOpenSectionsChange={setOpenWorkerFilterSections}
                onContactChange={setContactQuery}
                onApply={() => onApplySearch?.()}
                onRemoveApplied={key => onRemoveAppliedFilter?.(key)}
                onClear={() => onClearFilters?.()}
              />
            </div>
          )}
          {/* Employer Filter - own row */}
          <div className={`mb-3 ${enableContextualFilters ? "hidden" : ""}`}>
            <Select
              value={selectedEmployerId}
              onValueChange={(value) => setFilters({ ...filters, employerId: value })}
            >
              <SelectTrigger data-testid="select-employer-filter">
                <div className="flex items-center gap-2">
                  <Building2 size={16} className="text-muted-foreground" />
                  <SelectValue placeholder="All Employers" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Employers</SelectItem>
                {sortEmployerOptions(employers.filter(emp => emp.isActive))
                  .map((employer) => {
                    const icon = employer.typeId ? employerTypeIconMap.get(employer.typeId) : null;
                    return (
                      <SelectItem 
                        key={employer.id} 
                        value={employer.id}
                        data-testid={`select-employer-${employer.id}`}
                      >
                        <div className="flex items-center gap-2">
                          {renderIcon(icon || "Building", "h-4 w-4 text-muted-foreground")}
                          <span>{formatEmployerLabel(employer)}</span>
                        </div>
                      </SelectItem>
                    );
                  })}
              </SelectContent>
            </Select>
          </div>
          
          {/* Other Filters */}
          <div className={`flex flex-wrap gap-3 ${enableContextualFilters ? "hidden" : ""}`}>
            {/* Benefit Filter - only show when trust.benefits component is enabled */}
            {trustBenefitsEnabled && (
              <div className="w-64">
                <Select
                  value={selectedBenefitId}
                  onValueChange={(value) => updateFilter("benefitId", value)}
                >
                  <SelectTrigger data-testid="select-benefit-filter">
                    <div className="flex items-center gap-2">
                      <Star size={16} className="text-muted-foreground" />
                      <SelectValue placeholder="All Benefits" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Benefits</SelectItem>
                    {trustBenefits
                      .filter(benefit => benefit.isActive)
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((benefit) => {
                        const color = benefit.color;
                        const iconEl = renderIcon(benefit.benefitTypeIcon, color ? "h-3.5 w-3.5" : "h-3.5 w-3.5 text-muted-foreground");
                        return (
                          <SelectItem 
                            key={benefit.id} 
                            value={benefit.id}
                            data-testid={`select-benefit-${benefit.id}`}
                          >
                            <div className="flex items-center gap-2">
                              {iconEl ? (
                                <span style={color ? { color } : undefined} className="inline-flex">{iconEl}</span>
                              ) : (
                                <Star className="h-3.5 w-3.5 text-muted-foreground" />
                              )}
                              <span>{benefit.name}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Historical benefit-role filters are intentionally available only
                to the workers page. They query retained role history rather
                than the current-month benefit rows. */}
            {showBenefitRoleFilters && (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3">
                    <Checkbox
                      id="is-subscriber-filter"
                      checked={subscriberRoleEnabled}
                      onCheckedChange={(checked) =>
                        setBenefitRoleEnabled("subscriber", checked === true)
                      }
                      data-testid="checkbox-is-subscriber-filter"
                    />
                    <label htmlFor="is-subscriber-filter" className="cursor-pointer text-sm font-medium">
                      Subscriber
                    </label>
                  </div>
                  {subscriberRoleEnabled && (
                    <div className="flex items-center gap-2">
                      <label htmlFor="subscriber-since-from" className="text-xs text-muted-foreground">
                        Since (optional)
                      </label>
                      <Input
                        id="subscriber-since-from"
                        type="month"
                        aria-label="Subscriber since from"
                        value={filters.subscriberSinceFrom ?? ""}
                        onChange={(event) => setFilters({ ...filters, subscriberSinceFrom: event.target.value })}
                        className="h-9 w-36 text-foreground"
                        data-testid="input-subscriber-since-from"
                      />
                      <label htmlFor="subscriber-since-through" className="sr-only">Subscriber since through</label>
                      <Input
                        id="subscriber-since-through"
                        type="month"
                        aria-label="Subscriber since through"
                        value={filters.subscriberSinceThrough ?? ""}
                        onChange={(event) => setFilters({ ...filters, subscriberSinceThrough: event.target.value })}
                        className="h-9 w-36 text-foreground"
                        data-testid="input-subscriber-since-through"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3">
                    <Checkbox
                      id="is-dependent-filter"
                      checked={dependentRoleEnabled}
                      onCheckedChange={(checked) =>
                        setBenefitRoleEnabled("dependent", checked === true)
                      }
                      data-testid="checkbox-is-dependent-filter"
                    />
                    <label htmlFor="is-dependent-filter" className="cursor-pointer text-sm font-medium">
                      Dependent
                    </label>
                  </div>
                  {dependentRoleEnabled && (
                    <div className="flex items-center gap-2">
                      <label htmlFor="dependent-since-from" className="text-xs text-muted-foreground">
                        Since (optional)
                      </label>
                      <Input
                        id="dependent-since-from"
                        type="month"
                        aria-label="Dependent since from"
                        value={filters.dependentSinceFrom ?? ""}
                        onChange={(event) => setFilters({ ...filters, dependentSinceFrom: event.target.value })}
                        className="h-9 w-36 text-foreground"
                        data-testid="input-dependent-since-from"
                      />
                      <label htmlFor="dependent-since-through" className="sr-only">Dependent since through</label>
                      <Input
                        id="dependent-since-through"
                        type="month"
                        aria-label="Dependent since through"
                        value={filters.dependentSinceThrough ?? ""}
                        onChange={(event) => setFilters({ ...filters, dependentSinceThrough: event.target.value })}
                        className="h-9 w-36 text-foreground"
                        data-testid="input-dependent-since-through"
                      />
                    </div>
                  )}
                </div>

                <p
                  className="basis-full text-xs text-muted-foreground"
                  aria-live="polite"
                  data-testid="text-benefit-role-filter-help"
                >
                  Select a role, then click Apply. Leave dates blank for all
                  subscribers or dependents. Optional dates filter the earliest
                  month of retained coverage, not just current coverage.
                </p>
              </>
            )}
            
            {/* Contact Status Filter */}
            <div className="w-56">
              <Select
                value={contactStatusFilter}
                onValueChange={(value) => updateFilter("contactStatus", value)}
              >
                <SelectTrigger data-testid="select-contact-status-filter">
                  <div className="flex items-center gap-2">
                    <User size={16} className="text-muted-foreground" />
                    <SelectValue placeholder="Contact Status" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Contact Status</SelectItem>
                  <SelectItem value="has_email">
                    <div className="flex items-center gap-2">
                      <Mail size={14} className="text-green-600" />
                      <span>Has Email</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="missing_email">
                    <div className="flex items-center gap-2">
                      <Mail size={14} className="text-red-500" />
                      <span>Missing Email</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="has_phone">
                    <div className="flex items-center gap-2">
                      <Phone size={14} className="text-green-600" />
                      <span>Has Phone</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="missing_phone">
                    <div className="flex items-center gap-2">
                      <Phone size={14} className="text-red-500" />
                      <span>Missing Phone</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="has_address">
                    <div className="flex items-center gap-2">
                      <Home size={14} className="text-green-600" />
                      <span>Has Address</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="missing_address">
                    <div className="flex items-center gap-2">
                      <Home size={14} className="text-red-500" />
                      <span>Missing Address</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="complete">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="text-green-600" />
                      <span>Complete Contact Info</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="incomplete">
                    <div className="flex items-center gap-2">
                      <XCircle size={14} className="text-orange-500" />
                      <span>Incomplete Contact Info</span>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {/* Multiple Employers Filter */}
            <div className="flex items-center gap-2 h-9 px-3 border rounded-md bg-background">
              <Checkbox
                id="multiple-employers-filter"
                checked={filters.hasMultipleEmployers ?? false}
                onCheckedChange={(checked) => 
                  setFilters({ ...filters, hasMultipleEmployers: checked === true })
                }
                data-testid="checkbox-multiple-employers"
              />
              <label 
                htmlFor="multiple-employers-filter" 
                className="text-sm cursor-pointer flex items-center gap-2 whitespace-nowrap"
              >
                <Users size={14} className="text-muted-foreground" />
                Multiple Employers
              </label>
            </div>

            {/* Job Title Filter */}
            <div className="w-48">
              <Input
                placeholder="Filter by job title..."
                value={filters.jobTitle || ""}
                onChange={(e) => {
                  const newFilters = { ...filters, jobTitle: e.target.value };
                  if (onFiltersChange) {
                    onFiltersChange(newFilters);
                  } else {
                    setInternalFilters(newFilters);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && onApplySearch) {
                    onApplySearch();
                  }
                }}
                className="h-9"
                data-testid="input-job-title-filter"
              />
            </div>

            {/* Member Status Filter - only show when cardcheck component is enabled */}
            {cardcheckEnabled && (
              <div className="w-56">
                <Select
                  value={filters.memberStatusId || "all"}
                  onValueChange={(value) => updateFilter("memberStatusId", value)}
                >
                  <SelectTrigger data-testid="select-member-status-filter">
                    <div className="flex items-center gap-2">
                      <Users size={16} className="text-muted-foreground" />
                      <SelectValue placeholder="All Statuses" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Member Statuses</SelectItem>
                    <SelectItem value="none">
                      <span className="text-muted-foreground italic">No Status</span>
                    </SelectItem>
                    {memberStatusOptions
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((ms) => {
                        const color = ms.code === 'paid' ? 'text-green-600'
                          : ms.code === 'delinquent' ? 'text-red-600'
                          : ms.code === 'pend' ? 'text-yellow-600'
                          : 'text-muted-foreground';
                        return (
                          <SelectItem
                            key={ms.id}
                            value={ms.id}
                            data-testid={`select-member-status-${ms.id}`}
                          >
                            <span className={color}>{ms.name}</span>
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Representative Filter - only show when political component is enabled */}
            {politicalEnabled && politicalOfficials.length > 0 && (
              <div className="w-64">
                <Select
                  value={filters.representativeId || "all"}
                  onValueChange={(value) => updateFilter("representativeId", value)}
                >
                  <SelectTrigger data-testid="select-representative-filter">
                    <div className="flex items-center gap-2">
                      <Landmark size={16} className="text-muted-foreground" />
                      <SelectValue placeholder="All Representatives" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Representatives</SelectItem>
                    {politicalOfficials
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((official) => (
                        <SelectItem
                          key={official.id}
                          value={official.id}
                          data-testid={`select-representative-${official.id}`}
                        >
                          {official.name} ({official.officeName})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            
          </div>
        </div>

        {(showOnListsTypesError || (!showOnListsTypesError && orderedShowOnListsIdTypes.length > 0 && workerIdsForListError)) && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground" data-testid="worker-list-id-error">
            <span>
              {showOnListsTypesError
                ? "Configured list ID types could not be loaded."
                : "List ID values could not be loaded for this page."}
            </span>
            <Button type="button" variant="link" size="sm" className="h-auto p-0"
              onClick={() => { void (showOnListsTypesError ? retryShowOnListsTypes() : retryWorkerIdsForList()); }}>
              Retry
            </Button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-muted/20">
              <tr>
                {selectable && (
                  <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider w-12">
                    <Checkbox
                      checked={
                        sortedWorkers.length > 0 &&
                        sortedWorkers.every(w => disabledIds?.has(w.contactId) || selectedIds?.has(w.contactId))
                      }
                      onCheckedChange={(checked) => {
                        if (!onSelectionChange) return;
                        const next = new Set(selectedIds);
                        for (const w of sortedWorkers) {
                          if (disabledIds?.has(w.contactId)) continue;
                          if (checked) next.add(w.contactId);
                          else next.delete(w.contactId);
                        }
                        onSelectionChange(next);
                      }}
                      data-testid="checkbox-select-all"
                    />
                  </th>
                )}
                <th 
                  className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground transition-colors"
                  onClick={toggleSort}
                  data-testid="button-sort-name"
                >
                  <div className="flex items-center space-x-2">
                    <span>Worker Name</span>
                    <ArrowUpDown size={12} />
                  </div>
                </th>
                <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  <span>Contact</span>
                </th>
                {cardcheckEnabled && (
                  <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    <span>Membership</span>
                  </th>
                )}
                {trustBenefitsEnabled && (
                  <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    <span>Benefits</span>
                  </th>
                )}
                {/* List-enabled worker-ID types render inside the Worker Name
                    cell (no per-ID columns) so the table fits without
                    horizontal scrolling — mirrors the BTU layout change. */}
                <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  <span>Employment</span>
                </th>
                <th className="px-3 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  <span>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="bg-background divide-y divide-border">
              {sortedWorkers.map((worker, index) => {
                const isDisabled = selectable && disabledIds?.has(worker.contactId);
                const isSelected = selectable && selectedIds?.has(worker.contactId);
                const employerIndicators = getDisplayedWorkerEmployers(worker.employers ?? []);
                return (
                <tr key={worker.id} className={`hover:bg-muted/30 transition-colors ${isDisabled ? 'opacity-50' : ''}`} data-testid={`row-worker-${worker.id}`}>
                  {selectable && (
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Checkbox
                        checked={isDisabled || isSelected}
                        disabled={!!isDisabled}
                        onCheckedChange={(checked) => {
                          if (!onSelectionChange) return;
                          const next = new Set(selectedIds);
                          if (checked) next.add(worker.contactId);
                          else next.delete(worker.contactId);
                          onSelectionChange(next);
                        }}
                        data-testid={`checkbox-select-worker-${worker.id}`}
                      />
                    </td>
                  )}
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center space-x-3">
                      <div className={`w-8 h-8 ${avatarColors[index % avatarColors.length]} rounded-full flex items-center justify-center`}>
                        <User size={12} />
                      </div>
                      <div>
                        <Link href={`/workers/${worker.id}`}>
                          <span 
                            className="text-base font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
                            data-testid={`text-worker-name-${worker.id}`}
                          >
                            {worker.contactName}
                          </span>
                        </Link>
                        {(orderedShowOnListsIdTypes.length === 0 || worker.denormJobTitle) && (
                          <p className="text-xs text-muted-foreground" data-testid={`text-job-title-${worker.id}`}>
                            {orderedShowOnListsIdTypes.length === 0 ? worker.siriusId ?? "No Sirius ID" : null}
                            {worker.denormJobTitle
                              ? `${orderedShowOnListsIdTypes.length === 0 ? " · " : ""}${worker.denormJobTitle}`
                              : null}
                          </p>
                        )}
                        {/* One small labeled row per list-enabled worker ID
                            (replaces the former per-ID-type columns; mirrors BTU). */}
                        {orderedShowOnListsIdTypes.map((idType) => {
                          const value = workerIdValueMap.get(worker.id)?.get(idType.id);
                          if (!value) return null;
                          return (
                            <p key={idType.id} className="text-xs text-muted-foreground" data-testid={`worker-id-${idType.id}-${worker.id}`}>
                              {idType.name}: {value}
                            </p>
                          );
                        })}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2" data-testid={`contact-indicators-${worker.id}`}>
                      {worker.email ? (
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <div 
                              className="cursor-pointer"
                              data-testid={`email-indicator-${worker.id}`}
                              aria-label={`Email for ${worker.contactName}`}
                            >
                              <Mail size={20} className="text-green-600" />
                            </div>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80" data-testid={`email-hover-${worker.id}`}>
                            <div className="space-y-2">
                              <p className="text-sm font-semibold text-foreground">
                                {worker.contactName}
                              </p>
                              <div className="flex items-center gap-2">
                                <Mail size={16} className="text-muted-foreground" />
                                <span className="text-sm text-foreground">{worker.email}</span>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      ) : (
                        <Link href={`/workers/${worker.id}/email`}>
                          <div 
                            data-testid={`email-indicator-${worker.id}`}
                            aria-label={`Add email for ${worker.contactName}`}
                            className="cursor-pointer hover:opacity-70 transition-opacity"
                          >
                            <Mail size={20} className="text-red-500" />
                          </div>
                        </Link>
                      )}
                      
                      {worker.phoneNumber ? (
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <div 
                              className="cursor-pointer"
                              data-testid={`phone-indicator-${worker.id}`}
                              aria-label={`Phone for ${worker.contactName}`}
                            >
                              <Phone size={20} className="text-green-600" />
                            </div>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80" data-testid={`phone-hover-${worker.id}`}>
                            <div className="space-y-2">
                              <p className="text-sm font-semibold text-foreground">
                                {worker.contactName}
                              </p>
                              <div className="flex items-center gap-2">
                                <Phone size={16} className="text-muted-foreground" />
                                <span className="text-sm text-foreground">{worker.phoneNumber}</span>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      ) : (
                        <Link href={`/workers/${worker.id}/phone-numbers`}>
                          <div 
                            data-testid={`phone-indicator-${worker.id}`}
                            aria-label={`Add phone for ${worker.contactName}`}
                            className="cursor-pointer hover:opacity-70 transition-opacity"
                          >
                            <Phone size={20} className="text-red-500" />
                          </div>
                        </Link>
                      )}
                      
                      {worker.address ? (
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <div 
                              className="cursor-pointer"
                              data-testid={`address-indicator-${worker.id}`}
                              aria-label={`Address for ${worker.contactName}`}
                            >
                              <Home size={20} className="text-green-600" />
                            </div>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80" data-testid={`address-hover-${worker.id}`}>
                            <div className="space-y-2">
                              <p className="text-sm font-semibold text-foreground">
                                {worker.contactName}
                              </p>
                              <div className="flex items-start gap-2">
                                <MapPin size={16} className="text-muted-foreground mt-0.5" />
                                <div className="flex-1">
                                  <p className="text-sm text-foreground">
                                    {worker.address.street}
                                  </p>
                                  {worker.address.street2 && <p className="text-sm text-foreground">{worker.address.street2}</p>}
                                  <p className="text-sm text-foreground">
                                    {worker.address.city}, {worker.address.state} {worker.address.postalCode}
                                  </p>
                                  {worker.address.country && worker.address.country !== 'US' && (
                                    <p className="text-sm text-foreground">
                                      {worker.address.country}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      ) : (
                        <Link href={`/workers/${worker.id}/addresses`}>
                          <div 
                            data-testid={`address-indicator-${worker.id}`}
                            aria-label={`Add address for ${worker.contactName}`}
                            className="cursor-pointer hover:opacity-70 transition-opacity"
                          >
                            <Home size={20} className="text-red-500" />
                          </div>
                        </Link>
                      )}
                    </div>
                  </td>
                  {cardcheckEnabled && (
                    <td className="px-3 py-3 whitespace-nowrap">
                      {(() => {
                        const msIds = worker.denormMsIdsParsed || [];
                        const statuses = msIds
                          .map(msId => memberStatusMap.get(msId))
                          .filter((ms): ms is MemberStatusOption => ms !== undefined);
                        const statusName = statuses.length > 0 ? statuses[0].name : null;
                        const dues = latestDuesMap[worker.id];
                        const buName = worker.bargainingUnitName;

                        if (authorizationMode) {
                          const authorized = cardcheckAuthMap[worker.id] === true;
                          const balance = dues?.balance;
                          const election = electionPolicyMap[worker.id];
                          const hasElection = election?.hasActiveElection === true;
                          const policyName = election?.policyName ?? null;
                          return (
                            <HoverCard>
                              <HoverCardTrigger asChild>
                                <div className="cursor-pointer flex flex-col" data-testid={`membership-${worker.id}`}>
                                  {buName && (
                                    <span className="text-xs text-muted-foreground" data-testid={`membership-bu-${worker.id}`}>{buName}</span>
                                  )}
                                  {/* Member statuses: smaller text, stacked one per line (mirrors BTU change) */}
                                  {statuses.length > 0 && (
                                    <span className="flex flex-col" data-testid={`membership-status-${worker.id}`}>
                                      {statuses.map(ms => (
                                        <span key={ms.id} className="text-xs font-medium text-foreground">{ms.name}</span>
                                      ))}
                                    </span>
                                  )}
                                  {hasElection ? (
                                    <span className="text-sm font-medium text-foreground" data-testid={`membership-policy-${worker.id}`}>
                                      {policyName ?? 'Active election'}
                                    </span>
                                  ) : (
                                    <span className="text-sm text-muted-foreground italic" data-testid={`membership-no-election-${worker.id}`}>-</span>
                                  )}
                                  {authorized && (
                                    <span className="text-sm font-medium text-green-600" data-testid={`membership-authorized-${worker.id}`}>
                                      Authorized
                                    </span>
                                  )}
                                  {balance !== undefined && (
                                    <span className="text-xs text-muted-foreground" data-testid={`membership-balance-${worker.id}`}>
                                      Balance: ${parseFloat(balance).toFixed(2)}
                                    </span>
                                  )}
                                </div>
                              </HoverCardTrigger>
                              <HoverCardContent className="w-64" data-testid={`membership-hover-${worker.id}`}>
                                <div className="space-y-2">
                                  {buName && (
                                    <p className="text-xs text-muted-foreground">{buName}</p>
                                  )}
                                  {statuses.length > 0 && (
                                    <div data-testid={`membership-hover-status-${worker.id}`}>
                                      {statuses.map(ms => (
                                        <p key={ms.id} className="text-sm font-semibold text-foreground">{ms.name}</p>
                                      ))}
                                    </div>
                                  )}
                                  <p className="text-sm font-semibold text-foreground">
                                    {hasElection
                                      ? (policyName ? `Covered by ${policyName}` : 'Current election')
                                      : 'No current election'}
                                  </p>
                                  {authorized && (
                                    <p className="text-sm font-semibold text-green-600">Withholding Authorized</p>
                                  )}
                                  <div className="text-sm text-muted-foreground">
                                    {balance !== undefined && (
                                      <p>Balance: ${parseFloat(balance).toFixed(2)}</p>
                                    )}
                                    {dues?.amount !== undefined && dues?.date ? (
                                      <>
                                        <p>Last payment: ${parseFloat(dues.amount).toFixed(2)}</p>
                                        <p>Date: {dues.date}</p>
                                      </>
                                    ) : (
                                      <p className="italic">No payments on record</p>
                                    )}
                                  </div>
                                  <Link href={`/workers/${worker.id}/union/cardchecks`}>
                                    <span className="text-sm text-primary hover:underline cursor-pointer" data-testid={`link-cardchecks-${worker.id}`}>
                                      View Card Checks →
                                    </span>
                                  </Link>
                                </div>
                              </HoverCardContent>
                            </HoverCard>
                          );
                        }

                        if (!statusName && !buName) {
                          return <span className="text-sm text-muted-foreground italic" data-testid={`membership-${worker.id}`}>-</span>;
                        }

                        const content = (
                          <div className="flex flex-col" data-testid={`membership-${worker.id}`}>
                            {buName && (
                              <span className="text-xs text-muted-foreground" data-testid={`membership-bu-${worker.id}`}>{buName}</span>
                            )}
                            {/* Member statuses: smaller text, stacked one per line (mirrors BTU change) */}
                            {statuses.length > 0 ? (
                              statuses.map(ms => {
                                const msColor = ms.code === 'paid' ? 'text-green-600'
                                  : ms.code === 'delinquent' ? 'text-red-600'
                                  : ms.code === 'pend' ? 'text-yellow-600'
                                  : 'text-muted-foreground';
                                return (
                                  <span key={ms.id} className={`text-xs font-medium ${msColor}`}>
                                    {ms.name}
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-xs text-muted-foreground italic">-</span>
                            )}
                          </div>
                        );

                        if (!statusName) {
                          return content;
                        }

                        return (
                          <HoverCard>
                            <HoverCardTrigger asChild>
                              <div className="cursor-pointer">
                                {content}
                              </div>
                            </HoverCardTrigger>
                            <HoverCardContent className="w-64" data-testid={`membership-hover-${worker.id}`}>
                              <div className="space-y-2">
                                {buName && (
                                  <p className="text-xs text-muted-foreground">{buName}</p>
                                )}
                                {statuses.map(ms => (
                                  <p key={ms.id} className="text-sm font-semibold text-foreground">{ms.name}</p>
                                ))}
                                {dues?.amount !== undefined && dues?.date ? (
                                  <div className="text-sm text-muted-foreground">
                                    <p>Last dues: ${parseFloat(dues.amount).toFixed(2)}</p>
                                    <p>Date: {dues.date}</p>
                                  </div>
                                ) : (
                                  <p className="text-sm text-muted-foreground italic">No dues on record</p>
                                )}
                                <Link href={`/workers/${worker.id}/union/cardchecks`}>
                                  <span className="text-sm text-primary hover:underline cursor-pointer" data-testid={`link-cardchecks-${worker.id}`}>
                                    View Card Checks →
                                  </span>
                                </Link>
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        );
                      })()}
                    </td>
                  )}
                  {trustBenefitsEnabled && (
                    <td className="px-3 py-3 whitespace-nowrap">
                      <TooltipProvider>
                        <div className="flex items-center gap-2" data-testid={`benefits-icons-${worker.id}`}>
                          {worker.benefits && worker.benefits.length > 0 ? (
                            worker.benefits.map((benefit, index) => {
                              const color = benefit.color;
                              const iconEl = renderIcon(benefit.typeIcon, color ? "h-4 w-4" : "h-4 w-4 text-muted-foreground");
                              return (
                                <Tooltip key={index}>
                                  <TooltipTrigger asChild>
                                    <div className="cursor-help" style={color ? { color } : undefined}>
                                      {iconEl ?? <Star className="h-4 w-4 text-muted-foreground" />}
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p>{benefit.name}</p>
                                  </TooltipContent>
                                </Tooltip>
                              );
                            })
                          ) : (
                            <span className="text-sm text-muted-foreground italic">None</span>
                          )}
                        </div>
                      </TooltipProvider>
                    </td>
                  )}
                  <td className="px-3 py-4 whitespace-nowrap">
                    <TooltipProvider>
                      <div className="flex items-center gap-1" data-testid={`employment-indicators-${worker.id}`}>
                        {workerEmployersPending ? (
                          <span role="status" className="text-xs text-muted-foreground">Loading employers…</span>
                        ) : workerEmployersError ? (
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-destructive">Employers unavailable</span>
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              className="h-auto p-0 text-xs"
                              disabled={workerEmployersFetching}
                              onClick={() => { void retryWorkerEmployers(); }}
                              aria-label={`Retry employers for ${worker.contactName}`}
                            >
                              {workerEmployersFetching ? "Retrying…" : "Retry"}
                            </Button>
                          </div>
                        ) : employerIndicators.length > 0 ? (
                          [...employerIndicators].sort((a, b) => (b.isHome ? 1 : 0) - (a.isHome ? 1 : 0)).map((employer) => (
                            <Tooltip key={employer.id}>
                              <TooltipTrigger asChild>
                                <span 
                                  className="cursor-help inline-flex"
                                  style={{ color: employer.isHome ? "#22c55e" : "#3b82f6" }}
                                  tabIndex={0}
                                  data-testid={`employment-icon-${employer.id}`}
                                >
                                  {renderIcon(employer.employerTypeIcon || "Building", "h-5 w-5")}
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>
                                <div className="text-sm">
                                  <p className="font-medium">{employer.name}</p>
                                  <p className="text-muted-foreground">
                                    {employer.employmentStatusName || "No status"}
                                    {employer.isHome && " (Home)"}
                                  </p>
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground italic">None</span>
                        )}
                      </div>
                    </TooltipProvider>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-sm">
                    <div className="flex items-center space-x-2">
                      <Link href={`/workers/${worker.id}`}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="p-2 text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950"
                          title="View worker"
                          data-testid={`button-view-worker-${worker.id}`}
                        >
                          <Eye size={12} />
                        </Button>
                      </Link>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {workers.length === 0 && !isLoading && (
          <div className="px-6 py-12 text-center border-t border-border">
            <div className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
                <User className="text-muted-foreground" size={32} />
              </div>
              <div>
                <h3 className="text-lg font-medium text-foreground mb-2">No workers found</h3>
                <p className="text-muted-foreground">Add your first worker using the form above.</p>
              </div>
            </div>
          </div>
        )}

        {/* Pagination Controls */}
        {isPaginated && totalPages > 1 && (
          <div className="px-3 py-3 border-t border-border flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-muted-foreground" data-testid="text-pagination-info">
              Showing {((page - 1) * pageSize) + 1} - {Math.min(page * pageSize, total)} of {total.toLocaleString()} workers
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange?.(1)}
                disabled={page === 1}
                data-testid="button-page-first"
              >
                First
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange?.(page - 1)}
                disabled={page === 1}
                data-testid="button-page-prev"
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground px-2" data-testid="text-page-number">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange?.(page + 1)}
                disabled={page === totalPages}
                data-testid="button-page-next"
              >
                Next
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange?.(totalPages)}
                disabled={page === totalPages}
                data-testid="button-page-last"
              >
                Last
              </Button>
            </div>
          </div>
        )}
      </Card>

    </>
  );
}
