import { PaymentLayout, usePaymentLayout } from "@/components/layouts/PaymentLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "wouter";
import type { LedgerPayment } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import { LedgerTransactionsView } from "@/components/ledger/LedgerTransactionsView";
import { formatAmount } from "@shared/currency";
import { isValidYmd, ymdToDateForPicker } from "@shared/utils/date";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EMPLOYER_SUBMITTED, paymentStatusLabel } from "@shared/ledger-payment";
import { Link } from "wouter";
import { EntityFileManager } from "@/components/entity-files/EntityFileManager";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** S1 category machine names → their S1 labels; unknown values show as stored. */
const S1_CATEGORY_LABELS: Record<string, string> = {
  cobra: "COBRA",
  domestic_partnership: "Domestic Partnership",
  ee_contribution: "EE Contribution",
  ee_hours_purchase: "EE Hours Purchase",
};

function s1CategoryLabel(value: string): string {
  return S1_CATEGORY_LABELS[value] ?? value;
}

/** "YYYY-MM" → "October 2026" (calendar label; no time zone involved). */
function formatS1Month(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return value;
  const name = MONTH_NAMES[Number(m[2]) - 1];
  return name ? `${name} ${m[1]}` : value;
}

interface ProposedAllocationEntry {
  eaId: string;
  amount: string;
  statementYmd: string;
}

