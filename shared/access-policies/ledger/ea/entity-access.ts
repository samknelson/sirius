import { alterHooks } from "../../../alter";
import type { AccessRule } from "../../../accessPolicies";
import type { PolicyContext } from "../../index";

export const ledgerEaEntityAccessHook = alterHooks.declare<
  { granted: boolean; reason: string } | null,
  {
    readonly ctx: PolicyContext;
    readonly entityType: string;
    readonly entityId: string;
    readonly intent: "view" | "edit";
  },
  { readonly requirements: readonly AccessRule[] }
>({
  id: "ledger.ea.entity-access",
  description: "Resolve access for a component-owned Ledger party",
  semantics: "Only handle the owner's exact persisted entity types. Preserve earlier decisions, the named identity, host staff grants and employer/worker authority. Null leaves an unknown type refused.",
});
