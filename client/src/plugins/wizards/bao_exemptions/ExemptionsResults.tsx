import { useQuery } from "@tanstack/react-query";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ExemptionsResults(props: WizardStepComponentProps) {
  const { data, isLoading, isError, refetch } = useQuery<{
    counts: Record<string, number>;
    columns: Array<{ id: string; header: string }>;
    records: Array<Record<string, unknown>>;
  }>({
    queryKey: ["/api/wizards", props.wizardId, "dispatch", props.step.id, "data"],
  });
  if (isLoading) return <p role="status">Loading exemption results…</p>;
  if (isError || !data) return <div role="alert" className="space-y-3">
    <p>Results could not be loaded. This does not mean no exemptions were created. Reload results before taking further action.</p>
    <Button onClick={() => void refetch()}>Reload results</Button>
  </div>;
  return <div className="space-y-4">
    <p>Exemptions do not create elections or guarantee coverage. Existing eligibility recalculation still applies.</p>
    <div className="flex flex-wrap gap-4" role="status">
      {Object.entries(data.counts).map(([label, count]) => <span key={label}><strong>{label}:</strong> {count}</span>)}
    </div>
    {!!data.counts.failed && <p role="alert">
      Some grants failed. Return to Process and retry the unchanged upload after reviewing the reasons below.
      Successful results are retained.
    </p>}
    <Button asChild variant="outline"><a
      href={`/api/wizards/${props.wizardId}/dispatch/${props.step.id}/export`}
      data-testid="button-export-csv"
    >Export CSV</a></Button>
    <Table>
      <TableHeader><TableRow>
        {data.columns.map(col => <TableHead key={col.id}>{col.header}</TableHead>)}
      </TableRow></TableHeader>
      <TableBody>{data.records.map((row, index) => <TableRow key={index}>
        {data.columns.map(col => <TableCell key={col.id}>{String(row[col.id] ?? "")}</TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
  </div>;
}
