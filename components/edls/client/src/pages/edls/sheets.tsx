import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { addDays, startOfDay } from "date-fns";
import { formatLocalFields } from "@/lib/date-format";
import { formatYmd } from "@shared/utils/date";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Plus, FileSpreadsheet, Calendar, Users, CalendarDays, Eye, Pencil, Settings, UserCheck, Layers, Building2, Download } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { EdlsSheetForm, type SheetFormData } from "../../components/edls/EdlsSheetForm";
import type { EdlsSheet } from "@shared/schema";
import { cn } from "@/lib/utils";
import { readSheetSearch, writeSheetSearch, validateSheetSearch, sheetCalendarDate, type DateFilterType, type SheetSearch } from "./sheets-search";
import {
  buildSheetsExportQueryString,
  buildSheetsQueryString,
  EDLS_SHEETS_PAGE_SIZE,
  getNextSheetsPage,
  getPreviousSheetsPage,
  getSheetsPaginationSummary,
  getValidSheetsPage,
} from "./sheets-pagination";

interface EdlsSheetWithRelations extends EdlsSheet {
  employer?: { id: string; name: string };
  department?: { id: string; name: string };
  supervisorUser?: { id: string; firstName: string | null; lastName: string | null; email: string };
  assigneeUser?: { id: string; firstName: string | null; lastName: string | null; email: string };
  jobGroup?: { id: string; name: string };
  facility?: { id: string; name: string };
  showStatus?: { id: string; name: string };
  assignedCount?: number;
}

interface DepartmentOption {
  id: string;
  name: string;
}

interface JobGroupOption {
  id: string;
  name: string;
}

interface ShowStatusOption {
  id: string;
  name: string;
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 dark:bg-gray-800/50",
  request: "bg-yellow-100 dark:bg-yellow-900/30",
  lock: "bg-green-100 dark:bg-green-900/30",
  reserved: "bg-blue-100 dark:bg-blue-900/30",
  trash: "bg-red-100 dark:bg-red-900/30",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved",
  trash: "Trash",
};

function formatUserName(user: { firstName: string | null; lastName: string | null; email: string } | undefined): string {
  if (!user) return "—";
  if (user.firstName || user.lastName) {
    return [user.firstName, user.lastName].filter(Boolean).join(" ");
  }
  return user.email;
}

interface PaginatedEdlsSheets {
  data: EdlsSheetWithRelations[];
  total: number;
  totalWorkerCount: number;
  totalAssignedCount: number;
  page: number;
  limit: number;
}

function getDateFilterOptions(): Array<{ value: DateFilterType; label: string; date?: Date }> {
  const today = startOfDay(new Date());
  const options: Array<{ value: DateFilterType; label: string; date?: Date }> = [
    { value: "all", label: "All Dates" },
    { value: "today", label: "Today", date: today },
    { value: "tomorrow", label: "Tomorrow", date: addDays(today, 1) },
  ];
  
  for (let i = 2; i <= 6; i++) {
    const date = addDays(today, i);
    options.push({
      value: `day${i}` as DateFilterType,
      label: `${formatLocalFields(date, "EEEE")} (${formatLocalFields(date, "d MMMM")})`,
      date,
    });
  }
  
  options.push(
    { value: "other", label: "Other Date" },
    { value: "range", label: "Date Range" }
  );
  
  return options;
}

export default function EdlsSheetsPage() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const parsed = useMemo(() => readSheetSearch(search), [search]);
  const canonical = writeSheetSearch(parsed.value, search);
  useEffect(() => {
    if (!parsed.error && canonical !== search) navigate(`${location}?${canonical}`, { replace: true });
  }, [canonical, search, parsed.error, location, navigate]);
  return <SheetsSearchResults key={canonical} applied={parsed.value} urlError={parsed.error} search={search} />;
}

