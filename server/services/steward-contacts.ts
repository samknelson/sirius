import { alterHooks } from "@shared/alter";

/** Optional steward evidence, independent of any report or site. */
export interface StewardContact {
  employerId: string;
  workerId: string;
  bargainingUnitId: string | null;
  bargainingUnitName: string | null;
  displayName: string;
  email: string | null;
  phone: string | null;
}

export const stewardContactsHook = alterHooks.declare<StewardContact[], Record<string, never>>({
  id: "worker.steward.contacts",
  description: "Read optional steward contacts",
  semantics: "Read-only on the caller's transaction. Default is no optional rows. Query failures propagate, never masquerade as an empty report.",
});
