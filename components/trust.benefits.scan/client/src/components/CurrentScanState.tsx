import { useQuery } from "@tanstack/react-query";

interface WmbScanState {
  lastScan: {
    month: number; year: number; status: string;
    completedAt: string | null; triggerSource: string;
  } | null;
  queued: Array<{ month: number; year: number; status: string }>;
}
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
function monthYear(month: number, year: number) {
  return `${MONTH_NAMES[month - 1] ?? String(month)} ${year}`;
}
function formatYmd(ymd: string) {
  const [y, m, d] = ymd.slice(0, 10).split("-");
  return y && m && d ? `${MONTH_NAMES[Number(m) - 1] ?? m} ${Number(d)}, ${y}` : ymd;
}
export default function CurrentScanState({ workerId }: { workerId: string }) {
  const { data: scanState } = useQuery<WmbScanState>({
    queryKey: ["/api/workers", workerId, "wmb-scan-state"],
    queryFn: async () => {
      const response = await fetch(`/api/workers/${workerId}/wmb-scan-state`);
      if (!response.ok) throw new Error("Failed to fetch scan state");
      return response.json();
    },
    refetchInterval: query => query.state.data && query.state.data.queued.length > 0 ? 10000 : false,
  });
  if (!scanState || (!scanState.lastScan && !scanState.queued.length)) return null;
  return <div className="text-xs text-muted-foreground space-y-0.5" data-testid="text-scan-state">
    {scanState.lastScan && <p data-testid="text-last-scan">
      Last benefit scan: {monthYear(scanState.lastScan.month, scanState.lastScan.year)}
      {scanState.lastScan.completedAt && ` on ${formatYmd(scanState.lastScan.completedAt)}`}
      {scanState.lastScan.status === "failed" && <span className="text-destructive font-medium"> (failed)</span>}
    </p>}
    {scanState.queued.length > 0 && <p className="text-primary" data-testid="text-scan-queued">
      Scan in progress: {scanState.queued.map(q => monthYear(q.month, q.year)).join(", ")}
    </p>}
  </div>;
}
