import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "./merge-sections";
import type { Decision } from "../../../../../shared/draft";
import { PersonalText } from "@/privacy/MaskMode";

export function DecisionCard({ item, save }: { item: Decision; save?: (option: string, value?: string) => void }) {
  const [inputs, set] = useState<Record<string, string>>({});
  const render = (text: string) =>
    item.section === "contacts" ||
    item.id === "login" ||
    item.id === "sirius" ||
    item.id.startsWith("worker_ids:") ? (
      <PersonalText kind="identifier">{text}</PersonalText>
    ) : (
      text
    );
  return (
    <Section title={item.title} tone={item.refusal ? "danger" : undefined} testId={`decision-${item.id}`}>
      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        {(["keep", "remove"] as const).map((side) => (
          <div key={side} className="rounded-md border p-3 whitespace-pre-line break-words min-w-0">
            <div className="text-xs text-muted-foreground font-semibold mb-1">
              {side === "keep" ? "Kept" : "Duplicate"}
            </div>
            {render(item[side])}
          </div>
        ))}
      </div>
      {item.refusal ? (
        <p className="mt-3 text-sm text-destructive">Blocked: {item.refusal}</p>
      ) : (
        <div className="flex flex-wrap gap-2 mt-3 items-center text-sm">
          {!item.outcome && !save && <strong>Unresolved — return to the decision step.</strong>}
          {item.outcome ? (
            <>
              <strong>Proposed: {render(item.outcome)}</strong>
              {save && (
                <Button size="sm" variant="ghost" onClick={() => save("")}>
                  Undo
                </Button>
              )}
            </>
          ) : (
            save &&
            item.options.map((o) => (
              <div key={o.id} className="flex items-center gap-2 flex-wrap">
                {o.input && (
                  <Input
                    type={o.input}
                    min={o.min}
                    max={o.max}
                    step={o.input === "number" ? "any" : undefined}
                    aria-label={o.label}
                    className="w-44"
                    value={inputs[o.id] ?? ""}
                    onChange={(e) => set({ ...inputs, [o.id]: e.target.value })}
                  />
                )}
                <Button
                  className="whitespace-normal h-auto text-left"
                  size="sm"
                  variant="outline"
                  disabled={!!o.input && !inputs[o.id]}
                  onClick={() => save(o.id, inputs[o.id])}
                >
                  {render(o.label)}
                </Button>
              </div>
            ))
          )}
        </div>
      )}
    </Section>
  );
}
