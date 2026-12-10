import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Loader2, Plus, Eye, Layers, ArrowLeftRight, CreditCard, Search } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LedgerAccount } from "@/lib/ledger-types";

interface Currency {
  code: string;
  label: string;
  precision: number;
  symbol?: string;
  symbolPosition?: 'prefix' | 'suffix';
}

export default function LedgerAccountsPage() {
  usePageTitle("Accounts");
  const { toast } = useToast();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  
  // Form state
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCurrencyCode, setFormCurrencyCode] = useState("USD");
  const [formSiriusId, setFormSiriusId] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  
  const { data: accounts = [], isLoading } = useQuery<LedgerAccount[]>({
    queryKey: ["/api/ledger/accounts"],
  });

  const { data: currencies = [] } = useQuery<Currency[]>({
    queryKey: ["/api/ledger/currencies"],
  });

  // Someone holding an ID from Sirius needs to work backwards to the account,
  // so the filter matches the Sirius ID as well as the name.
  const filteredAccounts = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return accounts;
    return accounts.filter((account) =>
      account.name.toLowerCase().includes(needle) ||
      (account.siriusId ?? "").toLowerCase().includes(needle)
    );
  }, [accounts, filterText]);

  const createMutation = useMutation({
    mutationFn: async (data: {
      name: string;
      description?: string;
      currencyCode: string;
      siriusId: string | null;
      isActive: boolean;
    }) => {
      return apiRequest("POST", "/api/ledger/accounts", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ledger/accounts"] });
      setIsAddDialogOpen(false);
      resetForm();
      toast({
        title: "Success",
        description: "Ledger account created successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to create ledger account."),
        variant: "destructive",
      });
    },
  });

  const resetForm = () => {
    setFormName("");
    setFormDescription("");
    setFormCurrencyCode("USD");
    setFormSiriusId("");
    setFormIsActive(true);
  };

  const handleCreate = () => {
    if (!formName.trim()) {
      toast({
        title: "Validation Error",
        description: "Name is required.",
        variant: "destructive",
      });
      return;
    }
    createMutation.mutate({
      name: formName.trim(),
      description: formDescription.trim() || undefined,
      currencyCode: formCurrencyCode,
      siriusId: formSiriusId.trim() || null,
      isActive: formIsActive,
    });
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">
            Ledger Accounts
          </h1>
          <p className="text-muted-foreground mt-2">
            Manage ledger account types for financial tracking
          </p>
          <Link href="/ledger/employer-payment-review" className="mt-2 inline-flex items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
            Review employer-submitted receipts
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/ledger/payments/deferred-from-s1">
            <Button variant="outline" data-testid="link-s1-deferred-payments">
              Payments deferred from S1
            </Button>
          </Link>
          <Button onClick={() => setIsAddDialogOpen(true)} data-testid="button-add-account">
            <Plus className="h-4 w-4 mr-2" />
            Add Account
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Accounts</CardTitle>
          <CardDescription>
            Configure ledger accounts for categorizing financial transactions
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Filter by name or Sirius ID..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="pl-9"
                data-testid="input-filter-accounts"
              />
            </div>
            <p className="text-xs text-muted-foreground mt-2" data-testid="text-account-count">
              Showing {filteredAccounts.length} of {accounts.length} accounts
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Sirius ID</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAccounts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    {accounts.length === 0
                      ? 'No ledger accounts found. Click "Add Account" to create one.'
                      : "No ledger accounts match that name or Sirius ID."}
                  </TableCell>
                </TableRow>
              ) : (
                filteredAccounts.map((account) => {
                  const currency = currencies.find(c => c.code === account.currencyCode);
                  return (
                    <TableRow key={account.id} data-testid={`row-account-${account.id}`}>
                      <TableCell className="font-medium">{account.name}</TableCell>
                      <TableCell data-testid={`text-account-sirius-id-${account.id}`}>
                        {account.siriusId ?? (
                          <span className="italic text-muted-foreground">No Sirius ID</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" data-testid={`badge-account-currency-${account.id}`}>
                          {currency?.label || account.currencyCode}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {account.description || <span className="italic">No description</span>}
                      </TableCell>
                      <TableCell>
                        <Badge 
                          variant={account.isActive ? "default" : "secondary"}
                          data-testid={`badge-account-status-${account.id}`}
                        >
                          {account.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          <Link href={`/ledger/accounts/${account.id}`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              data-testid={`button-view-${account.id}`}
                            >
                              <Eye className="h-4 w-4 mr-2" />
                              View
                            </Button>
                          </Link>
                          <Link href={`/ledger/accounts/${account.id}/batches`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              data-testid={`button-batches-${account.id}`}
                            >
                              <Layers className="h-4 w-4 mr-2" />
                              Batches
                            </Button>
                          </Link>
                          <Link href={`/ledger/accounts/${account.id}/transactions`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              data-testid={`button-transactions-${account.id}`}
                            >
                              <ArrowLeftRight className="h-4 w-4 mr-2" />
                              Transactions
                            </Button>
                          </Link>
                          <Link href={`/ledger/accounts/${account.id}/payments/new`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              data-testid={`button-new-payment-${account.id}`}
                            >
                              <CreditCard className="h-4 w-4 mr-2" />
                              New Payment
                            </Button>
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent data-testid="dialog-add-account">
          <DialogHeader>
            <DialogTitle>Add Ledger Account</DialogTitle>
            <DialogDescription>
              Create a new ledger account for financial tracking.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Cash, Accounts Receivable"
                data-testid="input-name"
              />
            </div>
            <div>
              <Label htmlFor="currency">Currency *</Label>
              <Select value={formCurrencyCode} onValueChange={setFormCurrencyCode}>
                <SelectTrigger data-testid="select-currency">
                  <SelectValue placeholder="Select a currency" />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((currency) => (
                    <SelectItem key={currency.code} value={currency.code}>
                      {currency.label} ({currency.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="siriusId">Sirius ID</Label>
              <Input
                id="siriusId"
                value={formSiriusId}
                onChange={(e) => setFormSiriusId(e.target.value)}
                placeholder="Optional external identifier"
                data-testid="input-sirius-id"
              />
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Optional description"
                rows={3}
                data-testid="input-description"
              />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox
                id="isActive"
                checked={formIsActive}
                onCheckedChange={(checked) => setFormIsActive(checked as boolean)}
                data-testid="checkbox-active"
              />
              <Label htmlFor="isActive">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsAddDialogOpen(false);
                resetForm();
              }}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={createMutation.isPending}
              data-testid="button-create"
            >
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      </div>
    </div>
  );
}
