import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { alterHooks } from "@shared/alter";
import { reportSelectionValidationHook, WorkerCommsError } from "../../../server/services/worker-comms-extensions";
import { WORKER_COMMS_COMPONENT } from "../shared/component";
import { assertWorkerCommsSelection } from "./services/worker-comms-compliance";
import { registerWorkerCommsComplianceRoutes } from "./modules/worker-comms-compliance";

export function register() {
  alterHooks.register(reportSelectionValidationHook, {
    id: "worker.comms_compliance.report-selection",
    component: WORKER_COMMS_COMPONENT,
    priority: 0,
    metadata: {},
    description: "Validate Worker Comms Compliance report selections before bulk enrollment",
    alter: async (previous, { storage, user, selection, contactIds }) => {
      if (previous.handled) return previous;
      try {
        await assertWorkerCommsSelection(storage, user, selection, [...contactIds]);
        return { handled: true };
      } catch (error) {
        if (error instanceof WorkerCommsError) {
          return { handled: true, error: { message: error.message, status: error.status } };
        }
        throw error;
      }
    },
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app, auth) => {
  registerWorkerCommsComplianceRoutes(app, auth);
};
