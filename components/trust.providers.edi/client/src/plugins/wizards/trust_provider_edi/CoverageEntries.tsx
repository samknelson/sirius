import { useMemo, useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/queryClient";
import {
  EDI_COVERAGE_REASONS, isChoosableCoverageReason, type EdiCoverageConflict, type EdiCoverageEntry,
  type EdiCoverageEntryReason, type EdiCoverageRule, type EdiCoverageRunSummary,
  type EdiCoverageSourceChoice, type EdiStaleMaintenanceSummary,
} from "../../../../../shared/edi-coverage-choices";
import { downloadStepExport } from "./use-coverage-review";
import { CoverageEntityLink, coverageRecordHref, workerHref } from "./CoverageEntityLink";

const PAGE = 25;

export const RULE_TEXT: Record<EdiCoverageRule, string> = {
  "exclude-conflicting": "Temporary rule: conflicting coverage is left out of the file and listed here.",
  "refuse-conflicting": "Conflicting coverage stops the run. Nothing is left out of the file.",
};

export function formatWhen(value?: string) {
  const date = new Date(value ?? "");
  return Number.isNaN(date.getTime()) ? value ?? "" : date.toLocaleString();
}

export interface ChoiceSubmission {
  key: string;
  candidateDigest: string;
  chosenRecordId: string;
  note?: string;
}

export interface PendingChoiceSelection {
  candidateDigest: string;
  chosenRecordId: string;
  note: string;
}

/** A feed run's entry, or a conflict listed outside any run (no kind, no reason). */
type Listed = EdiCoverageConflict & Partial<Pick<EdiCoverageEntry, "kind" | "reason" | "candidateDigest">>;

/**
 * Case navigation is deliberately narrow (one policy for every coverage-based
 * carrier): the heading person, each coverage record ID and the named other
 * person of a dependent source. Every other identity stays plain text.
 */
function Entry({
  entry, personHref, entityLinks = false, canChoose = false, choiceDisabled = false,
  selection, onSelectRecord, onChangeNote, onClearSelection,
}: {
  entry: Listed; personHref?: (workerId: string) => string; entityLinks?: boolean;
  canChoose?: boolean; choiceDisabled?: boolean;
  selection?: PendingChoiceSelection;
  onSelectRecord?: (key: string, candidateDigest: string, recordId: string) => void;
  onChangeNote?: (key: string, candidateDigest: string, note: string) => void;
  onClearSelection?: (key: string) => void;
}) {
  const reason = entry.reason && EDI_COVERAGE_REASONS[entry.reason];
  const person = entityLinks && entry.workerId ? workerHref(entry.workerId) : undefined;
  // The Conflicting Coverage report keeps its own name link unchanged.
  const reportPerson = !entityLinks ? personHref?.(entry.workerId) : undefined;
  const entryKey = `${entry.workerId}|${entry.benefitId}|${entry.month}`;
  const choosable = Boolean(canChoose && onSelectRecord && entry.candidateDigest && isChoosableCoverageReason(entry.reason));
  const selectedRecordId = selection?.chosenRecordId ?? "";
  const note = selection?.note ?? "";
  const hasUnsavedSelection = choosable && Boolean(selectedRecordId);
  const isDependentCascade = canChoose &&
    (entry.reason === "subscriber-excluded" || entry.reason === "termination-subscriber-excluded");
  return <li className={`rounded-md border p-4 ${hasUnsavedSelection ? "border-primary/50 bg-primary/[0.02]" : ""}`}
    data-testid={`coverage-entry-${entry.workerId}-${entry.benefitId}-${entry.month}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="min-w-0 break-words font-medium">
        {person
          ? <CoverageEntityLink href={person}>{entry.personLabel || "Person not recorded"}</CoverageEntityLink>
          : reportPerson
            ? <Link href={reportPerson} className="rounded-sm text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">{entry.personLabel}</Link>
            : entry.personLabel || "Person not recorded"} · {entry.benefitLabel} · {entry.month}
      </p>
      <div className="flex flex-wrap gap-2">
        {hasUnsavedSelection && <Badge variant="secondary"
          data-testid={`badge-pending-choice-${entry.workerId}-${entry.benefitId}-${entry.month}`}>
          Unsaved selection
        </Badge>}
        {reason && <Badge variant={entry.kind === "exclusion" ? "destructive" : "outline"}>{reason.label}</Badge>}
      </div>
    </div>
    {reason && <p className="mt-1 text-sm text-muted-foreground">{reason.meaning}</p>}
    {isDependentCascade && <p className="mt-1 text-sm text-muted-foreground">
      To restore this dependent for this run, select the subscriber&apos;s own coverage record on their conflict
      and apply your selected sources for this run. If the subscriber is resolved to a dependent record instead of
      their own coverage, this dependent remains excluded.
    </p>}
    <p className="mt-1 break-all text-xs text-muted-foreground">Person ID {entry.workerId} · Benefit ID {entry.benefitId}</p>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {choosable && <th scope="col" className="w-16 py-1 pr-3 font-medium">Select</th>}
            <th scope="col" className="py-1 pr-4 font-medium">Coverage record ID</th>
            <th scope="col" className="py-1 pr-4 font-medium">Employer</th>
            <th scope="col" className="py-1 pr-4 font-medium">Source</th>
            <th scope="col" className="py-1 font-medium">COBRA</th>
          </tr>
        </thead>
        <tbody>
          {entry.records.map(record => <tr key={record.id} className="border-t align-top">
            {choosable && <td className="py-2 pr-3">
              <input
                type="radio"
                name={`choice-${entryKey}`}
                value={record.id}
                checked={selectedRecordId === record.id}
                disabled={choiceDisabled}
                onChange={() => onSelectRecord?.(entryKey, entry.candidateDigest!, record.id)}
                aria-label={`Choose coverage record ${record.id}`}
                data-testid={`radio-choose-${record.id}`}
              />
            </td>}
            <td className="break-all py-2 pr-4 font-mono text-xs">
              <CoverageEntityLink href={entityLinks && entry.workerId && record.id ? coverageRecordHref(entry.workerId, record.id) : undefined}>{record.id}</CoverageEntityLink>
            </td>
            <td className="py-2 pr-4">{record.employerLabel}
              <span className="block break-all text-xs text-muted-foreground">
                {record.employerSiriusId ? `Sirius ID ${record.employerSiriusId}` : `ID ${record.employerId || "not recorded"}`}
              </span>
            </td>
            <td className="py-2 pr-4">{record.sourceRelationId
              ? <>Dependent of <CoverageEntityLink href={entityLinks && record.subscriberWorkerId ? workerHref(record.subscriberWorkerId) : undefined}>{record.subscriberLabel}</CoverageEntityLink>
                <span className="block break-all text-xs text-muted-foreground">Relationship {record.sourceRelationId}</span></>
              : "Subscriber (own coverage)"}
            </td>
            <td className="py-2">{record.isCobra ? "COBRA" : "Non-COBRA"}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {choosable && <div className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
      <div className="min-w-[16rem] flex-1 space-y-1">
        <Label htmlFor={`note-${entryKey}`} className="text-xs">Optional note (this run only)</Label>
        <Input
          id={`note-${entryKey}`}
          value={note}
          maxLength={500}
          disabled={choiceDisabled}
          placeholder="Why this source is used for this run (does not change underlying records)"
          onChange={event => onChangeNote?.(entryKey, entry.candidateDigest!, event.target.value)}
          data-testid={`input-choice-note-${entry.workerId}-${entry.benefitId}-${entry.month}`}
        />
      </div>
      {(selectedRecordId || note) && onClearSelection && <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={choiceDisabled}
        onClick={() => onClearSelection(entryKey)}
        data-testid={`button-clear-selection-${entry.workerId}-${entry.benefitId}-${entry.month}`}
      >
        Clear
      </Button>}
    </div>}
  </li>;
}

/** Paged and filterable, so a long list stays reviewable. */
export function CoverageEntryList({
  title, entries, total, empty, personHref, entityLinks = false, canChoose = false, choiceDisabled = false,
  pendingSelections, onSelectRecord, onChangeNote, onClearSelection, onDiscardSelections, onApplyChoices,
}: {
  title: string; entries: Listed[]; total: number; empty: string;
  /** When given, each person's name links there. */
  personHref?: (workerId: string) => string;
  /** Opt in only on Coverage sources (name + record ID links); preserve the report's existing navigation. */
  entityLinks?: boolean;
  canChoose?: boolean;
  choiceDisabled?: boolean;
  pendingSelections?: Record<string, PendingChoiceSelection>;
  onSelectRecord?: (key: string, candidateDigest: string, recordId: string) => void;
  onChangeNote?: (key: string, candidateDigest: string, note: string) => void;
  onClearSelection?: (key: string) => void;
  onDiscardSelections?: () => void;
  onApplyChoices?: (choices: ChoiceSubmission[]) => void;
}) {
  const [reason, setReason] = useState<EdiCoverageEntryReason | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const reasons = useMemo(() => [...new Set(entries.map(entry => entry.reason)
    .filter((value): value is EdiCoverageEntryReason => !!value))], [entries]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return entries.filter(entry => (!reason || entry.reason === reason) && (!needle ||
      [entry.personLabel, entry.workerId, entry.benefitLabel, entry.month, ...entry.records.map(r => r.id)]
        .some(value => value.toLowerCase().includes(needle))));
  }, [entries, reason, search]);
  const hasChoosableEntries = useMemo(() =>
    Boolean(canChoose && onApplyChoices && entries.some(entry => entry.candidateDigest && isChoosableCoverageReason(entry.reason))),
  [canChoose, onApplyChoices, entries]);
  const selectedSubmissions = useMemo(() => {
    if (!pendingSelections) return [];
    const seen = new Set<string>();
    const ordered: ChoiceSubmission[] = [];
    for (const entry of entries) {
      const key = `${entry.workerId}|${entry.benefitId}|${entry.month}`;
      const sel = pendingSelections[key];
      if (sel?.chosenRecordId && !seen.has(key)) {
        seen.add(key);
        ordered.push({
          key,
          candidateDigest: sel.candidateDigest,
          chosenRecordId: sel.chosenRecordId,
          note: sel.note.trim() || undefined,
        });
      }
    }
    for (const [key, sel] of Object.entries(pendingSelections)) {
      if (sel?.chosenRecordId && !seen.has(key)) {
        seen.add(key);
        ordered.push({
          key,
          candidateDigest: sel.candidateDigest,
          chosenRecordId: sel.chosenRecordId,
          note: sel.note.trim() || undefined,
        });
      }
    }
    return ordered;
  }, [entries, pendingSelections]);
  const selectedCount = selectedSubmissions.length;
  const pendingCount = pendingSelections ? Object.keys(pendingSelections).length : 0;
  const applyLabel = selectedCount === 0
    ? "Use selected sources for this run"
    : `Use ${selectedCount} selected ${selectedCount === 1 ? "source" : "sources"} for this run`;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const id = title.toLowerCase().replace(/\W+/g, "-");
  return <section aria-label={title} className="space-y-3">
    <h3 className="text-base font-medium">{title} ({total})</h3>
    {!total && <p className="text-sm text-muted-foreground">{empty}</p>}
    {total > entries.length && <p role="status" className="rounded-md bg-muted/50 p-3 text-sm">
      Showing the first {entries.length} of {total}. The download contains every entry.
    </p>}
    {canChoose && onApplyChoices && (hasChoosableEntries || pendingCount > 0) && <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 p-3"
      data-testid="coverage-batch-choice-bar"
    >
      <p className="text-sm text-muted-foreground" role="status" data-testid="text-pending-choices-summary">
        {selectedCount > 0
          ? `${selectedCount} unsaved ${selectedCount === 1 ? "selection" : "selections"} ready to apply with one coverage re-check.`
          : "Select a source on one or more choosable conflicts below, then apply all selections together in one coverage re-check."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={choiceDisabled || pendingCount === 0}
          onClick={() => onDiscardSelections?.()}
          data-testid="button-discard-coverage-choices"
        >
          Discard selections
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={choiceDisabled || selectedCount === 0}
          onClick={() => onApplyChoices(selectedSubmissions)}
          data-testid="button-apply-coverage-choices"
        >
          {applyLabel}
        </Button>
      </div>
    </div>}
    {entries.length > PAGE && <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label htmlFor={`${id}-search`}>Find a person, month or record ID</Label>
        <Input id={`${id}-search`} value={search} className="w-72 max-w-full"
          onChange={event => { setSearch(event.target.value); setPage(0); }} />
      </div>
      {reasons.length > 1 && <div className="space-y-1">
        <Label htmlFor={`${id}-reason`}>Reason</Label>
        <select id={`${id}-reason`} value={reason} className="block rounded-md border bg-background px-3 py-2 text-sm"
          onChange={event => { setReason(event.target.value as EdiCoverageEntryReason | ""); setPage(0); }}>
          <option value="">All reasons</option>
          {reasons.map(value => <option key={value} value={value}>{EDI_COVERAGE_REASONS[value].label}</option>)}
        </select>
      </div>}
    </div>}
    {!!entries.length && !filtered.length && <p className="text-sm text-muted-foreground">No entries match this filter.</p>}
    <ul className="space-y-3">
      {filtered.slice(current * PAGE, current * PAGE + PAGE).map(entry => {
        const entryKey = `${entry.workerId}|${entry.benefitId}|${entry.month}`;
        return <Entry
          key={`${entry.reason ?? ""}|${entryKey}`}
          entry={entry}
          personHref={personHref}
          entityLinks={entityLinks}
          canChoose={canChoose}
          choiceDisabled={choiceDisabled}
          selection={pendingSelections?.[entryKey]}
          onSelectRecord={onSelectRecord}
          onChangeNote={onChangeNote}
          onClearSelection={onClearSelection}
        />;
      })}
    </ul>
    {pages > 1 && <div className="flex items-center gap-3 text-sm">
      <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
      <span role="status">Page {current + 1} of {pages}</span>
      <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
    </div>}
  </section>;
}

export function ExclusionDownload({ wizardId, stepId, label = "Download exclusion list" }: {
  wizardId: string; stepId: "coverage" | "deliver"; label?: string;
}) {
  const download = useMutation({ mutationFn: () => downloadStepExport(wizardId, stepId, "coverage-exclusions") });
  return <div className="space-y-2">
    <Button variant="outline" size="sm" onClick={() => download.mutate()} disabled={download.isPending}
      data-testid="button-download-exclusions">
      <Download className="mr-2 h-4 w-4" />{download.isPending ? "Preparing download…" : label}
    </Button>
    {download.isError && <p role="alert" className="text-sm text-destructive">
      {getApiErrorMessage(download.error, "Could not prepare the exclusion list.")}
    </p>}
  </div>;
}

function ChosenSourceItem({
  choice, editable = false, disabled = false, entityLinks = false, onChangeChoice, onClearChoice,
}: {
  choice: EdiCoverageSourceChoice;
  editable?: boolean;
  disabled?: boolean;
  entityLinks?: boolean;
  onChangeChoice?: (payload: ChoiceSubmission) => void;
  onClearChoice?: (key: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [selectedRecordId, setSelectedRecordId] = useState(choice.chosenRecordId);
  const [note, setNote] = useState(choice.note ?? "");
  const person = entityLinks && choice.workerId ? workerHref(choice.workerId) : undefined;
  return <li className="rounded-md border p-4" data-testid={`chosen-source-${choice.workerId}-${choice.benefitId}-${choice.month}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="min-w-0 break-words font-medium">
        {person
          ? <CoverageEntityLink href={person}>{choice.personLabel || "Person not recorded"}</CoverageEntityLink>
          : choice.personLabel || "Person not recorded"} · {choice.benefitLabel} · {choice.month}
      </p>
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">Chosen for this run</Badge>
        <Badge variant="outline">{EDI_COVERAGE_REASONS[choice.reason].label}</Badge>
      </div>
    </div>
    <p className="mt-1 break-words text-xs text-muted-foreground">
      Chosen by {choice.chosenBy} · <time dateTime={choice.chosenAt}>{formatWhen(choice.chosenAt)}</time>
    </p>
    {choice.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm"><span className="font-medium">Note: </span>{choice.note}</p>}
    <p className="mt-1 break-all text-xs text-muted-foreground">Person ID {choice.workerId} · Benefit ID {choice.benefitId}</p>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {editing && <th scope="col" className="w-16 py-1 pr-3 font-medium">Select</th>}
            <th scope="col" className="py-1 pr-4 font-medium">Outcome</th>
            <th scope="col" className="py-1 pr-4 font-medium">Coverage record ID</th>
            <th scope="col" className="py-1 pr-4 font-medium">Employer</th>
            <th scope="col" className="py-1 pr-4 font-medium">Source</th>
            <th scope="col" className="py-1 font-medium">COBRA</th>
          </tr>
        </thead>
        <tbody>
          {choice.candidates.map(record => {
            const isChosen = record.id === choice.chosenRecordId;
            return <tr key={record.id} className="border-t align-top">
              {editing && <td className="py-2 pr-3">
                <input
                  type="radio"
                  name={`edit-choice-${choice.key}`}
                  value={record.id}
                  checked={selectedRecordId === record.id}
                  disabled={disabled}
                  onChange={() => setSelectedRecordId(record.id)}
                  aria-label={`Choose coverage record ${record.id}`}
                />
              </td>}
              <td className="py-2 pr-4">
                <Badge variant={isChosen ? "secondary" : "outline"}>
                  {isChosen ? "Chosen (included)" : "Not chosen (excluded)"}
                </Badge>
              </td>
              <td className="break-all py-2 pr-4 font-mono text-xs">
                <CoverageEntityLink href={entityLinks && choice.workerId && record.id ? coverageRecordHref(choice.workerId, record.id) : undefined}>{record.id}</CoverageEntityLink>
              </td>
              <td className="py-2 pr-4">{record.employerLabel}
                <span className="block break-all text-xs text-muted-foreground">
                  {record.employerSiriusId ? `Sirius ID ${record.employerSiriusId}` : `ID ${record.employerId || "not recorded"}`}
                </span>
              </td>
              <td className="py-2 pr-4">{record.sourceRelationId
                ? <>Dependent of <CoverageEntityLink href={entityLinks && record.subscriberWorkerId ? workerHref(record.subscriberWorkerId) : undefined}>{record.subscriberLabel}</CoverageEntityLink>
                  <span className="block break-all text-xs text-muted-foreground">Relationship {record.sourceRelationId}</span></>
                : "Subscriber (own coverage)"}
              </td>
              <td className="py-2">{record.isCobra ? "COBRA" : "Non-COBRA"}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {editable && <div className="mt-3 border-t pt-3">
      {editing ? <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1 space-y-1">
          <Label htmlFor={`edit-note-${choice.key}`} className="text-xs">Optional note (this run only)</Label>
          <Input
            id={`edit-note-${choice.key}`}
            value={note}
            maxLength={500}
            disabled={disabled}
            onChange={event => setNote(event.target.value)}
          />
        </div>
        <Button size="sm" disabled={disabled || !selectedRecordId} onClick={() => {
          onChangeChoice?.({
            key: choice.key,
            candidateDigest: choice.candidateDigest,
            chosenRecordId: selectedRecordId,
            note: note.trim() || undefined,
          });
          setEditing(false);
        }}>
          Save updated choice
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => {
          setSelectedRecordId(choice.chosenRecordId);
          setNote(choice.note ?? "");
          setEditing(false);
        }}>
          Cancel
        </Button>
      </div> : <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => {
          setSelectedRecordId(choice.chosenRecordId);
          setNote(choice.note ?? "");
          setEditing(true);
        }}
          data-testid={`button-change-choice-${choice.workerId}-${choice.benefitId}-${choice.month}`}>
          Change choice
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => onClearChoice?.(choice.key)}
          data-testid={`button-clear-choice-${choice.workerId}-${choice.benefitId}-${choice.month}`}>
          Clear choice
        </Button>
      </div>}
    </div>}
  </li>;
}

export function ChosenSourcesList({
  choices, total, editable = false, disabled = false, entityLinks = false, onChangeChoice, onClearChoice,
}: {
  choices: EdiCoverageSourceChoice[];
  total: number;
  editable?: boolean;
  disabled?: boolean;
  entityLinks?: boolean;
  onChangeChoice?: (payload: ChoiceSubmission) => void;
  onClearChoice?: (key: string) => void;
}) {
  return <section aria-label="Administrator-chosen coverage sources" className="space-y-3" data-testid="chosen-sources-section">
    <h3 className="text-base font-medium">Administrator-chosen coverage sources — this run only ({total})</h3>
    <p className="text-sm text-muted-foreground">
      Run-only fallback: these choices apply only to this wizard run and do not change underlying coverage,
      relationship, employer, election, eligibility, or maintained span records. Clearing a choice returns the
      conflict to the exclusion list.
    </p>
    {total > choices.length && <p role="status" className="rounded-md bg-muted/50 p-3 text-sm">
      Showing the first {choices.length} of {total}. The download contains every chosen source.
    </p>}
    <ul className="space-y-3">
      {choices.map(choice => <ChosenSourceItem
        key={choice.key}
        choice={choice}
        editable={editable}
        disabled={disabled}
        entityLinks={entityLinks}
        onChangeChoice={onChangeChoice}
        onClearChoice={onClearChoice}
      />)}
    </ul>
  </section>;
}

function formatStaleCounts(stale: EdiStaleMaintenanceSummary): string {
  const parts: string[] = [];
  if (stale.coverageSpans > 0) {
    parts.push(`${stale.coverageSpans} coverage span record${stale.coverageSpans === 1 ? "" : "s"}`);
  }
  if (stale.terminationEvents > 0) {
    parts.push(`${stale.terminationEvents} termination event record${stale.terminationEvents === 1 ? "" : "s"}`);
  }
  if (!parts.length) {
    return `${stale.total} maintenance record${stale.total === 1 ? "" : "s"}`;
  }
  return parts.join(" and ");
}

/** Population activity is not evidence that any particular member changed. */
export function StaleMaintenanceNotice({ staleMaintenance, maintenanceChanged, evidenceRefreshed, phase }: {
  staleMaintenance?: EdiStaleMaintenanceSummary | null;
  maintenanceChanged?: boolean;
  evidenceRefreshed?: boolean;
  phase: "check" | "generate" | "generated";
}) {
  const counts = staleMaintenance?.total ? formatStaleCounts(staleMaintenance) : null;
  if (!counts && !maintenanceChanged && !evidenceRefreshed) return null;
  const heading = phase === "generated" ? "Generated file: coverage notice" : "Coverage sources check: coverage notice";
  const body = phase === "generated" ? "This file" : "The check";
  return <Alert data-testid={`alert-stale-maintenance-${phase}`}
    className="border-amber-300 bg-amber-50/70 text-foreground dark:border-amber-800 dark:bg-amber-950/30 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
    <AlertTriangle className="h-4 w-4" />
    <AlertDescription className="space-y-1">
      <p className="font-medium">{heading}</p>
      {counts && <p>Stale coverage maintenance (peak counts): {counts}.</p>}
      {maintenanceChanged && <p>Background maintenance changed during {phase === "generated" ? "generation" : "the check"}.
        This may involve workers outside this file.</p>}
      {evidenceRefreshed && <p>Final validation found updated coverage evidence. Generate rebuilt the file using that evidence.</p>}
      <p className="text-sm">{body} used the latest computed coverage spans available when read.
        Later updates may not be reflected.{phase === "generate" && " Generate reads the spans again."}</p>
    </AlertDescription>
  </Alert>;
}

/** What a generated file left out and any administrator-chosen sources. Shown on Results and Deliver before sending. */
export function GeneratedExclusions({ wizardId, coverage }: {
  wizardId: string; coverage: EdiCoverageRunSummary | null | undefined;
}) {
  if (!coverage) return null;
  const reasons = Object.entries(coverage.byReason) as [EdiCoverageEntryReason, number][];
  const chosenSources = coverage.chosenSources ?? [];
  const chosenCount = coverage.chosenCount ?? chosenSources.length;
  return <aside aria-label="Coverage left out of this file" data-testid="generated-exclusions"
    className={`space-y-2 rounded-md border p-4 text-sm ${coverage.exclusionCount ? "border-destructive/50" : ""}`}>
    <StaleMaintenanceNotice staleMaintenance={coverage.staleMaintenance}
      maintenanceChanged={coverage.maintenanceChanged} evidenceRefreshed={coverage.evidenceRefreshed} phase="generated" />
    <p className="font-medium" role="status">
      {coverage.exclusionCount
        ? `${coverage.exclusionCount} coverage record group${coverage.exclusionCount === 1 ? " was" : "s were"} left out of this file.`
        : "No coverage was left out of this file."}
      {chosenCount > 0 && ` ${chosenCount} conflict${chosenCount === 1 ? " was" : "s were"} resolved by administrator choice for this run.`}
      {coverage.warningCount > 0 && ` ${coverage.warningCount} warning${coverage.warningCount === 1 ? "" : "s"} (not excluded).`}
    </p>
    {coverage.exclusionCount > 0 && <p>
      A member left out of a replacement membership file may have their coverage ended by the carrier.
      Review the list before sending.
    </p>}
    {chosenCount > 0 && <p className="text-muted-foreground">
      Administrator-chosen coverage sources apply only to this run and do not fix underlying coverage,
      relationship, or employer records.
    </p>}
    {!!reasons.length && <ul className="flex flex-wrap gap-2">
      {reasons.map(([reason, count]) => <li key={reason}><Badge variant="outline">{EDI_COVERAGE_REASONS[reason].label}: {count}</Badge></li>)}
    </ul>}
    {chosenSources.length > 0 && <details className="rounded-md border bg-muted/20 p-3" data-testid="generated-chosen-sources">
      <summary className="cursor-pointer font-medium">
        Administrator-chosen coverage sources ({chosenCount})
      </summary>
      <ul className="mt-2 space-y-2">
        {chosenSources.map(choice => {
          const picked = choice.candidates.find(c => c.id === choice.chosenRecordId);
          return <li key={choice.key} className="border-t pt-2 first:border-t-0 first:pt-0">
            <p className="font-medium">{choice.personLabel} · {choice.benefitLabel} · {choice.month}</p>
            <p className="text-xs text-muted-foreground">
              Chosen record <span className="font-mono">{choice.chosenRecordId}</span>
              {picked ? ` (${picked.employerLabel}, ${picked.isCobra ? "COBRA" : "Non-COBRA"}, ${picked.sourceRelationId ? `Dependent of ${picked.subscriberLabel}` : "Subscriber"})` : ""}
              {" · "}Chosen by {choice.chosenBy} on {formatWhen(choice.chosenAt)}
              {choice.note ? ` · Note: ${choice.note}` : ""}
            </p>
          </li>;
        })}
      </ul>
    </details>}
    <p className="text-muted-foreground">{RULE_TEXT[coverage.rule]}</p>
    {coverage.acknowledgement && <p className="break-words text-muted-foreground">
      Acknowledged by {coverage.acknowledgement.acknowledgedBy} · <time dateTime={coverage.acknowledgement.acknowledgedAt}>
        {formatWhen(coverage.acknowledgement.acknowledgedAt)}</time>
    </p>}
    {(coverage.exclusionCount > 0 || coverage.warningCount > 0 || chosenCount > 0) &&
      <ExclusionDownload
        wizardId={wizardId}
        stepId="deliver"
        label={chosenCount > 0 ? "Download coverage report (CSV)" : "Download exclusion list"}
      />}
  </aside>;
}