function SheetsSearchResults({ applied, urlError, search }: { applied: SheetSearch; urlError?: string; search: string }) {
  const [location, navigate] = useLocation();
  const { toast } = useToast();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [dateFilterType, setDateFilterType] = useState<DateFilterType>(applied.dateFilter);
  const [otherDate, setOtherDate] = useState(() => sheetCalendarDate(applied.dateFrom));
  const [rangeFromDate, setRangeFromDate] = useState(() => sheetCalendarDate(applied.dateFrom));
  const [rangeToDate, setRangeToDate] = useState(() => sheetCalendarDate(applied.dateTo));
  const [statusFilter, setStatusFilter] = useState(applied.status ?? "all");
  const [eventFilter, setEventFilter] = useState(applied.jobGroupId ?? "all");
  const [showStatusFilter, setShowStatusFilter] = useState(applied.showStatusId ?? "all");
  const [departmentFilter, setDepartmentFilter] = useState(applied.departmentId ?? "all");
  const [supervisorFilter, setSupervisorFilter] = useState(applied.supervisorId ?? "all");
  const [jobNumberFilter, setJobNumberFilter] = useState(applied.title ?? "");
  const [validationError, setValidationError] = useState<string>();
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const page = applied.page;
  const setPage = (next: number, replace = false) => navigate(`${location}?${writeSheetSearch({ ...applied, page: next }, search)}`, { replace });

  /*
   * The Facility filter was removed from this screen. The sheets API still
   * accepts `facilityId`, so the filter can be restored by uncommenting the
   * state, the facility option queries and the picker control below — but note
   * that the picker also mirrored its value into the `facilityId` URL
   * parameter, which this page deliberately no longer reads: a hidden filter
   * arriving from a stale link would silently shorten the list with nothing on
   * screen to explain it.
   *
   * Restoring it also needs the imports it used: the `Factory`,
   * `ChevronsUpDown`, `Check` and `X` icons, and the `Command` family from
   * `@/components/ui/command`.
   *
   * const [facilityFilter, setFacilityFilterState] = useState<string>("");
   * const [facilitySearch, setFacilitySearch] = useState<string>("");
   * const [facilityPickerOpen, setFacilityPickerOpen] = useState(false);
   *
   * const { data: facilitiesData } = useQuery<PaginatedFacilities>({
   *   queryKey: ["/api/facilities", { search: facilitySearch, sheetsFilter: true }],
   *   queryFn: async () => {
   *     const params = new URLSearchParams({ page: "0", limit: "50", sortDir: "asc" });
   *     if (facilitySearch) params.set("search", facilitySearch);
   *     const res = await fetch(`/api/facilities?${params.toString()}`);
   *     if (!res.ok) throw new Error("Failed to fetch facilities");
   *     return res.json();
   *   },
   * });
   * const facilityOptions = facilitiesData?.data ?? [];
   *
   * const { data: selectedFacility } = useQuery<{ id: string; name: string }>({
   *   queryKey: ["/api/facilities", facilityFilter],
   *   queryFn: async () => {
   *     const res = await fetch(`/api/facilities/${facilityFilter}`);
   *     if (!res.ok) throw new Error("Failed to fetch facility");
   *     return res.json();
   *   },
   *   enabled: !!facilityFilter && !facilityOptions.some(f => f.id === facilityFilter),
   * });
   * const selectedFacilityName = facilityOptions.find(f => f.id === facilityFilter)?.name ?? selectedFacility?.name;
   */

  const { data: departmentOptions = [] } = useQuery<DepartmentOption[]>({
    queryKey: ["/api/options/department"],
  });

  const { data: supervisorContext, isPending: supervisorsPending, isError: supervisorsError } = useQuery<{
    options: NonNullable<EdlsSheetWithRelations["supervisorUser"]>[];
  }>({
    queryKey: ["/api/edls/supervisor-context"],
  });
  const supervisorOptions = supervisorContext?.options ?? [];
  
  const dateFilterOptions = useMemo(() => getDateFilterOptions(), []);
  
  const { dateFrom, dateTo } = useMemo(() => {
    if (dateFilterType === "all") {
      return { dateFrom: undefined, dateTo: undefined };
    }
    if (dateFilterType === "other" && otherDate) {
      const dateStr = formatLocalFields(otherDate, "yyyy-MM-dd");
      return { dateFrom: dateStr, dateTo: dateStr };
    }
    if (dateFilterType === "range") {
      return {
        dateFrom: rangeFromDate ? formatLocalFields(rangeFromDate, "yyyy-MM-dd") : undefined,
        dateTo: rangeToDate ? formatLocalFields(rangeToDate, "yyyy-MM-dd") : undefined,
      };
    }
    const option = dateFilterOptions.find(o => o.value === dateFilterType);
    if (option?.date) {
      const dateStr = formatLocalFields(option.date, "yyyy-MM-dd");
      return { dateFrom: dateStr, dateTo: dateStr };
    }
    return { dateFrom: undefined, dateTo: undefined };
  }, [dateFilterType, otherDate, rangeFromDate, rangeToDate, dateFilterOptions]);
  
  const eventOptionsDate = useMemo(() => {
    if (dateFrom && dateFrom === dateTo) return dateFrom;
    if (dateFrom && !dateTo) return dateFrom;
    if (!dateFrom && dateTo) return dateTo;
    return undefined;
  }, [dateFrom, dateTo]);

  const { data: eventOptions = [], isPending: eventsPending, isError: eventsError } = useQuery<JobGroupOption[]>({
    queryKey: ["/api/edls/job-group-options", eventOptionsDate],
    queryFn: async () => {
      if (!eventOptionsDate) return [];
      const res = await fetch(`/api/edls/job-group-options?date=${eventOptionsDate}`);
      if (!res.ok) throw new Error("Failed to fetch event options");
      return res.json();
    },
    enabled: !!eventOptionsDate,
  });

  const missingEvent = eventFilter !== "all" && !eventOptions.some(o => o.id === eventFilter);

  const { data: showStatusOptions = [] } = useQuery<ShowStatusOption[]>({
    queryKey: ["/api/options/edls-show-status"],
  });

  const draft: SheetSearch = {
    dateFilter: dateFilterType,
    dateFrom,
    dateTo,
    status: statusFilter !== "all" ? statusFilter : undefined,
    jobGroupId: eventFilter !== "all" ? eventFilter : undefined,
    showStatusId: showStatusFilter !== "all" ? showStatusFilter : undefined,
    departmentId: departmentFilter !== "all" ? departmentFilter : undefined,
    supervisorId: supervisorFilter !== "all" ? supervisorFilter : undefined,
    title: jobNumberFilter.trim() || undefined,
    page: 0,
  };
  const unapplied = writeSheetSearch({ ...draft, page }, "") !== writeSheetSearch(applied, "");
  const appliedFilters = {
    dateFrom: applied.dateFrom,
    dateTo: applied.dateTo,
    status: applied.status,
    jobGroupId: applied.jobGroupId,
    showStatusId: applied.showStatusId,
    departmentId: applied.departmentId,
    supervisorId: applied.supervisorId,
    title: applied.title,
  };
  const queryString = buildSheetsQueryString(page, appliedFilters);
  const exportQueryString = buildSheetsExportQueryString(appliedFilters);
  
  const { data: sheetsData, isLoading, isFetching, isPlaceholderData, isError, refetch } = useQuery<PaginatedEdlsSheets>({
    queryKey: ["/api/edls/sheets", queryString],
    enabled: !urlError,
    queryFn: async () => {
      const res = await fetch(`/api/edls/sheets?${queryString}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch sheets");
      return res.json();
    },
    // Draft controls never affect this key. Background refreshes can retain
    // results while the separate loading/error feedback describes their state.
    placeholderData: keepPreviousData,
  });

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const error = validateSheetSearch(draft);
    if (error) { setValidationError(error); return; }
    setValidationError(undefined);
    const next = writeSheetSearch(draft, search);
    if (!urlError && next === writeSheetSearch(applied, search)) void refetch();
    else navigate(`${location}?${next}`);
  };

  useEffect(() => {
    if (!sheetsData || isPlaceholderData || isError || isFetching || urlError) return;
    const validPage = getValidSheetsPage(page, sheetsData.total);
    if (page !== validPage) setPage(validPage, true);
  }, [sheetsData, isPlaceholderData, page, isError, isFetching, urlError]);

  const createMutation = useMutation({
    mutationFn: async (data: SheetFormData) => {
      return apiRequest("POST", "/api/edls/sheets", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/edls/sheets"] });
      setIsCreateDialogOpen(false);
      toast({
        title: "Sheet Created",
        description: "The new sheet has been created successfully.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to create sheet"),
        variant: "destructive",
      });
    },
  });

  const handleCreateSheet = (data: SheetFormData) => {
    createMutation.mutate(data);
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const exportUrl = exportQueryString
        ? `/api/edls/sheets/export?${exportQueryString}`
        : "/api/edls/sheets/export";
      const response = await fetch(exportUrl, { credentials: "include" });
      if (!response.ok) {
        let detail = "";
        try {
          detail = (await response.json()).message || "";
        } catch {
          // response may not be JSON
        }
        throw new Error(detail || `Export failed (${response.status})`);
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const filename = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i)?.[1] ?? "edls-sheets.csv";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = decodeURIComponent(filename.replace(/"/g, ""));
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Unable to export CSV. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const sheets = sheetsData?.data || [];
  const total = sheetsData?.total ?? 0;
  const pageAssignedCount = sheets.reduce((sum, sheet) => sum + (sheet.assignedCount ?? 0), 0);
  const pageWorkerCount = sheets.reduce((sum, sheet) => sum + sheet.workerCount, 0);
  const totalAssignedCount = sheetsData?.totalAssignedCount ?? pageAssignedCount;
  const totalWorkerCount = sheetsData?.totalWorkerCount ?? pageWorkerCount;
  const pagination = getSheetsPaginationSummary(page, EDLS_SHEETS_PAGE_SIZE, total, sheets.length);
  const canGoPrevious = page > 0 && !isFetching && !isError && !urlError;
  const canGoNext = pagination.totalPages > 0 && page + 1 < pagination.totalPages && !isFetching && !isError && !urlError;
  const anyFilterActive =
    applied.dateFilter !== "all" || !!applied.status || !!applied.jobGroupId ||
    !!applied.showStatusId || !!applied.departmentId || !!applied.supervisorId || !!applied.title;

  return (
    <div className="container mx-auto py-8">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 space-y-0 pb-4">
          <div>
            <CardTitle data-testid="title-page" className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5" />
              EDLS Sheets
            </CardTitle>
            <CardDescription>
              Manage employer day labor scheduling sheets
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={handleExportCsv}
              disabled={isExporting || !!urlError}
              data-testid="button-export-sheets-csv"
            >
              <Download className="h-4 w-4 mr-2" />
              {isExporting ? "Exporting CSV…" : "Export CSV"}
            </Button>
            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button data-testid="button-create-sheet">
                  <Plus className="h-4 w-4 mr-2" />
                  New Sheet
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Create New Sheet</DialogTitle>
                  <DialogDescription>
                    Add a new day labor scheduling sheet for an employer.
                  </DialogDescription>
                </DialogHeader>
                <EdlsSheetForm
                  onSubmit={handleCreateSheet}
                  onCancel={() => setIsCreateDialogOpen(false)}
                  isSubmitting={createMutation.isPending}
                  submitLabel="Create Sheet"
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitSearch} className="mb-4" aria-label="Sheet search">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" />
                Date Filter
              </label>
              <Select 
                value={dateFilterType} 
                onValueChange={(value) => setDateFilterType(value as DateFilterType)}
              >
                <SelectTrigger className="w-[220px]" data-testid="select-date-filter">
                  <SelectValue placeholder="Select date filter" />
                </SelectTrigger>
                <SelectContent>
                  {dateFilterOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value} data-testid={`option-date-${option.value}`}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4" />
                Status
              </label>
              <Select 
                value={statusFilter} 
                onValueChange={setStatusFilter}
              >
                <SelectTrigger className="w-[180px]" data-testid="select-status-filter">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" data-testid="option-status-all">All Statuses</SelectItem>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value} data-testid={`option-status-${value}`}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <Layers className="h-4 w-4" />
                Event
              </label>
              <Select
                value={eventFilter}
                onValueChange={setEventFilter}
                disabled={eventFilter === "all" && (!eventOptionsDate || eventOptions.length === 0)}
              >
                <SelectTrigger className="w-[220px]" data-testid="select-event-filter">
                  <SelectValue placeholder={!eventOptionsDate ? "Select a date first" : "All Events"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" data-testid="option-event-all">All Events</SelectItem>
                  {missingEvent && <SelectItem value={eventFilter} disabled>Selected event ({eventsPending && eventOptionsDate ? "loading…" : "unavailable"})</SelectItem>}
                  {eventOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id} data-testid={`option-event-${option.id}`}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <Layers className="h-4 w-4" />
                Show Status
              </label>
              <Select
                value={showStatusFilter}
                onValueChange={setShowStatusFilter}
              >
                <SelectTrigger className="w-[220px]" data-testid="select-show-status-filter">
                  <SelectValue placeholder="All Show Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" data-testid="option-show-status-all">All Show Statuses</SelectItem>
                  {showStatusOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id} data-testid={`option-show-status-${option.id}`}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5" htmlFor="filter-job-number">
                <FileSpreadsheet className="h-4 w-4" />
                Job Number
              </label>
              <Input
                id="filter-job-number"
                className="w-[220px]"
                placeholder="Search job number"
                value={jobNumberFilter}
                onChange={(e) => setJobNumberFilter(e.target.value)}
                data-testid="input-job-number-filter"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <Building2 className="h-4 w-4" />
                Department
              </label>
              <Select
                value={departmentFilter}
                onValueChange={setDepartmentFilter}
              >
                <SelectTrigger className="w-[220px]" data-testid="select-department-filter">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" data-testid="option-department-all">All Departments</SelectItem>
                  {departmentOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id} data-testid={`option-department-${option.id}`}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sheet-supervisor-filter" className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <UserCheck className="h-4 w-4" />
                Supervisor
              </label>
              <Select value={supervisorFilter} onValueChange={setSupervisorFilter}>
                <SelectTrigger id="sheet-supervisor-filter" className="w-[220px]" data-testid="select-supervisor-filter">
                  <SelectValue placeholder="All Supervisors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Supervisors</SelectItem>
                  {supervisorFilter !== "all" && !supervisorOptions.some(option => option.id === supervisorFilter) && (
                    <SelectItem value={supervisorFilter}>
                      {supervisorsPending ? "Loading supervisor…" : "Unavailable supervisor"}
                    </SelectItem>
                  )}
                  {supervisorOptions.map(option => (
                    <SelectItem key={option.id} value={option.id}>
                      {formatUserName(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {supervisorsPending && <span className="text-sm text-muted-foreground">Loading supervisors…</span>}
              {supervisorsError && <span role="alert" className="text-sm text-destructive">Failed to load supervisors.</span>}
            </div>

            {/*
              Facility filter — removed from this screen; the sheets API still
              accepts `facilityId`. Restore this block together with the state
              and queries commented out at the top of the component.

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <Factory className="h-4 w-4" />
                Facility
              </label>
              <Popover open={facilityPickerOpen} onOpenChange={setFacilityPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className={cn(
                      "w-[220px] justify-between font-normal",
                      !facilityFilter && "text-muted-foreground"
                    )}
                    data-testid="button-facility-filter"
                  >
                    <span className="truncate">
                      {facilityFilter ? (selectedFacilityName ?? "Selected facility") : "All Facilities"}
                    </span>
                    <span className="flex items-center gap-1">
                      {facilityFilter && (
                        <X
                          className="h-4 w-4 opacity-60 hover:opacity-100"
                          data-testid="button-facility-filter-clear"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setFacilityFilter("");
                          }}
                        />
                      )}
                      <ChevronsUpDown className="h-4 w-4 opacity-50" />
                    </span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-[--radix-popover-trigger-width]" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="Search facilities..."
                      value={facilitySearch}
                      onValueChange={setFacilitySearch}
                      data-testid="input-facility-filter-search"
                    />
                    <CommandList>
                      <CommandEmpty>No facilities found.</CommandEmpty>
                      <CommandGroup>
                        <CommandItem
                          value="__all__"
                          onSelect={() => {
                            setFacilityFilter("");
                            setFacilityPickerOpen(false);
                          }}
                          data-testid="option-facility-filter-all"
                        >
                          <Check className={cn("mr-2 h-4 w-4", !facilityFilter ? "opacity-100" : "opacity-0")} />
                          All Facilities
                        </CommandItem>
                        {facilityOptions.map((f) => (
                          <CommandItem
                            key={f.id}
                            value={f.id}
                            onSelect={() => {
                              setFacilityFilter(f.id);
                              setFacilityPickerOpen(false);
                            }}
                            data-testid={`option-facility-filter-${f.id}`}
                          >
                            <Check className={cn("mr-2 h-4 w-4", facilityFilter === f.id ? "opacity-100" : "opacity-0")} />
                            {f.name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            */}

            {dateFilterType === "other" && (
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-muted-foreground">Select Date</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        "w-[200px] justify-start text-left font-normal",
                        !otherDate && "text-muted-foreground"
                      )}
                      data-testid="button-other-date"
                    >
                      <Calendar className="mr-2 h-4 w-4" />
                      {otherDate ? formatLocalFields(otherDate, "PPP") : "Pick a date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <CalendarComponent
                      mode="single"
                      selected={otherDate}
                      onSelect={setOtherDate}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            )}
            
            {dateFilterType === "range" && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-muted-foreground">From</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className={cn(
                          "w-[200px] justify-start text-left font-normal",
                          !rangeFromDate && "text-muted-foreground"
                        )}
                        data-testid="button-date-from"
                      >
                        <Calendar className="mr-2 h-4 w-4" />
                        {rangeFromDate ? formatLocalFields(rangeFromDate, "PPP") : "Start date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={rangeFromDate}
                        onSelect={setRangeFromDate}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-muted-foreground">To</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className={cn(
                          "w-[200px] justify-start text-left font-normal",
                          !rangeToDate && "text-muted-foreground"
                        )}
                        data-testid="button-date-to"
                      >
                        <Calendar className="mr-2 h-4 w-4" />
                        {rangeToDate ? formatLocalFields(rangeToDate, "PPP") : "End date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={rangeToDate}
                        onSelect={setRangeToDate}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </>
            )}
            <Button type="submit" disabled={isFetching} data-testid="button-search-sheets">
              {isFetching ? "Searching…" : "Search"}
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted-foreground" role="status">
            {unapplied ? "Filters changed. Click Search to update the results." : "Filters are applied when you click Search."}
          </p>
          {eventsError && <p className="mt-2 text-sm text-destructive" role="alert">Event choices could not be loaded. Your selected event has been retained.</p>}
          {missingEvent && (!eventsPending || !eventOptionsDate) && !eventsError && <p className="mt-2 text-sm text-muted-foreground">The selected event is unavailable for these dates. Clear it with All Events or choose another; it will not be removed automatically.</p>}
          {(validationError || urlError) && <p className="mt-2 text-sm text-destructive" role="alert">{validationError || urlError}</p>}
          </form>

          {exportError && (
            <Alert variant="destructive" className="mb-3" data-testid="alert-sheets-export-error">
              <AlertDescription>{exportError}</AlertDescription>
            </Alert>
          )}
          
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-muted-foreground" data-testid="text-sheets-result-count">
              {isFetching ? "Searching sheets…" : isError || urlError ? "Results unavailable." : total === 0
                ? "Showing 0 of 0 sheets"
                : `Showing ${pagination.rangeStart}–${pagination.rangeEnd} of ${total.toLocaleString()} sheets`}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!canGoPrevious}
                onClick={() => setPage(getPreviousSheetsPage(page))}
                data-testid="button-sheets-previous"
              >
                Previous
              </Button>
              <span className="min-w-[100px] text-center text-sm" data-testid="text-sheets-page">
                Page {pagination.currentPage} of {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!canGoNext}
                onClick={() => setPage(getNextSheetsPage(page, pagination.totalPages))}
                data-testid="button-sheets-next"
              >
                Next
              </Button>
            </div>
          </div>

          {urlError ? null : isError ? (
            <div role="alert" className="py-8 text-center text-destructive">
              <p>Sheets could not be loaded. Try searching again.</p>
              <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Retry search</Button>
            </div>
          ) : isLoading ? <Skeleton className="h-64 w-full" /> : sheets.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <FileSpreadsheet className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No sheets found.</p>
              <p className="text-sm" data-testid="text-sheets-empty-hint">{anyFilterActive ? "Try adjusting your filters or create a new sheet." : "Create a new sheet to get started."}</p>
            </div>
          ) : (
            <Table
              className="table-fixed [&_th]:whitespace-normal [&_th]:[overflow-wrap:anywhere] [&_td]:whitespace-normal [&_td]:[overflow-wrap:anywhere] [&_th]:px-1 [&_td]:px-1 sm:[&_th]:px-2 sm:[&_td]:px-2 [&_td_div]:flex-wrap [&_td_svg]:shrink-0"
              data-testid="table-sheets"
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Job Number</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Facility</TableHead>
                  <TableHead>Supervisor / Assignee</TableHead>
                  <TableHead>Workers</TableHead>
                  <TableHead>Tools</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sheets.map((sheet) => (
                  <TableRow 
                    key={sheet.id} 
                    data-testid={`row-sheet-${sheet.id}`}
                    className={cn(STATUS_COLORS[sheet.status] || "")}
                  >
                    <TableCell>
                      <span className="text-sm font-medium">
                        {STATUS_LABELS[sheet.status] || sheet.status}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                        <span className="min-w-0 max-w-full font-medium">{sheet.title}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <span className="min-w-0 max-w-full">{formatYmd(sheet.ymd, 'long')}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {sheet.department?.name || "—"}
                    </TableCell>
                    <TableCell data-testid={`text-event-${sheet.id}`}>
                      <div>{sheet.jobGroup?.name || "—"}</div>
                      {sheet.showStatus && (
                        <div className="text-xs text-muted-foreground" data-testid={`text-show-status-${sheet.id}`}>
                          {sheet.showStatus.name}
                        </div>
                      )}
                    </TableCell>
                    <TableCell data-testid={`text-facility-${sheet.id}`}>
                      {sheet.facility?.name || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <div>{formatUserName(sheet.supervisorUser)}</div>
                        {sheet.assigneeUser && sheet.assigneeUser.id !== sheet.supervisorUser?.id && (
                          <div className="text-muted-foreground">{formatUserName(sheet.assigneeUser)}</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span className="min-w-0 max-w-full" data-testid={`text-workers-${sheet.id}`}>
                          {sheet.assignedCount ?? 0}/{sheet.workerCount}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1 [&>a]:max-w-full [&_button]:h-8 [&_button]:w-8 [&_button]:max-w-full">
                        <Link href={`/edls/sheet/${sheet.id}`}>
                          <Button size="icon" variant="ghost" data-testid={`button-view-${sheet.id}`} title="View">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                        {sheet.status !== "lock" && <Link href={`/edls/sheet/${sheet.id}/edit`}>
                          <Button size="icon" variant="ghost" data-testid={`button-edit-${sheet.id}`} title="Edit">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </Link>}
                        <Link href={`/edls/sheet/${sheet.id}/manage`}>
                          <Button size="icon" variant="ghost" data-testid={`button-manage-${sheet.id}`} title="Manage">
                            <Settings className="h-4 w-4" />
                          </Button>
                        </Link>
                        {sheet.status !== "lock" && sheet.status !== "trash" && (
                          <Link href={`/edls/sheet/${sheet.id}/assignments`}>
                            <Button size="icon" variant="ghost" data-testid={`button-assignments-${sheet.id}`} title="Assign Workers">
                              <UserCheck className="h-4 w-4" />
                            </Button>
                          </Link>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                {pagination.totalPages > 1 && (
                  <TableRow data-testid="row-sheets-page-subtotal">
                    <TableCell colSpan={7} className="text-right text-muted-foreground">
                      Page subtotal ({sheets.length.toLocaleString()} {sheets.length === 1 ? "sheet" : "sheets"})
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span className="min-w-0 max-w-full" data-testid="text-sheets-page-subtotal-workers">
                          {pageAssignedCount.toLocaleString()}/{pageWorkerCount.toLocaleString()}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell />
                  </TableRow>
                )}
                <TableRow data-testid="row-sheets-grand-total">
                  <TableCell colSpan={7} className="text-right font-semibold">
                    {pagination.totalPages > 1
                      ? `All matching sheets (${total.toLocaleString()} sheets)`
                      : `Total (${total.toLocaleString()} ${total === 1 ? "sheet" : "sheets"})`}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <span className="min-w-0 max-w-full font-semibold" data-testid="text-sheets-total-workers">
                        {totalAssignedCount.toLocaleString()}/{totalWorkerCount.toLocaleString()}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
