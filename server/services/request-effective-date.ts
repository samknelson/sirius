import type { Request } from "express";
import { alterHooks } from "@shared/alter";

export interface RequestEffectiveDate {
  asOf: { year: number; month: number; day: number };
  asOfApplied: boolean;
}

export const requestEffectiveDateHook = alterHooks.declare<RequestEffectiveDate, { request: Request }>({
  id: "request.effective-date",
  description: "Resolve the effective evaluation date for a request",
  semantics: "Defaults to the process-local current date. Optional inputs never grant access to a record or action.",
});

export async function resolveAsOf(request: Request): Promise<RequestEffectiveDate> {
  const now = new Date();
  return alterHooks.run(requestEffectiveDateHook, {
    asOf: { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() },
    asOfApplied: false,
  }, { request });
}
