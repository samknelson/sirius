import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { formatYmd } from "@shared/utils/date";

/**
 * Legal name, preferred name and aliases (names employers reported for this
 * worker), with the employer that reported each. Staff only: the names come
 * from employer uploads.
 */
export interface WorkerNameEntry {
  id: string;
  kind: "legal" | "preferred" | "alias";
  given: string | null;
  middle: string | null;
  family: string | null;
  source: string | null;
  employerId: string | null;
  employerName: string | null;
  firstSeen: string;
  lastSeen: string;
}

function fullName(n: Pick<WorkerNameEntry, "given" | "middle" | "family">): string {
  return [n.given, n.middle, n.family].filter(Boolean).join(" ");
}

function reportedBy(n: WorkerNameEntry): string {
  const who = n.employerName ? `Reported by ${n.employerName}` : n.source === "staff" ? "Entered by staff" : "Reported by an upload";
  // Timestamps arrive as ISO strings; the calendar day is enough here.
  const first = formatYmd(n.firstSeen.slice(0, 10), "short");
  const last = formatYmd(n.lastSeen.slice(0, 10), "short");
  return first === last ? `${who}, ${first}` : `${who}, ${first} to ${last}`;
}

export function WorkerNames({ workerId, legalName }: { workerId: string; legalName: string }) {
  const { data: names = [], isLoading, isError } = useQuery<WorkerNameEntry[]>({
    queryKey: ["/api/workers", workerId, "names"],
  });
  const preferred = names.find((n) => n.kind === "preferred");
  const aliases = names.filter((n) => n.kind === "alias");

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="worker-names">
      <div className="space-y-2">
        <label className="text-sm font-medium text-muted-foreground">Legal Name</label>
        <p className="text-foreground" data-testid="text-worker-legal-name">{legalName}</p>
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium text-muted-foreground">Preferred Name</label>
        {isLoading ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : isError ? (
          <p className="text-destructive text-sm" data-testid="text-worker-names-error">Names could not be loaded.</p>
        ) : preferred ? (
          <p className="text-foreground" data-testid="text-worker-preferred-name">{fullName(preferred)}</p>
        ) : (
          <p className="text-muted-foreground text-sm" data-testid="text-no-preferred-name">No preferred name</p>
        )}
      </div>
      <div className="space-y-2 md:col-span-2">
        <label className="text-sm font-medium text-muted-foreground">Also Known As</label>
        {isLoading || isError ? null : aliases.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="text-no-aliases">No other names reported</p>
        ) : (
          <ul className="space-y-1" data-testid="list-worker-aliases">
            {aliases.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2" data-testid={`alias-${a.id}`}>
                <Badge variant="secondary">{fullName(a)}</Badge>
                <span className="text-xs text-muted-foreground">{reportedBy(a)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
