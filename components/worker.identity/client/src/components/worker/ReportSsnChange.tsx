import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IdCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";

export interface ReportSsnChangeEmployerOption {
  id: string;
  name: string;
}

interface ReportSsnChangeEligibility {
  eligible: boolean;
  employers: ReportSsnChangeEmployerOption[];
}

export function ReportSsnChangeDialog({
  open,
  onOpenChange,
  workerId,
  workerName,
  employers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workerId: string;
  workerName: string;
  employers: ReportSsnChangeEmployerOption[];
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [newSsn, setNewSsn] = useState("");
  const [selectedEmployerId, setSelectedEmployerId] = useState<string>(employers[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveEmployerId = employers.length === 1 ? employers[0].id : (selectedEmployerId || employers[0]?.id || "");

  const resetForm = () => {
    setNewSsn("");
    setFile(null);
    setFileInputKey((k) => k + 1);
    setErrorMessage(null);
    setSelectedEmployerId(employers[0]?.id ?? "");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetForm();
    onOpenChange(nextOpen);
  };

  const submit = useMutation({
    mutationFn: async () => {
      const url = `/api/workers/${encodeURIComponent(workerId)}/ssn/report-change`;
      if (file) {
        const form = new FormData();
        form.append("newSsn", newSsn.trim());
        if (effectiveEmployerId) form.append("employerId", effectiveEmployerId);
        form.append("file", file);
        const res = await fetch(url, { method: "POST", credentials: "include", body: form });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "Could not report the SSN change.");
        }
        return res.json();
      }
      return apiRequest("POST", url, {
        newSsn: newSsn.trim(),
        employerId: effectiveEmployerId || undefined,
      });
    },
    onSuccess: () => {
      toast({
        title: "SSN change reported",
        description: "The new SSN was saved as Reported SSN (unconfirmed) and sent to the fund for review.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/workers", workerId, "ids"] });
      queryClient.invalidateQueries({ queryKey: ["/api/worker-identity-review/items"] });
      queryClient.invalidateQueries({ queryKey: ["/api/menu"] });
      handleOpenChange(false);
    },
    onError: (error: unknown) => {
      const msg = getApiErrorMessage(error, "Could not report the SSN change.");
      setErrorMessage(msg);
      toast({
        title: "Could not report SSN change",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!newSsn.trim()) {
      setErrorMessage("Enter the worker's new SSN.");
      return;
    }
    submit.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="dialog-report-ssn-change">
        <DialogHeader>
          <DialogTitle>Report an SSN change</DialogTitle>
          <DialogDescription>
            Report a new SSN for <span className="font-medium text-foreground">{workerName}</span>. The new SSN will be saved as Reported SSN (unconfirmed) for fund review and will not replace the worker's SSN automatically.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {employers.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="report-ssn-employer">Reporting employer</Label>
              <Select value={effectiveEmployerId} onValueChange={setSelectedEmployerId}>
                <SelectTrigger id="report-ssn-employer" data-testid="select-report-ssn-employer">
                  <SelectValue placeholder="Select employer" />
                </SelectTrigger>
                <SelectContent>
                  {employers.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="report-ssn-new-ssn">New SSN</Label>
            <Input
              id="report-ssn-new-ssn"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="XXX-XX-XXXX"
              value={newSsn}
              onChange={(e) => {
                setNewSsn(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              data-testid="input-report-ssn-new-ssn"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="report-ssn-file">SSN card or SSA letter (optional)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                key={fileInputKey}
                id="report-ssn-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                data-testid="input-report-ssn-file"
              />
              {file && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFile(null);
                    setFileInputKey((k) => k + 1);
                  }}
                  data-testid="button-clear-report-ssn-file"
                >
                  Remove file
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Attach an SSN card or Social Security Administration letter if available.
            </p>
          </div>

          {errorMessage && (
            <p className="text-sm text-destructive" data-testid="text-report-ssn-error">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submit.isPending}
              data-testid="button-cancel-report-ssn-change"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submit.isPending || !newSsn.trim()}
              data-testid="button-submit-report-ssn-change"
            >
              {submit.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Submit SSN change
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EmployerWorkerRowReportSsnChange({
  employerId,
  employerName,
  workerId,
  workerName,
}: {
  employerId: string;
  employerName: string;
  workerId: string;
  workerName: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        data-testid={`button-report-ssn-change-${workerId}`}
      >
        <IdCard className="mr-1.5 h-3.5 w-3.5" />
        Report an SSN change
      </Button>
      <ReportSsnChangeDialog
        open={open}
        onOpenChange={setOpen}
        workerId={workerId}
        workerName={workerName}
        employers={[{ id: employerId, name: employerName }]}
      />
    </>
  );
}

export function WorkerViewReportSsnChange({
  workerId,
  workerName,
}: {
  workerId: string;
  workerName: string;
}) {
  const { hasPermission } = useAuth();
  const isEmployer = hasPermission("employer");
  const [open, setOpen] = useState(false);

  const { data } = useQuery<ReportSsnChangeEligibility>({
    queryKey: ["/api/workers", workerId, "ssn", "report-change", "eligibility"],
    queryFn: () => apiRequest("GET", `/api/workers/${encodeURIComponent(workerId)}/ssn/report-change/eligibility`),
    enabled: isEmployer && !!workerId,
  });

  if (!isEmployer || !data?.eligible || data.employers.length === 0) {
    return null;
  }

  return (
    <div className="pt-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        data-testid="button-report-ssn-change"
      >
        <IdCard className="mr-1.5 h-3.5 w-3.5" />
        Report an SSN change
      </Button>
      <ReportSsnChangeDialog
        open={open}
        onOpenChange={setOpen}
        workerId={workerId}
        workerName={workerName}
        employers={data.employers}
      />
    </div>
  );
}
