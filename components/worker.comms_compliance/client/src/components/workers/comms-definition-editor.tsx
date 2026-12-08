import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Check } from "lucide-react";
import { COMM_STATUSES, COMM_STATUS_LABELS } from "@shared/commStatus";
import type {
  WorkerCommsDefinition,
  WorkerCommsDefinitionInput,
  WorkerCommsOptions,
} from "@shared/worker-comms-compliance";
import { workerCommsDefinitionSchema } from "@shared/worker-comms-compliance";
import { ComponentSlot, useWorkerFilterNormalizer } from "@/lib/component-contributions";
import { MultiChoice } from "@/components/ui/multi-choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface CommsDefinitionEditorProps {
  definition?: WorkerCommsDefinition | null;
  options: WorkerCommsOptions;
  isSaving?: boolean;
  onSave: (value: WorkerCommsDefinitionInput) => void;
  onCancel: () => void;
}

type DefinitionForm = Omit<WorkerCommsDefinition, "id">;

const CONTACT_STATUSES = [
  ["all", "Any contact status"],
  ["has_email", "Has email"],
  ["missing_email", "Missing email"],
  ["has_phone", "Has phone"],
  ["missing_phone", "Missing phone"],
  ["has_address", "Has address"],
  ["missing_address", "Missing address"],
  ["complete", "Contact details complete"],
  ["incomplete", "Contact details incomplete"],
] as const;

const MEDIUMS = [
  ["", "Any medium"],
  ["email", "Email"],
  ["sms", "SMS"],
  ["postal", "Postal"],
  ["inapp", "In-app"],
] as const;

function emptyDefinition(): DefinitionForm {
  return {
    name: "",
    commTagId: "",
    statuses: ["sent"],
    medium: "",
    sentFrom: "",
    sentThrough: "",
    population: {
      nameIdSearch: "",
      contactSearch: "",
      memberStatusIds: [],
      employerId: "",
      employerTypeId: "",
      bargainingUnitId: "",
      representativeId: "",
      jobTitle: "",
      hasMultipleEmployers: false,
      contactStatus: "all",
    },
  };
}

