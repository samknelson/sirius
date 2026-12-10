import { Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useWorkerBenefitChoices } from "../workers/directory-filters";

export function BenefitAttributes({ data, extensionValues, onChange }: {
  data?: Record<string, unknown>;
  extensionValues: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  const benefits = useWorkerBenefitChoices();
  const value = Object.prototype.hasOwnProperty.call(extensionValues, "benefitIds")
    ? extensionValues.benefitIds : data?.benefitIds;
  const selected = Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  if (!benefits.length) return null;
  return <div>
    <Label className="text-sm font-medium mb-3 block">Trust Benefit Funds</Label>
    <p className="text-sm text-muted-foreground mb-3">Select which benefit funds this employer participates in</p>
    <div className="space-y-3 border rounded-lg p-4">
      {benefits.map(benefit => <div key={benefit.id} className="flex items-center space-x-3">
        <Checkbox id={`benefit-${benefit.id}`} checked={selected.includes(benefit.id)}
          onCheckedChange={checked => onChange({ benefitIds: checked ? [...selected, benefit.id] : selected.filter(id => id !== benefit.id) })} />
        <Label htmlFor={`benefit-${benefit.id}`} className="cursor-pointer">{benefit.name}</Label>
      </div>)}
    </div>
  </div>;
}
export function BenefitReview({ data }: { data?: Record<string, unknown> }) {
  const benefits = useWorkerBenefitChoices();
  const ids = Array.isArray(data?.benefitIds) ? data.benefitIds.filter((id): id is string => typeof id === "string") : [];
  if (!ids.length) return null;
  return <div className="p-4">
    <div className="flex items-center gap-2 mb-3"><Wallet size={18} className="text-primary" /><h3 className="font-medium">Benefit Funds</h3></div>
    <div className="flex flex-wrap gap-2">{ids.map(id =>
      <Badge key={id} variant="secondary">{benefits.find(benefit => benefit.id === id)?.name || id}</Badge>)}</div>
  </div>;
}
