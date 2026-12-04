import {
  GOOGLE_GEOCODE_OPERATION,
  GOOGLE_GEOCODING_PLUGIN_ID,
  init_google_geocoding
} from "./chunk-WS2XFF34.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_refusals,
  isWcRateLimitError
} from "./chunk-5NW7UXUA.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  registerEnvironmentVariable
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/callback-handlers/verification.ts
function isCallback(req) {
  return req.method === "POST" && /^\/api\/comm\/statuscallback\/[^/]+\/?$/i.test(req.path);
}
function captureCallbackBody(req, _res, bytes) {
  if (isCallback(req)) {
    req.rawCallbackBody = Buffer.from(bytes);
  }
}
function refuseCallbackParseError(error, req, res, next) {
  if (isCallback(req) && error.type?.startsWith("entity.")) {
    res.status(error.status === 413 ? 413 : 400).send("Invalid callback body");
    return;
  }
  next(error);
}
function freshTimestamp(value, now = Date.now()) {
  return typeof value === "string" && /^\d{10}$/.test(value) && Number.isSafeInteger(Number(value)) && Math.abs(now / 1e3 - Number(value)) <= 300;
}
async function verificationConfig(providerId, vendorConfigId) {
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  const configs = await storage2.pluginConfigs.getByKindAndPlugin("wc-vendors", providerId);
  if (vendorConfigId) {
    const config = configs.find((row) => row.id === vendorConfigId);
    if (!config) throw new Error("Callback configuration no longer exists");
    return config.data ?? {};
  }
  if (configs.length !== 1) throw new Error("Missing or ambiguous callback configuration");
  return configs[0].data ?? {};
}
function webhookSecret(name) {
  if (typeof name !== "string" || !name.trim()) throw new Error("Missing webhook secret name");
  registerEnvironmentVariable({
    name: name.trim(),
    description: "Lob webhook signing secret named by vendor configuration (not the API key).",
    secret: true,
    category: "webclient",
    changeTakesEffect: "immediate"
  });
  const value = getEnvironmentVariable(name.trim());
  if (!value || value === "secret") throw new Error("Unavailable webhook secret");
  return value;
}
var init_verification = __esm({
  "server/services/comm/callback-handlers/verification.ts"() {
    "use strict";
    init_env_registry();
  }
});

// server/services/google-geocode.ts
async function geocodeWithGoogle(args, options = {}) {
  const result = await wcRequest({
    vendor: { pluginId: GOOGLE_GEOCODING_PLUGIN_ID },
    operation: GOOGLE_GEOCODE_OPERATION,
    args,
    mode: options.mode
  });
  if (result.outcome === "success" && result.value) {
    return {
      response: result.value,
      fromNetwork: result.source === "network",
      fetchedAt: result.fetchedAt
    };
  }
  return {
    response: result.fallback,
    error: result.error,
    fromNetwork: result.source === "network",
    fetchedAt: result.fetchedAt
  };
}
var init_google_geocode = __esm({
  "server/services/google-geocode.ts"() {
    "use strict";
    init_google_geocoding();
    init_webclient();
  }
});

