import type { PluginConfigOperation } from "../../../../server/plugins/_core";
import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { bulkSettingsSchema } from "./schemas";
import { eligibilityDimensions, eligibilityLockKey, findPhaseConflicts, mergePhaseSplitConfigs, PhaseConflictError } from "./mutations";

export const bulkSettings: PluginConfigOperation = async ({
  req, res, kind, adapter, registration, ensureValidPlugin, pluginGate, hydrate,
}) => {
  try {
    const parsed = bulkSettingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid bulk request", errors: parsed.error.errors });
      return;
    }
    const { ids, data, enabled, phases } = parsed.data;
    const uniqueIds = Array.from(new Set(ids));
    const uniquePhases = phases ? Array.from(new Set(phases)) : null;
    const changeSettings = Object.keys(data).length > 0;
    if (!changeSettings && enabled === undefined && !uniquePhases) {
      res.status(400).json({ message: "Nothing to apply: provide settings, an enabled change, phases, or a combination" });
      return;
    }
    const envelopes = await Promise.all(uniqueIds.map(id => storage.pluginConfigs.getWithSubsidiary(id)));
    const found: NonNullable<(typeof envelopes)[number]>[] = [];
    for (const env of envelopes) {
      if (!env || env.config.pluginKind !== kind) {
        res.status(404).json({ message: "One or more configurations were not found" });
        return;
      }
      found.push(env);
    }
    const pluginIds = new Set(found.map(env => env.config.pluginId));
    if (pluginIds.size > 1) {
      res.status(400).json({ message: "All selected configurations must use the same plugin" });
      return;
    }
    const pluginId = found[0].config.pluginId;
    const gate = await pluginGate(registration, pluginId, req);
    if (!gate.ok) { res.status(gate.status).json({ message: gate.message }); return; }
    if (uniquePhases) {
      const conflicts: Array<{ benefit: string; phase: string }> = [];
      const seen = new Set<string>();
      for (const env of found) {
        const policy = eligibilityDimensions(env.subsidiary)?.policy ?? null;
        const benefit = eligibilityDimensions(env.subsidiary)?.benefit ?? null;
        for (const phase of uniquePhases) {
          const key = `${policy}|${benefit}|${phase}`;
          if (seen.has(key)) { conflicts.push({ benefit: String(benefit ?? ""), phase }); continue; }
          seen.add(key);
        }
      }
      if (conflicts.length) {
        res.status(409).json({ message: "Some benefit/phase combinations already have a configuration for this plugin", conflicts });
        return;
      }
    }
    const updates: Array<{ id: string; patch: { data?: Record<string, unknown>; enabled?: boolean } }> = [];
    const subsidiaryRows: Array<{ id: string } & Record<string, unknown>> = [];
    for (const env of found) {
      const patch: { data?: Record<string, unknown>; enabled?: boolean } = {};
      const existingData = (env.config.data as Record<string, unknown>) ?? {};
      if (changeSettings || uniquePhases) {
        const mergedData = { ...(changeSettings ? data : existingData), appliesTo: uniquePhases ?? existingData.appliesTo ?? [] };
        if (!(await ensureValidPlugin(registration, pluginId, mergedData, res))) return;
        patch.data = mergedData;
      }
      if (enabled !== undefined) patch.enabled = enabled;
      updates.push({ id: env.config.id, patch });
      if (uniquePhases) {
        const hydrated = hydrate(adapter, env);
        const { subsidiary } = adapter.toRows({
          ...hydrated, data: patch.data ?? existingData, appliesTo: uniquePhases.join(","),
        });
        if (subsidiary) subsidiaryRows.push({ id: env.config.id, ...subsidiary });
      }
    }
    const updatedCount = await runInTransaction(async () => {
      if (uniquePhases) {
        await storage.pluginConfigs.acquireWriteLock(eligibilityLockKey(pluginId));
        const conflicts = await findPhaseConflicts(kind, pluginId, found.map(env => ({
          policy: eligibilityDimensions(env.subsidiary)?.policy ?? null,
          benefit: eligibilityDimensions(env.subsidiary)?.benefit ?? null,
          phases: uniquePhases,
        })), new Set(uniqueIds));
        if (conflicts.length) throw new PhaseConflictError(conflicts);
      }
      const updated = await storage.pluginConfigs.bulkUpdate(updates);
      for (const row of subsidiaryRows) await storage.pluginConfigs.upsertSubsidiary(kind, row);
      const touchedPolicies = new Set<string>();
      for (const env of found) {
        const policy = eligibilityDimensions(env.subsidiary)?.policy;
        if (policy) touchedPolicies.add(String(policy));
      }
      for (const policy of touchedPolicies) await mergePhaseSplitConfigs(kind, adapter, pluginId, policy);
      return updated.length;
    });
    res.json({ updated: updatedCount });
  } catch (error) {
    if (error instanceof PhaseConflictError) {
      res.status(409).json({
        message: "Some benefit/phase combinations already have a configuration for this plugin", conflicts: error.conflicts,
      });
      return;
    }
    console.error("Failed to bulk-update plugin config settings:", error);
    res.status(500).json({ message: "Failed to bulk-update plugin config settings" });
  }
};
