import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  runInTransaction,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  createAsyncStorageValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  comm,
  commEmail,
  commEmailOptin,
  commInapp,
  commPostal,
  commPostalOptin,
  commSms,
  commSmsOptin,
  commTags,
  contacts,
  init_schema11 as init_schema,
  optionsCommTags
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/phone-optin-validation.ts
function createPhoneOptinValidationStorage() {
  return {
    async write(e164PhoneNumber, entry) {
      const client = getClient();
      const validatedAt = /* @__PURE__ */ new Date();
      await client.insert(commSmsOptin).values({
        phoneNumber: e164PhoneNumber,
        optin: false,
        allowlist: false,
        validatedAt,
        validationResponse: entry.validationResponse,
        smsPossible: entry.smsPossible,
        voicePossible: entry.voicePossible
      }).onConflictDoUpdate({
        target: commSmsOptin.phoneNumber,
        set: {
          validatedAt,
          validationResponse: entry.validationResponse,
          smsPossible: entry.smsPossible,
          voicePossible: entry.voicePossible
        }
      });
    }
  };
}
var phoneOptinValidation;
var init_phone_optin_validation = __esm({
  "server/storage/phone-optin-validation.ts"() {
    "use strict";
    init_schema();
    init_transaction_context();
    phoneOptinValidation = createPhoneOptinValidationStorage();
  }
});

// server/services/comm/validators/phone-validation-settings.ts
async function getPhoneValidationSettings() {
  const memo = settingsMemo;
  if (memo && memo.expires > Date.now()) return memo.value;
  const value = await loadPhoneValidationSettings();
  settingsMemo = { value, expires: Date.now() + SETTINGS_MEMO_MS };
  return value;
}
function revalidateAfterDays(settings) {
  const configured = Number(settings.revalidateAfterDays);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_REVALIDATE_AFTER_DAYS;
}
async function loadPhoneValidationSettings() {
  try {
    const { storage } = await import("./storage-MCQFE7ZS.js");
    const [local, twilio] = await Promise.all([
      storage.pluginConfigs.getByKindAndPlugin("wc-vendors", "sms-local"),
      storage.pluginConfigs.getByKindAndPlugin("wc-vendors", "twilio")
    ]);
    const selectSettingsRow = (rows) => {
      const assigned = rows.filter((row) => {
        const data = row.data && typeof row.data === "object" ? row.data : {};
        return Array.isArray(data.operations) && data.operations.includes("communications.phone.validate");
      });
      const candidates = assigned.length > 0 ? assigned : rows;
      return [...candidates].sort(
        (a, b) => Number(b.enabled) - Number(a.enabled) || a.ordering - b.ordering || a.id.localeCompare(b.id)
      )[0];
    };
    const localRow = selectSettingsRow(local);
    const twilioRow = selectSettingsRow(twilio);
    const localData = localRow?.data;
    const twilioData = twilioRow?.data;
    const localValidation = localData && typeof localData === "object" ? localData.phoneValidation ?? {} : {};
    const twilioValidation = twilioData && typeof twilioData === "object" ? twilioData.phoneValidation ?? {} : {};
    return {
      defaultCountry: typeof localValidation.defaultCountry === "string" ? localValidation.defaultCountry : "US",
      strictValidation: typeof localValidation.strictValidation === "boolean" ? localValidation.strictValidation : true,
      useLocalOnTwilioFailure: typeof twilioValidation.useLocalOnTwilioFailure === "boolean" ? twilioValidation.useLocalOnTwilioFailure : true,
      logValidationAttempts: typeof twilioValidation.logValidationAttempts === "boolean" ? twilioValidation.logValidationAttempts : true,
      revalidateAfterDays: typeof twilioValidation.revalidateAfterDays === "number" ? twilioValidation.revalidateAfterDays : void 0
    };
  } catch {
    return {};
  }
}
var DEFAULT_REVALIDATE_AFTER_DAYS, SETTINGS_MEMO_MS, settingsMemo;
var init_phone_validation_settings = __esm({
  "server/services/comm/validators/phone-validation-settings.ts"() {
    "use strict";
    DEFAULT_REVALIDATE_AFTER_DAYS = 180;
    SETTINGS_MEMO_MS = 60 * 1e3;
  }
});

