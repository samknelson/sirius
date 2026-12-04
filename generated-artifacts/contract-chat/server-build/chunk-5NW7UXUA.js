import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/errors.ts
var WcVendorError, WcVendorRequestError, WcVendorNoAssignedOperationError;
var init_errors = __esm({
  "server/plugins/wc-vendors/errors.ts"() {
    "use strict";
    WcVendorError = class extends Error {
      constructor(status, message) {
        super(message);
        this.status = status;
        this.name = "WcVendorError";
      }
    };
    WcVendorRequestError = class extends WcVendorError {
      constructor(status, message) {
        super(status, message);
        this.name = "WcVendorRequestError";
      }
    };
    WcVendorNoAssignedOperationError = class extends WcVendorRequestError {
      constructor(operation) {
        super(
          501,
          `No enabled webclient vendor configuration is assigned to '${operation}'. Assign exactly one configuration to this operation.`
        );
        this.operation = operation;
        this.name = "WcVendorNoAssignedOperationError";
      }
    };
  }
});

// server/services/webclient/refusals.ts
function isWcEndpointPolicyError(error) {
  return error instanceof WcEndpointPolicyError;
}
function notRecordableReason(service, operation) {
  return `${service} was not asked to ${operation}: the result could not be recorded (the database is not accepting writes), and this operation must not happen unrecorded.`;
}
function isWcRateLimitError(error) {
  return error instanceof WcRateLimitError;
}
var WcEndpointPolicyError, WcRateLimitError;
var init_refusals = __esm({
  "server/services/webclient/refusals.ts"() {
    init_errors();
    WcEndpointPolicyError = class extends WcVendorError {
      constructor(pluginId, reason) {
        super(503, `Vendor '${pluginId}' destination refused: ${reason}.`);
        this.pluginId = pluginId;
        this.code = "WC_ENDPOINT_POLICY_REFUSED";
        this.name = "WcEndpointPolicyError";
      }
    };
    WcRateLimitError = class extends Error {
      constructor(vendorId, operation, pluginConfigurationId, threshold, windowSeconds) {
        super(`${vendorId} was not asked to ${operation}: a configured rate limit of ${threshold} attempts per ${windowSeconds} seconds was exceeded.`);
        this.vendorId = vendorId;
        this.operation = operation;
        this.pluginConfigurationId = pluginConfigurationId;
        this.threshold = threshold;
        this.windowSeconds = windowSeconds;
        this.code = "WC_RATE_LIMITED";
        this.statusCode = 429;
        this.name = "WcRateLimitError";
      }
    };
  }
});

export {
  WcVendorError,
  WcVendorRequestError,
  WcVendorNoAssignedOperationError,
  init_errors,
  WcEndpointPolicyError,
  isWcEndpointPolicyError,
  notRecordableReason,
  WcRateLimitError,
  isWcRateLimitError,
  init_refusals
};