function PaymentViewContent() {
  const { id } = useParams<{ id: string }>();
  const { payment: layoutPayment, paymentType } = usePaymentLayout();

  const { data: payment, isLoading } = useQuery<LedgerPayment & { dateCreated: Date | null }>({
    queryKey: ["/api/ledger/payments", id],
  });

  const details = (payment?.details || {}) as Record<string, unknown>;
  const uploadPath = payment?.uploadWizardId ? `/wizards/${encodeURIComponent(payment.uploadWizardId)}` : undefined;
  const proposedAllocation = (details.proposedAllocation || []) as ProposedAllocationEntry[];

  const { data: allEAs = [] } = useQuery<{ id: string; entityType: string; entityId: string; entityName: string | null }[]>({
    queryKey: ["/api/ledger/ea"],
    enabled: proposedAllocation.length > 0,
  });

  const eaNameMap = new Map(allEAs.map(ea => [ea.id, ea.entityName || ea.entityId]));
  
  const currencyCode = paymentType?.currencyCode || 'USD';

  const formatYmd = (ymd: string) => {
    if (!ymd || !isValidYmd(ymd)) return ymd ?? "";
    const d = ymdToDateForPicker(ymd);
    return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  };

  const getStatusBadgeVariant = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (status) {
      case "cleared":
        return "default";
      case "draft":
      case "pending":
        return "secondary";
      case "canceled":
        return "outline";
      case "error":
        return "destructive";
      default:
        return "secondary";
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-64 mt-2" />
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!payment) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-muted-foreground text-center">Payment not found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {!!details.paymentAttemptId && payment.status === "draft" && (
        <p className="text-sm text-muted-foreground" role="status">
          Checkout has started, but money has not been received. Complete or check the existing checkout before paying again.
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Payment Details</CardTitle>
          <CardDescription>View payment information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Amount</label>
              <p className="mt-1 font-mono text-lg font-semibold" data-testid="text-amount">
                {formatAmount(parseFloat(payment.amount), currencyCode)}
              </p>
            </div>

            <div>
              <label className="text-sm font-medium text-muted-foreground">Status</label>
              <div className="mt-1">
                <Badge variant={getStatusBadgeVariant(payment.status)} data-testid="badge-payment-status">
                  {paymentStatusLabel(payment.status)}
                </Badge>
                {details.adminTest === true && <Badge className="ml-2" variant="outline" data-testid="badge-admin-test-payment">Admin test payment</Badge>}
              </div>
            </div>
            {(typeof details.method === "string" || paymentType?.name) && <div><label className="text-sm font-medium text-muted-foreground">Payment method</label><p className="mt-1">{typeof details.method === "string" ? details.method : paymentType?.name}</p></div>}

            <div>
              <label className="text-sm font-medium text-muted-foreground">Allocated</label>
              <p className="mt-1" data-testid="text-allocated">
                {payment.allocated ? "Yes" : "No"}
              </p>
            </div>

            {!!details.merchant && (
              <div>
                <label className="text-sm font-medium text-muted-foreground">Merchant</label>
                <p className="mt-1" data-testid="text-merchant">{details.merchant as string}</p>
              </div>
            )}

            {(typeof details.s1StatementMonth === "string" || details.s1StatementDefer === true) && (
              <div>
                <label className="text-sm font-medium text-muted-foreground">Statement month (S1)</label>
                <div className="mt-1" data-testid="text-s1-statement-month">
                  {typeof details.s1StatementMonth === "string" ? formatS1Month(details.s1StatementMonth) : "Not set"}
                  {details.s1StatementDefer === true && (
                    <Badge className="ml-2" variant="outline" data-testid="badge-s1-deferred">
                      Deferred from S1: split across months after cutover
                    </Badge>
                  )}
                </div>
              </div>
            )}

            {typeof details.s1Category === "string" && (
              <div>
                <label className="text-sm font-medium text-muted-foreground">Category (S1)</label>
                <p className="mt-1" data-testid="text-s1-category">{s1CategoryLabel(details.s1Category)}</p>
              </div>
            )}

            {!!details.checkTransactionNumber && (
              <div>
                <label className="text-sm font-medium text-muted-foreground">Check or Transaction Number</label>
                <p className="mt-1" data-testid="text-check-transaction-number">{details.checkTransactionNumber as string}</p>
              </div>
            )}
          </div>
          {payment.status === EMPLOYER_SUBMITTED && <div className="rounded-md border border-amber-500/40 bg-amber-50/60 p-3 text-sm dark:bg-amber-950/20">This employer-submitted receipt is not credited until staff verifies the actual receipt and clears the payment.</div>}
          {uploadPath && <div><label className="text-sm font-medium text-muted-foreground">Related employer upload</label><p className="mt-1"><Link href={uploadPath} className="text-primary underline-offset-4 hover:underline">Open the upload and its detailed row results</Link></p></div>}
          {(typeof details.timing === "string" || typeof details.paymentDate === "string" || typeof details.bankNickname === "string" || typeof details.notes === "string") && <div><label className="text-sm font-medium text-muted-foreground">Employer-submitted details</label><dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {typeof details.timing === "string" && <div><dt className="text-xs text-muted-foreground">Reported timing</dt><dd>{details.timing === "already_sent" ? "Already sent" : "Planned"}</dd></div>}
            {typeof details.paymentDate === "string" && <div><dt className="text-xs text-muted-foreground">Reported payment date</dt><dd>{details.paymentDate}</dd></div>}
            {typeof details.bankNickname === "string" && <div><dt className="text-xs text-muted-foreground">Bank nickname</dt><dd>{details.bankNickname}</dd></div>}
            {typeof details.notes === "string" && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{details.notes}</dd></div>}
          </dl></div>}

          <div>
            <label className="text-sm font-medium text-muted-foreground">Dates</label>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-muted-foreground">Created</p>
                <p className="mt-1" data-testid="text-date-created">
                  {payment.dateCreated ? new Date(payment.dateCreated).toLocaleDateString() : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Received</p>
                <p className="mt-1" data-testid="text-date-received">
                  {payment.dateReceived ? new Date(payment.dateReceived).toLocaleDateString() : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Cleared</p>
                <p className="mt-1" data-testid="text-date-cleared">
                  {payment.dateCleared ? new Date(payment.dateCleared).toLocaleDateString() : 'N/A'}
                </p>
              </div>
            </div>
          </div>

          {payment.memo && (
            <div>
              <label className="text-sm font-medium text-muted-foreground">Memo</label>
              <p className="mt-1 whitespace-pre-wrap" data-testid="text-memo">{payment.memo}</p>
            </div>
          )}

          {proposedAllocation.length > 0 && (
            <div>
              <label className="text-sm font-medium text-muted-foreground">Payment Allocations</label>
              <div className="mt-2 rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Entity Account</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Statement Period</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {proposedAllocation.map((alloc, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="text-sm">{eaNameMap.get(alloc.eaId) || alloc.eaId}</TableCell>
                        <TableCell className="font-mono">
                          {formatAmount(parseFloat(alloc.amount), currencyCode)}
                        </TableCell>
                        <TableCell className="text-sm">
                          {formatYmd(alloc.statementYmd)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <EntityFileManager context="ledger_payment" entityId={payment.id} />

      <LedgerTransactionsView
        baseUrl={`/api/ledger/payments/${id}/transactions`}
        title="Associated Transactions"
        csvFilename={`payment-${id}-transactions`}
        showEntityType={true}
        showEntityName={true}
        showEaAccount={true}
        showEaLink={true}
        currencyCode={currencyCode}
      />
    </div>
  );
}

export default function PaymentView() {
  return (
    <PaymentLayout activeTab="view">
      <PaymentViewContent />
    </PaymentLayout>
  );
}
