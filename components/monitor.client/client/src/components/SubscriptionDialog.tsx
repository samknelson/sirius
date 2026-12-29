import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FREQUENCIES, MEDIA, SITES, THRESHOLDS, type ContactChoice, type Medium, type Subscription } from "../api";

const describe = (contact: ContactChoice) => (contact.email ? `${contact.name} (${contact.email})` : contact.name);

function ContactPicker({ siteId, taken, value, onChange }: {
  siteId: string; taken: Set<string>; value: ContactChoice | null; onChange: (value: ContactChoice | null) => void;
}) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, isFetching, error } = useQuery<ContactChoice[]>({
    queryKey: [SITES, siteId, "contact-choices", term],
    queryFn: () => apiRequest("GET", `${SITES}/${siteId}/contact-choices?q=${encodeURIComponent(term)}`),
    enabled: !value && term.length >= 2,
    staleTime: 0,
  });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="break-all" data-testid="text-chosen-contact">{describe(value)}</span>
        <Button type="button" variant="ghost" size="sm" data-testid="button-change-contact"
          onClick={() => onChange(null)}>Change</Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Input id="subscription-contact" data-testid="input-contact-search" autoComplete="off"
        placeholder="Search by name or email" value={text} onChange={(e) => setText(e.target.value)} />
      {term.length >= 2 && (
        isFetching ? <Skeleton className="h-10 w-full" />
          : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not search the contacts.")}</p>
          : !data?.length ? <p className="text-muted-foreground">No matching contacts.</p>
          : (
            <ul className="max-h-48 overflow-y-auto rounded-md border">
              {data.map((contact) => (
                <li key={contact.id}>
                  <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left"
                    data-testid={`button-contact-${contact.id}`} disabled={taken.has(contact.id)}
                    onClick={() => onChange(contact)}>
                    <span className="break-all">{describe(contact)}{taken.has(contact.id) && " · already subscribed"}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )
      )}
    </div>
  );
}

/** Adds a subscription when `subscription` is null, otherwise edits it. Mount it to open it. */
export function SubscriptionDialog({ siteId, subscription, taken, onClose }: {
  siteId: string; subscription: Subscription | null; taken: Set<string>; onClose: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState<ContactChoice | null>(null);
  const [media, setMedia] = useState<Medium[]>(subscription?.media ?? []);
  const [threshold, setThreshold] = useState<string>(subscription?.threshold ?? "");
  const [heartbeatFrequency, setHeartbeatFrequency] = useState<string>(subscription?.heartbeatFrequency ?? "");

  const save = async () => {
    setBusy(true);
    try {
      const url = `${SITES}/${siteId}/subscriptions`;
      const values = { media, threshold, heartbeatFrequency };
      if (subscription) await apiRequest("PATCH", `${url}/${subscription.id}`, values);
      else await apiRequest("POST", url, { ...values, contactId: contact!.id });
      onClose();
    } catch (error) {
      toast({
        title: "Could not save the subscription",
        description: getApiErrorMessage(error, "Please try again."),
        variant: "destructive",
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: [SITES, siteId, "subscriptions"] });
      setBusy(false);
    }
  };

  const select = (id: string, label: string, value: string, options: readonly string[], onChange: (v: string) => void) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} data-testid={`select-${id}`}><SelectValue placeholder="Choose one" /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o} value={o} className="capitalize">{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{subscription ? "Edit subscription" : "Add subscription"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="space-y-2">
            <Label htmlFor="subscription-contact">Contact</Label>
            {subscription
              ? <p className="break-all">{describe({ id: subscription.contactId, name: subscription.contactName, email: subscription.contactEmail })}</p>
              : <ContactPicker siteId={siteId} taken={taken} value={contact} onChange={setContact} />}
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Media</legend>
            <div className="flex flex-wrap gap-4">
              {(Object.keys(MEDIA) as Medium[]).map((medium) => (
                <div key={medium} className="flex items-center gap-2">
                  <Checkbox id={`medium-${medium}`} data-testid={`checkbox-medium-${medium}`}
                    checked={media.includes(medium)}
                    onCheckedChange={(on) => setMedia((current) =>
                      on === true ? [...current, medium] : current.filter((m) => m !== medium))} />
                  <Label htmlFor={`medium-${medium}`}>{MEDIA[medium]}</Label>
                </div>
              ))}
            </div>
          </fieldset>
          {select("subscription-threshold", "Incident threshold", threshold, THRESHOLDS, setThreshold)}
          {select("subscription-heartbeat", "Heartbeat frequency", heartbeatFrequency, FREQUENCIES, setHeartbeatFrequency)}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" data-testid="button-save-subscription"
              disabled={busy || (!subscription && !contact) || !media.length || !threshold || !heartbeatFrequency}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
