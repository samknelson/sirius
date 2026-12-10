import { alterHooks } from "../../shared/alter";
import type { PluginConfigStorage } from "./system/plugin-configs";

/** Runs within the policy copy's existing transaction, before it commits. */
export const policyCloneEffectsHook = alterHooks.declare<null, {
  sourceId: string;
  targetId: string;
  pluginConfigs: PluginConfigStorage;
}>({
  id: "policy.clone-effects",
  description: "Copy component-owned policy-scoped records",
  semantics: "Starts null and stays null. Owners may recreate their own children using the supplied storage in the caller's transaction. Never change the source or replace the new policy.",
});
