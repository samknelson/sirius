import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMaskMode } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { WORKER_SSN_VIEW_PERMISSION } from "@shared/utils/worker-ssn";

interface WorkerSsnDisplayProps {
  workerId: string;
  hasSsn: boolean;
  emptyText?: string;
  textClassName?: string;
}

export function WorkerSsnDisplay({
  workerId,
  hasSsn,
  emptyText = "Not set",
  textClassName = "text-foreground font-mono",
}: WorkerSsnDisplayProps) {
  const { hasPermission } = useAuth();
  const { mode } = useMaskMode();
  const canViewSsn = hasPermission(WORKER_SSN_VIEW_PERMISSION);
  const maskedByMode = mode === "on";

  const [revealedSsn, setRevealedSsn] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRevealedSsn(null);
    setError(null);
    setLoading(false);
  }, [workerId, hasSsn, canViewSsn, maskedByMode]);

  if (!hasSsn) {
    return (
      <p className={textClassName} data-testid="text-worker-ssn">
        {emptyText}
      </p>
    );
  }

  const handleToggle = async () => {
    if (revealedSsn !== null) {
      setRevealedSsn(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = (await apiRequest("GET", `/api/workers/${encodeURIComponent(workerId)}/ssn`)) as {
        ssn: string | null;
      };
      setRevealedSsn(data.ssn ?? "");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load SSN."));
    } finally {
      setLoading(false);
    }
  };

  const showing = revealedSsn !== null && !maskedByMode;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <p className={textClassName} data-testid="text-worker-ssn">
          {showing ? (revealedSsn || emptyText) : "Saved (not displayed)"}
        </p>
        {canViewSsn && !maskedByMode && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={handleToggle}
            disabled={loading}
            data-testid="button-toggle-ssn"
          >
            {loading ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : showing ? (
              <EyeOff className="mr-1 h-3.5 w-3.5" />
            ) : (
              <Eye className="mr-1 h-3.5 w-3.5" />
            )}
            {showing ? "Hide" : "Show"}
          </Button>
        )}
      </div>
      {error && (
        <p className="text-xs text-destructive" data-testid="text-worker-ssn-error">
          {error}
        </p>
      )}
    </div>
  );
}
