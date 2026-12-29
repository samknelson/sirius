import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export interface SiteForm {
  name: string;
  siriusId: string;
  enabled: boolean;
}

export function SiteFields({ value, onChange }: { value: SiteForm; onChange: (value: SiteForm) => void }) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="site-name">Name</Label>
        <Input id="site-name" value={value.name} data-testid="input-site-name"
          onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="site-sirius-id">Sirius ID (optional)</Label>
        <Input id="site-sirius-id" value={value.siriusId} data-testid="input-site-sirius-id"
          onChange={(e) => onChange({ ...value, siriusId: e.target.value })} />
      </div>
      <div className="flex items-center gap-2">
        <Switch id="site-enabled" checked={value.enabled} data-testid="switch-site-enabled"
          onCheckedChange={(enabled) => onChange({ ...value, enabled })} />
        <Label htmlFor="site-enabled">Enabled</Label>
      </div>
    </div>
  );
}
