import {
  WcEndpointPolicyError,
  init_refusals
} from "./chunk-5NW7UXUA.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  listEnvironmentVariables
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/webclient/endpoint-policy.ts
import { domainToASCII } from "node:url";
function invalid(pluginId, reason) {
  throw new WcEndpointPolicyError(pluginId, reason);
}
function normalizeHostPattern(pattern, pluginId) {
  if (typeof pattern !== "string" || pattern !== pattern.trim()) {
    return invalid(pluginId, "host patterns must be nonempty hostname strings");
  }
  const wildcard = pattern.startsWith("*.");
  const raw = wildcard ? pattern.slice(2) : pattern;
  const host = domainToASCII(raw).toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253 || /[/:@?#\\\s*%]/.test(raw) || !host.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    return invalid(pluginId, "use exact hostnames or a leading *. subdomain pattern, not URLs");
  }
  return `${wildcard ? "*." : ""}${host}`;
}
function hostMatches(host, patterns) {
  const normalized = host.toLowerCase().replace(/\.$/, "");
  return patterns.some((pattern) => pattern.startsWith("*.") ? normalized.endsWith(pattern.slice(1)) && normalized !== pattern.slice(2) : normalized === pattern);
}
function resolveVendorDestinationPolicy(pluginId, declaration, isKnownPlugin, raw = getEnvironmentVariable("WEBCLIENT_VENDOR_ALLOWED_HOSTS")) {
  return resolveVendorPolicy(pluginId, declaration, isKnownPlugin, raw);
}
function resolveVendorPolicy(pluginId, declaration, isKnownPlugin, raw) {
  let override;
  if (raw !== void 0) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return invalid(pluginId, "WEBCLIENT_VENDOR_ALLOWED_HOSTS must be a JSON object");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return invalid(pluginId, "WEBCLIENT_VENDOR_ALLOWED_HOSTS must be a JSON object");
    }
    for (const [id, entry] of Object.entries(parsed)) {
      if (!isKnownPlugin(id)) {
        return invalid(pluginId, `WEBCLIENT_VENDOR_ALLOWED_HOSTS names unknown vendor '${id}'`);
      }
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return invalid(pluginId, `WEBCLIENT_VENDOR_ALLOWED_HOSTS entry '${id}' must be an object with allowedHosts and optional allowPrivateAddresses; legacy host arrays are not supported`);
      }
      const value = entry;
      if (Object.keys(value).some((key) => !["allowedHosts", "allowPrivateAddresses"].includes(key)) || !Array.isArray(value.allowedHosts) || value.allowPrivateAddresses !== void 0 && typeof value.allowPrivateAddresses !== "boolean") {
        return invalid(pluginId, `WEBCLIENT_VENDOR_ALLOWED_HOSTS entry '${id}' requires an allowedHosts array and optional boolean allowPrivateAddresses; no other fields are accepted`);
      }
      const normalized = value.allowedHosts.map((host) => normalizeHostPattern(host, id));
      if (id === pluginId) override = {
        allowedHosts: normalized,
        allowPrivateAddresses: value.allowPrivateAddresses === true
      };
    }
  }
  const effective = override?.allowedHosts ?? declaration?.defaultAllowedHosts?.map((host) => normalizeHostPattern(host, pluginId));
  if (declaration?.requiresAllowlist && effective === void 0) {
    return invalid(pluginId, "this vendor requires a destination allowlist but none is configured");
  }
  return {
    allowedHosts: effective,
    allowPrivateAddresses: override?.allowPrivateAddresses ?? false,
    selection: override !== void 0 ? "replacement" : declaration?.defaultAllowedHosts !== void 0 ? "manifest" : "none"
  };
}
function assertVendorDestinationTransport(pluginId, external, httpTransport, policy) {
  if (external && policy.allowedHosts !== void 0 && httpTransport !== "webclient") {
    throw new WcEndpointPolicyError(
      pluginId,
      "this SDK/browser transport cannot enforce an active destination allowlist; operation is unsupported"
    );
  }
}
function describeVendorDestinationPolicy(plugin, isKnownPlugin) {
  const raw = getEnvironmentVariable("WEBCLIENT_VENDOR_ALLOWED_HOSTS");
  const source = listEnvironmentVariables().find(
    (variable) => variable.name === "WEBCLIENT_VENDOR_ALLOWED_HOSTS"
  )?.source ?? null;
  const base = {
    pluginId: plugin.id,
    requiresAllowlist: plugin.endpointPolicy?.requiresAllowlist === true,
    configurationSource: source,
    deploymentLocked: source === "environment"
  };
  const transport = !plugin.service ? "local" : plugin.httpTransport === "webclient" ? "guarded-http" : "unguarded";
  let policy;
  try {
    policy = resolveVendorPolicy(plugin.id, plugin.endpointPolicy, isKnownPlugin, raw);
  } catch (error) {
    if (!(error instanceof WcEndpointPolicyError)) throw error;
    return {
      ...base,
      selection: "invalid",
      status: "invalid",
      effectivePatterns: null,
      allowPrivateAddresses: null,
      transport
    };
  }
  let effectiveTransport = transport;
  try {
    assertVendorDestinationTransport(
      plugin.id,
      Boolean(plugin.service),
      plugin.httpTransport,
      policy
    );
  } catch (error) {
    if (!(error instanceof WcEndpointPolicyError)) throw error;
    effectiveTransport = "unsupported";
  }
  return {
    ...base,
    selection: policy.selection,
    status: policy.allowedHosts === void 0 ? "unrestricted" : policy.allowedHosts.length === 0 ? "deny-all" : "restricted",
    effectivePatterns: policy.allowedHosts ?? null,
    allowPrivateAddresses: policy.allowPrivateAddresses,
    transport: effectiveTransport
  };
}
var init_endpoint_policy = __esm({
  "server/services/webclient/endpoint-policy.ts"() {
    "use strict";
    init_env_registry();
    init_refusals();
  }
});

export {
  hostMatches,
  resolveVendorDestinationPolicy,
  assertVendorDestinationTransport,
  describeVendorDestinationPolicy,
  init_endpoint_policy
};
