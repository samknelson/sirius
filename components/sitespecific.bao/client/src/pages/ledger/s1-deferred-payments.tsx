import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount } from "@shared/currency";

/** Row shape of GET /api/ledger/payments/s1-deferred. */
interface S1DeferredPaymentRow {
  id: string;
  amount: string;
  status: string;
  dateReceived: string | null;
  dateCleared: string | null;
  createdDate: string | null;
  entityType: string;
  entityId: string;
  entityName: string | null;
  accountId: string;
  accountName: string;
  currencyCode: string;
  s1Category: string | null;
}

const PAYER_PATHS: Record<string, string> = {
  worker: "/workers",
  employer: "/employers",
};

function paymentDate(row: S1DeferredPaymentRow): string {
  const value = row.dateReceived ?? row.dateCleared ?? row.createdDate;
  return value ? new Date(value).toLocaleDateString() : "N/A";
}

export default function S1DeferredPaymentsPage() {
  usePageTitle("Payments deferred from S1");
  const { data: rows = [], isLoading, isError } = useQuery<S1DeferredPaymentRow[]>({
    queryKey: ["/api/ledger/payments/s1-deferred"],
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">
          Payments deferred from S1
        </h1>
        <p className="text-muted-foreground mt-2">
          Payments S1 marked "Defer to S2" without a statement month. They are to be split across months after cutover.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Deferred payments</CardTitle>
          <CardDescription>
            {isLoading ? "Loading…" : `${rows.length} payment${rows.length === 1 ? "" : "s"}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : isError ? (
            <p className="text-destructive" data-testid="text-s1-deferred-error">
              The deferred payments could not be loaded. Reload the page to try again.
            </p>
          ) : rows.length === 0 ? (
            <p className="text-muted-foreground" data-testid="text-s1-deferred-empty">
              No payments are deferred from S1.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Payer</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Payment</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const payerBase = PAYER_PATHS[row.entityType];
                  const payerLabel = row.entityName ?? `${row.entityType} ${row.entityId}`;
                  return (
                    <TableRow key={row.id} data-testid={`row-s1-deferred-${row.id}`}>
                      <TableCell>
                        {payerBase ? (
                          <Link href={`${payerBase}/${row.entityId}`} className="hover:underline">
                            {payerLabel}
                          </Link>
                        ) : (
                          payerLabel
                        )}
                      </TableCell>
                      <TableCell>
                        <Link href={`/ledger/accounts/${row.accountId}`} className="hover:underline">
                          {row.accountName}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAmount(parseFloat(row.amount), row.currencyCode)}
                      </TableCell>
                      <TableCell>{paymentDate(row)}</TableCell>
                      <TableCell>
                        <Link href={`/ledger/payment/${row.id}`}>
                          <Button variant="ghost" size="sm" data-testid={`link-s1-deferred-payment-${row.id}`}>
                            View payment
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
