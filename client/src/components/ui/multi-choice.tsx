import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export function MultiChoice({
  label,
  options,
  value,
  onChange,
  disabled = false,
  help,
}: {
  label: string;
  options: { id: string; name: string }[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  help?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.filter((option) => value.includes(option.id));
  const unknownIds = value.filter((id) => !options.some((option) => option.id === id));

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {help && <p className="text-xs leading-relaxed text-muted-foreground">{help}</p>}
      {disabled ? (
        <div className="rounded-md border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Editing this dimension is unavailable. Saved choices are preserved unless you explicitly remove one below.
          {value.length > 0 && (
            <p className="mt-1 text-xs text-foreground/80">
              Saved selection: {[...selected.map((item) => item.name), ...unknownIds].join(", ")}
            </p>
          )}
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((current) => !current)}
            className="flex min-h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-left text-sm hover:bg-accent/40 disabled:cursor-not-allowed disabled:opacity-60"
            aria-expanded={open}
          >
            <span className={cn("truncate", selected.length === 0 && "text-muted-foreground")}>
              {selected.length ? selected.map((item) => item.name).join(", ") : `All ${label.toLowerCase()}`}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
          {open && (
            <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-popover p-2 shadow-lg">
              {options.length === 0 ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">No choices are available.</p>
              ) : options.map((option) => {
                const checked = value.includes(option.id);
                return (
                  <label key={option.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-accent">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) => {
                        onChange(next
                          ? [...value, option.id]
                          : value.filter((id) => id !== option.id));
                      }}
                    />
                    <span>{option.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((item) => (
            <span key={item.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              {item.name}
              <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onChange(value.filter((id) => id !== item.id))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {unknownIds.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              Unavailable choice: {id}
              <button type="button" aria-label={`Remove unavailable choice ${id}`} onClick={() => onChange(value.filter((valueId) => valueId !== id))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
