import {
  assertVendorDestinationTransport,
  hostMatches,
  init_endpoint_policy,
  resolveVendorDestinationPolicy
} from "./chunk-W2IOWHGF.js";
import {
  getWcVendorHandler,
  getWcVendorPlugin,
  init_registry,
  wcVendorRegistry
} from "./chunk-7SWS3PPZ.js";
import {
  init_gating,
  isPluginComponentEnabledAsync
} from "./chunk-ZCCRDS4B.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_wc_cache,
  wcCacheStorage
} from "./chunk-ETPTI6OW.js";
import {
  WcEndpointPolicyError,
  WcVendorError,
  WcVendorNoAssignedOperationError,
  WcVendorRequestError,
  init_errors,
  init_refusals,
  isWcEndpointPolicyError,
  isWcRateLimitError,
  notRecordableReason
} from "./chunk-5NW7UXUA.js";
import {
  assertExternalServiceAllowed,
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  registerEnvironmentVariable
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/webclient/vendor-http.ts
import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { request as httpsRequest } from "node:https";
function addressRules(ranges, family) {
  return ranges.map(([address, prefix, reason]) => {
    const block = new BlockList();
    block.addSubnet(address, prefix, family);
    return { block, reason: `${reason} (${address}/${prefix})` };
  });
}
function vendorAddressRejection(address, allowPrivateAddresses = false) {
  const family = isIP(address);
  if (family === 4) {
    if (address === "168.63.129.16") return "cloud infrastructure/metadata";
    return v4Rules.find(({ block, reason }) => block.check(address, "ipv4") && !(allowPrivateAddresses && reason.startsWith("private ")))?.reason;
  }
  if (family !== 6) return "invalid IP address";
  if (mappedV6.check(address, "ipv6")) return "IPv4-mapped IPv6";
  if (metadataV6.check(address, "ipv6")) return "cloud metadata";
  if (allowPrivateAddresses && privateV6.check(address, "ipv6")) return void 0;
  if (!globalV6.check(address, "ipv6")) return "outside global IPv6 unicast (2000::/3)";
  return v6Rules.find(({ block }) => block.check(address, "ipv6"))?.reason;
}
function validateVendorUrl(pluginId, input, policy) {
  const refuse = (reason) => {
    throw new WcEndpointPolicyError(pluginId, reason);
  };
  let url;
  try {
    url = new URL(input);
  } catch {
    return refuse("invalid absolute URL");
  }
  if (url.protocol !== "https:" || url.port && url.port !== "443") {
    return refuse("only HTTPS on port 443 is permitted");
  }
  if (url.username || url.password) return refuse("URL userinfo is not permitted");
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (policy.allowedHosts !== void 0 && !hostMatches(host, policy.allowedHosts)) {
    return refuse(`host '${host}' is not allowed`);
  }
  if (isIP(host) && vendorAddressRejection(host, policy.allowPrivateAddresses)) {
    return refuse(`host '${host}' is not a permitted address`);
  }
  return url;
}
function publicVendorLookup(pluginId, resolve = (host) => dnsLookup(host, { all: true, verbatim: true }), allowPrivateAddresses = false) {
  return (host, options, callback) => {
    void resolve(host).then((addresses) => {
      let rejected = 0;
      const details = [];
      for (const { address } of addresses) {
        const reason = vendorAddressRejection(address, allowPrivateAddresses);
        if (reason === void 0) continue;
        rejected++;
        if (details.length < 8) details.push(`${isIP(address) ? address.split("%", 1)[0].slice(0, 64) : "[invalid address]"}: ${reason}`);
      }
      if (!addresses.length || rejected) {
        const summary = addresses.length ? `rejected ${rejected}/${addresses.length} answers [${details.join("; ")}]${rejected > details.length ? `; ${rejected - details.length} more rejected answers omitted` : ""}` : "no address answers";
        callback(new WcEndpointPolicyError(pluginId, `host '${host}' did not resolve exclusively to ${allowPrivateAddresses ? "permitted public/private" : "public"} addresses: ${summary}`), "", 4);
        return;
      }
      if (options.all) callback(null, [...addresses]);
      else callback(null, addresses[0].address, addresses[0].family);
    }, (error) => {
      const code = error && typeof error === "object" && "code" in error ? error.code : void 0;
      const safeCode = typeof code === "string" && ["ENOTFOUND", "ENODATA", "EAI_AGAIN", "EAI_FAIL", "ETIMEOUT", "ESERVFAIL", "ECONNREFUSED"].includes(code) ? ` (${code})` : "";
      callback(new WcEndpointPolicyError(pluginId, `DNS resolution failed for host '${host}'${safeCode}`), "", 4);
    });
  };
}
function createVendorHttp(pluginId, destinationPolicy) {
  let refusal;
  const remember = (error) => {
    refusal ??= error;
    throw error;
  };
  return {
    throwIfRefused() {
      if (refusal) throw refusal;
    },
    async fetch(input, init = {}) {
      try {
        const policy = destinationPolicy();
        const url = validateVendorUrl(pluginId, input, policy);
        const headers = new Headers(init.headers);
        if (headers.has("host")) throw new WcEndpointPolicyError(pluginId, "a custom Host header is not permitted");
        const method = (init.method ?? "GET").toUpperCase();
        if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(method)) {
          throw new WcEndpointPolicyError(pluginId, "unsupported HTTP method");
        }
        const body = init.body;
        if (body !== void 0 && body !== null && typeof body !== "string" && !(body instanceof URLSearchParams) && !(body instanceof Uint8Array)) {
          throw new WcEndpointPolicyError(pluginId, "unsupported HTTP request body");
        }
        const timeoutMs = init.timeoutMs ?? 3e4;
        if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 18e4) {
          throw new Error("Vendor timeout must be between 1 and 180000 milliseconds");
        }
        const deadline = AbortSignal.timeout(timeoutMs);
        const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
        return await new Promise(function executeVendorHttps(resolve, reject) {
          const req = httpsRequest(url, {
            method,
            headers: Object.fromEntries(headers),
            agent: false,
            lookup: publicVendorLookup(pluginId, void 0, policy.allowPrivateAddresses),
            rejectUnauthorized: true,
            signal
          }, (res) => {
            res.on("error", reject);
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400) {
              reject(new WcEndpointPolicyError(pluginId, `host '${url.hostname}' returned a redirect`));
              res.destroy();
              return;
            }
            const responseHeaders = new Headers();
            for (let i = 0; i < res.rawHeaders.length; i += 2) {
              responseHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
            }
            const chunks = [];
            let bytes = 0;
            res.on("data", (chunk) => {
              bytes += chunk.length;
              if (bytes > 32 * 1024 * 1024) {
                res.destroy(new Error("Vendor response exceeded 32 MiB"));
              } else chunks.push(chunk);
            });
            res.on("end", () => {
              try {
                const status = res.statusCode ?? 502;
                resolve(new Response([204, 205, 304].includes(status) || method === "HEAD" ? null : Buffer.concat(chunks), { status, headers: responseHeaders }));
              } catch {
                reject(new Error("Invalid vendor HTTP response"));
              }
            });
          });
          req.on("error", reject);
          req.end(body instanceof URLSearchParams ? body.toString() : body);
        });
      } catch (error) {
        if (error instanceof WcEndpointPolicyError) return remember(error);
        throw new Error(`Vendor '${pluginId}' HTTPS request failed`);
      }
    }
  };
}
var blockedV4, globalV6, blockedV6, v4Rules, v6Rules, mappedV6, privateV6, metadataV6;
var init_vendor_http = __esm({
  "server/services/webclient/vendor-http.ts"() {
    "use strict";
    init_endpoint_policy();
    init_refusals();
    blockedV4 = [
      ["0.0.0.0", 8, "unspecified/this-network"],
      ["10.0.0.0", 8, "private"],
      ["100.64.0.0", 10, "shared/CGNAT"],
      ["127.0.0.0", 8, "loopback"],
      ["169.254.0.0", 16, "link-local/metadata"],
      ["172.16.0.0", 12, "private"],
      ["192.0.0.0", 24, "special-use"],
      ["192.0.2.0", 24, "documentation"],
      ["192.88.99.0", 24, "deprecated relay"],
      ["192.168.0.0", 16, "private"],
      ["198.18.0.0", 15, "benchmarking"],
      ["198.51.100.0", 24, "documentation"],
      ["203.0.113.0", 24, "documentation"],
      ["224.0.0.0", 4, "multicast"],
      ["240.0.0.0", 4, "reserved/broadcast"]
    ];
    globalV6 = new BlockList();
    globalV6.addSubnet("2000::", 3, "ipv6");
    blockedV6 = [
      ["2001::", 23, "special-use"],
      ["2001:db8::", 32, "documentation"],
      ["2002::", 16, "6to4"],
      ["3fff::", 20, "documentation"],
      ["3ffe::", 16, "retired 6bone"]
    ];
    v4Rules = addressRules(blockedV4, "ipv4");
    v6Rules = addressRules(blockedV6, "ipv6");
    mappedV6 = new BlockList();
    mappedV6.addSubnet("::ffff:0:0", 96, "ipv6");
    privateV6 = new BlockList();
    privateV6.addSubnet("fc00::", 7, "ipv6");
    metadataV6 = new BlockList();
    metadataV6.addAddress("fd00:ec2::254", "ipv6");
    metadataV6.addAddress("fd20:ce::254", "ipv6");
  }
});

