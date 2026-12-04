import {
  getConfiguredEnvironmentValue,
  init_env_registry,
  listEnvironmentVariables
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/config/env-value-fingerprint.ts
import { createHash } from "node:crypto";
function fingerprintEnvironmentValue(name) {
  let value;
  try {
    value = getConfiguredEnvironmentValue(name);
  } catch {
    value = void 0;
  }
  if (value === void 0 || value === "") return ENV_VALUE_UNSET;
  return createHash("sha256").update(value).digest("hex");
}
function shortEnvironmentValueFingerprint(name) {
  const full = fingerprintEnvironmentValue(name);
  if (full === ENV_VALUE_UNSET) return null;
  return full.slice(0, ENV_FINGERPRINT_LENGTH);
}
var ENV_VALUE_UNSET, ENV_FINGERPRINT_LENGTH;
var init_env_value_fingerprint = __esm({
  "server/config/env-value-fingerprint.ts"() {
    "use strict";
    init_env_registry();
    ENV_VALUE_UNSET = "\0unset";
    ENV_FINGERPRINT_LENGTH = 12;
  }
});

// server/services/env-restart-pending.ts
function restartClassifiedNames() {
  return listEnvironmentVariables().filter((v) => v.changeTakesEffect === "restart").map((v) => v.name);
}
function captureRestartBaseline() {
  const next = /* @__PURE__ */ new Map();
  for (const name of restartClassifiedNames()) {
    next.set(name, fingerprintEnvironmentValue(name));
  }
  baseline = next;
}
function captureAppliedRestartVariable(name) {
  if (baseline?.has(name)) baseline.set(name, fingerprintEnvironmentValue(name));
}
function listPendingRestartVariables() {
  if (!baseline) return [];
  const declarations = new Map(
    listEnvironmentVariables().map((v) => [v.name, v])
  );
  const pending = [];
  for (const name of restartClassifiedNames()) {
    const before = baseline.get(name);
    if (before === void 0) continue;
    const now = fingerprintEnvironmentValue(name);
    if (now === before) continue;
    const declaration = declarations.get(name);
    pending.push({
      name,
      description: declaration?.description ?? "",
      category: declaration?.category ?? "core",
      secret: declaration?.secret ?? true,
      change: before === ENV_VALUE_UNSET ? "added" : now === ENV_VALUE_UNSET ? "removed" : "changed"
    });
  }
  return pending;
}
function hasRestartBaseline() {
  return baseline !== null;
}
var baseline;
var init_env_restart_pending = __esm({
  "server/services/env-restart-pending.ts"() {
    init_env_registry();
    init_env_value_fingerprint();
    baseline = null;
  }
});

export {
  shortEnvironmentValueFingerprint,
  init_env_value_fingerprint,
  captureRestartBaseline,
  captureAppliedRestartVariable,
  listPendingRestartVariables,
  hasRestartBaseline,
  init_env_restart_pending
};
