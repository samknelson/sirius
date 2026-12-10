import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, History, Loader2 } from "lucide-react";
import { SSN_CHANGE_REASON_LABELS, type RecentSsnChange } from "../../../shared/worker-identity-review";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Last4, SSN_CHANGES_KEY, formatInstant } from "../components/worker-identity-review/format";

/** Staff list of actual-SSN changes in the last 90 days, with a spot-check button. */
export default function WorkerSsnChangesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const list = useQuery<{ days: number; changes: RecentSsnChange[] }>({
    queryKey: [SSN_CHANGES_KEY],
    queryFn: () => apiRequest("GET", SSN_CHANGES_KEY),
    refetchOnMount: "always",
  });
  const check = useMutation({
    mutationFn: (id: string) => apiRequest("POST", `${SSN_CHANGES_KEY}/${encodeURIComponent(id)}/checked`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [SSN_CHANGES_KEY] }),
    onError: (error) => toast({ title: "Not marked", description: getApiErrorMessage(error, "Please try again."), variant: "destructive" }),
  });
  const data = list.data;

  return (
    <>
      <PageHeader title="Recent SSN Changes" icon={<History className="h-4 w-4 text-primary-foreground" />} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Changes to workers' SSNs</CardTitle>
            <CardDescription>
              Every change to a worker's SSN in the last {data?.days ?? 90} days, newest first. Mark a change Checked once you have looked at it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {list.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : list.isError || !data ? (
              <div className="text-sm text-destructive" data-testid="text-ssn-changes-error">{getApiErrorMessage(list.error, "Could not load recent SSN changes.")}</div>
            ) : data.changes.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-ssn-changes">No SSN changes in the last {data.days} days.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Worker</TableHead>
                    <TableHead>Old SSN</TableHead>
                    <TableHead>New SSN</TableHead>
                    <TableHead>How</TableHead>
                    <TableHead>Employer</TableHead>
                    <TableHead>Who / when</TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead className="text-right">Checked</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.changes.map((c) => (
                    <TableRow key={c.id} data-testid={`row-ssn-change-${c.id}`}>
                      <TableCell className="align-top text-sm">
                        <Link href={`/workers/${c.workerId}`} className="font-medium text-primary hover:underline">
                          {c.workerName ? <PersonalText>{c.workerName}</PersonalText> : "Unnamed worker"}
                        </Link>
                        {c.workerSiriusId && <div className="text-xs text-muted-foreground">Sirius ID <PersonalText kind="identifier">{c.workerSiriusId}</PersonalText></div>}
                      </TableCell>
                      <TableCell className="align-top text-sm"><Last4 value={c.oldSsnLast4} /></TableCell>
                      <TableCell className="align-top text-sm"><Last4 value={c.newSsnLast4} /></TableCell>
                      <TableCell className="align-top text-sm">
                        {SSN_CHANGE_REASON_LABELS[c.reason] ?? c.reason}
                        {c.note && <div className="text-xs text-muted-foreground">{c.note}</div>}
                      </TableCell>
                      <TableCell className="align-top text-sm">{c.employerName ?? "—"}</TableCell>
                      <TableCell className="align-top text-sm">
                        {c.changedByEmail ?? "System"}
                        <div className="text-xs text-muted-foreground">{formatInstant(c.changedAt)}</div>
                      </TableCell>
                      <TableCell className="align-top text-sm">
                        {c.documentUrl
                          ? <a href={c.documentUrl} className="text-primary hover:underline" target="_blank" rel="noreferrer" data-testid={`link-document-${c.id}`}>{c.documentName ?? "Document"}</a>
                          : "—"}
                      </TableCell>
                      <TableCell className="align-top text-right text-sm">
                        {c.checkedAt ? (
                          <div data-testid={`text-checked-${c.id}`}>
                            <Check className="inline h-4 w-4 text-green-600" /> {c.checkedByEmail ?? ""}
                            <div className="text-xs text-muted-foreground">{formatInstant(c.checkedAt)}</div>
                          </div>
                        ) : (
                          <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate(c.id)} data-testid={`button-checked-${c.id}`}>
                            Checked
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
