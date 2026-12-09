import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { createWorkerDispatchDepartmentStorageImpl, workerDispatchDepartmentLoggingConfig } from "./storage/dispatch/worker-departments";
import { createDispatchJobDepartmentStorage } from "./storage/dispatch/job-departments";
export function createStorage(): { workerDispatchDepartments: ReturnType<typeof createWorkerDispatchDepartmentStorageImpl>; dispatchJobDepartments: ReturnType<typeof createDispatchJobDepartmentStorage> } {
  return {
    workerDispatchDepartments: withStorageLogging(createWorkerDispatchDepartmentStorageImpl(), workerDispatchDepartmentLoggingConfig),
    dispatchJobDepartments: createDispatchJobDepartmentStorage(),
  };
}
