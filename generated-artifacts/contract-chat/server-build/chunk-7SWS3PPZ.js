import {
  PluginRegistry,
  init_registry as init_registry2
} from "./chunk-ZCCRDS4B.js";
import {
  getWcRequest,
  init_registry,
  registerWcRequest
} from "./chunk-ETPTI6OW.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/types.ts
function canonicalizeWcVendorOperationName(name) {
  return WC_VENDOR_OPERATION_CATALOG[name] ?? name;
}
function isCanonicalWcVendorOperationName(name) {
  return name === "service.test-connection" || /^(?:[a-z][a-z0-9_-]*\.)+[a-z][a-z0-9_-]*$/.test(name);
}
var WC_VENDOR_OPERATION_CATALOG;
var init_types = __esm({
  "server/plugins/wc-vendors/types.ts"() {
    "use strict";
    WC_VENDOR_OPERATION_CATALOG = {
      "test-connection": "service.test-connection",
      "test-email-connection": "service.test-connection",
      ping: "service.test-connection",
      "create-customer": "payments.customer.create",
      "retrieve-customer": "payments.customer.retrieve",
      "get-customer-details": "payments.customer.details",
      "create-setup-session": "payments.setup-session.create",
      "attach-method": "payments.payment-method.attach",
      "get-method-summary": "payments.payment-method.summary",
      "get-method-details": "payments.payment-method.details",
      "detach-method": "payments.payment-method.detach",
      "send-email": "communications.email.send",
      "validate-email": "communications.email.validate",
      "get-email-configuration": "communications.email.configuration.read",
      "get-default-from": "communications.email.sender.default",
      "validate-phone": "communications.phone.validate",
      "phone-lookup": "communications.phone.validate",
      "send-sms": "communications.sms.send",
      "read-configuration": "communications.sms.configuration.read",
      "list-phone-numbers": "communications.phone.list",
      "send-letter": "communications.postal.send",
      "address-verification": "communications.postal.address.verify",
      "verify-address": "communications.postal.address.verify",
      "letter-status": "communications.postal.letter.status",
      "cancel-letter": "communications.postal.letter.cancel",
      "list-templates": "communications.postal.template.list",
      "get-default-return-address": "communications.postal.return-address.default",
      geocode: "geography.address.geocode",
      "lookup-legislators": "civic.legislator.lookup",
      "district-lookup": "civic.district.lookup",
      login: "sitespecific.btu.cardcheck.login",
      "fetch-cardcheck": "sitespecific.btu.cardcheck.fetch",
      "authorize-bearer": "sitespecific.freeman.authorization.bearer",
      "sitespecific.freeman.edls_migrate": "sitespecific.freeman.edls.migrate",
      sirius_freeman_rawdata: "sitespecific.freeman.edls.migrate",
      sirius_service_ping: "sitespecific.t631.service.ping",
      sirius_edls_server_worker_list: "sitespecific.t631.worker.list",
      sirius_dispatch_group_search: "sitespecific.t631.dispatch-group.search",
      sirius_dispatch_facility_dropdown: "sitespecific.t631.facility.list",
      sirius_edls_server_tos_list: "sitespecific.t631.tos.list",
      sirius_teamsters631_switch_authenticate: "sitespecific.t631.server_switch.authenticate"
    };
  }
});

// server/services/webclient/uncached.ts
function vendorRequestKey(args) {
  return `${args.configId}:${canonicalJson(args.args)}`;
}
function canonicalJson(value) {
  if (value === void 0) return "";
  return JSON.stringify(
    value,
    (_key, inner) => inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(
      Object.entries(inner).sort(
        ([a], [b]) => a < b ? -1 : a > b ? 1 : 0
      )
    ) : inner
  ) ?? "";
}
function registerUncachedWcVendorRequest(entry) {
  registerWcRequest({
    service: entry.service,
    requestType: entry.requestType,
    operation: entry.operation,
    cached: false,
    needsWritableDatabase: entry.needsWritableDatabase,
    freshFor: 0,
    failureRememberedFor: 0,
    requestKey: vendorRequestKey
  });
}
var init_uncached = __esm({
  "server/services/webclient/uncached.ts"() {
    "use strict";
    init_registry();
  }
});

