import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { format } from "@/lib/date-format";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Send } from "lucide-react";
import type { EmployerComplianceMessageProps } from "../../../../../../client/src/lib/employer-compliance-message-slot";
import { BulkTemplateSelector, type BulkTemplateIds } from "./bulk-template-selector";
import { getEditableNotStartedBulkMessages, type ExistingBulkMessageOption } from "./existing-message-chooser-content";

type Medium = "email" | "sms" | "inapp" | "postal";
const media: { value: Medium; label: string }[] = [
  { value: "email", label: "Email" }, { value: "sms", label: "SMS" },
  { value: "inapp", label: "In-app" }, { value: "postal", label: "Postal" },
];
export default function ComplianceAction({ selectedEmployerIds, reportScope, onCompleted }: EmployerComplianceMessageProps) {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [channels, setChannels] = useState<Medium[]>(["email"]);
  const [target, setTarget] = useState("new");
  const [messageId, setMessageId] = useState("");
  const [templateIds, setTemplateIds] = useState<BulkTemplateIds>({});
  const [types, setTypes] = useState<string[]>([]);
  const contactTypes = useQuery<Array<{ id: string; name: string; displayName?: string }>>({
    queryKey: ["/api/options/employer-contact-type"], enabled: open,
  });
  const messages = useQuery<ExistingBulkMessageOption[]>({
    queryKey: ["/api/bulk-messages"], enabled: open, staleTime: 30000,
  });
  const eligible = getEditableNotStartedBulkMessages(messages.data ?? []);
  const selected = eligible.find(m => m.id === messageId);
  const selectedMedia = target === "existing"
    ? (selected?.medium ?? []).filter((m): m is Medium => media.some(option => option.value === m))
    : channels;
  const queue = useMutation({
    mutationFn: async () => {
      if (!reportScope) throw new Error("Run the compliance report before queueing a letter");
      return apiRequest("POST", "/api/employer-compliance/queue-bulk", {
        ...(target === "new" ? { name, medium: channels } : { bulkMessageId: messageId }),
        employerIds: Array.from(selectedEmployerIds), contactTypeIds: types, reportScope,
        ...(Object.keys(templateIds).length ? { templateIds } : {}),
      });
    },
    onSuccess: (response: any) => {
      const missing = response.employersWithoutContacts?.length ?? 0;
      toast({
        title: target === "existing" ? "Recipients added to message" : "Bulk message draft created",
        description: `Resolved ${response.contactCount} contacts across ${response.employerCount} employers. Added ${response.participantsCreated} recipient/channel entries; ${response.participantsSkipped} already enrolled.${missing ? ` ${missing} employers have no matching contacts.` : ""}`,
        variant: missing || response.participantFailures ? "destructive" : undefined,
      });
      setOpen(false); setName(""); setMessageId(""); setTemplateIds({}); onCompleted();
      if (response.bulkMessageId) navigate(`/bulk/${response.bulkMessageId}`);
    },
    onError: error => toast({ title: "Failed to queue bulk message", description: getApiErrorMessage(error, "Unknown error"), variant: "destructive" }),
  });
  if (!hasPermission("admin") && !hasPermission("staff.bulk")) return null;
  return <>
    <Button data-testid="button-queue-bulk" onClick={() => {
      if (!selectedEmployerIds.size) { toast({ title: "Select at least one employer", variant: "destructive" }); return; }
      if (!name) setName(`Compliance follow-up ${format(new Date(), "yyyy-MM-dd")}`);
      setTarget("new"); setMessageId(""); setTemplateIds({}); setOpen(true);
    }}><Send className="h-4 w-4 mr-2" />Queue Bulk Message</Button>
    <Dialog open={open} onOpenChange={value => { if (!queue.isPending) setOpen(value); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Queue bulk message</DialogTitle>
          <DialogDescription>Resolve contacts from {selectedEmployerIds.size} selected employers and add them to a new or existing message.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          <Label htmlFor="bulk-target">Message</Label>
          <Select value={target} onValueChange={value => { setTarget(value); setMessageId(""); setTemplateIds({}); }} disabled={queue.isPending}>
            <SelectTrigger id="bulk-target" data-testid="select-bulk-target"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="new">Create a new draft</SelectItem><SelectItem value="existing">Add to an existing message</SelectItem></SelectContent>
          </Select>
          {target === "existing" ? <div className="space-y-2">
            <Label htmlFor="bulk-existing-message">Existing message</Label>
            {messages.isLoading ? <p role="status">Loading messages…</p>
              : messages.isError ? <div role="alert">Messages couldn’t be loaded. Try again. <Button onClick={() => void messages.refetch()}>Retry</Button></div>
              : !eligible.length ? <p>No editable, not-yet-started drafts are available. Create a new draft instead.</p>
              : <Select value={messageId} onValueChange={id => { setMessageId(id); setTemplateIds({}); }} disabled={queue.isPending}>
                <SelectTrigger id="bulk-existing-message" data-testid="select-existing-bulk-message"><SelectValue placeholder="Choose a message" /></SelectTrigger>
                <SelectContent>{eligible.map(m => <SelectItem key={m.id} value={m.id}>{m.name} · {m.status}</SelectItem>)}</SelectContent>
              </Select>}
            {selected && <p>Channels on this message: {selectedMedia.join(", ") || "none"}.</p>}
          </div> : <>
            <Label htmlFor="bulk-name">Draft name</Label>
            <Input id="bulk-name" data-testid="input-bulk-name" value={name} onChange={e => setName(e.target.value)} disabled={queue.isPending} />
            <Label>Channels</Label>
            <div className="grid grid-cols-2 gap-2">{media.map(option => <label key={option.value} className="flex items-center gap-2">
              <Checkbox data-testid={`checkbox-medium-${option.value}`} checked={channels.includes(option.value)} disabled={queue.isPending}
                onCheckedChange={checked => {
                  setChannels(previous => checked ? [...new Set([...previous, option.value])] : previous.filter(m => m !== option.value));
                  if (!checked) setTemplateIds(previous => { const next = { ...previous }; delete next[option.value]; return next; });
                }} />{option.label}
            </label>)}</div>
          </>}
          {(target === "new" || selected?.status === "draft") && selectedMedia.length > 0 && <>
            <BulkTemplateSelector media={selectedMedia} value={templateIds} onChange={setTemplateIds} disabled={queue.isPending} testIdPrefix="employer-compliance" />
            {target === "existing" && Object.keys(templateIds).length > 0 &&
              <p className="text-sm text-destructive">Applying templates changes the message content for all recipients, including those already enrolled. Unselected templates preserve existing wording.</p>}
          </>}
          <Label>Contact Types</Label>
          {contactTypes.isLoading ? <p role="status">Loading contact types…</p>
            : contactTypes.isError ? <div role="alert">Contact types couldn’t be loaded. <Button onClick={() => void contactTypes.refetch()}>Retry</Button></div>
            : !contactTypes.data?.length ? <p>No contact types configured.</p>
            : <div className="grid grid-cols-2 gap-2">{contactTypes.data.map(type => <label key={type.id} className="flex items-center gap-2">
              <Checkbox checked={types.includes(type.id)} disabled={queue.isPending} data-testid={`checkbox-contact-type-${type.id}`}
                onCheckedChange={checked => setTypes(previous => checked ? [...new Set([...previous, type.id])] : previous.filter(id => id !== type.id))} />
              {type.displayName ?? type.name}
            </label>)}</div>}
          <p className="text-xs text-muted-foreground">Leave all unchecked to include every contact attached to the selected employers.</p>
          <p>{selectedEmployerIds.size} employers · {selectedMedia.length} channels</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={queue.isPending}>Cancel</Button>
          <Button data-testid="button-confirm-queue-bulk" onClick={() => queue.mutate()} disabled={
            queue.isPending || !selectedEmployerIds.size || !reportScope || contactTypes.isError || contactTypes.isLoading ||
            (target === "new" ? !name.trim() || !channels.length : !selected || !selectedMedia.length || messages.isError)
          }>{queue.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{target === "existing" ? "Add recipients" : "Create Draft"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
