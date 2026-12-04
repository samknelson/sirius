import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";

// server/modules/webservices/addressing.ts
init_storage();
function aliasOf(config) {
  const data = config.data ?? {};
  const alias = typeof data.alias === "string" ? data.alias.trim() : "";
  return alias || null;
}
async function resolveConfiguration(configRef) {
  const byId = await storage.pluginConfigs.get(configRef);
  if (byId && byId.pluginKind === "web-service") {
    return { ok: true, config: byId };
  }
  const all = await storage.pluginConfigs.getByKind("web-service");
  const byAlias = all.filter((c) => aliasOf(c) === configRef);
  if (byAlias.length === 1) return { ok: true, config: byAlias[0] };
  if (byAlias.length > 1) return { ok: false, reason: "AMBIGUOUS_ALIAS" };
  return { ok: false, reason: "UNKNOWN_CONFIG" };
}
function addressForConfig(config, allWebServiceConfigs) {
  const alias = aliasOf(config);
  if (!alias) return { value: config.id, isDatabaseId: true, reason: "no-alias" };
  const owners = allWebServiceConfigs.filter((c) => aliasOf(c) === alias);
  if (owners.length > 1) {
    return { value: config.id, isDatabaseId: true, reason: "ambiguous-alias" };
  }
  if (allWebServiceConfigs.some((c) => c.id === alias)) {
    return { value: config.id, isDatabaseId: true, reason: "alias-shadowed-by-id" };
  }
  return { value: alias, isDatabaseId: false, reason: "alias" };
}

export {
  resolveConfiguration,
  addressForConfig
};
