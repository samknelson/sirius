import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getApiErrorMessage } from "@/lib/queryClient";
import { DcMonthLabel, formatYmd, sortDcMonths } from "../../../components/sitespecific/bao/dc-shared";
import type { BaoDcCase } from "@shared/schema";

type QueueRow = {
  case: BaoDcCase;
  queuedAt: string;
  readiness?: { ready: boolean; missing: string[] };
  monthCount: number;
   /** Non-removed months on both axes. */
  months?: Array<{ workMonthYmd: string; coverageMonthYmd: string | null; status: string }>;
  grantConfigWarnings?: Array<{ workMonthYmd: string; code: string; message: string }>;
};

function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

export default function BaoDcQueuePage() {
  const { data, isLoading, error } = useQuery<QueueRow[]>({
    queryKey: ["/api/sitespecific/bao/dc/queue"],
  });

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5" /> Disability Credit approval queue
          </CardTitle>
          <CardDescription>Oldest first. Readiness is rechecked at approval.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : error ? (
            <p className="text-sm text-destructive" data-testid="text-dc-queue-error">
              {getApiErrorMessage(error, "Could not load the queue.")}
            </p>
          ) : !data || data.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-dc-queue-empty">
              No cases in the queue.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Opened</TableHead>
                  <TableHead>In queue</TableHead>
                  <TableHead>DC months</TableHead>
                  <TableHead>Readiness</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((row) => (
                  <TableRow key={row.case.id} data-testid={`row-dc-queue-${row.case.id}`}>
                    <TableCell>{formatYmd(row.case.openedYmd)}</TableCell>
                    <TableCell>{daysSince(row.queuedAt)} day(s)</TableCell>
                    <TableCell>
                      {row.months && row.months.length > 0 ? (
                        <ul className="space-y-0.5 text-sm" data-testid={`text-dc-queue-months-${row.case.id}`}>
                          {sortDcMonths(row.months.filter((m) => m.status !== "removed")).map((m, index) => (
                            <li key={m.workMonthYmd}>
                              <DcMonthLabel
                                monthNumber={index + 1}
                                workMonthYmd={m.workMonthYmd}
                                coverageMonthYmd={m.coverageMonthYmd}
                              />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          {row.monthCount} month(s)
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-1">
                        {row.readiness?.ready ? (
                          <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border-transparent">
                            Ready
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            Missing: {(row.readiness?.missing ?? []).join("; ")}
                          </Badge>
                        )}
                        {(row.grantConfigWarnings ?? []).length > 0 && (
                          <Badge
                            className="bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200 border-transparent"
                            data-testid={`badge-dc-queue-config-warning-${row.case.id}`}
                          >
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            Configuration problem — approval would fail
                          </Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm" data-testid={`link-dc-queue-${row.case.id}`}>
                        <Link href={`/bao/dc/cases/${row.case.id}`}>Review</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
