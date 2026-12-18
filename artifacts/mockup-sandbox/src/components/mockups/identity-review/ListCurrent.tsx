import "./_group.css";
import { UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REVIEW_LIST_ITEMS } from "./_data";

export function ListCurrent() {
  const waitingCount = REVIEW_LIST_ITEMS.filter((i) => i.employerWaiting).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* PageHeader mimic */}
      <header className="border-b bg-card px-6 py-4 flex items-center gap-3">
        <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
          <UserCheck className="h-4 w-4 text-primary-foreground" />
        </div>
        <h1 className="text-xl font-semibold">Worker Identity Review</h1>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Open items</CardTitle>
            <CardDescription>
              {REVIEW_LIST_ITEMS.length} open, {waitingCount} with the employer waiting. Each item is a decision an upload made about which worker a row belongs to.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Scenario</TableHead>
                  <TableHead>Employer</TableHead>
                  <TableHead>Upload month</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead>Went to</TableHead>
                  <TableHead className="text-right">Days open</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {REVIEW_LIST_ITEMS.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="align-top">
                      <div className="space-y-1">
                        {item.employerWaiting && (
                          <Badge variant="destructive">Employer is waiting</Badge>
                        )}
                        <div className="text-sm font-medium">{item.scenarioLabel}</div>
                        {item.reason && <div className="text-xs text-muted-foreground">{item.reason}</div>}
                        {item.employerAcknowledgment && (
                          <div className="text-xs text-muted-foreground">
                            Acknowledged by {item.employerAcknowledgment.userName} ({item.employerAcknowledgment.acknowledgedAt})
                          </div>
                        )}
                        {typeof item.documentAttached === "boolean" && (
                          <Badge variant={item.documentAttached ? "secondary" : "outline"}>
                            {item.documentAttached ? "SSN document provided" : "No SSN document provided"}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-sm">
                      <a href="#employer" onClick={(e) => e.preventDefault()} className="text-primary hover:underline">
                        {item.employerName}
                      </a>
                    </TableCell>
                    <TableCell className="align-top text-sm">
                      {item.uploadMonthLabel}
                      {item.rowIndex !== null && (
                        <div className="text-xs text-muted-foreground">Row {item.rowIndex + 1}</div>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-0.5 text-sm">
                        <div className="font-medium">{item.uploaded.name}</div>
                        <div className="text-xs text-muted-foreground">
                          SSN ending {item.uploaded.ssnLast4} · DOB {item.uploaded.dateOfBirth}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      {item.worker ? (
                        <div className="space-y-0.5 text-sm">
                          <a href="#worker" onClick={(e) => e.preventDefault()} className="font-medium text-primary hover:underline">
                            {item.worker.name}
                          </a>
                          <div className="text-xs text-muted-foreground">
                            Sirius ID {item.worker.siriusId} · SSN ending {item.worker.ssnLast4} · DOB {item.worker.birthDate}
                          </div>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">Not posted yet</span>
                      )}
                    </TableCell>
                    <TableCell className="align-top text-right text-sm">{item.daysOpen}</TableCell>
                    <TableCell className="align-top text-right">
                      <Button size="sm" variant="outline">Review</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
