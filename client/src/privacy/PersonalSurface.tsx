import { createElement, forwardRef, type ElementType } from "react";
import { usePersonalDisplayContext, type PersonalFormatter } from "./PersonalDisplay";

/** Metadata such as visible native tooltips is a display too, not canonical data. */
export const PersonalSurface = forwardRef<unknown, {
  as: ElementType;
  personalFields: Record<string, (format: PersonalFormatter) => unknown>;
  [key: string]: any;
}>(({ as, personalFields, ...props }, ref) => {
  const { active, format } = usePersonalDisplayContext();
  if (!active) return createElement(as, { ...props, ref });
  const transform: PersonalFormatter = (value, kind) =>
    typeof value === "string" || typeof value === "number" ? format(value, kind) : value;
  for (const [key, render] of Object.entries<(format: PersonalFormatter) => unknown>(personalFields)) {
    props[key] = render(transform);
  }
  return createElement(as, { ...props, ref });
});
PersonalSurface.displayName = "PersonalSurface";
