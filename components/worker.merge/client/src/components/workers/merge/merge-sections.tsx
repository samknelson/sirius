import { Fragment, ReactNode } from "react";
import { Link } from "wouter";
import { AlertTriangle, Ban, Info, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PersonalText } from "@/privacy/MaskMode";
import type {
  WorkerMergeBalance,
  WorkerMergeDroppedRow,
  WorkerMergeMessage,
  WorkerMergeMove,
  WorkerMergeWorkerSummary,
} from "../../../../../shared/worker-merge";

export function Section({ title, icon, tone, children, testId }: {
  title: ReactNode; icon?: ReactNode; tone?: "danger" | "warning"; children: ReactNode; testId: string;
}) {
  const border = tone === "danger"
    ? "border-l-4 border-l-destructive"
    : tone === "warning"
      ? "border-l-4 border-l-amber-500"
      : "";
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
    <Section title={<>What moves to <PersonalText kind="name">{keptName}</PersonalText></>} testId={testId}>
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
                <TableCell className="text-right font-medium">{m.count}</TableCell>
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

export function WorkerSummaryCard({
  worker,
  role,
  variant,
  recommended,
  sameSsn,
  footer,
}: {
  worker: WorkerMergeWorkerSummary;
  role: string;
  variant?: "keep" | "remove";
  recommended?: boolean;
  sameSsn?: boolean | null;
  footer?: ReactNode;
}) {
  const isKeep = variant ? variant === "keep" : role.toLowerCase().startsWith("keep");
  const hoursValue = worker.hoursRows
    ? (
      <>
        <strong>{worker.hoursRows}</strong> {worker.hoursRows === 1 ? "record" : "records"} (
        {worker.firstHoursMonth === worker.lastHoursMonth
          ? worker.firstHoursMonth
          : `${worker.firstHoursMonth} – ${worker.lastHoursMonth}`}
        ) · {worker.employerCount} {worker.employerCount === 1 ? "employer" : "employers"}
      </>
    )
    : "0 records";
  const benefitsValue = worker.benefitRows
    ? (
      <>
        <strong>{worker.benefitRows}</strong> {worker.benefitRows === 1 ? "record" : "records"}
        {worker.lastBenefitMonth ? ` (latest ${worker.lastBenefitMonth})` : ""}
      </>
    )
    : "0 records";

  const ssnNode = worker.hasSsn ? (
    sameSsn === true ? (
      <span className="inline-flex items-center gap-1.5">
        <span>On file</span>
        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Matches both</span>
      </span>
    ) : sameSsn === false ? (
      <span className="inline-flex items-center gap-1.5">
        <span>On file</span>
        <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">DIFFERENT</span>
      </span>
    ) : (
      "On file"
    )
  ) : (
    <span className="text-muted-foreground">Not on file</span>
  );

  const facts: Array<[string, ReactNode]> = [
    ["SSN", ssnNode],
    ["Birth date", worker.birthDate ? <PersonalText kind="dob">{worker.birthDate}</PersonalText> : <span className="text-muted-foreground">Not recorded</span>],
    ["Email", worker.email ? <PersonalText kind="email">{worker.email}</PersonalText> : <span className="text-muted-foreground">None</span>],
    ["Hours history", hoursValue],
    ["Benefit history", benefitsValue],
    ["Elections / Logins", `${worker.electionCount} ${worker.electionCount === 1 ? "election" : "elections"} · ${worker.loginCount} ${worker.loginCount === 1 ? "login" : "logins"}`],
  ];

  return (
    <Card
      data-testid={`card-worker-${worker.id}`}
      className={
        isKeep
          ? "border-l-4 border-l-emerald-500 bg-card"
          : "border-l-4 border-l-destructive bg-rose-50/15 dark:bg-rose-950/15"
      }
    >
      <CardHeader className="pb-3 space-y-2">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge
              variant={isKeep ? "outline" : "destructive"}
              className={
                isKeep
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  : undefined
              }
            >
              {role}
            </Badge>
            {recommended && (
              <Badge variant="secondary" className="text-[11px] font-normal">
                Recommended (more history)
              </Badge>
            )}
          </div>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
            Sirius #{worker.siriusId ? <PersonalText kind="identifier">{worker.siriusId}</PersonalText> : "none"}
          </span>
        </div>
        <CardTitle className="text-lg">
          <Link href={`/workers/${worker.id}`} className="hover:underline">
            <PersonalText kind="name">{worker.name}</PersonalText>
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] break-words gap-y-1.5 text-sm">
          {facts.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
        {footer && <div className="mt-4 pt-3 border-t">{footer}</div>}
      </CardContent>
    </Card>
  );
}
