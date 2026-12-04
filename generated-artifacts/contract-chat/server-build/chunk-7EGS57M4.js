import {
  init_registry,
  workerBanPluginRegistry
} from "./chunk-52YWXN6X.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/worker-bans/service.ts
function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function isBanCurrentlyActive(ban) {
  const today = startOfDay(/* @__PURE__ */ new Date());
  const startDay = startOfDay(new Date(ban.startDate));
  if (startDay > today) return false;
  if (!ban.endDate) return true;
  const endDay = startOfDay(new Date(ban.endDate));
  return endDay >= today;
}
async function getBanTypeRow(typeId) {
  const { createUnifiedOptionsStorage } = await import("./unified-options-PYLKBMMH.js");
  const storage = createUnifiedOptionsStorage();
  return storage.get("worker-ban-type", typeId);
}
async function resolveBanType(ban) {
  if (!ban.type) return { id: null, name: null, pluginIds: [] };
  if (ban.type === LEGACY_DISPATCH_TYPE) {
    return { id: null, name: "Dispatch", pluginIds: ["all-dispatch"] };
  }
  const row = await getBanTypeRow(ban.type);
  if (!row) {
    logger.warn("Worker ban references unknown ban type; ban not enforced", {
      service: "worker-ban-service",
      banId: ban.id,
      type: ban.type
    });
    return { id: ban.type, name: null, pluginIds: [] };
  }
  const pluginIds = row.data?.pluginIds;
  return {
    id: row.id,
    name: row.name,
    pluginIds: Array.isArray(pluginIds) ? pluginIds.filter((p) => typeof p === "string") : []
  };
}
function enabledPluginsById() {
  return new Map(workerBanPluginRegistry.listEnabledSync().map((p) => [p.id, p]));
}
async function isBanned(action, workerId, context = {}) {
  const { createWorkerBanStorage } = await import("./worker-bans-6ZEWU5QO.js");
  const bans = await createWorkerBanStorage().getByWorker(workerId);
  const activeBans = bans.filter((b) => isBanCurrentlyActive(b));
  if (activeBans.length === 0) return { banned: false, matches: [] };
  const plugins = enabledPluginsById();
  const matches = [];
  for (const ban of activeBans) {
    const resolved = await resolveBanType(ban);
    for (const pluginId of resolved.pluginIds) {
      const plugin = plugins.get(pluginId);
      if (!plugin) continue;
      if (!plugin.actions.includes(action)) continue;
      if (plugin.matches && !plugin.matches(ban, action, context)) continue;
      matches.push({
        ban,
        banTypeId: resolved.id,
        banTypeName: resolved.name,
        pluginId,
        message: ban.message ?? null
      });
    }
  }
  return { banned: matches.length > 0, matches };
}
async function banIncludesPlugin(ban, pluginId, action) {
  const resolved = await resolveBanType(ban);
  if (!resolved.pluginIds.includes(pluginId)) return false;
  const plugin = enabledPluginsById().get(pluginId);
  return !!plugin && plugin.actions.includes(action);
}
async function banGloballyDenies(ban, action) {
  const resolved = await resolveBanType(ban);
  if (resolved.pluginIds.length === 0) return false;
  const plugins = enabledPluginsById();
  return resolved.pluginIds.some((id) => {
    const plugin = plugins.get(id);
    return !!plugin && !plugin.matches && plugin.actions.includes(action);
  });
}
var LEGACY_DISPATCH_TYPE, DISPATCH_BAN_TYPE_SIRIUS_ID;
var init_service = __esm({
  "server/plugins/worker-bans/service.ts"() {
    "use strict";
    init_logger();
    init_registry();
    LEGACY_DISPATCH_TYPE = "dispatch";
    DISPATCH_BAN_TYPE_SIRIUS_ID = "DISPATCH";
  }
});

export {
  LEGACY_DISPATCH_TYPE,
  DISPATCH_BAN_TYPE_SIRIUS_ID,
  isBanCurrentlyActive,
  resolveBanType,
  isBanned,
  banIncludesPlugin,
  banGloballyDenies,
  init_service
};
