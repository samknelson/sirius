import { defaultHydrate, PluginConfigOperationError, type PluginConfigAdapter, type PluginConfigWriteContext } from "../../../../server/plugins/_core";
import { storage } from "../../../../server/storage";
import { ELIGIBILITY_PHASES } from "./schemas";

export class PhaseConflictError extends PluginConfigOperationError {
  constructor(readonly conflicts: Array<{ benefit: string; phase: string }>) {
    super(409, { message: "Another configuration already covers this benefit/phase combination for this plugin", conflicts });
    this.name = "PhaseConflictError";
  }
}
/** Stable cross-process lock identity; called only inside the write transaction. */
export const eligibilityLockKey = (pluginId: string) => `plugin-config:trust-eligibility:${pluginId}`;
/** The subsidiary projection after the caller has scoped/checked its kind. */
export const eligibilityDimensions = (subsidiary: unknown) =>
  subsidiary as { policy?: string | null; benefit?: string | null; appliesTo?: string | null } | null;

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => [key, sortKeysDeep(child)]));
  return value;
}
export async function findPhaseConflicts(
  kind: string, pluginId: string,
  targets: Array<{ policy: string | null; benefit: string | null; phases: string[] }>,
  excludeIds: Set<string>,
): Promise<Array<{ benefit: string; phase: string }>> {
  const conflicts: Array<{ benefit: string; phase: string }> = [];
  for (const target of targets) for (const phase of target.phases) {
    const matches = await storage.pluginConfigs.search(kind, {
      policy: target.policy, pluginId, benefit: target.benefit, appliesTo: phase,
    });
    if (matches.some(match => !excludeIds.has(match.config.id))) {
      conflicts.push({ benefit: target.benefit ?? "", phase });
    }
  }
  return conflicts;
}

/** Merge only disjoint phases, with the original (ordering,id) survivor rule. */
export async function mergePhaseSplitConfigs(kind: string, adapter: PluginConfigAdapter, pluginId: string, policy: string) {
  await storage.pluginConfigs.acquireWriteLock(eligibilityLockKey(pluginId));
  const envelopes = await storage.pluginConfigs.search(kind, { policy, pluginId });
  const groups = new Map<string, typeof envelopes>();
  for (const env of envelopes) {
    const data = (env.config.data as Record<string, unknown>) ?? {};
    const { appliesTo: _omit, ...rest } = data;
    const key = JSON.stringify({
      benefit: eligibilityDimensions(env.subsidiary)?.benefit ?? null, data: sortKeysDeep(rest),
      enabled: env.config.enabled, name: env.config.name ?? null,
    });
    const list = groups.get(key) ?? [];
    list.push(env);
    groups.set(key, list);
  }
  let mergedGroups = 0;
  let removed = 0;
  const survivorMap: Record<string, string> = {};
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const seen = new Set<string>();
    let overlap = false;
    for (const env of list) {
      const data = (env.config.data as Record<string, unknown>) ?? {};
      const raw = eligibilityDimensions(env.subsidiary)?.appliesTo ?? data.appliesTo;
      const phases = (Array.isArray(raw) ? raw.map(String) : String(raw ?? "").split(","))
        .map(value => value.trim()).filter(Boolean);
      for (const phase of phases) {
        if (seen.has(phase)) overlap = true;
        seen.add(phase);
      }
    }
    if (overlap || seen.size === 0) continue;
    const order = list.map(env => ({ env })).sort((a, b) =>
      (a.env.config.ordering ?? 0) - (b.env.config.ordering ?? 0)
      || a.env.config.id.localeCompare(b.env.config.id));
    const survivor = order[0].env;
    const union = ELIGIBILITY_PHASES.filter(phase => seen.has(phase));
    const mergedData = { ...((survivor.config.data as Record<string, unknown>) ?? {}), appliesTo: union };
    const hydrated = adapter.hydrate ? adapter.hydrate(survivor) : defaultHydrate(survivor);
    const { subsidiary } = adapter.toRows({ ...hydrated, data: mergedData, appliesTo: union.join(",") });
    await storage.pluginConfigs.update(survivor.config.id, { data: mergedData });
    if (subsidiary) await storage.pluginConfigs.upsertSubsidiary(kind, { id: survivor.config.id, ...subsidiary });
    for (const { env } of order.slice(1)) {
      await storage.pluginConfigs.delete(env.config.id);
      survivorMap[env.config.id] = survivor.config.id;
      removed++;
    }
    mergedGroups++;
  }
  return { mergedGroups, removed, survivorMap };
}

export async function beforeEligibilityConfigWrite({ kind, base, subsidiary, selfId }: PluginConfigWriteContext) {
  if (!subsidiary) return;
  await storage.pluginConfigs.acquireWriteLock(eligibilityLockKey(base.pluginId));
  const phases = Array.isArray((base.data as Record<string, unknown>)?.appliesTo)
    ? (base.data as { appliesTo: string[] }).appliesTo : [];
  const dimensions = subsidiary as { policy?: string | null; benefit?: string | null };
  const conflicts = await findPhaseConflicts(kind, base.pluginId, [{
    policy: dimensions.policy ?? null, benefit: dimensions.benefit ?? null, phases,
  }], new Set(selfId ? [selfId] : []));
  if (conflicts.length) throw new PhaseConflictError(conflicts);
}
export async function afterEligibilityConfigWrite(
  { kind, base, subsidiary, adapter }: PluginConfigWriteContext,
): Promise<Record<string, string>> {
  const policy = subsidiary?.policy;
  return typeof policy === "string" && policy
    ? (await mergePhaseSplitConfigs(kind, adapter, base.pluginId, policy)).survivorMap : {};
}