// server/services/comm/validators/phone.ts
import { parsePhoneNumber } from "libphonenumber-js";
function schedulePhoneRevalidation(phoneNumbers) {
  const numbers = Array.isArray(phoneNumbers) ? phoneNumbers : [phoneNumbers];
  for (const phoneNumber of numbers) {
    if (!phoneNumber) continue;
    if (revalidationQueued.has(phoneNumber)) continue;
    if (revalidationQueue.length >= MAX_QUEUED_REVALIDATIONS) break;
    revalidationQueued.add(phoneNumber);
    revalidationQueue.push(phoneNumber);
  }
  if (revalidationDraining || revalidationQueue.length === 0) return;
  revalidationDraining = true;
  setImmediate(() => runOutsideTransaction(() => void drainRevalidationQueue()));
}
async function drainRevalidationQueue() {
  try {
    while (revalidationQueue.length > 0) {
      const phoneNumber = revalidationQueue.shift();
      revalidationQueued.delete(phoneNumber);
      try {
        await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: "default" });
      } catch (error) {
        console.error("Background phone revalidation failed:", error);
      }
    }
  } finally {
    revalidationDraining = false;
  }
}
var WC_MODE_BY_REVALIDATE, MAX_QUEUED_REVALIDATIONS, PhoneValidationService, phoneValidationService, revalidationQueue, revalidationQueued, revalidationDraining;
var init_phone = __esm({
  "server/services/comm/validators/phone.ts"() {
    "use strict";
    init_phone_optin_validation();
    init_transaction_context();
    init_webclient();
    init_maintenance_flag();
    init_phone_validation_settings();
    WC_MODE_BY_REVALIDATE = {
      never: "local",
      default: "default",
      always: "force"
    };
    MAX_QUEUED_REVALIDATIONS = 500;
    PhoneValidationService = class {
      constructor(defaultCountry = "US") {
        this.defaultCountry = "US";
        this.defaultCountry = defaultCountry;
      }
      /**
       * The single entry point for validating and formatting a phone number, and
       * the only route to E.164 anywhere in the app.
       *
       * Because it is the only route to E.164 it is called constantly by paths
       * with no interest in whether the number is real, so by default it answers
       * from the stored validation and only reaches the provider when that answer
       * is missing or stale. See {@link PhoneRevalidateMode} for the three modes.
       *
       * The overriding rule: **it never calls the provider unless the result can
       * be stored.** An unstored lookup is money spent to learn something that is
       * immediately forgotten and would be spent again on the next call. That
       * rule, the freshness window, and the pause after a failure are all applied
       * by the web client framework; this method's job is to say what a Twilio
       * Lookup means once one has been made.
       */
      async validateAndFormat(phoneNumberInput, options) {
        const mode = options?.revalidate ?? "default";
        let settings = {};
        try {
          settings = await getPhoneValidationSettings();
        } catch {
        }
        const country = options?.country || settings.defaultCountry || this.defaultCountry;
        const local = this.validateLocally(phoneNumberInput, country);
        const wcMode = WC_MODE_BY_REVALIDATE[mode];
        if (wcMode === "local") return local;
        if (!local.isValid || !local.e164Format) return local;
        const { hasWcVendorOperation } = await import("./wc-vendor-context-2Y4CIWJJ.js");
        if (!await hasWcVendorOperation("communications.phone.validate")) return local;
        const e164 = local.e164Format;
        let result;
        try {
          result = await wcRequest({
            vendor: { any: true },
            operation: "communications.phone.validate",
            args: { phoneNumber: e164 },
            mode: wcMode
          });
        } catch (error) {
          if (!isMaintenanceModeError(error)) throw error;
          result = await wcRequest({
            vendor: { any: true },
            operation: "communications.phone.validate",
            args: { phoneNumber: e164 },
            mode: "cached-only"
          });
        }
        if (result.outcome === "success" && result.value) {
          const answer = this.mergeVendor(local, result.value);
          if (result.source === "network" && answer.isValid) {
            await this.writeOptinValidation(e164, answer);
          }
          return answer;
        }
        if (result.outcome === "failure" && !(settings.useLocalOnTwilioFailure ?? true)) {
          return { isValid: false, error: result.error || "Provider validation failed" };
        }
        return local;
      }
      mergeVendor(local, result) {
        return {
          isValid: result.valid,
          // Always our own normalization, never the provider's: the opt-in row is
          // keyed by this string, so any drift splits one number across two rows.
          e164Format: local.e164Format,
          nationalFormat: local.nationalFormat,
          internationalFormat: local.internationalFormat,
          country: result.countryCode || local.country,
          type: result.type || local.type,
          smsPossible: result.smsPossible,
          voicePossible: result.voicePossible,
          error: result.valid ? void 0 : result.error,
          twilioData: {
            carrier: result.carrier
          }
        };
      }
      async writeOptinValidation(e164, answer) {
        try {
          await phoneOptinValidation.write(e164, {
            validationResponse: answer,
            smsPossible: answer.smsPossible ?? null,
            voicePossible: answer.voicePossible ?? null
          });
        } catch (error) {
          console.error("Failed to record phone validation on the opt-in row:", error);
        }
      }
      /**
       * The stored answer, re-formatted locally. The provider decided whether the
       * number is real and what it can receive; the formats always come from the
       * parse we just did, so a stored value can never drift the key.
       */
      merge(local, cached) {
        if (!cached) return local;
        return {
          ...cached,
          isValid: local.isValid && cached.isValid,
          e164Format: local.e164Format,
          nationalFormat: local.nationalFormat,
          internationalFormat: local.internationalFormat
        };
      }
      validateLocally(phoneNumberInput, country) {
        try {
          const countryCode = country || this.defaultCountry;
          const phoneNumber = parsePhoneNumber(phoneNumberInput, countryCode);
          if (!phoneNumber) {
            return {
              isValid: false,
              error: "Invalid phone number format"
            };
          }
          if (!phoneNumber.isValid()) {
            const errorDetails = this.getValidationErrorDetails(phoneNumber, countryCode);
            return {
              isValid: false,
              error: errorDetails
            };
          }
          return {
            isValid: true,
            e164Format: phoneNumber.format("E.164"),
            nationalFormat: phoneNumber.formatNational(),
            internationalFormat: phoneNumber.formatInternational(),
            country: phoneNumber.country,
            type: phoneNumber.getType()
          };
        } catch (error) {
          return {
            isValid: false,
            error: error instanceof Error ? error.message : "Failed to parse phone number"
          };
        }
      }
      getValidationErrorDetails(phoneNumber, countryCode) {
        const nationalNumber = phoneNumber.nationalNumber;
        const isPossible = phoneNumber.isPossible();
        const detectedCountry = phoneNumber.country;
        if (countryCode === "US" || detectedCountry === "US") {
          if (nationalNumber && nationalNumber.length === 10) {
            const areaCode = nationalNumber.substring(0, 3);
            const exchange = nationalNumber.substring(3, 6);
            if (exchange.startsWith("0") || exchange.startsWith("1")) {
              return `Invalid exchange code "${exchange}". US phone numbers cannot have an exchange (middle 3 digits) starting with 0 or 1.`;
            }
            if (areaCode.startsWith("0") || areaCode.startsWith("1")) {
              return `Invalid area code "${areaCode}". US area codes cannot start with 0 or 1.`;
            }
            return `Phone number ${phoneNumber.formatNational()} is not a valid US phone number. The number pattern is not allocated or does not exist.`;
          }
        }
        if (!isPossible) {
          return `Phone number has incorrect length for ${countryCode} format.`;
        }
        if (detectedCountry && detectedCountry !== countryCode) {
          return `Phone number appears to be from ${detectedCountry}, not ${countryCode}. Please verify the country code.`;
        }
        return `Phone number is not valid for ${countryCode}. The number pattern may not be allocated or does not exist.`;
      }
      formatForDisplay(e164PhoneNumber) {
        try {
          const phoneNumber = parsePhoneNumber(e164PhoneNumber);
          if (!phoneNumber) {
            return e164PhoneNumber;
          }
          if (phoneNumber.country === "US") {
            return phoneNumber.formatNational();
          }
          return phoneNumber.formatInternational();
        } catch (error) {
          return e164PhoneNumber;
        }
      }
    };
    phoneValidationService = new PhoneValidationService("US");
    revalidationQueue = [];
    revalidationQueued = /* @__PURE__ */ new Set();
    revalidationDraining = false;
  }
});

