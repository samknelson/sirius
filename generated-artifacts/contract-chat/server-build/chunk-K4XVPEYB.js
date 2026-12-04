import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/plugins/credential-redaction.ts
function redactCredentialText(text, credential) {
  if (!credential) return text;
  const spellings = /* @__PURE__ */ new Set([
    credential,
    encodeURIComponent(credential),
    JSON.stringify(credential).slice(1, -1)
  ]);
  let redacted = text;
  for (const spelling of spellings) {
    if (spelling) redacted = redacted.split(spelling).join(REDACTED);
  }
  return redacted;
}
function redactCredentialValue(value, credential) {
  if (typeof value === "string") {
    return redactCredentialText(value, credential);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactCredentialValue(entry, credential));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        redactCredentialText(key, credential),
        redactCredentialValue(entry, credential)
      ])
    );
  }
  return value;
}
var REDACTED;
var init_credential_redaction = __esm({
  "server/plugins/wc-vendors/plugins/credential-redaction.ts"() {
    "use strict";
    REDACTED = "[REDACTED]";
  }
});

export {
  redactCredentialText,
  redactCredentialValue,
  init_credential_redaction
};
