import { Fragment, ReactNode } from "react";
import { Link } from "wouter";
import { AlertTriangle, Ban, Info, ListChecks } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  WorkerMergeBalance,
  WorkerMergeDroppedRow,
  WorkerMergeMessage,
  WorkerMergeMove,
  WorkerMergeWorkerSummary,
} from "../../../../../shared/worker-merge";

export function Section({ title, icon, tone, children, testId }: {
  title: string; icon?: ReactNode; tone?: "danger" | "warning"; children: ReactNode; testId: string;
}) {
  const border = tone === "danger" ? "border-destructive/50" : tone === "warning" ? "border-amber-500/50" : "";
  return (
    <Card className={border} data-testid={testId}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">{icon}{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function MessageList({ title, items, tone, testId, empty }: {
  title: string; items: WorkerMergeMessage[]; tone?: "danger" | "warning"; testId: string; empty?: string;
}) {
  if (!items.length && !empty) return null;
  const icon = tone === "danger" ? <Ban className="h-4 w-4 text-destructive" />
    : tone === "warning" ? <AlertTriangle className="h-4 w-4 text-amber-600" />
    : title.startsWith("Still") ? <ListChecks className="h-4 w-4" /> : <Info className="h-4 w-4" />;
  return (
    <Section title={title} icon={icon} tone={tone} testId={testId}>
      {items.length ? (
        <ul className="list-disc ml-5 space-y-1 text-sm">
          {items.map((m, i) => <li key={`${m.code}-${i}`}>{m.message}</li>)}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{empty}</p>}
    </Section>
  );
}

export function MovesTable({ moves, keptName, testId }: { moves: WorkerMergeMove[]; keptName: string; testId: string }) {
  return (
    <Section title={`What moves to ${keptName}`} testId={testId}>
      {moves.length === 0 ? (
        <p className="text-sm text-muted-foreground">The duplicate has no records to move.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow><TableHead>Records</TableHead><TableHead className="text-right">Count</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {moves.map((m) => (
              <TableRow key={m.label}>
                <TableCell>{m.link ? <Link href={m.link} className="text-primary underline">{m.label}</Link> : m.label}</TableCell>
                <TableCell className="text-right">{m.count}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  );
}

export function BalancesTable({ title, balances, compareTo, testId }: {
  title: string; balances: WorkerMergeBalance[]; compareTo?: WorkerMergeBalance[]; testId: string;
}) {
  const before = new Map((compareTo ?? []).map((b) => [b.eaId, b]));
  return (
    <Section title={title} testId={testId}>
      {balances.length === 0 ? (
        <p className="text-sm text-muted-foreground">Neither worker, their contacts nor their employers have ledger accounts.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Owner</TableHead><TableHead>Account</TableHead>
              {compareTo && <TableHead className="text-right">Before</TableHead>}
              <TableHead className="text-right">{compareTo ? "After" : "Balance"}</TableHead>
              <TableHead className="text-right">Entries</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {balances.map((b) => (
              <TableRow key={b.eaId}>
                <TableCell>{b.owner}</TableCell>
                <TableCell>{b.accountName}</TableCell>
                {compareTo && <TableCell className="text-right">{before.get(b.eaId)?.balance ?? "—"}</TableCell>}
                <TableCell className="text-right">{b.balance}</TableCell>
                <TableCell className="text-right">{b.entryCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  );
}

function describeRow(row: Record<string, unknown>): string {
  const keys = ["year", "month", "day", "ymd", "date", "hours", "employer_id", "benefit_id", "status"];
  const parts = keys.filter((k) => row[k] !== undefined && row[k] !== null).map((k) => `${k}: ${String(row[k])}`);
  return parts.join(", ") || String(row.id ?? "");
}

export function DropsList({ drops, testId }: { drops: WorkerMergeDroppedRow[]; testId: string }) {
  if (!drops.length) return null;
  return (
    <Section title="Duplicate rows removed" testId={testId}>
      <ul className="space-y-2 text-sm">
        {drops.map((d, i) => (
          <li key={i}>
            <div>{d.reason}</div>
            <div className="text-xs text-muted-foreground">{describeRow(d.row)}</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function WorkerSummaryCard({ worker, role, sameSsn, footer }: {
  worker: WorkerMergeWorkerSummary; role: string; sameSsn?: boolean | null; footer?: ReactNode;
}) {
  const hoursValue = worker.hoursRows
    ? `${worker.hoursRows} ${worker.hoursRows === 1 ? "record" : "records"}, ${
        worker.firstHoursMonth === worker.lastHoursMonth
          ? worker.firstHoursMonth
          : `${worker.firstHoursMonth} to ${worker.lastHoursMonth}`
      }, ${worker.employerCount} ${worker.employerCount === 1 ? "employer" : "employers"}`
    : "0 records";
  const benefitsValue = worker.benefitRows
    ? `${worker.benefitRows} ${worker.benefitRows === 1 ? "record" : "records"}${worker.lastBenefitMonth ? `, latest ${worker.lastBenefitMonth}` : ""}`
    : "0 records";
  const facts: Array<[string, ReactNode]> = [
    ["Sirius ID", worker.siriusId ?? "None"],
    ["Birth date", worker.birthDate ?? "Not recorded"],
    ["Email", worker.email ?? "None"],
    ["SSN", worker.hasSsn ? (sameSsn === true ? "On file (same on both)" : sameSsn === false ? "On file (DIFFERENT)" : "On file") : "Not on file"],
    ["Hours history", hoursValue],
    ["Benefit history", benefitsValue],
    ["Elections", String(worker.electionCount)],
    ["Logins", String(worker.loginCount)],
  ];
  return (
    <Card data-testid={`card-worker-${worker.id}`}>
      <CardHeader className="pb-2">
        <div className="text-xs uppercase text-muted-foreground">{role}</div>
        <CardTitle className="text-lg">
          <Link href={`/workers/${worker.id}`} className="hover:underline">{worker.name}</Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          {facts.map(([k, v]) => (<Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></Fragment>))}
        </dl>
        {footer && <div className="mt-3">{footer}</div>}
      </CardContent>
    </Card>
  );
}