// server/storage/comm-tags.ts
import { eq, and, inArray } from "drizzle-orm";
function createCommTagsStorage(deps = {}) {
  return {
    async listForComm(commId) {
      const client = getClient();
      const rows = await client.select({ tag: optionsCommTags }).from(commTags).innerJoin(optionsCommTags, eq(commTags.commTagId, optionsCommTags.id)).where(eq(commTags.commId, commId));
      return rows.map((r) => r.tag);
    },
    async listForComms(commIds) {
      const result = /* @__PURE__ */ new Map();
      if (commIds.length === 0) return result;
      const client = getClient();
      const rows = await client.select({ commId: commTags.commId, tag: optionsCommTags }).from(commTags).innerJoin(optionsCommTags, eq(commTags.commTagId, optionsCommTags.id)).where(inArray(commTags.commId, commIds));
      for (const row of rows) {
        const list = result.get(row.commId) ?? [];
        list.push(row.tag);
        result.set(row.commId, list);
      }
      return result;
    },
    async addTag(commId, tagId) {
      const client = getClient();
      const [link] = await client.insert(commTags).values({ commId, commTagId: tagId }).onConflictDoNothing().returning();
      if (link) return link;
      const [existing] = await client.select().from(commTags).where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId)));
      return existing;
    },
    async removeTag(commId, tagId) {
      const client = getClient();
      const deleted = await client.delete(commTags).where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId))).returning();
      return deleted.length > 0;
    },
    async findMissingTagIds(tagIds) {
      const unique = Array.from(new Set(tagIds));
      if (unique.length === 0) return [];
      const client = getClient();
      const rows = await client.select({ id: optionsCommTags.id }).from(optionsCommTags).where(inArray(optionsCommTags.id, unique));
      const found = new Set(rows.map((r) => r.id));
      return unique.filter((id) => !found.has(id));
    },
    async setTags(commId, tagIds) {
      const unique = Array.from(new Set(tagIds));
      return runInTransaction(async () => {
        const client = getClient();
        const existingRows = await client.select({ commTagId: commTags.commTagId }).from(commTags).where(eq(commTags.commId, commId));
        const existing = new Set(existingRows.map((r) => r.commTagId));
        const desired = new Set(unique);
        const toRemove = [...existing].filter((id) => !desired.has(id));
        const toAdd = unique.filter((id) => !existing.has(id));
        const affectedTagIds = Array.from(/* @__PURE__ */ new Set([...toRemove, ...toAdd]));
        const tagNameMap = /* @__PURE__ */ new Map();
        if (affectedTagIds.length > 0) {
          const tagRows = await client.select({ id: optionsCommTags.id, name: optionsCommTags.name }).from(optionsCommTags).where(inArray(optionsCommTags.id, affectedTagIds));
          for (const r of tagRows) tagNameMap.set(r.id, r.name);
        }
        let commLabel = `comm ${commId.slice(0, 8)}`;
        if (deps.resolveCommLabel && affectedTagIds.length > 0) {
          try {
            const resolved = await deps.resolveCommLabel(commId);
            if (resolved) commLabel = resolved;
          } catch {
          }
        }
        for (const tagId of toRemove) {
          await client.delete(commTags).where(and(eq(commTags.commId, commId), eq(commTags.commTagId, tagId)));
          const tagName = tagNameMap.get(tagId);
          const tagLabel = tagName && tagName.length > 0 ? tagName : `tag ${tagId.slice(0, 8)}`;
          storageLogger.info("Storage operation: comm-tags.removeTag", {
            module: "comm-tags",
            operation: "removeTag",
            entity_id: tagId,
            host_entity_id: commId,
            description: `setTags diff: unlinked tag "${tagLabel}" from comm "${commLabel}"`,
            meta: { commId, tagId, source: "setTags" }
          });
        }
        for (const tagId of toAdd) {
          await client.insert(commTags).values({ commId, commTagId: tagId }).onConflictDoNothing();
          const tagName = tagNameMap.get(tagId);
          const tagLabel = tagName && tagName.length > 0 ? tagName : `tag ${tagId.slice(0, 8)}`;
          storageLogger.info("Storage operation: comm-tags.addTag", {
            module: "comm-tags",
            operation: "addTag",
            entity_id: tagId,
            host_entity_id: commId,
            description: `setTags diff: linked tag "${tagLabel}" to comm "${commLabel}"`,
            meta: { commId, tagId, source: "setTags" }
          });
        }
        if (unique.length === 0) return [];
        const tags = await client.select().from(optionsCommTags).where(inArray(optionsCommTags.id, unique));
        return tags;
      });
    },
    async listByIds(tagIds) {
      const unique = Array.from(new Set(tagIds));
      if (unique.length === 0) return [];
      const client = getClient();
      return client.select().from(optionsCommTags).where(inArray(optionsCommTags.id, unique));
    },
    async getOrCreateBySiriusId(siriusId, name) {
      const client = getClient();
      const [existing] = await client.select().from(optionsCommTags).where(eq(optionsCommTags.siriusId, siriusId));
      if (existing) return existing;
      const [created] = await client.insert(optionsCommTags).values({ siriusId, name }).onConflictDoNothing({ target: optionsCommTags.siriusId }).returning();
      if (created) return created;
      const [raced] = await client.select().from(optionsCommTags).where(eq(optionsCommTags.siriusId, siriusId));
      return raced;
    }
  };
}
var commTagsLoggingConfig;
var init_comm_tags = __esm({
  "server/storage/comm-tags.ts"() {
    "use strict";
    init_transaction_context();
    init_schema();
    init_transaction_context();
    init_logger();
    commTagsLoggingConfig = {
      module: "comm-tags",
      table: "comm_tags",
      hostTable: "comm",
      methods: {
        addTag: {
          enabled: true,
          getHostEntityId: (args) => args[0],
          getEntityId: (args) => args[1],
          // The log's entity is the parent, not the row written here.
          metadataEntityId: () => void 0
        },
        removeTag: {
          enabled: true,
          getHostEntityId: (args) => args[0],
          getEntityId: (args) => args[1],
          // The log's entity is the parent, not the row written here.
          metadataEntityId: () => void 0
        }
        // setTags intentionally omitted from the outer wrapper: the per-tag
        // add/remove diff lines emitted inside the method already capture
        // every meaningful change, and the high-level "user edited this
        // comm" summary lives on the comm.updateWithTags wrapper. An outer
        // setTags log here would always be redundant (and previously
        // produced a useless `setTags on comm-tags "unknown"` line on
        // every edit, including no-op ones).
      }
    };
  }
});

