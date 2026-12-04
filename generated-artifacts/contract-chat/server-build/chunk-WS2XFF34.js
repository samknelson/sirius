import {
  init_credential_redaction,
  redactCredentialText,
  redactCredentialValue
} from "./chunk-K4XVPEYB.js";
import {
  init_registry,
  registerWcVendorPlugin
} from "./chunk-7SWS3PPZ.js";
import {
  init_env_registry,
  registerEnvironmentVariables
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/plugins/google-geocoding.ts
function googleGeocodeRequestKey(args) {
  const parts = [args.address.trim().replace(/\s+/g, " ").toUpperCase()];
  if (args.components) parts.push(`components=${args.components.trim().toUpperCase()}`);
  if (args.region) parts.push(`region=${args.region.trim().toUpperCase()}`);
  return parts.join("|");
}
async function geocode(ctx, args) {
  const params = new URLSearchParams({
    address: args.address,
    key: ctx.credential.value
  });
  if (args.components) params.set("components", args.components);
  if (args.region) params.set("region", args.region);
  let response;
  try {
    response = await ctx.http.fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`
    );
  } catch (error) {
    return {
      answered: false,
      error: redactCredentialText(
        error instanceof Error ? error.message : String(error),
        ctx.credential.value
      )
    };
  }
  if (!response.ok) {
    return {
      answered: false,
      error: `Geocoding request failed (${response.status})`
    };
  }
  let data;
  try {
    data = redactCredentialValue(
      await response.json(),
      ctx.credential.value
    );
  } catch {
    return {
      answered: false,
      error: "Google returned a geocode body that is not JSON"
    };
  }
  if (data.status === "OK" && Array.isArray(data.results)) {
    return { answered: true, value: data };
  }
  if (data.status === "ZERO_RESULTS" && Array.isArray(data.results)) {
    return { answered: true, value: data };
  }
  return {
    answered: false,
    value: data,
    error: data.error_message || `Geocoding failed: ${data.status || "no status"}`
  };
}
var DAY_MS, GOOGLE_GEOCODING_PLUGIN_ID, GOOGLE_GEOCODE_OPERATION;
var init_google_geocoding = __esm({
  "server/plugins/wc-vendors/plugins/google-geocoding.ts"() {
    "use strict";
    init_env_registry();
    init_registry();
    init_credential_redaction();
    DAY_MS = 24 * 60 * 60 * 1e3;
    GOOGLE_GEOCODING_PLUGIN_ID = "google-geocoding";
    GOOGLE_GEOCODE_OPERATION = "geography.address.geocode";
    registerEnvironmentVariables([
      {
        name: "GOOGLE_MAPS_API_KEY",
        description: "Legacy Google Maps key available for a Google Geocoding connection.",
        secret: true,
        category: "core",
        changeTakesEffect: "immediate"
      },
      {
        name: "GOOGLE_CIVICS_API_KEY",
        description: "Legacy civic lookup key available for a Google Geocoding connection.",
        secret: true,
        category: "sitespecific.btu.political",
        changeTakesEffect: "immediate"
      }
    ]);
    registerWcVendorPlugin({
      id: GOOGLE_GEOCODING_PLUGIN_ID,
      httpTransport: "webclient",
      name: "Google Geocoding",
      description: "Turns street addresses into normalized addresses and coordinates.",
      credential: {
        secretName: "required",
        setupGuidance: "Name a secret containing a Google Maps API key with Geocoding API access.",
        setupExample: "GOOGLE_MAPS_API_KEY"
      },
      service: "Google",
      operations: {
        "service.test-connection": {
          description: "test the Google Geocoding connection",
          needsWritableDatabase: false,
          manualRun: {
            argsSchema: { type: "object", properties: {}, additionalProperties: false },
            effect: "read"
          },
          run: async (ctx) => ctx.credential.value.trim() ? { status: "unsupported", error: { message: "Google Geocoding has no non-destructive credential-only probe." } } : { status: "misconfigured", error: { message: "Google Maps API key is not configured." } }
        },
        [GOOGLE_GEOCODE_OPERATION]: {
          description: "geocode an address",
          needsWritableDatabase: true,
          manualRun: {
            argsSchema: {
              type: "object",
              properties: {
                address: { type: "string", minLength: 1 },
                components: { type: "string" },
                region: { type: "string" }
              },
              required: ["address"],
              additionalProperties: false
            },
            effect: "read"
          },
          cache: {
            mode: "cached",
            freshFor: 365 * DAY_MS,
            failureRememberedFor: 5 * 60 * 1e3,
            requestKey: googleGeocodeRequestKey
          },
          run: geocode
        }
      }
    });
  }
});

export {
  GOOGLE_GEOCODING_PLUGIN_ID,
  GOOGLE_GEOCODE_OPERATION,
  init_google_geocoding
};
