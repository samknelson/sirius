import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Ban, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Section } from "./merge-sections";
import type {
  WorkerMergeBlockerDetail,
  WorkerMergeBlockerField,
  WorkerMergeBlockerRecord,
  WorkerMergeElectionRecord,
  WorkerMergeHoursRecord,
  WorkerMergeMessage,
  WorkerMergeTosRecord,
  WorkerMergeWorkerSummary,
} from "../../../../../shared/worker-merge";

const DISPATCH_NON_ACCEPTED_STATUSES = [
  { value: "layoff", label: "Layoff" },
  { value: "resigned", label: "Resigned" },
  { value: "declined", label: "Declined" },
  { value: "notified", label: "Notified" },
  { value: "pending", label: "Pending" },
] as const;

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function FieldsList({ fields }: { fields: WorkerMergeBlockerField[] }) {
  if (!fields.length) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
      {fields.map((f, i) => (
        <div key={`${f.label}-${i}`} className="contents">
          <dt className="text-muted-foreground">{f.label}</dt>
          <dd className="font-medium break-words">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SideCard({
  sideLabel,
  workerName,
  link,
  linkLabel = "Open",
  children,
  actions,
}: {
  sideLabel: "Kept" | "Duplicate";
  workerName: string;
  link?: string | null;
  linkLabel?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="rounded-md border bg-background p-3 space-y-2.5 flex flex-col justify-between">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Badge variant={sideLabel === "Kept" ? "secondary" : "outline"} className="shrink-0 text-xs">
              {sideLabel}
            </Badge>
            <span className="text-xs font-medium truncate">{workerName}</span>
          </div>
          {link && (
            <Link href={link} className="text-xs text-primary hover:underline inline-flex items-center gap-1 shrink-0">
              {linkLabel}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
        {children}
      </div>
      {actions && <div className="pt-2 border-t flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

function ConfirmButton({
  label,
  confirmLabel = "Confirm delete",
  busy,
  onConfirm,
  testId,
}: {
  label: string;
  confirmLabel?: string;
  busy: boolean;
  onConfirm: () => void;
  testId?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <Button
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={() => {
            setConfirming(false);
            onConfirm();
          }}
          data-testid={testId ? `${testId}-confirm` : undefined}
        >
          {busy && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
          {confirmLabel}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() => setConfirming(true)}
      className="text-destructive hover:text-destructive"
      data-testid={testId}
    >
      <Trash2 className="h-3.5 w-3.5 mr-1" />
      {label}
    </Button>
  );
}

function ElectionSideCard({
  election,
  workerName,
  todayYmd,
  busy,
  runAction,
}: {
  election: WorkerMergeElectionRecord;
  workerName: string;
  todayYmd: string;
  busy: boolean;
  runAction: (fn: () => Promise<unknown>) => void;
}) {
  const minEndYmd = addDaysYmd(election.startYmd, 1);
  const maxEndYmd = addDaysYmd(todayYmd, -1);
  const canEndBeforeToday = minEndYmd <= maxEndYmd;

  const [ending, setEnding] = useState(false);
  const [endYmd, setEndYmd] = useState(canEndBeforeToday ? maxEndYmd : "");
  const [localError, setLocalError] = useState<string | null>(null);

  const remainingBenefits = election.benefits.filter((b) => !b.conflicting);
  const conflictingBenefits = election.benefits.filter((b) => b.conflicting);

  const handleEndSubmit = () => {
    setLocalError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endYmd)) {
      setLocalError("Choose a valid end date.");
      return;
    }
    if (endYmd <= election.startYmd) {
      setLocalError(`End date must be after the start date (${election.startYmd}).`);
      return;
    }
    if (endYmd >= todayYmd) {
      setLocalError(`End date must be before today (${todayYmd}) so the election is no longer active.`);
      return;
    }
    runAction(async () => {
      await apiRequest("PATCH", `/api/trust-elections/${election.id}`, { endYmd });
      setEnding(false);
    });
  };

  const fields: WorkerMergeBlockerField[] = [
    ...(election.employerName ? [{ label: "Employer", value: election.employerName }] : []),
    { label: "Dates", value: `${election.startYmd} to ${election.endYmd ?? "open"}` },
    ...(election.enrollmentType ? [{ label: "Type", value: election.enrollmentType.replace(/_/g, " ") }] : []),
  ];

  return (
    <SideCard
      sideLabel={election.side === "keep" ? "Kept" : "Duplicate"}
      workerName={workerName}
      link={election.link}
      linkLabel="Elections"
      actions={
        <div className="w-full space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEndBeforeToday ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setLocalError(null);
                  setEnding((v) => !v);
                }}
                data-testid={`button-end-election-${election.id}`}
              >
                {ending ? "Cancel end" : "End election"}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Starts too recently to end before today
              </span>
            )}
            {remainingBenefits.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  runAction(() =>
                    apiRequest("PATCH", `/api/trust-elections/${election.id}`, {
                      benefitIds: remainingBenefits.map((b) => b.id),
                    }),
                  )
                }
                data-testid={`button-remove-benefits-${election.id}`}
              >
                Remove {conflictingBenefits.map((b) => b.name).join(", ")}
              </Button>
            )}
            <ConfirmButton
              label="Delete election"
              busy={busy}
              onConfirm={() => runAction(() => apiRequest("DELETE", `/api/trust-elections/${election.id}`))}
              testId={`button-delete-election-${election.id}`}
            />
          </div>
          {ending && canEndBeforeToday && (
            <div className="rounded border bg-muted/40 p-2.5 space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor={`end-ymd-${election.id}`} className="text-xs">
                    End date ({minEndYmd} to {maxEndYmd})
                  </Label>
                  <Input
                    id={`end-ymd-${election.id}`}
                    type="date"
                    className="h-8 w-44 text-xs"
                    min={minEndYmd}
                    max={maxEndYmd}
                    value={endYmd}
                    onChange={(e) => setEndYmd(e.target.value)}
                    data-testid={`input-end-election-${election.id}`}
                  />
                </div>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={handleEndSubmit}
                  data-testid={`button-save-end-election-${election.id}`}
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                  Save end date
                </Button>
              </div>
              {localError && <p className="text-xs text-destructive">{localError}</p>}
            </div>
          )}
        </div>
      }
    >
      <FieldsList fields={fields} />
      <div className="flex flex-wrap gap-1 pt-1">
        {election.benefits.map((b) => (
          <Badge
            key={b.id}
            variant={b.conflicting ? "destructive" : "secondary"}
            className="text-xs font-normal"
          >
            {b.name}
          </Badge>
        ))}
      </div>
    </SideCard>
  );
}

function HoursSideCard({
  row,
  workerName,
  otherWorkerName,
  otherRowId,
  busy,
  runAction,
}: {
  row: WorkerMergeHoursRecord;
  workerName: string;
  otherWorkerName: string;
  otherRowId: string;
  busy: boolean;
  runAction: (fn: () => Promise<unknown>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [hoursText, setHoursText] = useState(row.hours != null ? String(row.hours) : "");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSave = () => {
    setLocalError(null);
    const parsed = Number(hoursText);
    if (hoursText.trim() === "" || Number.isNaN(parsed) || parsed < 0) {
      setLocalError("Enter a valid non-negative number of hours.");
      return;
    }
    runAction(async () => {
      await apiRequest("PATCH", `/api/worker-hours/${row.id}`, { hours: parsed });
      setEditing(false);
    });
  };

  const fields: WorkerMergeBlockerField[] = [
    { label: "Employer", value: row.employerName },
    { label: "Date", value: `${row.month}/${row.year} (day ${row.day})` },
    { label: "Hours", value: row.hours != null ? String(row.hours) : "None" },
    ...(row.employmentStatusName ? [{ label: "Status", value: row.employmentStatusName }] : []),
    ...(row.home != null ? [{ label: "Home", value: row.home ? "Yes" : "No" }] : []),
    ...(row.jobTitle ? [{ label: "Job title", value: row.jobTitle }] : []),
  ];

  return (
    <SideCard
      sideLabel={row.side === "keep" ? "Kept" : "Duplicate"}
      workerName={workerName}
      link={row.link}
      linkLabel="Hours"
      actions={
        <div className="w-full space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => runAction(() => apiRequest("DELETE", `/api/worker-hours/${otherRowId}`))}
              data-testid={`button-keep-hours-${row.id}`}
            >
              Keep this row (delete {otherWorkerName}'s)
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setLocalError(null);
                setEditing((v) => !v);
              }}
              data-testid={`button-edit-hours-${row.id}`}
            >
              {editing ? "Cancel edit" : "Edit hours"}
            </Button>
          </div>
          {editing && (
            <div className="rounded border bg-muted/40 p-2.5 space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor={`hours-${row.id}`} className="text-xs">Hours</Label>
                  <Input
                    id={`hours-${row.id}`}
                    type="number"
                    step="any"
                    min="0"
                    className="h-8 w-28 text-xs"
                    value={hoursText}
                    onChange={(e) => setHoursText(e.target.value)}
                    data-testid={`input-hours-${row.id}`}
                  />
                </div>
                <Button size="sm" disabled={busy} onClick={handleSave} data-testid={`button-save-hours-${row.id}`}>
                  {busy && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                  Save
                </Button>
              </div>
              {localError && <p className="text-xs text-destructive">{localError}</p>}
            </div>
          )}
        </div>
      }
    >
      <FieldsList fields={fields} />
    </SideCard>
  );
}

function TosSideCard({
  row,
  workerName,
  todayYmd,
  busy,
  runAction,
}: {
  row: WorkerMergeTosRecord;
  workerName: string;
  todayYmd: string;
  busy: boolean;
  runAction: (fn: () => Promise<unknown>) => void;
}) {
  const [closing, setClosing] = useState(false);
  const [endDate, setEndDate] = useState(todayYmd);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleClose = () => {
    setLocalError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      setLocalError("Choose a valid end date.");
      return;
    }
    if (row.startDate && endDate < row.startDate) {
      setLocalError(`End date cannot be before start date (${row.startDate}).`);
      return;
    }
    runAction(async () => {
      await apiRequest("PATCH", `/api/worker-tos/${row.id}`, { endDate: `${endDate}T00:00:00.000Z` });
      setClosing(false);
    });
  };

  const fields: WorkerMergeBlockerField[] = [
    { label: "Start date", value: row.startDate ?? "Unknown" },
    { label: "Status", value: row.endDate ? `Ended ${row.endDate}` : "Active" },
    ...(row.description ? [{ label: "Description", value: row.description }] : []),
  ];

  return (
    <SideCard
      sideLabel={row.side === "keep" ? "Kept" : "Duplicate"}
      workerName={workerName}
      link={row.link}
      linkLabel="Time Off Sick"
      actions={
        <div className="w-full space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setLocalError(null);
                setClosing((v) => !v);
              }}
              data-testid={`button-close-tos-${row.id}`}
            >
              {closing ? "Cancel" : "Close absence"}
            </Button>
            <ConfirmButton
              label="Remove"
              busy={busy}
              onConfirm={() => runAction(() => apiRequest("DELETE", `/api/worker-tos/${row.id}`))}
              testId={`button-delete-tos-${row.id}`}
            />
          </div>
          {closing && (
            <div className="rounded border bg-muted/40 p-2.5 space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor={`tos-end-${row.id}`} className="text-xs">End date</Label>
                  <Input
                    id={`tos-end-${row.id}`}
                    type="date"
                    className="h-8 w-40 text-xs"
                    min={row.startDate ?? undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    data-testid={`input-tos-end-${row.id}`}
                  />
                </div>
                <Button size="sm" disabled={busy} onClick={handleClose} data-testid={`button-save-tos-end-${row.id}`}>
                  {busy && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                  Save
                </Button>
              </div>
              {localError && <p className="text-xs text-destructive">{localError}</p>}
            </div>
          )}
        </div>
      }
    >
      <FieldsList fields={fields} />
    </SideCard>
  );
}

function DispatchSideCard({
  row,
  workerName,
  busy,
  runAction,
}: {
  row: Extract<WorkerMergeBlockerDetail, { kind: "dispatch-collision" }>["keep"];
  workerName: string;
  busy: boolean;
  runAction: (fn: () => Promise<unknown>) => void;
}) {
  const [nextStatus, setNextStatus] = useState<string>("layoff");

  const fields: WorkerMergeBlockerField[] = [
    ...(row.jobTitle ? [{ label: "Job", value: row.jobTitle }] : []),
    ...(row.employerName ? [{ label: "Employer", value: row.employerName }] : []),
    { label: "Status", value: row.status },
    ...(row.startDate ? [{ label: "Start", value: row.startDate }] : []),
    ...(row.endDate ? [{ label: "End", value: row.endDate }] : []),
  ];

  return (
    <SideCard
      sideLabel={row.side === "keep" ? "Kept" : "Duplicate"}
      workerName={workerName}
      link={row.link}
      linkLabel="Dispatch"
      actions={
        <div className="w-full flex flex-wrap items-center gap-2">
          <Select value={nextStatus} onValueChange={setNextStatus} disabled={busy}>
            <SelectTrigger className="h-8 w-32 text-xs" data-testid={`select-dispatch-status-${row.id}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DISPATCH_NON_ACCEPTED_STATUSES.map((s) => (
                <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              runAction(() => apiRequest("POST", `/api/dispatches/${row.id}/set-status`, { status: nextStatus }))
            }
            data-testid={`button-update-dispatch-${row.id}`}
          >
            Update status
          </Button>
          <ConfirmButton
            label="Remove"
            busy={busy}
            onConfirm={() => runAction(() => apiRequest("DELETE", `/api/dispatches/${row.id}`))}
            testId={`button-delete-dispatch-${row.id}`}
          />
        </div>
      }
    >
      <FieldsList fields={fields} />
    </SideCard>
  );
}

function ReadOnlyRecordCard({
  record,
  workerName,
}: {
  record: WorkerMergeBlockerRecord;
  workerName: string;
}) {
  return (
    <SideCard
      sideLabel={record.side === "keep" ? "Kept" : "Duplicate"}
      workerName={workerName}
      link={record.link}
    >
      <div className="text-xs font-medium">{record.title}</div>
      <FieldsList fields={record.fields} />
    </SideCard>
  );
}

function BlockerItem({
  item,
  keep,
  remove,
  onResolved,
}: {
  item: WorkerMergeMessage;
  keep: WorkerMergeWorkerSummary;
  remove: WorkerMergeWorkerSummary;
  onResolved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onResolved();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not complete this action."));
    } finally {
      setBusy(false);
    }
  };

  const b = item.blocker;

  return (
    <div
      className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 space-y-3"
      data-testid={`blocker-item-${item.code}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-foreground">{item.message}</p>
        {busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0 mt-0.5" />}
      </div>

      {error && (
        <Alert variant="destructive" data-testid="alert-blocker-action-error">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {b?.kind === "active-election-conflict" && (
        <div className="grid md:grid-cols-2 gap-3">
          <ElectionSideCard
            election={b.keep}
            workerName={keep.name}
            todayYmd={b.todayYmd}
            busy={busy}
            runAction={runAction}
          />
          <ElectionSideCard
            election={b.remove}
            workerName={remove.name}
            todayYmd={b.todayYmd}
            busy={busy}
            runAction={runAction}
          />
        </div>
      )}

      {b?.kind === "hours-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <HoursSideCard
            row={b.keep}
            workerName={keep.name}
            otherWorkerName={remove.name}
            otherRowId={b.remove.id}
            busy={busy}
            runAction={runAction}
          />
          <HoursSideCard
            row={b.remove}
            workerName={remove.name}
            otherWorkerName={keep.name}
            otherRowId={b.keep.id}
            busy={busy}
            runAction={runAction}
          />
        </div>
      )}

      {b?.kind === "msh-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <SideCard
            sideLabel="Kept"
            workerName={keep.name}
            link={b.keep.link}
            linkLabel="Member status"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runAction(() => apiRequest("DELETE", `/api/worker-msh/${b.remove.id}`))}
                data-testid={`button-keep-msh-${b.keep.id}`}
              >
                Keep this row (delete {remove.name}'s)
              </Button>
            }
          >
            <FieldsList
              fields={[
                ...(b.keep.date ? [{ label: "Date", value: b.keep.date }] : []),
                ...(b.keep.msName ? [{ label: "Status", value: b.keep.msName }] : []),
                ...(b.keep.industryName ? [{ label: "Industry", value: b.keep.industryName }] : []),
              ]}
            />
          </SideCard>
          <SideCard
            sideLabel="Duplicate"
            workerName={remove.name}
            link={b.remove.link}
            linkLabel="Member status"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runAction(() => apiRequest("DELETE", `/api/worker-msh/${b.keep.id}`))}
                data-testid={`button-keep-msh-${b.remove.id}`}
              >
                Keep this row (delete {keep.name}'s)
              </Button>
            }
          >
            <FieldsList
              fields={[
                ...(b.remove.date ? [{ label: "Date", value: b.remove.date }] : []),
                ...(b.remove.msName ? [{ label: "Status", value: b.remove.msName }] : []),
                ...(b.remove.industryName ? [{ label: "Industry", value: b.remove.industryName }] : []),
              ]}
            />
          </SideCard>
        </div>
      )}

      {b?.kind === "tos-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <TosSideCard row={b.keep} workerName={keep.name} todayYmd={b.todayYmd} busy={busy} runAction={runAction} />
          <TosSideCard row={b.remove} workerName={remove.name} todayYmd={b.todayYmd} busy={busy} runAction={runAction} />
        </div>
      )}

      {b?.kind === "skills-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <SideCard
            sideLabel="Kept"
            workerName={keep.name}
            link={b.keep.link}
            linkLabel="Skills"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runAction(() => apiRequest("DELETE", `/api/worker-skills/${b.remove.id}`))}
                data-testid={`button-keep-skill-${b.keep.id}`}
              >
                Keep this row (delete {remove.name}'s)
              </Button>
            }
          >
            <FieldsList fields={[{ label: "Skill", value: b.keep.skillName }]} />
          </SideCard>
          <SideCard
            sideLabel="Duplicate"
            workerName={remove.name}
            link={b.remove.link}
            linkLabel="Skills"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runAction(() => apiRequest("DELETE", `/api/worker-skills/${b.keep.id}`))}
                data-testid={`button-keep-skill-${b.remove.id}`}
              >
                Keep this row (delete {keep.name}'s)
              </Button>
            }
          >
            <FieldsList fields={[{ label: "Skill", value: b.remove.skillName }]} />
          </SideCard>
        </div>
      )}

      {b?.kind === "ratings-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <SideCard
            sideLabel="Kept"
            workerName={keep.name}
            link={b.keep.link}
            linkLabel="Ratings"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  runAction(() =>
                    apiRequest("POST", `/api/worker-ratings/worker/${b.remove.workerId}`, {
                      ratingId: b.remove.ratingId,
                      value: null,
                    }),
                  )
                }
                data-testid={`button-keep-rating-${b.keep.id}`}
              >
                Keep this rating (clear {remove.name}'s)
              </Button>
            }
          >
            <FieldsList
              fields={[
                { label: "Rating", value: b.keep.ratingName },
                { label: "Value", value: b.keep.value != null ? String(b.keep.value) : "None" },
              ]}
            />
          </SideCard>
          <SideCard
            sideLabel="Duplicate"
            workerName={remove.name}
            link={b.remove.link}
            linkLabel="Ratings"
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  runAction(() =>
                    apiRequest("POST", `/api/worker-ratings/worker/${b.keep.workerId}`, {
                      ratingId: b.keep.ratingId,
                      value: null,
                    }),
                  )
                }
                data-testid={`button-keep-rating-${b.remove.id}`}
              >
                Keep this rating (clear {keep.name}'s)
              </Button>
            }
          >
            <FieldsList
              fields={[
                { label: "Rating", value: b.remove.ratingName },
                { label: "Value", value: b.remove.value != null ? String(b.remove.value) : "None" },
              ]}
            />
          </SideCard>
        </div>
      )}

      {b?.kind === "dispatch-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <DispatchSideCard row={b.keep} workerName={keep.name} busy={busy} runAction={runAction} />
          <DispatchSideCard row={b.remove} workerName={remove.name} busy={busy} runAction={runAction} />
        </div>
      )}

      {b?.kind === "self-relation" && (
        <div className="space-y-2">
          {b.records.map((rec) => (
            <div key={rec.id} className="rounded-md border bg-background p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-medium">
                  {rec.worker1Name} &rarr; {rec.worker2Name}
                  {rec.relationTypeName ? ` (${rec.relationTypeName})` : ""}
                </div>
                <FieldsList
                  fields={[
                    ...(rec.startYmd ? [{ label: "Dates", value: `${rec.startYmd} to ${rec.endYmd ?? "open"}` }] : []),
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <Link href={rec.link} className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                  Open relations <ExternalLink className="h-3 w-3" />
                </Link>
                <ConfirmButton
                  label="Remove relationship"
                  confirmLabel="Confirm remove"
                  busy={busy}
                  onConfirm={() => runAction(() => apiRequest("DELETE", `/api/worker-relations/${rec.id}`))}
                  testId={`button-delete-relation-${rec.id}`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {b?.kind === "self-cobra" && (
        <div className="space-y-2">
          {b.records.map((rec) => (
            <div key={rec.id} className="rounded-md border bg-background p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-medium">COBRA Case {rec.id.slice(0, 8)}</div>
                <FieldsList
                  fields={[
                    { label: "Subscriber", value: rec.subscriberName },
                    { label: "Covered person", value: rec.coveredPersonName },
                    ...(rec.statusName ? [{ label: "Status", value: rec.statusName }] : []),
                    ...(rec.cobraEffectiveYmd ? [{ label: "Effective", value: rec.cobraEffectiveYmd }] : []),
                    ...(rec.source ? [{ label: "Source", value: rec.source }] : []),
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link href={rec.link}>
                    Open case <ExternalLink className="h-3 w-3 ml-1" />
                  </Link>
                </Button>
                <ConfirmButton
                  label="Delete case"
                  busy={busy}
                  onConfirm={() => runAction(() => apiRequest("DELETE", `/api/sitespecific/bao/cobra/cases/${rec.id}`))}
                  testId={`button-delete-cobra-${rec.id}`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {(b?.kind === "employer-contact-role" || b?.kind === "provider-contact-role") && (
        <div className="space-y-2">
          {b.records.map((rec) => {
            const deleteUrl =
              b.kind === "employer-contact-role"
                ? `/api/employer-contacts/${rec.id}`
                : `/api/trust-provider-contacts/${rec.id}`;
            return (
              <div key={rec.id} className="rounded-md border bg-background p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-medium">{rec.organizationName}</div>
                  <FieldsList
                    fields={[
                      ...(rec.contactTypeName ? [{ label: "Contact type", value: rec.contactTypeName }] : []),
                      ...(rec.position ? [{ label: "Position", value: rec.position }] : []),
                    ]}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link href={rec.link}>
                      Open record <ExternalLink className="h-3 w-3 ml-1" />
                    </Link>
                  </Button>
                  <ConfirmButton
                    label="Remove role"
                    confirmLabel="Confirm remove"
                    busy={busy}
                    onConfirm={() => runAction(() => apiRequest("DELETE", deleteUrl))}
                    testId={`button-delete-contact-role-${rec.id}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {b?.kind === "read-only-collision" && (
        <div className="grid md:grid-cols-2 gap-3">
          <ReadOnlyRecordCard record={b.keep} workerName={keep.name} />
          <ReadOnlyRecordCard record={b.remove} workerName={remove.name} />
        </div>
      )}

      {b?.kind === "read-only-records" && (
        <div className="space-y-2">
          {b.records.length > 0 && (
            <div className="grid md:grid-cols-2 gap-2">
              {b.records.map((rec) => (
                <ReadOnlyRecordCard key={rec.id} record={rec} workerName={remove.name} />
              ))}
            </div>
          )}
          {b.actionLink && (
            <div>
              <Button size="sm" variant="outline" asChild>
                <Link href={b.actionLink.href}>
                  {b.actionLink.label} <ExternalLink className="h-3 w-3 ml-1" />
                </Link>
              </Button>
            </div>
          )}
        </div>
      )}

      {b?.kind === "config" && (
        <div>
          <Button size="sm" variant="outline" asChild>
            <Link href={b.actionLink.href}>
              {b.actionLink.label} <ExternalLink className="h-3 w-3 ml-1" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

export function BlockersSection({
  blocks,
  keep,
  remove,
  refreshing,
  onResolved,
  testId = "section-blocks",
}: {
  blocks: WorkerMergeMessage[];
  keep: WorkerMergeWorkerSummary;
  remove: WorkerMergeWorkerSummary;
  refreshing: boolean;
  onResolved: () => void;
  testId?: string;
}) {
  return (
    <Section
      title={refreshing ? "Fix before merging (updating…)" : "Fix before merging"}
      icon={<Ban className="h-4 w-4 text-destructive" />}
      tone="danger"
      testId={testId}
    >
      {blocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing blocks this merge.</p>
      ) : (
        <div className="space-y-3">
          {blocks.map((item, idx) => (
            <BlockerItem
              key={`${item.code}-${item.table ?? ""}-${idx}-${item.message}`}
              item={item}
              keep={keep}
              remove={remove}
              onResolved={onResolved}
            />
          ))}
        </div>
      )}
    </Section>
  );
}
