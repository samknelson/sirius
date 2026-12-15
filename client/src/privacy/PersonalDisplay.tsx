import { createContext, useContext, type ReactNode } from "react";
import type { PersonalField } from "@shared/privacy/personal-display";

export type PersonalFormatter = (value: any, kind: PersonalField) => any;

export interface PersonalDisplayContextValue {
  /** True when an optional presentation provider is mounted and active for this user. */
  provided: boolean;
  /** True when personal values should be transformed before display. */
  active: boolean;
  /** Transform a personal display value. Identity function when inactive. */
  format: PersonalFormatter;
}

const identity: PersonalFormatter = (value) => value;

const PASS_THROUGH: PersonalDisplayContextValue = {
  provided: false,
  active: false,
  format: identity,
};

export const PersonalDisplayContext = createContext<PersonalDisplayContextValue>(PASS_THROUGH);

export const usePersonalDisplayContext = () => useContext(PersonalDisplayContext);

/** Use only at semantic personal-field displays, never matching/filtering or writes. */
export function PersonalText({ children, kind = "name" }: { children: ReactNode; kind?: PersonalField }) {
  const { active, format } = usePersonalDisplayContext();
  if (!active || (typeof children !== "string" && typeof children !== "number")) return <>{children}</>;
  return <>{format(children, kind)}</>;
}

export function usePersonalDisplay() {
  const { active, format } = usePersonalDisplayContext();
  if (!active) return (value: string, _kind: PersonalField = "name") => value;
  return (value: string, kind: PersonalField = "name") => format(value, kind);
}

/** Polymorphic entity labels: only workers are people. Pass fallbacks separately. */
export function useWorkerEntityDisplay() {
  const personal = usePersonalDisplay();
  return (entityType: string, name: string | null | undefined, fallback: string) =>
    name == null ? fallback : (entityType === "worker" ? personal(name) : name);
}

export function PersonalValue({ render }: { render: (format: PersonalFormatter) => ReactNode }) {
  const { active, format } = usePersonalDisplayContext();
  const transform: PersonalFormatter = active
    ? (value, kind) => (typeof value === "string" || typeof value === "number" ? format(value, kind) : value)
    : identity;
  return <>{render(transform)}</>;
}
