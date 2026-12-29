import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { pollTime } from "./PollEntry";
import { SITES, type Incident, type PollChoice } from "../api";

const STATUSES = ["pending", "ok", "notice", "warning", "error"] as const;
const NONE = "none";

interface Choices {
  now: string;
  connections: { configId: string; name: string }[];
  polls: PollChoice[];
}

type Option = { value: string; label: string };

const pollOption = (poll: PollChoice): Option => ({ value: poll.id, label: `${pollTime(poll.timestamp)} · ${poll.status}` });

/** Keeps the stored value selectable even when it is not among those offered. */
const withStored = (options: Option[], stored: Option | null) =>
  !stored || options.some((o) => o.value === stored.value) ? options : [stored, ...options];

function Choice({ id, label, value, options, onChange }: {
  id: string; label: string; value: string | null; options: Option[]; onChange: (value: string | null) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger id={id} data-testid={`select-${id}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>None</SelectItem>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * A server wall-clock value in a zone-less input. The value is only replaced
 * when the user changes it, so an untouched date is saved exactly as stored.
 */
function WallClock({ id, label, value, onChange }: {
  id: string; label: string; value: string; onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} data-testid={`input-${id}`} type="datetime-local" step="0.001"
        value={value.replace(" ", "T").slice(0, 23)} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function IncidentForm({ siteId, incident, choices, onClose }: {
  siteId: string; incident: Incident | null; choices: Choices; onClose: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(() => ({
    configId: incident?.configId ?? null,
    startPollId: incident?.startPollId ?? null,
    endPollId: incident?.endPollId ?? null,
    startDate: incident ? incident.startDate : choices.now,
    endDate: incident?.endDate ?? "",
    status: incident?.status ?? "",
    message: incident?.message ?? "",
    active: incident?.active ?? true,
  }));
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

  const connections = withStored(
    choices.connections.map((c) => ({ value: c.configId, label: c.name })),
    incident?.configId ? { value: incident.configId, label: incident.connection ?? "Unknown connection" } : null,
  );
  const polls = choices.polls.map(pollOption);

  const save = async () => {
    setBusy(true);
    try {
      const url = `${SITES}/${siteId}/incidents`;
      await apiRequest(incident ? "PATCH" : "POST", incident ? `${url}/${incident.id}` : url, form);
      onClose();
    } catch (error) {
      toast({
        title: "Could not save the incident",
        description: getApiErrorMessage(error, "Please try again."),
        variant: "destructive",
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: [SITES, siteId, "incidents"] });
      setBusy(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Choice id="incident-connection" label="Connection" value={form.configId} options={connections}
        onChange={(configId) => set({ configId })} />
      <WallClock id="incident-start" label="Start (server time)" value={form.startDate}
        onChange={(startDate) => set({ startDate })} />
      <WallClock id="incident-end" label="End (server time, optional)" value={form.endDate}
        onChange={(endDate) => set({ endDate })} />
      <div className="space-y-2">
        <Label htmlFor="incident-status">Status</Label>
        <Select value={form.status} onValueChange={(status) => set({ status })}>
          <SelectTrigger id="incident-status" data-testid="select-incident-status">
            <SelectValue placeholder="Choose a status" />
          </SelectTrigger>
          <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="incident-message">Message (optional)</Label>
        <Textarea id="incident-message" data-testid="input-incident-message" maxLength={500} value={form.message}
          onChange={(e) => set({ message: e.target.value })} />
      </div>
      <Choice id="incident-start-poll" label="Start poll" value={form.startPollId}
        options={withStored(polls, incident?.startPoll ? pollOption(incident.startPoll) : null)}
        onChange={(startPollId) => set({ startPollId })} />
      <Choice id="incident-end-poll" label="End poll" value={form.endPollId}
        options={withStored(polls, incident?.endPoll ? pollOption(incident.endPoll) : null)}
        onChange={(endPollId) => set({ endPollId })} />
      <div className="flex items-center gap-2">
        <Switch id="incident-active" data-testid="switch-incident-active" checked={form.active}
          onCheckedChange={(active) => set({ active })} />
        <Label htmlFor="incident-active">Active</Label>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" data-testid="button-save-incident"
          disabled={busy || !form.startDate || !form.status}>Save</Button>
      </DialogFooter>
    </form>
  );
}

/** Adds an incident when `incident` is null, otherwise edits it. Mount it to open it. */
export function IncidentDialog({ siteId, incident, onClose }: {
  siteId: string; incident: Incident | null; onClose: () => void;
}) {
  // Not cached between openings, so a new incident starts at the current time.
  const { data, error } = useQuery<Choices>({ queryKey: [SITES, siteId, "incident-choices"], staleTime: 0, gcTime: 0 });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{incident ? "Edit incident" : "Add incident"}</DialogTitle></DialogHeader>
        {data ? <IncidentForm siteId={siteId} incident={incident} choices={data} onClose={onClose} />
          : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the form.")}</p>
          : <Skeleton className="h-64 w-full" />}
      </DialogContent>
    </Dialog>
  );
}
