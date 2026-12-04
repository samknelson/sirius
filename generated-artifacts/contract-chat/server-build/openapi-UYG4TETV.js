import {
  addressForConfig
} from "./chunk-4GEGHAPN.js";
import "./chunk-MOYFVEZU.js";
import "./chunk-B74GEMEW.js";
import {
  webServiceRegistry
} from "./chunk-QPM34KYR.js";
import {
  getPublicBaseUrl,
  init_url_builder
} from "./chunk-CQURKYEQ.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  WEB_SERVICE_BASE_PATH,
  init_base_path
} from "./chunk-3N7H2GS5.js";
import "./chunk-PQGL4OB5.js";
import {
  isPluginComponentEnabledAsync
} from "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/modules/webservices/openapi.ts
init_storage();
init_core();
init_url_builder();
init_base_path();
var BODY_METHODS = ["POST", "PUT", "PATCH"];
var SECURITY_SCHEMES = {
  wsClientId: {
    type: "apiKey",
    in: "header",
    name: "X-WS-Client-ID",
    description: "Client ID. Sent with the client secret, or with a Freeman bearer for a Freeman-authorized client."
  },
  wsClientSecret: {
    type: "apiKey",
    in: "header",
    name: "X-WS-Client-Secret",
    description: "Client secret. Sent together with X-WS-Client-ID."
  },
  wsBasicAuth: {
    type: "http",
    scheme: "basic",
    description: "HTTP Basic authentication, using the client ID as the username and the client secret as the password."
  },
  freemanBearerAuth: {
    type: "http",
    scheme: "bearer",
    description: "Freeman bearer token. Sent together with X-WS-Client-ID; no client secret is checked."
  }
};
var SECURITY_REQUIREMENTS = [
  { wsClientId: [], wsClientSecret: [] },
  { wsBasicAuth: [] }
];
var FREEMAN_AUTHORIZATION_CONFIG_KEY = "freemanBearerAuthorizationConfigId";
function usesFreemanBearerAuthorization(client) {
  const value = client.data?.[FREEMAN_AUTHORIZATION_CONFIG_KEY];
  return typeof value === "string" && value.trim().length > 0;
}
function labelOf(config, address) {
  const name = config.name?.trim();
  return name || address.value;
}
function operationIdFor(address, operation, method) {
  const slug = `${address}_${operation}_${method}`.replace(/[^A-Za-z0-9_]/g, "_");
  return slug.replace(/_+/g, "_");
}
async function callableServices(clientId) {
  const grants = await storage.wsClientGrants.getByClient(clientId);
  if (grants.length === 0) return [];
  const configs = await storage.pluginConfigs.getByKind("web-service");
  const byId = new Map(configs.map((c) => [c.id, c]));
  const services = [];
  for (const grant of grants) {
    const config = byId.get(grant.configId);
    if (!config || !config.enabled) continue;
    const plugin = webServiceRegistry.get(config.pluginId);
    if (!plugin) continue;
    if (!await isPluginComponentEnabledAsync(webServiceRegistry.getMetadata(plugin))) continue;
    services.push({ config, plugin, address: addressForConfig(config, configs) });
  }
  return services.sort(
    (a, b) => labelOf(a.config, a.address).localeCompare(labelOf(b.config, b.address))
  );
}
var ADDRESS_NOTES = {
  alias: null,
  "no-alias": "This service has no alias, so it is addressed by a configuration id that exists only in this environment.",
  "ambiguous-alias": "This service's alias names more than one configuration, which this installation refuses to resolve, so it is addressed by a configuration id that exists only in this environment.",
  "alias-shadowed-by-id": "This service's alias is spelled the same as another configuration's id, and ids are matched first, so it is addressed by its own configuration id \u2014 which exists only in this environment."
};
function frameworkResponses() {
  return {
    "401": {
      description: "The credential is missing, invalid, inactive, or the client is not active or is calling from a disallowed address."
    },
    "404": {
      description: "This service is not reachable by this client: it does not exist, is switched off, or is not granted. The reasons are deliberately indistinguishable."
    }
  };
}
async function buildClientOpenApiDocument(client) {
  const services = await callableServices(client.id);
  const requiresFreemanBearer = usesFreemanBearerAuthorization(client);
  const paths = {};
  let anyDatabaseIdAddress = false;
  for (const { config, plugin, address } of services) {
    if (address.isDatabaseId) anyDatabaseIdAddress = true;
    const label = labelOf(config, address);
    for (const op of plugin.operations) {
      const path = `${WEB_SERVICE_BASE_PATH}/${address.value}/${op.name}`;
      const entry = paths[path] ?? (paths[path] = {});
      for (const method of op.methods) {
        const notes = [op.description];
        const addressNote = ADDRESS_NOTES[address.reason];
        if (addressNote) notes.push(addressNote);
        if (BODY_METHODS.includes(method) && !op.requestSchema) {
          notes.push("The request body is not described by this service.");
        }
        if (!op.responseSchema) {
          notes.push("The response body is not described by this service.");
        }
        const operation = {
          operationId: operationIdFor(address.value, op.name, method),
          summary: `${label}: ${op.name}`,
          description: notes.join("\n\n"),
          tags: [label],
          responses: {
            "200": {
              description: "Success.",
              ...op.responseSchema ? { content: { "application/json": { schema: op.responseSchema } } } : {}
            },
            ...frameworkResponses()
          }
        };
        if (BODY_METHODS.includes(method) && op.requestSchema) {
          operation.requestBody = {
            required: true,
            content: { "application/json": { schema: op.requestSchema } }
          };
        }
        entry[method.toLowerCase()] = operation;
      }
    }
  }
  const baseUrl = getPublicBaseUrl();
  const descriptionParts = [
    `Web services available to the client "${client.name}".`,
    requiresFreemanBearer ? "Every operation requires X-WS-Client-ID and Authorization: Bearer <token>. X-WS-Client-Secret is not required or checked. HTTP Basic authentication cannot be used because Authorization carries the Bearer token. The document never contains a credential." : "Every operation is authenticated with this client's own ID and secret; the document never contains them.",
    "A service granted to another client, or switched off, does not appear here."
  ];
  if (anyDatabaseIdAddress) {
    descriptionParts.push(
      "Some services below are addressed by a configuration id rather than an alias. Those ids are specific to the environment this document was generated from."
    );
  }
  if (Object.keys(paths).length === 0) {
    descriptionParts.push("This client is currently granted no callable service.");
  }
  return {
    openapi: "3.1.0",
    info: {
      title: `${client.name} \u2014 Web Services`,
      version: "1.0.0",
      description: descriptionParts.join("\n\n")
    },
    servers: [
      baseUrl ? { url: baseUrl, description: "This installation." } : {
        url: "/",
        // No public URL is configured, so the only honest server is a
        // relative one: emitting a localhost URL would hand the integrator
        // an address that resolves to their own machine.
        description: "Relative to this installation's own host; no public URL is configured for it."
      }
    ],
    components: {
      securitySchemes: requiresFreemanBearer ? {
        wsClientId: SECURITY_SCHEMES.wsClientId,
        freemanBearerAuth: SECURITY_SCHEMES.freemanBearerAuth
      } : {
        wsClientId: SECURITY_SCHEMES.wsClientId,
        wsClientSecret: SECURITY_SCHEMES.wsClientSecret,
        wsBasicAuth: SECURITY_SCHEMES.wsBasicAuth
      }
    },
    security: requiresFreemanBearer ? [{ wsClientId: [], freemanBearerAuth: [] }] : SECURITY_REQUIREMENTS,
    paths
  };
}
export {
  buildClientOpenApiDocument
};