// server/storage/comm.ts
import { eq as eq2, desc, and as and2, inArray as inArray2 } from "drizzle-orm";
function createCommStorage(commTagsStorage = createCommTagsStorage()) {
  return {
    async getComm(id) {
      const client = getClient();
      const [result] = await client.select().from(comm).where(eq2(comm.id, id));
      return result || void 0;
    },
    async getByIds(ids) {
      if (ids.length === 0) return [];
      const client = getClient();
      return await client.select().from(comm).where(inArray2(comm.id, ids)).orderBy(desc(comm.sent));
    },
    async getCommsByContact(contactId) {
      const client = getClient();
      return await client.select().from(comm).where(eq2(comm.contactId, contactId)).orderBy(desc(comm.sent));
    },
    async getCommsByContactWithSms(contactId) {
      const client = getClient();
      const comms = await client.select().from(comm).where(eq2(comm.contactId, contactId)).orderBy(desc(comm.sent));
      const tagsByComm = await commTagsStorage.listForComms(comms.map((c) => c.id));
      const result = await Promise.all(
        comms.map(async (c) => {
          const tags = tagsByComm.get(c.id) ?? [];
          if (c.medium === "sms") {
            const [smsDetails] = await client.select().from(commSms).where(eq2(commSms.commId, c.id));
            return { ...c, smsDetails: smsDetails || null, tags };
          }
          return { ...c, smsDetails: null, tags };
        })
      );
      return result;
    },
    async getCommWithSms(id) {
      const client = getClient();
      const [c] = await client.select().from(comm).where(eq2(comm.id, id));
      if (!c) return void 0;
      const tags = await commTagsStorage.listForComm(c.id);
      if (c.medium === "sms") {
        const [smsDetails] = await client.select().from(commSms).where(eq2(commSms.commId, c.id));
        return { ...c, smsDetails: smsDetails || null, tags };
      }
      return { ...c, smsDetails: null, tags };
    },
    async getCommsByContactWithDetails(contactId) {
      const client = getClient();
      const comms = await client.select().from(comm).where(eq2(comm.contactId, contactId)).orderBy(desc(comm.sent));
      const tagsByComm = await commTagsStorage.listForComms(comms.map((c) => c.id));
      const result = await Promise.all(
        comms.map(async (c) => {
          const tags = tagsByComm.get(c.id) ?? [];
          const base = { smsDetails: null, emailDetails: null, postalDetails: null, inappDetails: null };
          if (c.medium === "sms") {
            const [smsDetails] = await client.select().from(commSms).where(eq2(commSms.commId, c.id));
            return { ...c, ...base, smsDetails: smsDetails || null, tags };
          } else if (c.medium === "email") {
            const [emailDetails] = await client.select().from(commEmail).where(eq2(commEmail.commId, c.id));
            return { ...c, ...base, emailDetails: emailDetails || null, tags };
          } else if (c.medium === "postal") {
            const [postalDetails] = await client.select().from(commPostal).where(eq2(commPostal.commId, c.id));
            return { ...c, ...base, postalDetails: postalDetails || null, tags };
          } else if (c.medium === "inapp") {
            const [inappDetails] = await client.select().from(commInapp).where(eq2(commInapp.commId, c.id));
            return { ...c, ...base, inappDetails: inappDetails || null, tags };
          }
          return { ...c, ...base, tags };
        })
      );
      return result;
    },
    async getCommWithDetails(id) {
      const client = getClient();
      const [c] = await client.select().from(comm).where(eq2(comm.id, id));
      if (!c) return void 0;
      const tags = await commTagsStorage.listForComm(c.id);
      const base = { smsDetails: null, emailDetails: null, postalDetails: null, inappDetails: null };
      if (c.medium === "sms") {
        const [smsDetails] = await client.select().from(commSms).where(eq2(commSms.commId, c.id));
        return { ...c, ...base, smsDetails: smsDetails || null, tags };
      } else if (c.medium === "email") {
        const [emailDetails] = await client.select().from(commEmail).where(eq2(commEmail.commId, c.id));
        return { ...c, ...base, emailDetails: emailDetails || null, tags };
      } else if (c.medium === "postal") {
        const [postalDetails] = await client.select().from(commPostal).where(eq2(commPostal.commId, c.id));
        return { ...c, ...base, postalDetails: postalDetails || null, tags };
      } else if (c.medium === "inapp") {
        const [inappDetails] = await client.select().from(commInapp).where(eq2(commInapp.commId, c.id));
        return { ...c, ...base, inappDetails: inappDetails || null, tags };
      }
      return { ...c, ...base, tags };
    },
    async getCommBySendKey(medium, contactId, sendKey) {
      const trimmed = sendKey.trim();
      if (!trimmed) return void 0;
      const client = getClient();
      const [result] = await client.select().from(comm).where(and2(eq2(comm.medium, medium), eq2(comm.contactId, contactId), eq2(comm.sendKey, trimmed)));
      return result || void 0;
    },
    async createComm(data) {
      const client = getClient();
      const sendKey = typeof data.sendKey === "string" ? data.sendKey.trim() : data.sendKey;
      const values = { ...data, sendKey: sendKey ? sendKey : null };
      if (!values.sendKey) {
        const [result2] = await client.insert(comm).values(values).returning();
        return result2;
      }
      const [result] = await client.insert(comm).values(values).onConflictDoNothing({ target: [comm.medium, comm.contactId, comm.sendKey] }).returning();
      return result || void 0;
    },
    async updateComm(id, data) {
      const client = getClient();
      const [result] = await client.update(comm).set(data).where(eq2(comm.id, id)).returning();
      return result || void 0;
    },
    async updateWithTags(_id, _data, _tagIds) {
      throw new Error(
        "updateWithTags must be invoked on the orchestrated storage in DatabaseStorage, not on the base CommStorage"
      );
    },
    async deleteComm(id) {
      const client = getClient();
      const result = await client.delete(comm).where(eq2(comm.id, id)).returning();
      return result.length > 0;
    },
    async getLogLabel(id) {
      const client = getClient();
      const [row] = await client.select({ medium: comm.medium, displayName: contacts.displayName }).from(comm).leftJoin(contacts, eq2(contacts.id, comm.contactId)).where(eq2(comm.id, id));
      if (!row) return void 0;
      const medium = (row.medium || "").toUpperCase() || "COMM";
      if (row.displayName) return `${medium} to ${row.displayName}`;
      return `${medium} comm ${id.slice(0, 8)}`;
    }
  };
}
function createCommSmsStorage() {
  return {
    async getCommSms(id) {
      const client = getClient();
      const [result] = await client.select().from(commSms).where(eq2(commSms.id, id));
      return result || void 0;
    },
    async getCommSmsByComm(commId) {
      const client = getClient();
      const [result] = await client.select().from(commSms).where(eq2(commSms.commId, commId));
      return result || void 0;
    },
    async getCommSmsByTwilioSid(twilioSid) {
      const client = getClient();
      const allSmsRecords = await client.select().from(commSms);
      for (const sms of allSmsRecords) {
        const data = sms.data;
        if (data?.twilioMessageSid === twilioSid) {
          const [commRecord] = await client.select().from(comm).where(eq2(comm.id, sms.commId));
          if (commRecord) {
            return { commSms: sms, comm: commRecord };
          }
        }
      }
      return void 0;
    },
    async updateCommSmsByTwilioSid(twilioSid, data) {
      const client = getClient();
      const found = await this.getCommSmsByTwilioSid(twilioSid);
      if (!found) return void 0;
      let updateData = { ...data };
      if (data.to !== void 0) {
        const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });
        updateData.to = validated.phoneNumber;
      }
      const [result] = await client.update(commSms).set(updateData).where(eq2(commSms.id, found.commSms.id)).returning();
      return result || void 0;
    },
    async createCommSms(data) {
      const client = getClient();
      const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });
      const [result] = await client.insert(commSms).values({
        ...data,
        to: validated.phoneNumber
      }).returning();
      return result;
    },
    async updateCommSms(id, data) {
      const client = getClient();
      let updateData = { ...data };
      if (data.to !== void 0) {
        const validated = await phoneValidateOptional.validateOrThrow({ phoneNumber: data.to ?? null });
        updateData.to = validated.phoneNumber;
      }
      const [result] = await client.update(commSms).set(updateData).where(eq2(commSms.id, id)).returning();
      return result || void 0;
    },
    async deleteCommSms(id) {
      const client = getClient();
      const result = await client.delete(commSms).where(eq2(commSms.id, id)).returning();
      return result.length > 0;
    }
  };
}
function createCommSmsOptinStorage() {
  return {
    async getSmsOptinByPhoneNumber(phoneNumber) {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: "never" });
      const normalizedPhone = validationResult.e164Format || phoneNumber;
      const [result] = await client.select().from(commSmsOptin).where(eq2(commSmsOptin.phoneNumber, normalizedPhone));
      return result || void 0;
    },
    async getSmsOptinsByPhoneNumbers(phoneNumbers) {
      const byInput = /* @__PURE__ */ new Map();
      const unique = Array.from(new Set(phoneNumbers.filter((p) => !!p)));
      if (unique.length === 0) return byInput;
      const client = getClient();
      const normalizedByInput = /* @__PURE__ */ new Map();
      for (const phoneNumber of unique) {
        const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: "never" });
        normalizedByInput.set(phoneNumber, validationResult.e164Format || phoneNumber);
      }
      const rows = await client.select().from(commSmsOptin).where(inArray2(commSmsOptin.phoneNumber, Array.from(new Set(normalizedByInput.values()))));
      const byNormalized = new Map(rows.map((row) => [row.phoneNumber, row]));
      for (const [input, normalized] of normalizedByInput) {
        const row = byNormalized.get(normalized);
        if (row) byInput.set(input, row);
      }
      return byInput;
    },
    async getSmsOptinByPublicToken(token) {
      const client = getClient();
      const [result] = await client.select().from(commSmsOptin).where(eq2(commSmsOptin.publicToken, token));
      return result || void 0;
    },
    async getSmsOptin(id) {
      const client = getClient();
      const [result] = await client.select().from(commSmsOptin).where(eq2(commSmsOptin.id, id));
      return result || void 0;
    },
    async createSmsOptin(data) {
      const client = getClient();
      const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
      const [result] = await client.insert(commSmsOptin).values({
        ...data,
        phoneNumber: validated.phoneNumber
      }).returning();
      return result;
    },
    async updateSmsOptin(id, data) {
      const client = getClient();
      let updateData = { ...data };
      if (data.phoneNumber !== void 0) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }
      const [result] = await client.update(commSmsOptin).set(updateData).where(eq2(commSmsOptin.id, id)).returning();
      return result || void 0;
    },
    async updateSmsOptinByPhoneNumber(phoneNumber, data) {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: "never" });
      const normalizedPhone = validationResult.e164Format || phoneNumber;
      let updateData = { ...data };
      if (data.phoneNumber !== void 0) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }
      const [result] = await client.update(commSmsOptin).set(updateData).where(eq2(commSmsOptin.phoneNumber, normalizedPhone)).returning();
      return result || void 0;
    },
    async updateSmsOptinByPublicToken(token, data) {
      const client = getClient();
      let updateData = { ...data };
      if (data.phoneNumber !== void 0) {
        const validated = await phoneValidateRequired.validateOrThrow({ phoneNumber: data.phoneNumber });
        updateData.phoneNumber = validated.phoneNumber;
      }
      const [result] = await client.update(commSmsOptin).set(updateData).where(eq2(commSmsOptin.publicToken, token)).returning();
      return result || void 0;
    },
    async getOrCreatePublicToken(phoneNumber) {
      const client = getClient();
      const validationResult = await phoneValidationService.validateAndFormat(phoneNumber, { revalidate: "never" });
      const normalizedPhone = validationResult.e164Format || phoneNumber;
      const [existing] = await client.select().from(commSmsOptin).where(eq2(commSmsOptin.phoneNumber, normalizedPhone));
      if (existing) {
        if (existing.publicToken) {
          return existing.publicToken;
        }
        const newToken2 = crypto.randomUUID();
        await client.update(commSmsOptin).set({ publicToken: newToken2 }).where(eq2(commSmsOptin.id, existing.id));
        return newToken2;
      }
      const newToken = crypto.randomUUID();
      await client.insert(commSmsOptin).values({
        phoneNumber: normalizedPhone,
        optin: false,
        allowlist: false,
        publicToken: newToken
      });
      return newToken;
    },
    async deleteSmsOptin(id) {
      const client = getClient();
      const result = await client.delete(commSmsOptin).where(eq2(commSmsOptin.id, id)).returning();
      return result.length > 0;
    }
  };
}
function createCommEmailStorage() {
  return {
    async getCommEmail(id) {
      const client = getClient();
      const [result] = await client.select().from(commEmail).where(eq2(commEmail.id, id));
      return result || void 0;
    },
    async getCommEmailByComm(commId) {
      const client = getClient();
      const [result] = await client.select().from(commEmail).where(eq2(commEmail.commId, commId));
      return result || void 0;
    },
    async getCommEmailBySendGridId(sendgridMessageId) {
      const client = getClient();
      const allEmailRecords = await client.select().from(commEmail);
      for (const email of allEmailRecords) {
        const data = email.data;
        if (data?.sendgridMessageId === sendgridMessageId) {
          const [commRecord] = await client.select().from(comm).where(eq2(comm.id, email.commId));
          if (commRecord) {
            return { commEmail: email, comm: commRecord };
          }
        }
      }
      return void 0;
    },
    async createCommEmail(data) {
      const client = getClient();
      const [result] = await client.insert(commEmail).values(data).returning();
      return result;
    },
    async updateCommEmail(id, data) {
      const client = getClient();
      const [result] = await client.update(commEmail).set(data).where(eq2(commEmail.id, id)).returning();
      return result || void 0;
    },
    async deleteCommEmail(id) {
      const client = getClient();
      const result = await client.delete(commEmail).where(eq2(commEmail.id, id)).returning();
      return result.length > 0;
    }
  };
}
function normalizeEmail(email) {
  return email.trim().toLowerCase();
}
function createCommEmailOptinStorage() {
  return {
    async getEmailOptinByEmail(email) {
      const client = getClient();
      const normalized = normalizeEmail(email);
      const [result] = await client.select().from(commEmailOptin).where(eq2(commEmailOptin.email, normalized));
      return result || void 0;
    },
    async getEmailOptinByPublicToken(token) {
      const client = getClient();
      const [result] = await client.select().from(commEmailOptin).where(eq2(commEmailOptin.publicToken, token));
      return result || void 0;
    },
    async getEmailOptin(id) {
      const client = getClient();
      const [result] = await client.select().from(commEmailOptin).where(eq2(commEmailOptin.id, id));
      return result || void 0;
    },
    async getAllEmailOptins() {
      const client = getClient();
      return await client.select().from(commEmailOptin);
    },
    async createEmailOptin(data) {
      const client = getClient();
      const normalized = normalizeEmail(data.email);
      const [result] = await client.insert(commEmailOptin).values({
        ...data,
        email: normalized
      }).returning();
      return result;
    },
    async updateEmailOptin(id, data) {
      const client = getClient();
      let updateData = { ...data };
      if (data.email !== void 0) {
        updateData.email = normalizeEmail(data.email);
      }
      const [result] = await client.update(commEmailOptin).set(updateData).where(eq2(commEmailOptin.id, id)).returning();
      return result || void 0;
    },
    async updateEmailOptinByEmail(email, data) {
      const client = getClient();
      const normalized = normalizeEmail(email);
      let updateData = { ...data };
      if (data.email !== void 0) {
        updateData.email = normalizeEmail(data.email);
      }
      const [result] = await client.update(commEmailOptin).set(updateData).where(eq2(commEmailOptin.email, normalized)).returning();
      return result || void 0;
    },
    async updateEmailOptinByPublicToken(token, data) {
      const client = getClient();
      let updateData = { ...data };
      if (data.email !== void 0) {
        updateData.email = normalizeEmail(data.email);
      }
      const [result] = await client.update(commEmailOptin).set(updateData).where(eq2(commEmailOptin.publicToken, token)).returning();
      return result || void 0;
    },
    async getOrCreatePublicToken(email) {
      const client = getClient();
      const normalized = normalizeEmail(email);
      const [existing] = await client.select().from(commEmailOptin).where(eq2(commEmailOptin.email, normalized));
      if (existing) {
        if (existing.publicToken) {
          return existing.publicToken;
        }
        const newToken2 = crypto.randomUUID();
        await client.update(commEmailOptin).set({ publicToken: newToken2 }).where(eq2(commEmailOptin.id, existing.id));
        return newToken2;
      }
      const newToken = crypto.randomUUID();
      await client.insert(commEmailOptin).values({
        email: normalized,
        optin: false,
        allowlist: false,
        publicToken: newToken
      });
      return newToken;
    },
    async deleteEmailOptin(id) {
      const client = getClient();
      const result = await client.delete(commEmailOptin).where(eq2(commEmailOptin.id, id)).returning();
      return result.length > 0;
    }
  };
}
function createCommPostalStorage() {
  return {
    async getCommPostal(id) {
      const client = getClient();
      const [result] = await client.select().from(commPostal).where(eq2(commPostal.id, id));
      return result || void 0;
    },
    async getCommPostalByComm(commId) {
      const client = getClient();
      const [result] = await client.select().from(commPostal).where(eq2(commPostal.commId, commId));
      return result || void 0;
    },
    async getCommPostalByLobLetterId(lobLetterId) {
      const client = getClient();
      const allPostalRecords = await client.select().from(commPostal).where(eq2(commPostal.lobLetterId, lobLetterId));
      if (allPostalRecords.length > 0) {
        const postal = allPostalRecords[0];
        const [commRecord] = await client.select().from(comm).where(eq2(comm.id, postal.commId));
        if (commRecord) {
          return { commPostal: postal, comm: commRecord };
        }
      }
      return void 0;
    },
    async createCommPostal(data) {
      const client = getClient();
      const [result] = await client.insert(commPostal).values(data).returning();
      return result;
    },
    async updateCommPostal(id, data) {
      const client = getClient();
      const [result] = await client.update(commPostal).set(data).where(eq2(commPostal.id, id)).returning();
      return result || void 0;
    },
    async deleteCommPostal(id) {
      const client = getClient();
      const result = await client.delete(commPostal).where(eq2(commPostal.id, id)).returning();
      return result.length > 0;
    }
  };
}
function createCommPostalOptinStorage() {
  return {
    async getPostalOptinByCanonicalAddress(canonicalAddress) {
      const client = getClient();
      const [result] = await client.select().from(commPostalOptin).where(eq2(commPostalOptin.canonicalAddress, canonicalAddress));
      return result || void 0;
    },
    async getPostalOptinByPublicToken(token) {
      const client = getClient();
      const [result] = await client.select().from(commPostalOptin).where(eq2(commPostalOptin.publicToken, token));
      return result || void 0;
    },
    async getPostalOptin(id) {
      const client = getClient();
      const [result] = await client.select().from(commPostalOptin).where(eq2(commPostalOptin.id, id));
      return result || void 0;
    },
    async getAllPostalOptins() {
      const client = getClient();
      return await client.select().from(commPostalOptin);
    },
    async createPostalOptin(data) {
      const client = getClient();
      const [result] = await client.insert(commPostalOptin).values(data).returning();
      return result;
    },
    async updatePostalOptin(id, data) {
      const client = getClient();
      const [result] = await client.update(commPostalOptin).set(data).where(eq2(commPostalOptin.id, id)).returning();
      return result || void 0;
    },
    async updatePostalOptinByCanonicalAddress(canonicalAddress, data) {
      const client = getClient();
      const [result] = await client.update(commPostalOptin).set(data).where(eq2(commPostalOptin.canonicalAddress, canonicalAddress)).returning();
      return result || void 0;
    },
    async updatePostalOptinByPublicToken(token, data) {
      const client = getClient();
      const [result] = await client.update(commPostalOptin).set(data).where(eq2(commPostalOptin.publicToken, token)).returning();
      return result || void 0;
    },
    async getOrCreatePublicToken(canonicalAddress) {
      const client = getClient();
      const [existing] = await client.select().from(commPostalOptin).where(eq2(commPostalOptin.canonicalAddress, canonicalAddress));
      if (existing) {
        if (existing.publicToken) {
          return existing.publicToken;
        }
        const newToken = crypto.randomUUID();
        await client.update(commPostalOptin).set({ publicToken: newToken }).where(eq2(commPostalOptin.id, existing.id));
        return newToken;
      }
      throw new Error("Postal opt-in record not found for canonical address");
    },
    async deletePostalOptin(id) {
      const client = getClient();
      const result = await client.delete(commPostalOptin).where(eq2(commPostalOptin.id, id)).returning();
      return result.length > 0;
    }
  };
}
function createCommInappStorage() {
  return {
    async getCommInapp(id) {
      const client = getClient();
      const [result] = await client.select().from(commInapp).where(eq2(commInapp.id, id));
      return result || void 0;
    },
    async getCommInappByComm(commId) {
      const client = getClient();
      const [result] = await client.select().from(commInapp).where(eq2(commInapp.commId, commId));
      return result || void 0;
    },
    async getCommInappsByUser(userId, status) {
      const client = getClient();
      const conditions = [eq2(commInapp.userId, userId)];
      if (status) {
        conditions.push(eq2(commInapp.status, status));
      }
      const rows = await client.select({
        inapp: commInapp,
        comm
      }).from(commInapp).innerJoin(comm, eq2(commInapp.commId, comm.id)).where(and2(...conditions)).orderBy(desc(commInapp.createdAt));
      return rows.map((row) => ({
        ...row.inapp,
        comm: row.comm
      }));
    },
    async getUnreadCountByUser(userId) {
      const client = getClient();
      const result = await client.select().from(commInapp).where(and2(eq2(commInapp.userId, userId), eq2(commInapp.status, "pending")));
      return result.length;
    },
    async createCommInapp(data) {
      const client = getClient();
      const [result] = await client.insert(commInapp).values(data).returning();
      return result;
    },
    async updateCommInapp(id, data) {
      const client = getClient();
      const [result] = await client.update(commInapp).set(data).where(eq2(commInapp.id, id)).returning();
      return result || void 0;
    },
    async deleteCommInapp(id) {
      const client = getClient();
      const result = await client.delete(commInapp).where(eq2(commInapp.id, id)).returning();
      return result.length > 0;
    }
  };
}
var phoneValidateOptional, phoneValidateRequired, commLoggingConfig;
var init_comm = __esm({
  "server/storage/comm.ts"() {
    init_transaction_context();
    init_schema();
    init_phone();
    init_comm_tags();
    init_validation();
    phoneValidateOptional = createAsyncStorageValidator(
      async (data) => {
        const errors = [];
        if (!data.phoneNumber) {
          return { ok: true, value: { phoneNumber: null } };
        }
        const validationResult = await phoneValidationService.validateAndFormat(data.phoneNumber, { revalidate: "never" });
        if (!validationResult.isValid) {
          errors.push({
            field: "phoneNumber",
            code: "INVALID_PHONE",
            message: `Invalid phone number: ${validationResult.error}`
          });
          return { ok: false, errors };
        }
        return { ok: true, value: { phoneNumber: validationResult.e164Format || data.phoneNumber } };
      }
    );
    phoneValidateRequired = createAsyncStorageValidator(
      async (data) => {
        const errors = [];
        if (!data.phoneNumber || !data.phoneNumber.trim()) {
          errors.push({
            field: "phoneNumber",
            code: "REQUIRED",
            message: "Phone number is required"
          });
          return { ok: false, errors };
        }
        const validationResult = await phoneValidationService.validateAndFormat(data.phoneNumber, { revalidate: "never" });
        if (!validationResult.isValid) {
          errors.push({
            field: "phoneNumber",
            code: "INVALID_PHONE",
            message: `Invalid phone number: ${validationResult.error}`
          });
          return { ok: false, errors };
        }
        return { ok: true, value: { phoneNumber: validationResult.e164Format || data.phoneNumber } };
      }
    );
    commLoggingConfig = {
      module: "comm",
      table: "comm",
      methods: {
        createComm: { enabled: true },
        updateComm: {
          enabled: true,
          getEntityId: (args) => args[0],
          before: async (args, storage) => storage.getComm(args[0]),
          after: async (_args, result) => result,
          getDescription: async (args, result, beforeState, afterState, storage) => {
            const id = args[0];
            const label = await storage.getLogLabel(id) ?? `comm ${id.slice(0, 8)}`;
            const before = beforeState ?? {};
            const after = afterState ?? result ?? {};
            const data = args[1] ?? {};
            const parts = [];
            for (const field of Object.keys(data)) {
              const from = before[field];
              const to = after[field];
              if (from !== to) parts.push(`${field} ${from ?? "\u2205"} \u2192 ${to ?? "\u2205"}`);
            }
            if (parts.length === 0) return `Updated ${label} (no changes)`;
            return `Updated ${label}: ${parts.join(", ")}`;
          }
        },
        updateWithTags: { enabled: true, getEntityId: (args) => args[0] },
        deleteComm: { enabled: true, getEntityId: (args) => args[0] }
      }
    };
  }
});

export {
  getPhoneValidationSettings,
  revalidateAfterDays,
  init_phone_validation_settings,
  phoneValidationService,
  schedulePhoneRevalidation,
  init_phone,
  commTagsLoggingConfig,
  createCommTagsStorage,
  init_comm_tags,
  phoneValidateOptional,
  phoneValidateRequired,
  commLoggingConfig,
  createCommStorage,
  createCommSmsStorage,
  createCommSmsOptinStorage,
  createCommEmailStorage,
  createCommEmailOptinStorage,
  createCommPostalStorage,
  createCommPostalOptinStorage,
  createCommInappStorage,
  init_comm
};