export function CommsDefinitionEditor({
  definition,
  options,
  isSaving = false,
  onSave,
  onCancel,
}: CommsDefinitionEditorProps) {
  const [form, setForm] = useState<DefinitionForm>(() =>
    definition ? {
      name: definition.name,
      commTagId: definition.commTagId,
      statuses: [...definition.statuses],
      medium: definition.medium,
      sentFrom: definition.sentFrom,
      sentThrough: definition.sentThrough,
      population: { ...definition.population, memberStatusIds: [...definition.population.memberStatusIds] },
    } : emptyDefinition(),
  );
  // Host-owned state survives an optional editor disappearing or loading.
  const [extensionDrafts, setExtensionDrafts] = useState<Record<string, unknown>>({});
  const normalizeExtensions = useWorkerFilterNormalizer();
  const [formError, setFormError] = useState("");

  const setPopulation = <K extends keyof WorkerCommsDefinitionInput["population"]>(
    key: K,
    value: DefinitionForm["population"][K],
  ) => setForm((current) => ({ ...current, population: { ...current.population, [key]: value } }));

  const toggleStatus = (status: (typeof COMM_STATUSES)[number]) => {
    setForm((current) => ({
      ...current,
      statuses: current.statuses.includes(status)
        ? current.statuses.filter((item) => item !== status)
        : [...current.statuses, status],
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    let normalized: Record<string, unknown>;
    try {
      normalized = normalizeExtensions(form.population, false, "compliance", extensionDrafts);
    } catch (error) {
      setFormError(error instanceof z.ZodError ? error.issues[0]?.message ?? "Check the definition fields and try again."
        : error instanceof Error ? error.message : "Check the definition fields and try again.");
      return;
    }
    const value: WorkerCommsDefinitionInput = {
      ...form,
      name: form.name.trim(),
      population: {
        ...form.population,
        ...normalized,
      },
    };
    const parsed = workerCommsDefinitionSchema.safeParse(value);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check the definition fields and try again.");
      return;
    }
    onSave(parsed.data);
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="rounded-lg border border-border bg-muted/30 p-4">
        <div className="mb-4 flex items-start gap-3">
          <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary"><Check className="h-4 w-4" /></div>
          <div>
            <h3 className="font-semibold">What counts as evidence</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Compliance compares the configured worker population with communication-history records carrying the chosen tag and a selected status. Creating or queueing a message alone is not evidence; queued and sending are not delivery confirmation, and offline does not confirm physical receipt.
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="definition-name">Definition name</Label>
            <Input id="definition-name" value={form.name} maxLength={150} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="For example, 2025 SPD distribution" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="definition-tag">Evidence communication tag</Label>
            <Select value={form.commTagId} onValueChange={(commTagId) => setForm((current) => ({ ...current, commTagId }))}>
              <SelectTrigger id="definition-tag"><SelectValue placeholder="Choose a tag" /></SelectTrigger>
              <SelectContent>{options.tags.map((tag) => <SelectItem key={tag.id} value={tag.id}>{tag.name}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">The communication history item must carry this tag and one of the selected statuses.</p>
          </div>
          <div className="space-y-2">
            <Label>Medium</Label>
            <Select value={form.medium || "any"} onValueChange={(value) => setForm((current) => ({ ...current, medium: (value === "any" ? "" : value) as DefinitionForm["medium"] }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{MEDIUMS.map(([value, label]) => <SelectItem key={value || "any"} value={value || "any"}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Communication status</Label>
            <div className="flex flex-wrap gap-2">
              {COMM_STATUSES.map((status) => {
                const active = form.statuses.includes(status);
                return (
                  <button key={status} type="button" onClick={() => toggleStatus(status)} className={cn("rounded-md border px-3 py-1.5 text-sm transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:bg-accent")}>
                    {COMM_STATUS_LABELS[status]}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Statuses describe the communication record, not whether someone physically received an offline item.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sent-from">Sent from</Label>
            <Input id="sent-from" type="date" value={form.sentFrom} onChange={(event) => setForm((current) => ({ ...current, sentFrom: event.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sent-through">Sent through</Label>
            <Input id="sent-through" type="date" value={form.sentThrough} onChange={(event) => setForm((current) => ({ ...current, sentThrough: event.target.value }))} />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h3 className="font-semibold">Who should receive it</h3>
          <p className="mt-1 text-sm text-muted-foreground">Choose one or more values within a dimension to match any of them. Different dimensions are combined together.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name-id-search">Name or ID contains</Label>
            <Input id="name-id-search" value={form.population.nameIdSearch} maxLength={200} onChange={(event) => setPopulation("nameIdSearch", event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-search">Contact contains</Label>
            <Input id="contact-search" value={form.population.contactSearch} maxLength={200} onChange={(event) => setPopulation("contactSearch", event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="employer">Employer</Label>
            <Select value={form.population.employerId || "all"} onValueChange={(value) => setPopulation("employerId", value === "all" ? "" : value)}>
              <SelectTrigger id="employer"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All employers</SelectItem>{options.employers.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="employer-type">Employer type</Label>
            <Select value={form.population.employerTypeId || "all"} onValueChange={(value) => setPopulation("employerTypeId", value === "all" ? "" : value)}>
              <SelectTrigger id="employer-type"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All employer types</SelectItem>{options.employerTypes.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <MultiChoice label="Member statuses" options={[{ id: "none", name: "No member status" }, ...options.memberStatuses]} value={form.population.memberStatusIds} onChange={(memberStatusIds) => setPopulation("memberStatusIds", memberStatusIds)} />
          <ComponentSlot name="workers.comms.population" props={{
            population: form.population, options, drafts: extensionDrafts,
            onChange: (patch: Record<string, unknown>) => setForm(current => ({ ...current, population: { ...current.population, ...patch } })),
            onDraftChange: (owner: string, draft: unknown) => setExtensionDrafts(current => ({ ...current, [owner]: draft })),
          }} />
          <div className="space-y-2">
            <Label htmlFor="bargaining-unit">Bargaining unit</Label>
            {!options.bargainingUnitsEnabled ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                <span>Bargaining units are unavailable for editing. Saved choice: {form.population.bargainingUnitId ? options.bargainingUnits.find((item) => item.id === form.population.bargainingUnitId)?.name ?? form.population.bargainingUnitId : "none"}.</span>
                {form.population.bargainingUnitId && <Button type="button" variant="ghost" size="sm" onClick={() => setPopulation("bargainingUnitId", "")}>Clear saved choice</Button>}
              </div>
            ) : (
              <Select value={form.population.bargainingUnitId || "all"} onValueChange={(value) => setPopulation("bargainingUnitId", value === "all" ? "" : value)}>
                <SelectTrigger id="bargaining-unit"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All bargaining units</SelectItem>{options.bargainingUnits.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="representative">Representative</Label>
            {!options.politicalEnabled ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                <span>Representatives are unavailable for editing. Saved choice: {form.population.representativeId ? options.representatives.find((item) => item.id === form.population.representativeId)?.name ?? form.population.representativeId : "none"}.</span>
                {form.population.representativeId && <Button type="button" variant="ghost" size="sm" onClick={() => setPopulation("representativeId", "")}>Clear saved choice</Button>}
              </div>
            ) : (
              <Select value={form.population.representativeId || "all"} onValueChange={(value) => setPopulation("representativeId", value === "all" ? "" : value)}>
                <SelectTrigger id="representative"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All representatives</SelectItem>{options.representatives.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="job-title">Job title</Label>
            <Input id="job-title" maxLength={200} value={form.population.jobTitle} onChange={(event) => setPopulation("jobTitle", event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-status">Contact details</Label>
            <Select value={form.population.contactStatus} onValueChange={(contactStatus) => setPopulation("contactStatus", contactStatus as DefinitionForm["population"]["contactStatus"])}>
              <SelectTrigger id="contact-status"><SelectValue /></SelectTrigger>
              <SelectContent>{CONTACT_STATUSES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-3 rounded-md border border-border px-3 py-3 text-sm sm:col-span-2">
            <Checkbox checked={form.population.hasMultipleEmployers} onCheckedChange={(checked) => setPopulation("hasMultipleEmployers", !!checked)} />
            Only workers with multiple employers
          </label>
        </div>
      </section>

      {formError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{formError}</p>}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>Cancel</Button>
        <Button type="submit" disabled={isSaving || options.tags.length === 0}>{isSaving ? "Saving…" : definition ? "Save definition" : "Create definition"}</Button>
      </div>
      {options.tags.length === 0 && <p className="text-right text-xs text-muted-foreground">No communication tags are available, so this definition cannot be saved yet.</p>}
    </form>
  );
}
