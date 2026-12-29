import { alterHooks } from "@shared/alter";

export interface PluginConfigChangeContext {
  configId: string;
  change: "update" | "delete";
}
export type PluginConfigChangeEffect = () => Promise<void>;

export const pluginConfigChangeEffectsHook = alterHooks.declare<
  readonly PluginConfigChangeEffect[], PluginConfigChangeContext
>({
  id: "plugin-config.change-effects",
  description: "Snapshot what depends on a saved plugin config before it changes",
  semantics: "Called before an update or delete. Return callbacks run only after the change succeeds, in the caller's transaction if there is one.",
});

export async function preparePluginConfigChange(context: PluginConfigChangeContext) {
  // Scripts and boot work can change configs before registration closes, when no hook may run yet.
  const effects = alterHooks.isClosed()
    ? await alterHooks.run(pluginConfigChangeEffectsHook, [], context)
    : [];
  return async () => {
    for (const effect of effects) await effect();
  };
}