// server/services/comm/validators/address.ts
function mapVerificationToDeliverabilityStatus(result) {
  if (!result.valid) {
    return "unknown";
  }
  if (result.deliverable) {
    return "verified";
  }
  if (result.deliverabilityAnalysis?.dpvVacant === "Y") {
    return "vacant";
  }
  return "undeliverable";
}
function isTerminalDeliverabilityStatus(status) {
  return ["undeliverable", "vacant", "returned_mail"].includes(status);
}
var DEFAULT_CONFIG, US_STATES, AddressValidationService, addressValidationService;
var init_address = __esm({
  "server/services/comm/validators/address.ts"() {
    "use strict";
    init_storage();
    init_maintenance_flag();
    init_refusals();
    init_google_geocode();
    DEFAULT_CONFIG = {
      mode: "local",
      local: {
        enabled: true,
        countries: ["US"],
        strictValidation: true
      },
      google: {
        enabled: false,
        apiKeyName: "GOOGLE_MAPS_API_KEY",
        components: {
          country: true,
          administrative_area_level_1: true,
          postal_code: true
        }
      },
      fallback: {
        useLocalOnGoogleFailure: true,
        logValidationAttempts: true
      }
    };
    US_STATES = {
      "AL": "Alabama",
      "AK": "Alaska",
      "AZ": "Arizona",
      "AR": "Arkansas",
      "CA": "California",
      "CO": "Colorado",
      "CT": "Connecticut",
      "DE": "Delaware",
      "FL": "Florida",
      "GA": "Georgia",
      "HI": "Hawaii",
      "ID": "Idaho",
      "IL": "Illinois",
      "IN": "Indiana",
      "IA": "Iowa",
      "KS": "Kansas",
      "KY": "Kentucky",
      "LA": "Louisiana",
      "ME": "Maine",
      "MD": "Maryland",
      "MA": "Massachusetts",
      "MI": "Michigan",
      "MN": "Minnesota",
      "MS": "Mississippi",
      "MO": "Missouri",
      "MT": "Montana",
      "NE": "Nebraska",
      "NV": "Nevada",
      "NH": "New Hampshire",
      "NJ": "New Jersey",
      "NM": "New Mexico",
      "NY": "New York",
      "NC": "North Carolina",
      "ND": "North Dakota",
      "OH": "Ohio",
      "OK": "Oklahoma",
      "OR": "Oregon",
      "PA": "Pennsylvania",
      "RI": "Rhode Island",
      "SC": "South Carolina",
      "SD": "South Dakota",
      "TN": "Tennessee",
      "TX": "Texas",
      "UT": "Utah",
      "VT": "Vermont",
      "VA": "Virginia",
      "WA": "Washington",
      "WV": "West Virginia",
      "WI": "Wisconsin",
      "WY": "Wyoming",
      "DC": "District of Columbia"
    };
    AddressValidationService = class {
      constructor() {
        this.config = null;
      }
      async getConfig() {
        if (!this.config) {
          await this.loadConfig();
        }
        return this.config;
      }
      async loadConfig() {
        try {
          const configVar = await storage.variables.getByName("address_validation_config");
          if (configVar) {
            this.config = configVar.value;
          } else {
            await this.initializeConfig();
          }
        } catch (error) {
          console.error("Failed to load address validation config:", error);
          this.config = DEFAULT_CONFIG;
        }
      }
      async initializeConfig() {
        try {
          await storage.variables.create({
            name: "address_validation_config",
            value: DEFAULT_CONFIG
          });
          this.config = DEFAULT_CONFIG;
          console.log("Address validation configuration initialized with default settings");
        } catch (error) {
          console.error("Failed to initialize address validation config:", error);
          this.config = DEFAULT_CONFIG;
        }
      }
      async validateAddress(address) {
        const config = await this.getConfig();
        if (config.mode === "google" && config.google.enabled) {
          try {
            return await this.validateWithGoogle(address);
          } catch (error) {
            if (isMaintenanceModeError(error) || isWcRateLimitError(error)) throw error;
            console.error("Google validation failed:", error);
            if (config.fallback.useLocalOnGoogleFailure) {
              console.log("Falling back to local validation");
              return await this.validateLocally(address);
            }
            return {
              isValid: false,
              errors: ["Address validation service temporarily unavailable"],
              warnings: [],
              source: "google"
            };
          }
        }
        return await this.validateLocally(address);
      }
      async validateLocally(address) {
        const config = await this.getConfig();
        const errors = [];
        const warnings = [];
        const suggestions = {};
        const normalizeCountry = (country) => {
          const normalized = country.toUpperCase();
          if (normalized === "UNITED STATES" || normalized === "USA") return "US";
          if (normalized === "CANADA") return "CA";
          return normalized;
        };
        const countryCode = normalizeCountry(address.country);
        if (!config.local.countries.includes(countryCode)) {
          if (config.local.strictValidation) {
            errors.push(`Country "${address.country}" is not supported for validation`);
          } else {
            warnings.push(`Country "${address.country}" validation not available`);
          }
        }
        if (countryCode === "US") {
          const stateCode = address.state.toUpperCase();
          if (!US_STATES[stateCode]) {
            errors.push("Invalid state code. Please use 2-letter state abbreviation (e.g., CA, NY, TX)");
          } else {
            suggestions.state = US_STATES[stateCode];
          }
          const zipRegex = /^\d{5}(-\d{4})?$/;
          if (!zipRegex.test(address.postalCode)) {
            errors.push("Invalid postal code format. Use 5 digits (12345) or 9 digits (12345-6789)");
          } else {
            const normalizedZip = address.postalCode.split("-")[0];
            if (normalizedZip !== address.postalCode) {
              suggestions.postalCode = normalizedZip;
            }
          }
        }
        if (!address.street.trim()) {
          errors.push("Street address is required");
        }
        if (!address.city.trim()) {
          errors.push("City is required");
        }
        if (!address.state.trim()) {
          errors.push("State is required");
        }
        if (!address.postalCode.trim()) {
          errors.push("Postal code is required");
        }
        if (!address.country.trim()) {
          errors.push("Country is required");
        }
        if (address.street.trim() && !/\d/.test(address.street)) {
          warnings.push("Street address typically includes a number");
        }
        return {
          isValid: errors.length === 0,
          errors,
          warnings,
          suggestions: Object.keys(suggestions).length > 0 ? suggestions : void 0,
          source: "local"
        };
      }
      /**
       * There is no maintenance guard at the head of this method any more: the
       * web client framework refuses the call it is about to make, and a stored
       * geocode is not a call. The catch below rethrows a refusal so it never
       * becomes "Google validation failed".
       */
      async validateWithGoogle(address) {
        const config = await this.getConfig();
        try {
          const addressString = [
            address.street,
            address.city,
            address.state,
            address.postalCode,
            address.country
          ].filter(Boolean).join(", ");
          const outcome = await geocodeWithGoogle({ address: addressString });
          const data = outcome.response;
          if (!data || data.status !== "OK" || !data.results || data.results.length === 0) {
            return {
              isValid: false,
              errors: [
                `Google validation failed: ${data?.status || outcome.error || "no answer"} - ${data?.error_message || "No results found"}`
              ],
              warnings: [],
              source: "google"
            };
          }
          const result = data.results[0];
          const addressComponents = result.address_components || [];
          const googleStructured = this.parseGoogleAddressComponents(addressComponents, result);
          const errors = [];
          const warnings = [];
          const suggestions = {};
          if (address.street && googleStructured.street) {
            const inputStreetNormalized = address.street.toLowerCase().replace(/\s+/g, " ").trim();
            const googleStreetNormalized = googleStructured.street.toLowerCase().replace(/\s+/g, " ").trim();
            if (inputStreetNormalized !== googleStreetNormalized) {
              warnings.push("Street address may not match Google's records");
              suggestions.street = googleStructured.street;
            }
          }
          if (address.city && googleStructured.city) {
            const inputCityNormalized = address.city.toLowerCase().trim();
            const googleCityNormalized = googleStructured.city.toLowerCase().trim();
            if (inputCityNormalized !== googleCityNormalized) {
              warnings.push("City name may not match official records");
              suggestions.city = googleStructured.city;
            }
          }
          if (address.state && googleStructured.state) {
            const inputStateNormalized = address.state.toLowerCase().trim();
            const googleStateNormalized = googleStructured.state.toLowerCase().trim();
            if (inputStateNormalized !== googleStateNormalized) {
              warnings.push("State may not match official records");
              suggestions.state = googleStructured.state;
            }
          }
          if (address.postalCode && googleStructured.postalCode) {
            const inputZipNormalized = address.postalCode.replace(/\D/g, "");
            const googleZipNormalized = googleStructured.postalCode.replace(/\D/g, "");
            if (inputZipNormalized !== googleZipNormalized) {
              warnings.push("Postal code may not match for this address");
              suggestions.postalCode = googleStructured.postalCode;
            }
          }
          return {
            isValid: errors.length === 0,
            errors,
            warnings,
            suggestions: Object.keys(suggestions).length > 0 ? suggestions : void 0,
            source: "google"
          };
        } catch (error) {
          if (isMaintenanceModeError(error) || isWcRateLimitError(error)) throw error;
          throw new Error(`Google validation failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      async parseAndValidate(request) {
        const config = await this.getConfig();
        try {
          let structuredAddress;
          let validation;
          if (config.mode === "google" && config.google.enabled) {
            try {
              const parseResult = await this.parseWithGoogle(request.rawAddress, request.context);
              structuredAddress = parseResult.structuredAddress;
              validation = parseResult.validation;
            } catch (error) {
              if (isMaintenanceModeError(error) || isWcRateLimitError(error)) throw error;
              console.error("Google parsing failed:", error);
              if (config.fallback.useLocalOnGoogleFailure) {
                console.log("Falling back to local parsing");
                const parseResult = await this.parseWithLocal(request.rawAddress, request.context);
                structuredAddress = parseResult.structuredAddress;
                validation = parseResult.validation;
              } else {
                return {
                  success: false,
                  validation: {
                    isValid: false,
                    errors: ["Address parsing service temporarily unavailable"],
                    warnings: [],
                    source: "google"
                  },
                  message: "Google parsing failed and fallback is disabled"
                };
              }
            }
          } else {
            const parseResult = await this.parseWithLocal(request.rawAddress, request.context);
            structuredAddress = parseResult.structuredAddress;
            validation = parseResult.validation;
          }
          if (validation.isValid) {
            return {
              success: true,
              structuredAddress,
              validation
            };
          } else {
            return {
              success: false,
              validation,
              message: "Address could not be parsed or validated"
            };
          }
        } catch (error) {
          if (isMaintenanceModeError(error) || isWcRateLimitError(error)) throw error;
          console.error("Address parsing error:", error);
          return {
            success: false,
            validation: {
              isValid: false,
              errors: ["Unexpected error during address parsing"],
              warnings: [],
              source: config.mode
            },
            message: "Internal parsing error"
          };
        }
      }
      async parseWithLocal(rawAddress, context) {
        const structuredAddress = this.parseAddressStringLocally(rawAddress, context);
        const validationResult = await this.validateLocally({
          street: structuredAddress.street || "",
          city: structuredAddress.city || "",
          state: structuredAddress.state || "",
          postalCode: structuredAddress.postalCode || "",
          country: structuredAddress.country || context?.country || "United States"
        });
        const validation = {
          isValid: validationResult.isValid,
          errors: validationResult.errors,
          warnings: validationResult.warnings,
          source: "local",
          confidence: this.calculateLocalConfidence(structuredAddress),
          suggestions: validationResult.suggestions ? Object.entries(validationResult.suggestions).map(([field, value]) => ({
            field,
            value: String(value)
          })) : void 0
        };
        return { structuredAddress, validation };
      }
      async parseWithGoogle(rawAddress, context) {
        const config = await this.getConfig();
        try {
          const outcome = await geocodeWithGoogle({ address: rawAddress });
          const data = outcome.response;
          if (!data || data.status !== "OK" || !data.results || data.results.length === 0) {
            throw new Error(
              `Google geocoding failed: ${data?.status || outcome.error || "no answer"} - ${data?.error_message || "No results found"}`
            );
          }
          const result = data.results[0];
          const addressComponents = result.address_components || [];
          const structuredAddress = this.parseGoogleAddressComponents(addressComponents, result);
          const confidence = this.calculateGoogleConfidence(result, structuredAddress);
          const validationResult = await this.validateLocally({
            street: structuredAddress.street || "",
            city: structuredAddress.city || "",
            state: structuredAddress.state || "",
            postalCode: structuredAddress.postalCode || "",
            country: structuredAddress.country || "United States"
          });
          const validation = {
            isValid: validationResult.isValid,
            errors: validationResult.errors,
            warnings: validationResult.warnings,
            source: "google",
            confidence,
            suggestions: validationResult.suggestions ? Object.entries(validationResult.suggestions).map(([field, value]) => ({
              field,
              value: String(value)
            })) : void 0,
            providerMetadata: {
              formattedAddress: result.formatted_address,
              placeId: result.place_id,
              types: result.types,
              geometry: {
                location: result.geometry?.location,
                locationType: result.geometry?.location_type
              },
              // Store the full Google API response for database persistence
              rawGoogleResponse: result
            }
          };
          return { structuredAddress, validation };
        } catch (error) {
          console.error("Google Places parsing error:", error);
          throw error;
        }
      }
      parseGoogleAddressComponents(components, result) {
        const getComponent = (types) => {
          const component = components.find(
            (comp) => types.some((type) => comp.types.includes(type))
          );
          return component?.long_name || "";
        };
        const getShortComponent = (types) => {
          const component = components.find(
            (comp) => types.some((type) => comp.types.includes(type))
          );
          return component?.short_name || "";
        };
        const streetNumber = getComponent(["street_number"]);
        const streetName = getComponent(["route"]);
        const street = streetNumber && streetName ? `${streetNumber} ${streetName}` : streetName || streetNumber;
        return {
          street: street || "",
          city: getComponent(["locality", "sublocality", "administrative_area_level_3"]) || "",
          state: getShortComponent(["administrative_area_level_1"]) || "",
          postalCode: getComponent(["postal_code"]) || "",
          country: getComponent(["country"]) || "",
          sublocality: getComponent(["sublocality"]) || void 0,
          province: getComponent(["administrative_area_level_1"]) || void 0,
          locality: getComponent(["locality"]) || void 0
        };
      }
      calculateGoogleConfidence(result, structured) {
        let confidence = 0.7;
        const locationType = result.geometry?.location_type;
        switch (locationType) {
          case "ROOFTOP":
            confidence += 0.3;
            break;
          case "RANGE_INTERPOLATED":
            confidence += 0.2;
            break;
          case "GEOMETRIC_CENTER":
            confidence += 0.1;
            break;
          case "APPROXIMATE":
            confidence += 0.05;
            break;
        }
        const requiredFields = ["street", "city", "state", "postalCode"];
        const presentFields = requiredFields.filter(
          (field) => structured[field]?.trim()
        ).length;
        confidence *= presentFields / requiredFields.length;
        if (result.place_id) confidence += 0.05;
        if (result.types?.includes("street_address")) confidence += 0.1;
        return Math.min(confidence, 1);
      }
      parseAddressStringLocally(rawAddress, context) {
        const trimmed = rawAddress.trim();
        const parts = trimmed.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
        const result = {};
        if (parts.length === 0) {
          return result;
        }
        const commonCountries = ["USA", "US", "UNITED STATES", "AMERICA"];
        let workingParts = [...parts];
        const lastPart = workingParts[workingParts.length - 1]?.toUpperCase();
        if (lastPart && commonCountries.includes(lastPart)) {
          result.country = this.normalizeCountryName(lastPart);
          workingParts.pop();
        } else {
          result.country = context?.country || "United States";
        }
        if (workingParts.length === 0) {
          return result;
        }
        result.street = workingParts[0];
        if (workingParts.length === 1) {
          const zipMatch = workingParts[0].match(/(\d{5}(-\d{4})?)$/);
          if (zipMatch) {
            result.postalCode = zipMatch[1];
            result.street = workingParts[0].replace(/\s*\d{5}(-\d{4})?$/, "").trim();
          }
          return result;
        }
        const stateZipPart = workingParts[workingParts.length - 1];
        const parsedStateZip = this.parseStateAndZip(stateZipPart);
        if (parsedStateZip.state) {
          result.state = parsedStateZip.state;
        }
        if (parsedStateZip.postalCode) {
          result.postalCode = parsedStateZip.postalCode;
        }
        if (workingParts.length >= 3) {
          const cityParts = workingParts.slice(1, -1);
          result.city = cityParts.join(", ");
        } else if (workingParts.length === 2) {
          const secondPart = workingParts[1];
          const cityStateZip = this.extractCityFromCombinedString(secondPart);
          if (cityStateZip.city) {
            result.city = cityStateZip.city;
          }
          if (cityStateZip.stateZipPart) {
            const parsedStateZip2 = this.parseStateAndZip(cityStateZip.stateZipPart);
            if (parsedStateZip2.state) {
              result.state = parsedStateZip2.state;
            }
            if (parsedStateZip2.postalCode) {
              result.postalCode = parsedStateZip2.postalCode;
            }
          }
        }
        return result;
      }
      parseStateAndZip(stateZipString) {
        const result = {};
        const patterns = [
          // "CA 94105" or "CA 94105-1234"
          /^([A-Z]{2})\s+(\d{5}(-\d{4})?)$/i,
          // "California 94105"
          /^([A-Za-z\s]+)\s+(\d{5}(-\d{4})?)$/,
          // Just state "CA" or "California"
          /^([A-Z]{2})$/i,
          /^([A-Za-z\s]+)$/
        ];
        for (const pattern of patterns) {
          const match = stateZipString.match(pattern);
          if (match) {
            const stateCandidate = match[1].trim().toUpperCase();
            if (stateCandidate.length === 2 && US_STATES[stateCandidate]) {
              result.state = stateCandidate;
            } else {
              const stateCode = this.findStateCodeByName(stateCandidate);
              if (stateCode) {
                result.state = stateCode;
              }
            }
            if (match[2]) {
              result.postalCode = match[2];
            }
            break;
          }
        }
        if (!result.postalCode) {
          const zipMatch = stateZipString.match(/(\d{5}(-\d{4})?)/);
          if (zipMatch) {
            result.postalCode = zipMatch[1];
          }
        }
        return result;
      }
      extractCityFromCombinedString(cityStateZip) {
        const trimmed = cityStateZip.trim();
        const patterns = [
          // "San Francisco CA 94105" or "San Francisco CA 94105-1234"
          /^(.+?)\s+([A-Z]{2})\s+(\d{5}(-\d{4})?)$/i,
          // "San Francisco California 94105"
          /^(.+?)\s+([A-Za-z\s]+)\s+(\d{5}(-\d{4})?)$/,
          // "San Francisco CA" (no ZIP)
          /^(.+?)\s+([A-Z]{2})$/i,
          // "San Francisco California" (no ZIP)
          /^(.+?)\s+([A-Za-z\s]+)$/
        ];
        for (const pattern of patterns) {
          const match = trimmed.match(pattern);
          if (match) {
            const cityCandidate = match[1].trim();
            const stateCandidate = match[2].trim().toUpperCase();
            const isValidState = stateCandidate.length === 2 && US_STATES[stateCandidate] || this.findStateCodeByName(stateCandidate);
            if (isValidState) {
              const stateZipPart = match[3] ? `${match[2]} ${match[3]}` : match[2];
              return {
                city: cityCandidate,
                stateZipPart
              };
            }
          }
        }
        const zipOnlyMatch = trimmed.match(/^(.+?)\s+(\d{5}(-\d{4})?)$/);
        if (zipOnlyMatch) {
          return {
            city: zipOnlyMatch[1].trim(),
            stateZipPart: zipOnlyMatch[2]
          };
        }
        return {
          city: trimmed
        };
      }
      findStateCodeByName(stateName) {
        const normalizedName = stateName.toUpperCase();
        for (const [code, name] of Object.entries(US_STATES)) {
          if (name.toUpperCase() === normalizedName) {
            return code;
          }
        }
        return void 0;
      }
      normalizeCountryName(country) {
        const normalized = country.toUpperCase();
        switch (normalized) {
          case "USA":
          case "US":
          case "UNITED STATES":
          case "AMERICA":
            return "United States";
          default:
            return country;
        }
      }
      calculateLocalConfidence(structured) {
        const requiredFields = ["street", "city", "state", "postalCode"];
        const optionalFields = ["country"];
        let score = 0;
        let requiredFieldsPresent = 0;
        for (const field of requiredFields) {
          if (structured[field]?.trim()) {
            requiredFieldsPresent++;
          }
        }
        score += requiredFieldsPresent / requiredFields.length * 0.8;
        for (const field of optionalFields) {
          if (structured[field]?.trim()) {
            score += 0.2;
          }
        }
        if (requiredFieldsPresent < 2) {
          score *= 0.3;
        }
        return Math.min(score, 1);
      }
      async updateConfig(newConfig) {
        const currentConfig = await this.getConfig();
        const updatedConfig = { ...currentConfig, ...newConfig };
        const configVar = await storage.variables.getByName("address_validation_config");
        if (configVar) {
          await storage.variables.update(configVar.id, {
            value: updatedConfig
          });
        } else {
          await storage.variables.create({
            name: "address_validation_config",
            value: updatedConfig
          });
        }
        this.config = updatedConfig;
      }
      async geocodeAddress(address) {
        try {
          const addressString = [
            address.street,
            address.city,
            address.state,
            address.postalCode,
            address.country
          ].filter(Boolean).join(", ");
          if (!addressString.trim()) {
            return {
              success: false,
              error: "Address cannot be empty"
            };
          }
          const outcome = await geocodeWithGoogle({ address: addressString });
          const data = outcome.response;
          if (!data || data.status !== "OK" || !data.results || data.results.length === 0) {
            return {
              success: false,
              error: `Geocoding failed: ${data?.status || outcome.error || "no answer"}`
            };
          }
          const result = data.results[0];
          const geometry = result.geometry;
          return {
            success: true,
            latitude: geometry?.location?.lat,
            longitude: geometry?.location?.lng,
            accuracy: geometry?.location_type,
            validationResponse: result
          };
        } catch (error) {
          if (isMaintenanceModeError(error) || isWcRateLimitError(error)) throw error;
          console.error("Geocoding error:", error);
          return {
            success: false,
            error: error instanceof Error ? error.message : "Unknown error"
          };
        }
      }
    };
    addressValidationService = new AddressValidationService();
  }
});

export {
  captureCallbackBody,
  refuseCallbackParseError,
  freshTimestamp,
  verificationConfig,
  webhookSecret,
  init_verification,
  geocodeWithGoogle,
  init_google_geocode,
  addressValidationService,
  mapVerificationToDeliverabilityStatus,
  isTerminalDeliverabilityStatus,
  init_address
};