// server/plugins/wc-vendors/registry.ts
function redactConnectionText(value, credential) {
  let redacted = value;
  if (credential?.trim()) {
    redacted = redacted.split(credential).join("[redacted]");
  }
  return redacted;
}
function normalizeWcConnectionTestResult(value, credential) {
  if (!value || typeof value !== "object") {
    return {
      status: "unsupported",
      error: { message: "The provider returned no connection-test result." }
    };
  }
  const raw = value;
  const rawError = typeof raw.error === "string" ? { message: raw.error } : raw.error && typeof raw.error === "object" ? raw.error : void 0;
  const error = rawError ? {
    message: redactConnectionText(
      typeof rawError.message === "string" ? rawError.message : "The provider connection test failed.",
      credential
    ),
    ...typeof rawError.type === "string" ? { type: redactConnectionText(rawError.type, credential) } : {},
    ...typeof rawError.code === "string" ? { code: redactConnectionText(rawError.code, credential) } : {}
  } : void 0;
  let status;
  if (raw.status === "connected" || raw.status === "misconfigured" || raw.status === "unreachable" || raw.status === "unsupported") {
    status = raw.status;
  } else if (raw.unsupported) {
    status = "unsupported";
  } else if (raw.connected === true) {
    status = "connected";
  } else if (raw.success === true) {
    status = "connected";
  } else if (error) {
    status = /credential|config|key|secret|token|auth/i.test(error.message) ? "misconfigured" : "unreachable";
  } else {
    status = "unsupported";
  }
  return {
    status,
    ...raw.account && typeof raw.account === "object" && typeof raw.account.id === "string" ? {
      account: {
        id: redactConnectionText(raw.account.id, credential),
        ...typeof raw.account.email === "string" ? { email: redactConnectionText(raw.account.email, credential) } : {},
        ...typeof raw.account.country === "string" ? { country: redactConnectionText(raw.account.country, credential) } : {},
        ...typeof raw.account.defaultCurrency === "string" ? { defaultCurrency: redactConnectionText(raw.account.defaultCurrency, credential) } : {},
        ...typeof raw.account.type === "string" ? { type: redactConnectionText(raw.account.type, credential) } : {},
        ...Array.isArray(raw.account.capabilities) ? {
          capabilities: raw.account.capabilities.flatMap(
            (capability) => capability && typeof capability === "object" && typeof capability.label === "string" && typeof capability.enabled === "boolean" ? [{
              label: redactConnectionText(capability.label, credential),
              enabled: capability.enabled
            }] : []
          )
        } : {}
      }
    } : {},
    ...Array.isArray(raw.balances) ? {
      balances: raw.balances.flatMap(
        (balance) => balance && typeof balance === "object" && typeof balance.label === "string" && typeof balance.amount === "number" && typeof balance.currency === "string" ? [{
          label: redactConnectionText(balance.label, credential),
          amount: balance.amount,
          currency: redactConnectionText(balance.currency, credential)
        }] : []
      )
    } : {},
    ...raw.testMode !== void 0 ? { testMode: raw.testMode } : {},
    ...error ? { error } : {}
  };
}
function getWcVendorOperationManifest(plugin) {
  return Object.entries(plugin.operations).flatMap(
    ([id, operation]) => operation ? [{
      id,
      description: operation.description,
      needsWritableDatabase: operation.needsWritableDatabase,
      externalSideEffect: operation.externalSideEffect,
      cacheMode: operation.cacheMode,
      ...operation.manualRun ? { manualRun: operation.manualRun } : {}
    }] : []
  );
}
function handlerKey(pluginId, operation) {
  return `${pluginId}:${operation}`;
}
function getWcVendorHandler(pluginId, operation) {
  return handlers.get(handlerKey(pluginId, operation));
}
function registerWcVendorPlugin(plugin) {
  const service = plugin.service;
  if (wcVendorRegistry.has(plugin.id)) {
    throw new Error(`WC vendor plugin '${plugin.id}' is already registered.`);
  }
  if (!Object.prototype.hasOwnProperty.call(plugin.operations, "service.test-connection") || !plugin.operations["service.test-connection"]) {
    throw new Error(
      `WC vendor plugin '${plugin.id}' must declare required operation 'service.test-connection'.`
    );
  }
  const operations = {};
  const frameworkOperations = [];
  for (const [requestType, declared] of Object.entries(plugin.operations)) {
    if (!declared) continue;
    if (!isCanonicalWcVendorOperationName(requestType)) {
      throw new Error(
        `WC vendor plugin '${plugin.id}' declares malformed operation '${requestType}'. Operation ids must be canonical lowercase dotted names.`
      );
    }
    if (requestType === "service.test-connection" && (declared.needsWritableDatabase || declared.cache?.mode === "cached" || declared.externalSideEffect === true)) {
      throw new Error(
        `WC vendor plugin '${plugin.id}' connection test must be uncached, read-only, and side-effect free.`
      );
    }
    if (requestType === "service.test-connection" && declared.cache?.mode === "cached") {
      throw new Error("service.test-connection must be uncached");
    }
    const cacheMode = declared.cache?.mode ?? "uncached";
    const cached = declared.cache?.mode === "cached" ? declared.cache : void 0;
    if (cacheMode === "cached" && !service) {
      throw new Error(
        `WC vendor plugin '${plugin.id}' declares cached operation '${requestType}' without an outside service. Cached operations require a registered webclient service.`
      );
    }
    frameworkOperations.push({
      requestType,
      description: declared.description,
      needsWritableDatabase: declared.needsWritableDatabase,
      cacheMode,
      freshFor: cached?.freshFor ?? 0,
      failureRememberedFor: cached?.failureRememberedFor ?? 0,
      ...cached ? {
        requestKey: ({ args }) => cached.requestKey(args)
      } : {}
    });
    operations[requestType] = {
      description: declared.description,
      needsWritableDatabase: declared.needsWritableDatabase,
      externalSideEffect: declared.externalSideEffect ?? requestType !== "service.test-connection",
      cacheMode,
      ...declared.manualRun ? { manualRun: declared.manualRun } : {}
    };
  }
  if (service) {
    for (const frameworkOperation of frameworkOperations) {
      const existing = getWcRequest(service, frameworkOperation.requestType);
      if (!existing) continue;
      const shareableConnectionTest = frameworkOperation.requestType === "service.test-connection" && existing.operation === frameworkOperation.description && existing.cached === false && existing.needsWritableDatabase === frameworkOperation.needsWritableDatabase && existing.freshFor === frameworkOperation.freshFor && existing.failureRememberedFor === frameworkOperation.failureRememberedFor;
      if (!shareableConnectionTest) {
        throw new Error(
          `Web client request "${service}:${frameworkOperation.requestType}" is already registered with conflicting metadata.`
        );
      }
    }
  }
  for (const frameworkOperation of frameworkOperations) {
    if (!service) continue;
    const existing = getWcRequest(service, frameworkOperation.requestType);
    if (existing && frameworkOperation.requestType === "service.test-connection") {
      continue;
    }
    if (frameworkOperation.cacheMode === "cached") {
      registerWcRequest({
        service,
        requestType: frameworkOperation.requestType,
        operation: frameworkOperation.description,
        cached: true,
        needsWritableDatabase: frameworkOperation.needsWritableDatabase,
        freshFor: frameworkOperation.freshFor,
        failureRememberedFor: frameworkOperation.failureRememberedFor,
        requestKey: frameworkOperation.requestKey
      });
    } else {
      registerUncachedWcVendorRequest({
        service,
        requestType: frameworkOperation.requestType,
        operation: frameworkOperation.description,
        needsWritableDatabase: frameworkOperation.needsWritableDatabase
      });
    }
  }
  const { operations: _declared, ...metadata } = plugin;
  wcVendorRegistry.register({
    ...metadata,
    operations
  });
  for (const [requestType, declared] of Object.entries(plugin.operations)) {
    if (!declared) continue;
    const handler = declared.run.bind(declared);
    handlers.set(
      handlerKey(plugin.id, requestType),
      requestType === "service.test-connection" ? (async (ctx, args) => normalizeWcConnectionTestResult(
        await handler(ctx, args),
        ctx.credential?.value
      )) : handler
    );
  }
}
function getWcVendorPlugin(id) {
  return wcVendorRegistry.get(id);
}
var wcVendorRegistry, handlers;
var init_registry3 = __esm({
  "server/plugins/wc-vendors/registry.ts"() {
    "use strict";
    init_registry2();
    init_uncached();
    init_registry();
    init_types();
    wcVendorRegistry = new PluginRegistry({
      kind: "wc-vendors",
      getMetadata: (p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        requiredComponent: p.requiredComponent,
        requiredPolicy: p.requiredPolicy,
        hidden: p.hidden
      }),
      toManifestEntry: (p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        requiredComponent: p.requiredComponent,
        addComponentId: p.addComponentId,
        credential: p.credential,
        endpointPolicy: p.endpointPolicy,
        operations: getWcVendorOperationManifest(p)
      })
    });
    handlers = /* @__PURE__ */ new Map();
  }
});

export {
  WC_VENDOR_OPERATION_CATALOG,
  canonicalizeWcVendorOperationName,
  init_types,
  normalizeWcConnectionTestResult,
  getWcVendorOperationManifest,
  wcVendorRegistry,
  getWcVendorHandler,
  registerWcVendorPlugin,
  getWcVendorPlugin,
  init_registry3 as init_registry
};
