import type { WorkerCommsDefinition, WorkerCommsOptions } from "@shared/worker-comms-compliance";
import { benefitPeriodDraft, type BenefitPeriodDraft } from "../../../../shared/comms-compliance";
import { MultiChoice } from "@/components/workers/comms-definition-editor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function BenefitCompliancePopulationFields({ population, options, drafts, onChange, onDraftChange }: {
  population: WorkerCommsDefinition["population"];
  options: WorkerCommsOptions;
  drafts: Readonly<Record<string, unknown>>;
  onChange: (patch: Record<string, unknown>) => void;
  onDraftChange: (owner: string, draft: unknown) => void;
}) {
  const ids = population.benefitIds ?? [];
  const draft = benefitPeriodDraft(population, drafts["trust.benefits"]);
  const update = (patch: Partial<BenefitPeriodDraft>) => onDraftChange("trust.benefits", { ...draft, ...patch });
  return <>
    <MultiChoice label="Benefits" options={options.benefits ?? []} value={ids}
      onChange={benefitIds => onChange({ benefitIds })} disabled={!options.benefitsEnabled}
      help={!options.benefitsEnabled ? "Benefits are currently unavailable for editing." : "A worker can match any selected benefit."} />
    <fieldset className="space-y-3 rounded-md border border-border bg-muted/20 p-3" disabled={ids.length === 0}>
      <legend className="px-1 text-sm font-medium">Benefit history period</legend>
      {!ids.length ? (
        <p className="text-xs leading-relaxed text-muted-foreground">Select at least one benefit to apply a history period. With no benefits selected, benefits do not restrict the population.</p>
      ) : <>
        <div className="space-y-2">
          <Label htmlFor="benefit-period-mode">Include benefit history</Label>
          <select id="benefit-period-mode" value={draft.mode}
            onChange={event => update({ mode: event.target.value as BenefitPeriodDraft["mode"] })}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            <option value="current">Current benefit month</option>
            <option value="ever">Ever through reference month</option>
            <option value="lookback">Last N months</option>
            <option value="range">Date range</option>
          </select>
        </div>
        {draft.mode === "lookback" && <div className="space-y-2">
          <Label htmlFor="benefit-lookback-months">Number of months</Label>
          <Input id="benefit-lookback-months" type="number" min={1} max={1200} step={1} value={draft.months} onChange={event => update({ months: event.target.value })} />
          <p className="text-xs leading-relaxed text-muted-foreground">The last N months includes the current month plus the N−1 preceding months.</p>
        </div>}
        {draft.mode === "range" && <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="benefit-from">Benefit from</Label>
            <Input id="benefit-from" type="date" value={draft.from} onChange={event => update({ from: event.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="benefit-through">Benefit through</Label>
            <Input id="benefit-through" type="date" value={draft.through} onChange={event => update({ through: event.target.value })} />
          </div>
        </div>}
        <p className="text-xs leading-relaxed text-muted-foreground">Any selected benefit in any included month is enough to match. Benefit history is evaluated by monthly overlap; communication sent dates above are a separate filter.</p>
      </>}
    </fieldset>
  </>;
}
