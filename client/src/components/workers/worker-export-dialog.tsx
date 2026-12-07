import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { WorkerExportGroup, WorkerExportSet } from "@shared/worker-export";

export function WorkerExportDialog({ download, suppressSensitive = false }: {
  download: (groups: WorkerExportGroup[]) => Promise<void>;
  suppressSensitive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<WorkerExportGroup[] | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const { data: sets, isFetching, isError, refetch } = useQuery<WorkerExportSet[]>({
    queryKey: ["/api/workers/export-sets"], enabled: open, staleTime: 0,
  });
  const selected = selection ?? sets?.filter(set => set.defaultChecked && set.id !== "sensitive").map(set => set.id) ?? [];
  const changeOpen = (next: boolean) => {
    if (downloading) return;
    setOpen(next);
    setSelection(null);
    setError("");
    setComplete(false);
  };
  const start = async () => {
    setDownloading(true);
    setError("");
    try {
      await download((sets ?? []).filter(set => (set.required || selected.includes(set.id)) &&
        !(set.id === "sensitive" && suppressSensitive)).map(set => set.id));
      setComplete(true);
      setSelection(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The CSV could not be downloaded. Please retry.");
    } finally {
      setDownloading(false);
    }
  };
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button variant="outline" size="sm" className="gap-2" data-testid="button-export-csv"><Download size={16} />Export CSV</Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Choose worker export sets</DialogTitle>
        <DialogDescription>Export all matching applied results in the current sort order—not just this page or checked rows.</DialogDescription>
      </DialogHeader>
      {suppressSensitive && <p role="note">An SSN search is applied. Current SSNs and all system historical/reported SSN and tax-ID values are suppressed, even if requested.</p>}
      {complete ? <p role="status">Download complete. The CSV has been sent to your browser. Store and share exported personal information securely.</p> : <>
        {isFetching && <p role="status">Loading available export sets…</p>}
        {isError ? <div role="alert">Could not load export sets. <Button variant="outline" onClick={() => refetch()}>Retry</Button></div> :
          <div className="space-y-4">{sets?.map(set => <div key={set.id} className={set.id === "sensitive" ? "rounded-md border border-destructive p-3" : ""}>
            <div className="flex items-start gap-3">
              <Checkbox id={`worker-export-${set.id}`} data-testid={`checkbox-export-${set.id}`}
                checked={!!set.required || selected.includes(set.id)}
                disabled={!!set.required || downloading || isFetching || (set.id === "sensitive" && suppressSensitive)}
                aria-describedby={`export-${set.id}-description`}
                onCheckedChange={checked => setSelection(checked ? [...selected, set.id] : selected.filter(id => id !== set.id))} />
              <div>
                <label htmlFor={`worker-export-${set.id}`} className="font-medium">{set.name}{set.required ? " (always included)" : ""}</label>
                <p id={`export-${set.id}-description`} className="text-sm text-muted-foreground">{set.description}</p>
                {set.id === "identity" && <p className="text-xs text-muted-foreground">{set.columns.map(column => column.header).join(", ")}</p>}
              </div>
            </div>
          </div>)}</div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </>}
      <DialogFooter>
        <Button variant="outline" onClick={() => changeOpen(false)} disabled={downloading}>{complete ? "Close" : "Cancel"}</Button>
        {!complete && <Button onClick={start} disabled={downloading || isFetching || isError || !sets?.length} data-testid="button-confirm-export">{downloading ? "Downloading…" : "Download CSV"}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
