import { LedgerAccountLayout } from "@/components/layouts/LedgerAccountLayout";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import type { LedgerPaymentWithEntity, LedgerPaymentType, AllocatedEntity } from "@shared/schema";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Download, ArrowUpDown, Filter, X, Plus } from "lucide-react";
import { useState, useMemo, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { stringify } from "csv-stringify/browser/esm/sync";
import { paymentFilterStatuses as paymentStatuses, paymentStatusLabel } from "@shared/ledger-payment";
import { hasPendingOnlinePayment } from "@/lib/online-payment-refresh";

const ITEMS_PER_PAGE = 100;

function getAllocatedEntities(payment: LedgerPaymentWithEntity): AllocatedEntity[] {
  if (payment.allocatedEntities && payment.allocatedEntities.length > 0) {
    return payment.allocatedEntities;
  }
  return [{
    eaId: payment.ledgerEaId,
    entityType: payment.entityType,
    entityId: payment.entityId,
    entityName: payment.entityName,
  }];
}

function getEntityDisplayName(payment: LedgerPaymentWithEntity): string {
  const entities = getAllocatedEntities(payment);
  if (entities.length === 0) return "-";
  if (entities.length === 1) return entities[0].entityName || "-";
  return "Multiple";
}

type SortField = "amount" | "createdDate" | "dateReceived" | "dateCleared" | "entityName";
type SortDirection = "asc" | "desc";

function AccountPaymentsContent() {
  usePageTitle("Account Payments");
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [currentPage, setCurrentPage] = useState(1);

  const [showFilters, setShowFilters] = useState(true);
  const [filterPaymentType, setFilterPaymentType] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("cleared");
  const [statusTouched, setStatusTouched] = useState(false);
  const [filterMerchant, setFilterMerchant] = useState("");
  const [filterEntityType, setFilterEntityType] = useState<string>("all");
  const [filterEntityName, setFilterEntityName] = useState("");
  const [filterAmountMin, setFilterAmountMin] = useState("");
  const [filterAmountMax, setFilterAmountMax] = useState("");
  const [filterDateCreatedFrom, setFilterDateCreatedFrom] = useState("");
  const [filterDateCreatedTo, setFilterDateCreatedTo] = useState("");
  const [filterDateReceivedFrom, setFilterDateReceivedFrom] = useState("");
  const [filterDateReceivedTo, setFilterDateReceivedTo] = useState("");
  const [filterDateClearedFrom, setFilterDateClearedFrom] = useState("");
  const [filterDateClearedTo, setFilterDateClearedTo] = useState("");
  
  // Sort state
  const [sortField, setSortField] = useState<SortField>("dateCleared");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  // Require explicit filter input (a date range and/or a deliberate status
  // choice) before loading or displaying any payment rows.
  const hasFilterInput =
    statusTouched ||
    Boolean(
      filterDateCreatedFrom || filterDateCreatedTo ||
      filterDateReceivedFrom || filterDateReceivedTo ||
      filterDateClearedFrom || filterDateClearedTo
    );

  const { data: payments, isLoading } = useQuery<LedgerPaymentWithEntity[]>({
    queryKey: ["/api/ledger/accounts", id, "payments"],
    enabled: hasFilterInput,
    refetchOnMount: "always",
    refetchInterval: query => hasPendingOnlinePayment(query.state.data) ? 5000 : false,
  });

  const { data: paymentTypes = [] } = useQuery<LedgerPaymentType[]>({
    queryKey: ["/api/ledger/payment-types"],
  });

  const getStatusBadgeVariant = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (status) {
      case "cleared":
        return "default";
      case "draft":
        return "secondary";
      case "canceled":
        return "outline";
      case "error":
        return "destructive";
      default:
        return "secondary";
    }
  };

  // Filter and sort payments
  const filteredAndSortedPayments = useMemo(() => {
    if (!payments) return [];

    let result = [...payments];

    // Apply filters
    if (filterPaymentType !== "all") {
      result = result.filter(p => p.paymentType === filterPaymentType);
    }

    if (filterStatus !== "all") {
      result = result.filter(p => p.status === filterStatus);
    }

    if (filterEntityType !== "all") {
      result = result.filter(p => {
        const entities = getAllocatedEntities(p);
        return entities.some(e => e.entityType === filterEntityType);
      });
    }

    if (filterEntityName) {
      result = result.filter(p => {
        const entities = getAllocatedEntities(p);
        return entities.some(e =>
          e.entityName?.toLowerCase().includes(filterEntityName.toLowerCase())
        );
      });
    }

    if (filterMerchant) {
      result = result.filter(p => {
        const details = p.details as any;
        return details?.merchant?.toLowerCase().includes(filterMerchant.toLowerCase());
      });
    }

    if (filterAmountMin) {
      const min = parseFloat(filterAmountMin);
      result = result.filter(p => parseFloat(p.amount) >= min);
    }

    if (filterAmountMax) {
      const max = parseFloat(filterAmountMax);
      result = result.filter(p => parseFloat(p.amount) <= max);
    }

    // Date filters
    if (filterDateCreatedFrom) {
      const from = new Date(filterDateCreatedFrom);
      result = result.filter(p => p.createdDate && new Date(p.createdDate) >= from);
    }

    if (filterDateCreatedTo) {
      const to = new Date(filterDateCreatedTo);
      to.setHours(23, 59, 59, 999);
      result = result.filter(p => p.createdDate && new Date(p.createdDate) <= to);
    }

    if (filterDateReceivedFrom) {
      const from = new Date(filterDateReceivedFrom);
      result = result.filter(p => p.dateReceived && new Date(p.dateReceived) >= from);
    }

    if (filterDateReceivedTo) {
      const to = new Date(filterDateReceivedTo);
      to.setHours(23, 59, 59, 999);
      result = result.filter(p => p.dateReceived && new Date(p.dateReceived) <= to);
    }

    if (filterDateClearedFrom) {
      const from = new Date(filterDateClearedFrom);
      result = result.filter(p => p.dateCleared && new Date(p.dateCleared) >= from);
    }

    if (filterDateClearedTo) {
      const to = new Date(filterDateClearedTo);
      to.setHours(23, 59, 59, 999);
      result = result.filter(p => p.dateCleared && new Date(p.dateCleared) <= to);
    }

    // Apply sorting
    result.sort((a, b) => {
      let aValue: number | string | null;
      let bValue: number | string | null;

      // Get values based on sort field
      if (sortField === "amount") {
        aValue = parseFloat(a.amount);
        bValue = parseFloat(b.amount);
      } else if (sortField === "entityName") {
        aValue = getEntityDisplayName(a);
        bValue = getEntityDisplayName(b);
      } else if (sortField === "createdDate") {
        aValue = a.createdDate ? new Date(a.createdDate).getTime() : null;
        bValue = b.createdDate ? new Date(b.createdDate).getTime() : null;
      } else if (sortField === "dateReceived") {
        aValue = a.dateReceived ? new Date(a.dateReceived).getTime() : null;
        bValue = b.dateReceived ? new Date(b.dateReceived).getTime() : null;
      } else if (sortField === "dateCleared") {
        aValue = a.dateCleared ? new Date(a.dateCleared).getTime() : null;
        bValue = b.dateCleared ? new Date(b.dateCleared).getTime() : null;
      } else {
        return 0;
      }

      // Handle string sorting (entity name)
      if (typeof aValue === "string" && typeof bValue === "string") {
        return sortDirection === "asc" 
          ? aValue.localeCompare(bValue) 
          : bValue.localeCompare(aValue);
      }

      // Handle numeric sorting
      if (typeof aValue === "number" && typeof bValue === "number") {
        return sortDirection === "asc" ? aValue - bValue : bValue - aValue;
      }

      // Handle null values
      if (aValue !== null && bValue !== null) {
        return sortDirection === "asc" ? (aValue as number) - (bValue as number) : (bValue as number) - (aValue as number);
      }
      
      // One or both values are null
      if (aValue === null && bValue === null) {
        // If both are null, fall back to multi-level date sorting for dateCleared
        if (sortField === "dateCleared") {
          const aReceivedTime = a.dateReceived ? new Date(a.dateReceived).getTime() : null;
          const bReceivedTime = b.dateReceived ? new Date(b.dateReceived).getTime() : null;
          
          if (aReceivedTime !== null && bReceivedTime !== null) {
            return sortDirection === "asc" ? aReceivedTime - bReceivedTime : bReceivedTime - aReceivedTime;
          }
          if (aReceivedTime === null && bReceivedTime === null) {
            const aCreatedTime = a.createdDate ? new Date(a.createdDate).getTime() : null;
            const bCreatedTime = b.createdDate ? new Date(b.createdDate).getTime() : null;
            
            if (aCreatedTime !== null && bCreatedTime !== null) {
              return sortDirection === "asc" ? aCreatedTime - bCreatedTime : bCreatedTime - aCreatedTime;
            }
            if (aCreatedTime === null && bCreatedTime === null) {
              return 0;
            }
            if (aCreatedTime === null) return 1;
            if (bCreatedTime === null) return -1;
          }
          if (aReceivedTime === null) return 1;
          if (bReceivedTime === null) return -1;
        }
        return 0;
      }
      
      // Exactly one value is null - put nulls at the end
      if (aValue === null) return 1;
      if (bValue === null) return -1;
      
      return 0;
    });

    return result;
  }, [
    payments,
    filterPaymentType,
    filterStatus,
    filterEntityType,
    filterEntityName,
    filterMerchant,
    filterAmountMin,
    filterAmountMax,
    filterDateCreatedFrom,
    filterDateCreatedTo,
    filterDateReceivedFrom,
    filterDateReceivedTo,
    filterDateClearedFrom,
    filterDateClearedTo,
    sortField,
    sortDirection,
  ]);

  // Reset to page 1 when filters or sort changes
  useEffect(() => {
    setCurrentPage(1);
  }, [
    filterPaymentType,
    filterStatus,
    filterEntityType,
    filterEntityName,
    filterMerchant,
    filterAmountMin,
    filterAmountMax,
    filterDateCreatedFrom,
    filterDateCreatedTo,
    filterDateReceivedFrom,
    filterDateReceivedTo,
    filterDateClearedFrom,
    filterDateClearedTo,
    sortField,
    sortDirection,
  ]);

  // Calculate pagination values based on filtered results
  const totalFilteredPayments = filteredAndSortedPayments.length;
  const totalPages = Math.ceil(totalFilteredPayments / ITEMS_PER_PAGE);
  
  // Clamp currentPage when totalPages shrinks (e.g., due to filtering or data refresh)
  useEffect(() => {
    const normalizedPage = totalPages > 0 ? Math.min(currentPage, totalPages) : 1;
    if (currentPage !== normalizedPage) {
      setCurrentPage(normalizedPage);
    }
  }, [totalPages, currentPage, payments?.length]);
  
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedPayments = filteredAndSortedPayments.slice(offset, offset + ITEMS_PER_PAGE);

  const entityTypes = useMemo(() => {
    if (!payments) return [];
    const types = new Set<string>();
    for (const p of payments) {
      const entities = getAllocatedEntities(p);
      for (const e of entities) {
        types.add(e.entityType);
      }
    }
    return Array.from(types).sort();
  }, [payments]);

  // Total amount for the currently filtered set (same set the CSV export uses)
  const filteredTotal = useMemo(() => {
    return filteredAndSortedPayments.reduce((sum, p) => {
      const amt = parseFloat(p.amount);
      return sum + (isNaN(amt) ? 0 : amt);
    }, 0);
  }, [filteredAndSortedPayments]);

  // Clear all filters (back to the default cleared-only, no-results-loaded state)
  const clearFilters = () => {
    setFilterPaymentType("all");
    setFilterStatus("cleared");
    setStatusTouched(false);
    setFilterEntityType("all");
    setFilterEntityName("");
    setFilterMerchant("");
    setFilterAmountMin("");
    setFilterAmountMax("");
    setCurrentPage(1);
    setFilterDateCreatedFrom("");
    setFilterDateCreatedTo("");
    setFilterDateReceivedFrom("");
    setFilterDateReceivedTo("");
    setFilterDateClearedFrom("");
    setFilterDateClearedTo("");
  };

  // Export to CSV
  const exportToCSV = () => {
    const dataToExport = filteredAndSortedPayments;
    if (!dataToExport.length) {
      toast({
        title: "No data to export",
        description: "There are no payments to export.",
        variant: "destructive",
      });
      return;
    }

    const csvData = dataToExport.map(payment => {
      const paymentType = paymentTypes.find(t => t.id === payment.paymentType);
      const details = payment.details as any;
      
      const entities = getAllocatedEntities(payment);
      const entityNames = entities
        .map(e => e.entityName || e.entityId)
        .join("; ");
      
      return {
        Amount: parseFloat(payment.amount).toFixed(2),
        "Payment Type": paymentType?.name || "",
        Status: payment.status,
        "Entity": entityNames,
        Merchant: details?.merchant || "",
        "Check/Transaction Number": details?.checkTransactionNumber || "",
        "Date Created": payment.createdDate ? new Date(payment.createdDate).toLocaleDateString() : "",
        "Date Received": payment.dateReceived ? new Date(payment.dateReceived).toLocaleDateString() : "",
        "Date Cleared": payment.dateCleared ? new Date(payment.dateCleared).toLocaleDateString() : "",
        Allocated: payment.allocated ? "Yes" : "No",
        Memo: payment.memo || "",
      };
    });

    const csv = stringify(csvData, {
      header: true,
      columns: [
        "Amount",
        "Payment Type",
        "Status",
        "Entity",
        "Merchant",
        "Check/Transaction Number",
        "Date Created",
        "Date Received",
        "Date Cleared",
        "Allocated",
        "Memo",
      ],
    });

    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `account-payments-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    toast({
      title: "Export successful",
      description: `Exported ${dataToExport.length} filtered payment(s) to CSV.`,
    });
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Payments</CardTitle>
            <CardDescription>
              {!hasFilterInput ? (
                "Select filters to load payments"
              ) : payments && payments.length > 0 ? (
                <>
                  {filteredAndSortedPayments.length !== payments.length ? (
                    <>Showing {filteredAndSortedPayments.length} of {payments.length} payments (filtered)</>
                  ) : (
                    <>Showing {payments.length} payments</>
                  )}
                  {totalPages > 1 && (
                    <span className="ml-2">- Page {currentPage} of {totalPages}</span>
                  )}
                </>
              ) : (
                "No payments found for this ledger account"
              )}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              data-testid="button-record-payment"
              onClick={() => window.open(`/ledger/accounts/${id}/payments/new`, "_blank")}
            >
              <Plus className="h-4 w-4 mr-2" />
              Record Payment
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              data-testid="button-toggle-filters"
            >
              <Filter className="h-4 w-4 mr-2" />
              {showFilters ? "Hide Filters" : "Show Filters"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={exportToCSV}
              disabled={!filteredAndSortedPayments.length}
              data-testid="button-export-csv"
            >
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {filterStatus === "cleared" && (
          <div
            className="mb-4 p-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200"
            data-testid="notice-cleared-filter"
          >
            <span className="font-medium">Showing cleared payments only.</span>{" "}
            Draft, employer-submitted, canceled, and error payments are excluded{filterStatus === "cleared" && !statusTouched ? " by default" : ""}. Change the Status filter to include them.
          </div>
        )}

        {showFilters && (
          <div className="mb-6 p-4 bg-muted/50 rounded-lg space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold">Filters</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                data-testid="button-clear-filters"
              >
                <X className="h-4 w-4 mr-1" />
                Clear All
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Payment Type</label>
                <Select value={filterPaymentType} onValueChange={setFilterPaymentType}>
                  <SelectTrigger data-testid="select-filter-payment-type">
                    <SelectValue placeholder="All types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {paymentTypes.map(type => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Status</label>
                <Select
                  value={filterStatus}
                  onValueChange={(value) => {
                    setFilterStatus(value);
                    setStatusTouched(true);
                  }}
                >
                  <SelectTrigger data-testid="select-filter-status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    {paymentStatuses.map(status => (
                      <SelectItem key={status} value={status}>
                        {paymentStatusLabel(status)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Entity Type</label>
                <Select value={filterEntityType} onValueChange={setFilterEntityType}>
                  <SelectTrigger data-testid="select-filter-entity-type">
                    <SelectValue placeholder="All types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Entity Types</SelectItem>
                    {entityTypes.map(type => (
                      <SelectItem key={type} value={type}>
                        {type.charAt(0).toUpperCase() + type.slice(1)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Entity Name</label>
                <Input
                  placeholder="Filter by entity name..."
                  value={filterEntityName}
                  onChange={(e) => setFilterEntityName(e.target.value)}
                  data-testid="input-filter-entity-name"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Merchant</label>
                <Input
                  placeholder="Filter by merchant..."
                  value={filterMerchant}
                  onChange={(e) => setFilterMerchant(e.target.value)}
                  data-testid="input-filter-merchant"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Amount Range</label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    placeholder="Min"
                    value={filterAmountMin}
                    onChange={(e) => setFilterAmountMin(e.target.value)}
                    data-testid="input-filter-amount-min"
                  />
                  <Input
                    type="number"
                    placeholder="Max"
                    value={filterAmountMax}
                    onChange={(e) => setFilterAmountMax(e.target.value)}
                    data-testid="input-filter-amount-max"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Date Created</label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={filterDateCreatedFrom}
                    onChange={(e) => setFilterDateCreatedFrom(e.target.value)}
                    data-testid="input-filter-date-created-from"
                  />
                  <Input
                    type="date"
                    value={filterDateCreatedTo}
                    onChange={(e) => setFilterDateCreatedTo(e.target.value)}
                    data-testid="input-filter-date-created-to"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Date Received</label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={filterDateReceivedFrom}
                    onChange={(e) => setFilterDateReceivedFrom(e.target.value)}
                    data-testid="input-filter-date-received-from"
                  />
                  <Input
                    type="date"
                    value={filterDateReceivedTo}
                    onChange={(e) => setFilterDateReceivedTo(e.target.value)}
                    data-testid="input-filter-date-received-to"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Date Cleared</label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={filterDateClearedFrom}
                    onChange={(e) => setFilterDateClearedFrom(e.target.value)}
                    data-testid="input-filter-date-cleared-from"
                  />
                  <Input
                    type="date"
                    value={filterDateClearedTo}
                    onChange={(e) => setFilterDateClearedTo(e.target.value)}
                    data-testid="input-filter-date-cleared-to"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {!hasFilterInput ? (
          <div className="text-center py-12 text-muted-foreground" data-testid="prompt-select-filters">
            <Filter className="h-8 w-8 mx-auto mb-3 opacity-50" />
            <p className="font-medium">Choose filters to view payments</p>
            <p className="text-sm mt-1">
              Select a date range and/or confirm a status above to load results.
              No payments are shown until you do.
            </p>
          </div>
        ) : isLoading ? (
          <div className="text-center py-8 text-muted-foreground">
            Loading payments...
          </div>
        ) : filteredAndSortedPayments.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            {payments?.length === 0 ? "No payments found for this account." : "No payments match the current filters."}
          </div>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 bg-muted/50 border-b text-sm" data-testid="filtered-total">
              <span className="text-muted-foreground">
                Total for {totalFilteredPayments} filtered payment{totalFilteredPayments === 1 ? "" : "s"} (matches CSV export)
              </span>
              <span className="font-semibold tabular-nums">
                {filteredTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="cursor-pointer" onClick={() => handleSort("entityName")}>
                    <div className="flex items-center gap-1">
                      Entity
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </TableHead>
                  <TableHead className="cursor-pointer text-right" onClick={() => handleSort("amount")}>
                    <div className="flex items-center justify-end gap-1">
                      Amount
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => handleSort("createdDate")}>
                    <div className="flex items-center gap-1">
                      Created
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => handleSort("dateReceived")}>
                    <div className="flex items-center gap-1">
                      Received
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => handleSort("dateCleared")}>
                    <div className="flex items-center gap-1">
                      Cleared
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </TableHead>
                  <TableHead>Merchant</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedPayments.map((payment) => {
                  const paymentType = paymentTypes.find(t => t.id === payment.paymentType);
                  const details = payment.details as any;
                  
                  return (
                    <TableRow key={payment.id}>
                      <TableCell>
                        {(() => {
                          const entities = getAllocatedEntities(payment);
                          if (entities.length === 0) return <span className="text-sm">-</span>;
                          if (entities.length === 1) {
                            return (
                              <div className="space-y-1">
                                <div className="text-sm font-medium">{entities[0].entityName || "-"}</div>
                                <div className="text-xs text-muted-foreground capitalize">{entities[0].entityType}</div>
                              </div>
                            );
                          }
                          return (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="text-sm font-medium text-primary cursor-default underline decoration-dotted">
                                    Multiple ({entities.length})
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="max-w-xs">
                                  <ul className="space-y-1">
                                    {entities.map((e) => (
                                      <li key={e.eaId} className="text-sm">
                                        {e.entityName || e.entityId}
                                        <span className="text-xs text-muted-foreground ml-1 capitalize">({e.entityType})</span>
                                      </li>
                                    ))}
                                  </ul>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {parseFloat(payment.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell>{paymentType?.name || "-"}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(payment.status)}>
                          {paymentStatusLabel(payment.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {payment.createdDate
                          ? new Date(payment.createdDate).toLocaleDateString()
                          : "-"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {payment.dateReceived
                          ? new Date(payment.dateReceived).toLocaleDateString()
                          : "-"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {payment.dateCleared
                          ? new Date(payment.dateCleared).toLocaleDateString()
                          : "-"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {details?.merchant || "-"}
                      </TableCell>
                      <TableCell>
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild data-testid={`link-payment-${payment.id}`}>
                          <Link href={`/ledger/payment/${payment.id}`}>
                            View
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center">
            <Pagination data-testid="pagination-controls">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious 
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                    data-testid="pagination-previous"
                  />
                </PaginationItem>
                
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  let pageNum: number;
                  if (totalPages <= 5) {
                    pageNum = i + 1;
                  } else if (currentPage <= 3) {
                    pageNum = i + 1;
                  } else if (currentPage >= totalPages - 2) {
                    pageNum = totalPages - 4 + i;
                  } else {
                    pageNum = currentPage - 2 + i;
                  }
                  
                  return (
                    <PaginationItem key={pageNum}>
                      <PaginationLink
                        onClick={() => setCurrentPage(pageNum)}
                        isActive={currentPage === pageNum}
                        className="cursor-pointer"
                        data-testid={`pagination-page-${pageNum}`}
                      >
                        {pageNum}
                      </PaginationLink>
                    </PaginationItem>
                  );
                })}
                
                {totalPages > 5 && currentPage < totalPages - 2 && (
                  <PaginationItem>
                    <PaginationEllipsis />
                  </PaginationItem>
                )}
                
                <PaginationItem>
                  <PaginationNext 
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                    data-testid="pagination-next"
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        )}

        {hasFilterInput && (
          <div className="mt-4 text-sm text-muted-foreground text-center">
            Showing {paginatedPayments.length > 0 ? offset + 1 : 0} - {offset + paginatedPayments.length} of {totalFilteredPayments} {filteredAndSortedPayments.length !== (payments?.length || 0) ? 'filtered ' : ''}payments
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AccountPayments() {
  return (
    <LedgerAccountLayout activeTab="payments">
      <AccountPaymentsContent />
    </LedgerAccountLayout>
  );
}
