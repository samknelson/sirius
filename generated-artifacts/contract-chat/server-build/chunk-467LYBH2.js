import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/maintenance-flag.ts
function isMaintenanceActive() {
  return maintenanceActive;
}
function setMaintenanceActive(active) {
  if (maintenanceActive === active) return false;
  maintenanceActive = active;
  return true;
}
function maintenanceRefusalMessage(service, operation) {
  return `${service} is unavailable: the site is in maintenance mode (attempted: ${operation}).`;
}
function isMaintenanceModeError(error) {
  return error instanceof MaintenanceModeError;
}
function assertExternalServiceAllowed(service, operation) {
  if (!maintenanceActive) return;
  throw new MaintenanceModeError(service, operation);
}
function sendIfMaintenanceRefusal(res, error) {
  if (!isMaintenanceModeError(error)) return false;
  res.status(error.statusCode).json({
    success: false,
    message: error.message,
    error: error.message,
    maintenance: true
  });
  return true;
}
var maintenanceActive, MAINTENANCE_REFUSAL_STATUS, MaintenanceModeError;
var init_maintenance_flag = __esm({
  "server/services/maintenance-flag.ts"() {
    "use strict";
    maintenanceActive = false;
    MAINTENANCE_REFUSAL_STATUS = 503;
    MaintenanceModeError = class extends Error {
      constructor(service, operation) {
        super(maintenanceRefusalMessage(service, operation));
        /** Read by the Express error handler (`err.status || err.statusCode`). */
        this.status = MAINTENANCE_REFUSAL_STATUS;
        this.statusCode = MAINTENANCE_REFUSAL_STATUS;
        this.name = "MaintenanceModeError";
        this.service = service;
        this.operation = operation;
      }
    };
  }
});

export {
  isMaintenanceActive,
  setMaintenanceActive,
  MAINTENANCE_REFUSAL_STATUS,
  isMaintenanceModeError,
  assertExternalServiceAllowed,
  sendIfMaintenanceRefusal,
  init_maintenance_flag
};
