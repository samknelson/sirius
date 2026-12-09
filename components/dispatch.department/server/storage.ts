import { getStorage } from "../../../server/storage/registry";
import { workerDispatchDepartmentStorage, type WorkerDispatchDepartmentStorage } from "./storage/dispatch/worker-departments";
import { dispatchJobDepartmentStorage, type DispatchJobDepartmentStorage } from "./storage/dispatch/job-departments";

export function createStorage(): {
  workerDispatchDepartments: WorkerDispatchDepartmentStorage;
  dispatchJobDepartments: DispatchJobDepartmentStorage;
} {
  return {
    get workerDispatchDepartments() { return getStorage(workerDispatchDepartmentStorage); },
    get dispatchJobDepartments() { return getStorage(dispatchJobDepartmentStorage); },
  };
}
