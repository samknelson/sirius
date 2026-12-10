import type { PluginConfigOperation } from "../../../../server/plugins/_core";
import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { bulkCreateSchema, mergePhasesSchema } from "./schemas";
import { eligibilityLockKey, findPhaseConflicts, mergePhaseSplitConfigs, PhaseConflictError } from "./mutations";

export const bulkCreate: PluginConfigOperation = async ({
  req, res, kind, adapter, registration, ensureValidPlugin, pluginGate, hydrate,
}) => {
  try {
    const parsed = bulkCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid bulk request", errors: parsed.error.errors });
      return;
    }
    const { pluginId, policy, benefits, phases, data, name, enabled, ordering, overwrite, combinePhases } = parsed.data;
    const gate = await pluginGate(registration, pluginId, req);
    if (!gate.ok) { res.status(gate.status).json({ message: gate.message }); return; }
    const uniqueBenefits = Array.from(new Set(benefits));
    const uniquePhases = Array.from(new Set(phases));
    const repInput = {
      pluginId, name: name ?? null, enabled: enabled ?? false, ordering: ordering ?? 0,
      data, policy, benefit: uniqueBenefits[0], appliesTo: uniquePhases.join(","),
    };
    const { base: repBase } = adapter.toRows(repInput);
    if (!(await ensureValidPlugin(registration, pluginId, repBase.data, res))) return;
    const phaseSets = combinePhases ? [uniquePhases.join(",")] : uniquePhases;
    const rows: Array<{ base: any; subsidiary: any }> = [];
    for (const benefit of uniqueBenefits) for (const appliesTo of phaseSets) {
      const { base, subsidiary } = adapter.toRows({
        pluginId, name: name ?? null, enabled: enabled ?? false, ordering: ordering ?? 0,
        data, policy, benefit, appliesTo,
      });
      base.siriusId = null;
      rows.push({ base, subsidiary });
    }
    const { created, replaced } = await runInTransaction(async () => {
      // All conflict reads and writes share the caller's transaction and the
      // same stable plugin lock as single saves and phase merging.
      await storage.pluginConfigs.acquireWriteLock(eligibilityLockKey(pluginId));
      let replacedCount = 0;
      if (overwrite) {
        const phasesToRemove = new Map<string, { env: any; benefit: string; remove: Set<string> }>();
        for (const benefit of uniqueBenefits) for (const phase of uniquePhases) {
          const matches = await storage.pluginConfigs.search(kind, { policy, pluginId, benefit, appliesTo: phase });
          for (const env of matches) {
            const entry = phasesToRemove.get(env.config.id) ?? { env, benefit, remove: new Set<string>() };
            entry.remove.add(phase);
            phasesToRemove.set(env.config.id, entry);
          }
        }
        for (const { env, remove } of phasesToRemove.values()) {
          const existingData = (env.config.data as Record<string, unknown>) ?? {};
          const rawApplies = env.subsidiary?.appliesTo ?? existingData.appliesTo;
          const existingPhases = (Array.isArray(rawApplies) ? rawApplies.map(String) : String(rawApplies ?? "").split(","))
            .map((value: string) => value.trim()).filter(Boolean);
          const remaining = existingPhases.filter((phase: string) => !remove.has(phase));
          if (remaining.length === 0) {
            await storage.pluginConfigs.delete(env.config.id);
          } else {
            const hydrated = hydrate(adapter, env);
            const trimmedData = { ...existingData, appliesTo: remaining };
            const { subsidiary } = adapter.toRows({ ...hydrated, data: trimmedData, appliesTo: remaining.join(",") });
            await storage.pluginConfigs.update(env.config.id, { data: trimmedData });
            if (subsidiary) await storage.pluginConfigs.upsertSubsidiary(kind, { id: env.config.id, ...subsidiary });
          }
          replacedCount++;
        }
      } else {
        const conflicts = await findPhaseConflicts(kind, pluginId,
          uniqueBenefits.map(benefit => ({ policy, benefit, phases: uniquePhases })), new Set());
        if (conflicts.length) throw new PhaseConflictError(conflicts);
      }
      const createdRows = await storage.pluginConfigs.bulkCreateWithSubsidiary(kind, rows);
      await mergePhaseSplitConfigs(kind, adapter, pluginId, policy);
      return { created: createdRows, replaced: replacedCount };
    });
    res.status(201).json({ created: created.length, replaced });
  } catch (error) {
    if (error instanceof PhaseConflictError) {
      res.status(409).json({
        message: "Some selected benefit/phase combinations already have a configuration for this plugin",
        conflicts: error.conflicts,
      });
      return;
    }
    console.error("Failed to bulk-create plugin configs:", error);
    res.status(500).json({ message: "Failed to bulk-create plugin configs" });
  }
};

export const mergePhases: PluginConfigOperation = async ({ req, res, kind, adapter, registration, pluginGate }) => {
  try {
    const parsed = mergePhasesSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid merge request", errors: parsed.error.errors });
      return;
    }
    const { pluginId, policy } = parsed.data;
    const gate = await pluginGate(registration, pluginId, req);
    if (!gate.ok) { res.status(gate.status).json({ message: gate.message }); return; }
    if (!registration.registry.get(pluginId)) {
      res.status(400).json({ message: `Unknown plugin '${pluginId}' for kind '${kind}'` });
      return;
    }
    const result = await runInTransaction(() => mergePhaseSplitConfigs(kind, adapter, pluginId, policy));
    res.json({ merged: result.mergedGroups, removed: result.removed });
  } catch (error) {
    console.error("Failed to merge plugin configs:", error);
    res.status(500).json({ message: "Failed to merge plugin configs" });
  }
};