// server/services/webclient/wc-vendor-context.ts
async function resolveWcVendor(gatewayConfigId) {
  const config = await storage.pluginConfigs.get(gatewayConfigId);
  if (!config || config.pluginKind !== "wc-vendors") {
    throw new WcVendorResolutionError(404, "Vendor configuration not found");
  }
  if (!config.enabled) {
    throw new WcVendorResolutionError(409, "Vendor configuration is disabled");
  }
  const plugin = getWcVendorPlugin(config.pluginId);
  if (!plugin) {
    throw new WcVendorResolutionError(
      404,
      `No vendor plugin registered for '${config.pluginId}'`
    );
  }
  if (!await isPluginComponentEnabledAsync(plugin)) {
    throw new WcVendorResolutionError(
      403,
      `Component '${plugin.requiredComponent}' not enabled`
    );
  }
  const data = config.data ?? {};
  const http = createVendorHttp(plugin.id, () => resolveVendorDestinationPolicy(
    plugin.id,
    plugin.endpointPolicy,
    (id) => wcVendorRegistry.has(id)
  ));
  const requirement = plugin.credential.secretName;
  const secretName = typeof data.secretName === "string" ? data.secretName.trim() : "";
  if (!secretName && requirement === "required") {
    throw new WcVendorResolutionError(
      503,
      "Vendor configuration does not name a credential secret"
    );
  }
  if (!secretName || requirement === "none") {
    return {
      config,
      plugin,
      context: { credential: { value: "" }, config, http }
    };
  }
  registerEnvironmentVariable({
    name: secretName,
    description: `Vendor credential secret named by config '${config.siriusId ?? config.id}'.`,
    secret: true,
    category: "webclient",
    changeTakesEffect: "immediate"
  });
  const credentialValue = getEnvironmentVariable(secretName);
  if (!credentialValue && requirement === "required") {
    throw new WcVendorResolutionError(
      503,
      `Vendor credential secret '${secretName}' is not set`
    );
  }
  return {
    config,
    plugin,
    context: {
      credential: { secretName, value: credentialValue ?? "" },
      config,
      http
    }
  };
}
async function resolveDefaultWcVendor(pluginId) {
  const enabled = (await storage.pluginConfigs.getByKindAndPlugin("wc-vendors", pluginId)).filter((config) => config.enabled);
  if (enabled.length === 0) throw new WcVendorNoDefaultError(pluginId);
  if (enabled.length > 1) {
    throw new WcVendorAmbiguousDefaultError(
      pluginId,
      enabled.map((config) => config.id)
    );
  }
  return resolveWcVendor(enabled[0].id);
}
function hasAssignedOperation(config, operation) {
  const data = config.data && typeof config.data === "object" ? config.data : {};
  return Array.isArray(data.operations) && data.operations.some((assigned) => assigned === operation);
}
function hasDeclaredAssignedOperation(config, operation) {
  return hasAssignedOperation(config, operation) && Boolean(getWcVendorPlugin(config.pluginId)?.operations[operation]);
}
async function keepComponentEnabledConfigs(configs) {
  const enabled = await Promise.all(
    configs.map(async (config) => {
      const plugin = getWcVendorPlugin(config.pluginId);
      return plugin && await isPluginComponentEnabledAsync(plugin) ? config : void 0;
    })
  );
  return enabled.filter((config) => Boolean(config));
}
async function resolveAnyWcVendor(operation) {
  const configs = (await storage.pluginConfigs.getByKind("wc-vendors")).filter((config) => config.enabled);
  const assigned = configs.filter(
    (config) => hasDeclaredAssignedOperation(config, operation)
  );
  const candidates = await keepComponentEnabledConfigs(assigned);
  if (candidates.length === 0) {
    if (assigned.length === 1) return resolveWcVendor(assigned[0].id);
    throw new WcVendorNoAssignedOperationError(operation);
  }
  if (candidates.length > 1) {
    throw new WcVendorRequestError(
      409,
      `Multiple enabled webclient vendor configurations are assigned to '${operation}' (${candidates.map((config) => config.id).join(", ")}); assign only one or select a connection explicitly.`
    );
  }
  return resolveWcVendor(candidates[0].id);
}
function resolveTarget(target, operation) {
  if ("configId" in target) {
    return resolveWcVendor(target.configId);
  }
  if ("pluginId" in target) {
    return resolveDefaultWcVendor(target.pluginId);
  }
  return resolveAnyWcVendor(operation);
}
async function describeWcVendor(target, operation) {
  if ("any" in target && !operation) {
    throw new WcVendorRequestError(
      400,
      "An operation is required when describing an any webclient vendor target."
    );
  }
  const { config, plugin } = await resolveTarget(target, operation);
  return {
    configId: config.id,
    configName: config.name ?? null,
    pluginId: plugin.id,
    pluginName: plugin.name,
    requiredComponent: plugin.requiredComponent,
    addComponentId: plugin.addComponentId,
    operations: Object.keys(plugin.operations)
  };
}
function requireRegisteredPlugin(pluginId) {
  const plugin = getWcVendorPlugin(pluginId);
  if (!plugin) {
    throw new WcVendorResolutionError(
      404,
      `No vendor plugin registered for '${pluginId}'`
    );
  }
  return plugin;
}
function requireOperation(plugin, name) {
  const declaration = plugin.operations[name];
  if (!declaration) {
    throw new WcVendorRequestError(
      501,
      `Vendor '${plugin.name}' does not support '${name}'`
    );
  }
  return declaration;
}
async function getWcVendorOperationAvailability(operation) {
  const configs = (await storage.pluginConfigs.getByKind("wc-vendors")).filter((config) => config.enabled);
  const assigned = configs.filter(
    (config) => hasDeclaredAssignedOperation(config, operation)
  );
  const candidates = await keepComponentEnabledConfigs(assigned);
  if (candidates.length === 1) return "available";
  if (candidates.length > 1) return "ambiguous";
  return assigned.length ? "component-disabled" : "unassigned";
}
async function hasWcVendorOperation(operation) {
  return await getWcVendorOperationAvailability(operation) === "available";
}
function refuseDuringMaintenance(plugin, declaration) {
  if (plugin.service) {
    assertExternalServiceAllowed(plugin.service, declaration.description);
  }
}
function willReachTheFarEnd(mode) {
  return mode !== "local" && mode !== "cached-only";
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
async function runWcVendorRequest(options, transport) {
  const { vendor, operation: name, args } = options;
  const calling = willReachTheFarEnd(options.mode);
  if (vendor.pluginId !== void 0) {
    const known = requireRegisteredPlugin(vendor.pluginId);
    const declared = requireOperation(known, name);
    if (calling && declared.cacheMode === "uncached") {
      refuseDuringMaintenance(known, declared);
    }
  }
  const resolved = await resolveTarget(vendor, name);
  const declaration = requireOperation(resolved.plugin, name);
  const handler = getWcVendorHandler(resolved.plugin.id, name);
  if (!handler) {
    throw new WcVendorRequestError(
      501,
      `Vendor '${resolved.plugin.name}' declares '${name}' but registered no handler for it`
    );
  }
  const run = async () => {
    try {
      const allowed = resolveVendorDestinationPolicy(
        resolved.plugin.id,
        resolved.plugin.endpointPolicy,
        (id) => wcVendorRegistry.has(id)
      );
      assertVendorDestinationTransport(
        resolved.plugin.id,
        Boolean(resolved.plugin.service),
        resolved.plugin.httpTransport,
        allowed
      );
      try {
        return await handler(resolved.context, args);
      } finally {
        resolved.context.http.throwIfRefused();
      }
    } catch (error) {
      if (isWcEndpointPolicyError(error)) logger.warn(error.message, {
        service: "webclient",
        pluginId: resolved.plugin.id,
        code: error.code
      });
      throw error;
    }
  };
  if (!resolved.plugin.service) {
    if (!calling) return { source: "none", fresh: false };
    if (declaration.needsWritableDatabase && !await wcCacheStorage.canStore()) {
      return {
        source: "none",
        fresh: false,
        error: notRecordableReason(resolved.plugin.name, declaration.description)
      };
    }
    try {
      return {
        source: "network",
        outcome: "success",
        fresh: true,
        value: await run(),
        fetchedAt: /* @__PURE__ */ new Date()
      };
    } catch (thrown) {
      if (isMaintenanceModeError(thrown) || isWcRateLimitError(thrown) || isWcEndpointPolicyError(thrown)) throw thrown;
      return {
        source: "network",
        outcome: "failure",
        fresh: false,
        error: errorMessage(thrown),
        cause: thrown
      };
    }
  }
  let providerFailed = false;
  let providerError;
  const result = await transport({
    service: resolved.plugin.service,
    requestType: name,
    configurationId: resolved.config.id,
    vendorId: resolved.plugin.id,
    args: { configId: resolved.config.id, args },
    mode: options.mode,
    fetch: async () => {
      try {
        const answer = await run();
        if (declaration.cacheMode === "cached") {
          if (!answer || typeof answer !== "object" || typeof answer.answered !== "boolean") {
            throw new Error(
              `Cached vendor operation '${name}' returned no answer envelope`
            );
          }
          return answer;
        }
        return { answered: true, value: answer };
      } catch (thrown) {
        if (isMaintenanceModeError(thrown) || isWcRateLimitError(thrown) || isWcEndpointPolicyError(thrown)) throw thrown;
        providerFailed = true;
        providerError = thrown;
        return { answered: false, error: errorMessage(thrown) };
      }
    }
  });
  return providerFailed ? { ...result, cause: providerError } : result;
}
var WcVendorResolutionError, WcVendorNoDefaultError, WcVendorAmbiguousDefaultError;
var init_wc_vendor_context = __esm({
  "server/services/webclient/wc-vendor-context.ts"() {
    init_storage();
    init_registry();
    init_env_registry();
    init_errors();
    init_maintenance_flag();
    init_wc_cache();
    init_refusals();
    init_endpoint_policy();
    init_vendor_http();
    init_logger();
    init_gating();
    WcVendorResolutionError = class extends WcVendorError {
      constructor(status, message) {
        super(status, message);
        this.name = "WcVendorResolutionError";
      }
    };
    WcVendorNoDefaultError = class extends WcVendorResolutionError {
      constructor(pluginId) {
        super(
          503,
          `No enabled '${pluginId}' connection is configured. Add one on the webclient vendors page.`
        );
        this.pluginId = pluginId;
        this.name = "WcVendorNoDefaultError";
      }
    };
    WcVendorAmbiguousDefaultError = class extends WcVendorResolutionError {
      constructor(pluginId, configIds) {
        super(
          409,
          `This site has ${configIds.length} enabled '${pluginId}' connections, so there is no single default to use. Leave exactly one enabled, or name the connection explicitly.`
        );
        this.pluginId = pluginId;
        this.configIds = configIds;
        this.name = "WcVendorAmbiguousDefaultError";
      }
    };
  }
});

export {
  WcVendorResolutionError,
  WcVendorNoDefaultError,
  WcVendorAmbiguousDefaultError,
  describeWcVendor,
  getWcVendorOperationAvailability,
  hasWcVendorOperation,
  runWcVendorRequest,
  init_wc_vendor_context
};
