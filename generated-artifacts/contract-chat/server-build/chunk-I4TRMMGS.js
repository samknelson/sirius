import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/boot-identity.ts
import { randomUUID } from "node:crypto";
function getBootIdentity() {
  return bootIdentity;
}
var bootIdentity;
var init_boot_identity = __esm({
  "server/services/boot-identity.ts"() {
    "use strict";
    bootIdentity = {
      bootId: randomUUID(),
      startedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
});

export {
  getBootIdentity,
  init_boot_identity
};
